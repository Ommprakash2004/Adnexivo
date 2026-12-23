import "dotenv/config";
import express, { type Request, type Response } from "express";
import path from "path";
import crypto from "crypto";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
import { createClient } from "@supabase/supabase-js";
import {
  SlidingWindowRateLimiter,
  validatePublicEnquiryPayload,
} from "./src/lib/security/guards";
import { isSafeWebhookPath } from "./src/utils/phase3";
import {
  TelegramLeadSessionStore,
  formatTelegramEventMessage,
  isAiStudioPreviewHostname,
  isValidTelegramChatId,
  isValidTelegramWebhookSecretFormat,
  isValidWebhookHttpsUrl,
  processTelegramLeadUpdate,
  redactTelegramSecrets,
  type TelegramWebhookUpdate,
} from "./src/lib/telegram/bot";
import type { NotificationRule, TelegramLeadStep } from "./src/types/domain";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

// Rate limiters (in-memory sliding window for single-instance deployment)
const aiIpLimiter = new SlidingWindowRateLimiter(20, 60_000); // 20 req / min / IP
const aiUserLimiter = new SlidingWindowRateLimiter(10, 60_000); // 10 req / min / admin user
const opsUserLimiter = new SlidingWindowRateLimiter(20, 60_000); // 20 req / min / admin user
const enquiryIpLimiter = new SlidingWindowRateLimiter(5, 10 * 60_000); // 5 req / 10 min / IP
const telegramWebhookIpLimiter = new SlidingWindowRateLimiter(60, 60_000); // 60 req / min / IP
const telegramWebhookChatLimiter = new SlidingWindowRateLimiter(20, 60_000); // 20 req / min / chat
const telegramLeadSessions = new TelegramLeadSessionStore(30 * 60_000, 500);

const ALLOWED_NOTIFICATION_EVENTS = new Set<NotificationRule["eventKey"]>([
  "new_lead",
  "budget_alert",
  "invoice_paid",
  "approval_needed",
  "service_request",
]);

function timingSafeSecretEqual(provided: string | undefined, expected: string | undefined): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function getTelegramBotToken(): string | null {
  const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token || token.includes("YOUR_") || token.includes("MY_TELEGRAM")) return null;
  return token;
}

function getTelegramWebhookSecret(): string | null {
  const secret = (process.env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  if (!secret || secret.includes("YOUR_") || secret.includes("MY_TELEGRAM")) return null;
  return secret;
}

function getTelegramDefaultChatId(): string | null {
  const chatId = (process.env.TELEGRAM_DEFAULT_CHAT_ID || "").trim();
  if (!chatId || !isValidTelegramChatId(chatId)) return null;
  return chatId;
}

function getDefaultWebhookUrlFromEnv(): string | null {
  const appUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  if (!appUrl || appUrl.includes("MY_APP_URL")) return null;
  const candidate = `${appUrl}/api/telegram/webhook`;
  return isValidWebhookHttpsUrl(candidate) ? candidate : null;
}

/**
 * Server-only Supabase client using SUPABASE_SERVICE_ROLE_KEY strictly for
 * verified inbound Telegram webhook writes (no user JWT exists on Bot API webhooks).
 * Never expose this client or key to frontend routes.
 */
function getSupabaseServiceClient() {
  const config = getSupabaseServerConfig();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (!config || !serviceKey || serviceKey.includes("MY_SUPABASE") || serviceKey.includes("YOUR_")) {
    return null;
  }
  return createClient(config.url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function callTelegramBotApi<T>(
  method: string,
  payload?: Record<string, unknown>
): Promise<{ ok: true; result: T } | { ok: false; status: number; error: string }> {
  const token = getTelegramBotToken();
  const webhookSecret = getTelegramWebhookSecret();
  if (!token) {
    return {
      ok: false,
      status: 503,
      error: "TELEGRAM_BOT_TOKEN is not configured on the server.",
    };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 12_000);
  try {
    const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: payload ? "POST" : "GET",
      headers: payload ? { "Content-Type": "application/json" } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: controller.signal,
    });
    const json = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      description?: string;
      result?: T;
    };
    if (!response.ok || !json.ok || json.result === undefined) {
      const rawError = json.description || `Telegram API returned HTTP ${response.status}.`;
      return {
        ok: false,
        status: 502,
        error: redactTelegramSecrets(rawError, [token, webhookSecret]),
      };
    }
    return { ok: true, result: json.result };
  } catch (err: unknown) {
    const isTimeout = err instanceof Error && err.name === "AbortError";
    return {
      ok: false,
      status: isTimeout ? 504 : 502,
      error: isTimeout
        ? "Telegram Bot API request timed out."
        : "Unable to reach api.telegram.org. Check network access and bot token validity.",
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

function getN8nServerConfig(): { baseUrl: string; secret: string | null } | null {
  const rawBase = (process.env.N8N_WEBHOOK_BASE_URL || "").trim();
  if (!rawBase || rawBase.includes("YOUR_") || rawBase.includes("MY_N8N")) return null;
  try {
    const parsed = new URL(rawBase);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    const rawSecret = (process.env.N8N_WEBHOOK_SECRET || "").trim();
    const secret =
      rawSecret && !rawSecret.includes("YOUR_") && !rawSecret.includes("MY_N8N")
        ? rawSecret
        : null;
    return { baseUrl: parsed.toString().replace(/\/+$/, ""), secret };
  } catch {
    return null;
  }
}

function getClientIp(req: Request): string {
  const fwd = req.headers["x-forwarded-for"];
  if (typeof fwd === "string" && fwd.trim()) {
    return fwd.split(",")[0].trim();
  }
  return req.ip || req.socket.remoteAddress || "unknown";
}

function getSupabaseServerConfig(): { url: string; anonKey: string } | null {
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const anonKey = (
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!url || !anonKey) return null;
  if (url.includes("MY_SUPABASE") || anonKey.includes("MY_SUPABASE")) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    return { url: parsed.origin, anonKey };
  } catch {
    return null;
  }
}

function getServerLeadWebhookUrl(): { valid: boolean; url: string; error?: string } {
  const raw = (
    process.env.N8N_LEAD_WEBHOOK_URL ||
    process.env.VITE_N8N_LEAD_WEBHOOK_URL ||
    ""
  ).trim();
  if (!raw) {
    return {
      valid: false,
      url: "",
      error:
        "n8n lead webhook is not configured. Add VITE_N8N_LEAD_WEBHOOK_URL (or N8N_LEAD_WEBHOOK_URL) to your .env file and restart the server.",
    };
  }
  if (raw.includes("MY_N8N") || raw.includes("YOUR_")) {
    return {
      valid: false,
      url: "",
      error:
        "n8n lead webhook URL still contains a placeholder value. Replace it with your real n8n webhook URL.",
    };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        valid: false,
        url: "",
        error: "n8n lead webhook URL must start with https:// or http://.",
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return {
      valid: false,
      url: "",
      error: "Configured n8n lead webhook URL is not a valid URL.",
    };
  }
}

type AdminAuthCheck =
  | { ok: true; userId: string; email: string }
  | { ok: false; status: number; code: string; error: string };

/**
 * Verifies a caller's Supabase JWT using the public anon key and the caller's
 * own Authorization Bearer header so RLS applies directly (no service_role needed).
 */
async function verifyAdminFromBearerToken(req: Request): Promise<AdminAuthCheck> {
  const config = getSupabaseServerConfig();
  if (!config) {
    return {
      ok: false,
      status: 503,
      code: "SUPABASE_NOT_CONFIGURED",
      error: "Supabase authentication is not configured on the server.",
    };
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return {
      ok: false,
      status: 401,
      code: "AUTH_REQUIRED",
      error: "Authentication required. Please sign in as an admin to access this endpoint.",
    };
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token || token.length < 20) {
    return {
      ok: false,
      status: 401,
      code: "INVALID_TOKEN",
      error: "Invalid authentication token. Please sign in again.",
    };
  }

  try {
    const supabase = createClient(config.url, config.anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });

    const { data: userData, error: userErr } = await supabase.auth.getUser(token);
    if (userErr || !userData?.user) {
      return {
        ok: false,
        status: 401,
        code: "INVALID_SESSION",
        error: "Your session is invalid or expired. Please sign in again.",
      };
    }

    const { data: profile, error: profileErr } = await supabase
      .from("profiles")
      .select("role")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (profileErr || !profile) {
      return {
        ok: false,
        status: 403,
        code: "PROFILE_NOT_FOUND",
        error: "Unable to verify user role. Ensure your profile exists in Supabase.",
      };
    }

    if (profile.role !== "admin") {
      return {
        ok: false,
        status: 403,
        code: "ADMIN_REQUIRED",
        error: "Access denied. Only authenticated admin users can access this endpoint.",
      };
    }

    return {
      ok: true,
      userId: userData.user.id,
      email: userData.user.email ?? "",
    };
  } catch {
    return {
      ok: false,
      status: 502,
      code: "AUTH_VERIFICATION_FAILED",
      error: "Could not verify your session with Supabase right now.",
    };
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

async function createServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));

  // Honest integration status endpoint (never exposes secrets)
  app.get("/api/health", (_req: Request, res: Response) => {
    const aiConfigured = getGeminiClient() !== null;
    const supabaseConfigured = getSupabaseServerConfig() !== null;
    res.json({
      ok: true,
      integrations: {
        gemini: aiConfigured ? "configured" : "not_configured",
        supabase: supabaseConfigured ? "configured" : "not_configured",
        metaAds: process.env.META_ADS_ACCESS_TOKEN ? "credentials_present" : "not_connected",
        telegram: getTelegramBotToken() ? "credentials_present" : "not_connected",
        n8n: getN8nServerConfig() ? "credentials_present" : "not_connected",
      },
      telegramDetails: {
        tokenConfigured: Boolean(getTelegramBotToken()),
        webhookSecretConfigured: Boolean(getTelegramWebhookSecret()),
        defaultChatConfigured: Boolean(getTelegramDefaultChatId()),
        inboundLeadPersistence: Boolean(getSupabaseServiceClient()),
      },
    });
  });

  // Protected server-side Gemini endpoint (Admin JWT + per-IP & per-user rate limits)
  app.post("/api/ai/generate", async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const ipLimit = aiIpLimiter.check(`ip:${clientIp}`);
    if (!ipLimit.allowed) {
      res.setHeader("Retry-After", String(ipLimit.retryAfterSeconds));
      res.status(429).json({
        code: "RATE_LIMITED_IP",
        error: `Too many requests from this IP. Try again in ${ipLimit.retryAfterSeconds}s.`,
      });
      return;
    }

    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({
        code: auth.code,
        error: auth.error,
      });
      return;
    }

    const userLimit = aiUserLimiter.check(`user:${auth.userId}`);
    if (!userLimit.allowed) {
      res.setHeader("Retry-After", String(userLimit.retryAfterSeconds));
      res.status(429).json({
        code: "RATE_LIMITED_USER",
        error: `AI rate limit reached for your account. Try again in ${userLimit.retryAfterSeconds}s.`,
      });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: "GEMINI_NOT_CONFIGURED",
        error:
          "Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or use the clearly labeled Sample Draft (Demo) option to preview the workflow.",
      });
      return;
    }

    const { prompt, systemInstruction, mode } = req.body ?? {};
    if (typeof prompt !== "string" || prompt.trim().length < 5) {
      res.status(400).json({
        code: "INVALID_PROMPT",
        error: "Please provide a prompt with at least 5 characters.",
      });
      return;
    }

    const safePrompt = prompt.trim().slice(0, 6000);
    const defaultSystem =
      mode === "agency_manager"
        ? "You are AdNexivo AI Agency Manager. Analyze the provided agency metrics objectively, highlight the most urgent bottlenecks, and suggest concrete next actions that require human approval before execution. Write clearly with concise bullet points and no hype."
        : "You are AdNexivo AI Sales Assistant for a digital marketing agency. Write clear, personalized, persuasive, plain-English drafts ready for human review and approval before sending. Never claim messages were sent or invent unverified guarantees.";

    try {
      const interaction = await ai.interactions.create({
        model: "gemini-helium",
        input: safePrompt,
        system_instruction:
          typeof systemInstruction === "string" && systemInstruction.trim()
            ? systemInstruction.trim().slice(0, 2000)
            : defaultSystem,
        store: false,
      });

      const output = interaction.output_text?.trim();
      if (!output) {
        res.status(502).json({
          code: "EMPTY_RESPONSE",
          error: "Gemini returned an empty response. Please try refining your prompt.",
        });
        return;
      }

      res.json({
        text: output,
        model: "gemini-helium",
        source: "live_gemini",
      });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unknown upstream error";
      const status =
        message.includes("403") || message.includes("PERMISSION_DENIED")
          ? 403
          : message.includes("429") || message.includes("RESOURCE_EXHAUSTED")
          ? 429
          : 502;
      res.status(status).json({
        code: "GEMINI_UPSTREAM_ERROR",
        error:
          status === 403
            ? "Gemini API rejected the key. Please verify GEMINI_API_KEY in Settings > Secrets."
            : status === 429
            ? "Gemini API quota exceeded. Check your billing or try again shortly."
            : `Unable to reach Gemini API: ${message}`,
      });
    }
  });

  // Server-validated, spam-protected, rate-limited public website enquiry proxy
  app.post("/api/public/enquiry", async (req: Request, res: Response) => {
    const clientIp = getClientIp(req);
    const ipLimit = enquiryIpLimiter.check(`enquiry:${clientIp}`);
    if (!ipLimit.allowed) {
      res.setHeader("Retry-After", String(ipLimit.retryAfterSeconds));
      res.status(429).json({
        ok: false,
        code: "RATE_LIMITED",
        error: `Too many enquiries submitted recently. Please wait ${ipLimit.retryAfterSeconds}s and try again.`,
      });
      return;
    }

    const validation = validatePublicEnquiryPayload(req.body ?? {});
    if (validation.isSpam && validation.valid) {
      // Silent success for honeypot / ultra-fast bot submissions without forwarding
      res.status(202).json({ ok: true, accepted: true });
      return;
    }
    if (!validation.valid || !validation.payload) {
      res.status(400).json({
        ok: false,
        code: validation.isSpam ? "SPAM_REJECTED" : "INVALID_ENQUIRY",
        error: validation.error ?? "Please review your enquiry details and try again.",
      });
      return;
    }

    const webhookCheck = getServerLeadWebhookUrl();
    if (!webhookCheck.valid) {
      res.status(503).json({
        ok: false,
        configured: false,
        code: "WEBHOOK_NOT_CONFIGURED",
        error: webhookCheck.error,
      });
      return;
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 15_000);
    try {
      const response = await fetch(webhookCheck.url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
        },
        body: JSON.stringify(validation.payload),
        signal: controller.signal,
      });

      if (!response.ok) {
        let detail = "";
        try {
          detail = (await response.text()).trim().slice(0, 200);
        } catch {
          detail = "";
        }
        res.status(502).json({
          ok: false,
          configured: true,
          status: response.status,
          code: "WEBHOOK_HTTP_ERROR",
          error: detail
            ? `Webhook returned HTTP ${response.status}: ${detail}`
            : `Webhook returned HTTP ${response.status}. Check that your n8n workflow is active and accepts POST requests.`,
        });
        return;
      }

      res.status(200).json({
        ok: true,
        configured: true,
        status: response.status,
        payload: validation.payload,
      });
    } catch (err: unknown) {
      if (err instanceof Error && err.name === "AbortError") {
        res.status(504).json({
          ok: false,
          configured: true,
          code: "WEBHOOK_TIMEOUT",
          error: "Webhook request timed out. Please check your n8n endpoint and try again.",
        });
        return;
      }
      const message = err instanceof Error ? err.message : "Network error";
      res.status(502).json({
        ok: false,
        configured: true,
        code: "WEBHOOK_UNREACHABLE",
        error: `Could not reach n8n webhook (${message}). Verify the webhook URL is reachable from the server.`,
      });
    } finally {
      globalThis.clearTimeout(timer);
    }
  });

  // ---------------------------------------------------------------------------
  // Server-Side Telegram Bot API Routes (Admin JWT + secret token env only)
  // ---------------------------------------------------------------------------

  app.post("/api/telegram/test", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`tg-test:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const result = await callTelegramBotApi<{ username?: string; first_name?: string; id?: number }>("getMe");
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        connected: false,
        code: result.status === 503 ? "TELEGRAM_NOT_CONFIGURED" : "TELEGRAM_API_ERROR",
        error: result.error,
        webhookSecretConfigured: Boolean(getTelegramWebhookSecret()),
        defaultChatConfigured: Boolean(getTelegramDefaultChatId()),
        inboundLeadPersistence: Boolean(getSupabaseServiceClient()),
      });
      return;
    }

    res.json({
      ok: true,
      connected: true,
      botUsername: result.result.username ? `@${result.result.username}` : "",
      firstName: result.result.first_name ?? "",
      webhookSecretConfigured: Boolean(getTelegramWebhookSecret()),
      defaultChatConfigured: Boolean(getTelegramDefaultChatId()),
      inboundLeadPersistence: Boolean(getSupabaseServiceClient()),
    });
  });

  app.post("/api/telegram/webhook-info", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`tg-wh-info:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const result = await callTelegramBotApi<{
      url?: string;
      has_custom_certificate?: boolean;
      pending_update_count?: number;
      last_error_date?: number;
      last_error_message?: string;
    }>("getWebhookInfo");

    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.status === 503 ? "TELEGRAM_NOT_CONFIGURED" : "TELEGRAM_API_ERROR",
        error: result.error,
      });
      return;
    }

    const token = getTelegramBotToken();
    const secret = getTelegramWebhookSecret();
    const registeredUrl = result.result.url ?? "";
    res.json({
      ok: true,
      url: registeredUrl,
      registeredUrlIsPreviewHost: isAiStudioPreviewHostname(registeredUrl),
      hasCustomCertificate: Boolean(result.result.has_custom_certificate),
      pendingUpdateCount: result.result.pending_update_count ?? 0,
      lastErrorDate: result.result.last_error_date
        ? new Date(result.result.last_error_date * 1000).toISOString()
        : null,
      lastErrorMessage: result.result.last_error_message
        ? redactTelegramSecrets(result.result.last_error_message, [token, secret])
        : null,
      secretConfigured: Boolean(secret),
      secretFormatValid: secret ? isValidTelegramWebhookSecretFormat(secret) : false,
      suggestedWebhookUrl:
        getDefaultWebhookUrlFromEnv() && !isAiStudioPreviewHostname(getDefaultWebhookUrlFromEnv()!)
          ? getDefaultWebhookUrlFromEnv()
          : null,
    });
  });

  app.post("/api/telegram/webhook-setup", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`tg-wh-setup:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const webhookSecret = getTelegramWebhookSecret();
    if (!webhookSecret) {
      res.status(503).json({
        ok: false,
        code: "WEBHOOK_SECRET_NOT_CONFIGURED",
        error: "TELEGRAM_WEBHOOK_SECRET must be set on the server before registering the webhook.",
      });
      return;
    }
    if (!isValidTelegramWebhookSecretFormat(webhookSecret)) {
      res.status(400).json({
        ok: false,
        code: "INVALID_WEBHOOK_SECRET_FORMAT",
        error:
          "TELEGRAM_WEBHOOK_SECRET must be 1–256 characters using only letters, numbers, underscores (_), and hyphens (-).",
      });
      return;
    }

    const requestedUrl =
      typeof req.body?.webhookUrl === "string" && req.body.webhookUrl.trim()
        ? req.body.webhookUrl.trim()
        : getDefaultWebhookUrlFromEnv() ?? "";

    if (!requestedUrl || !isValidWebhookHttpsUrl(requestedUrl)) {
      res.status(400).json({
        ok: false,
        code: "INVALID_WEBHOOK_URL",
        error: "Webhook URL must be a public HTTPS URL (localhost and private IP addresses are not allowed).",
      });
      return;
    }

    if (isAiStudioPreviewHostname(requestedUrl)) {
      res.status(400).json({
        ok: false,
        code: "PREVIEW_URL_NOT_REACHABLE",
        error:
          "Google AI Studio dev/preview URLs redirect incoming webhook requests to a cookie check (HTTP 302), which Telegram cannot follow. Publish the app or use a public HTTPS webhook endpoint without login/cookie redirects.",
      });
      return;
    }

    // Verify endpoint does not redirect unauthenticated webhook traffic (3xx)
    const probeController = new AbortController();
    const probeTimer = globalThis.setTimeout(() => probeController.abort(), 6_000);
    try {
      const probeRes = await fetch(requestedUrl, {
        method: "POST",
        redirect: "manual",
        headers: { "Content-Type": "application/json" },
        body: "{}",
        signal: probeController.signal,
      });
      if (probeRes.status >= 300 && probeRes.status < 400) {
        res.status(400).json({
          ok: false,
          code: "WEBHOOK_URL_REDIRECTS",
          error: `Webhook URL returned HTTP ${probeRes.status} redirect instead of reaching the endpoint directly. Telegram does not follow redirects.`,
        });
        return;
      }
    } catch {
      // Allow registration if outbound probe from this container cannot reach external host
    } finally {
      globalThis.clearTimeout(probeTimer);
    }

    const result = await callTelegramBotApi<boolean>("setWebhook", {
      url: requestedUrl,
      secret_token: webhookSecret,
      allowed_updates: ["message"],
      drop_pending_updates: false,
    });

    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.status === 503 ? "TELEGRAM_NOT_CONFIGURED" : "TELEGRAM_API_ERROR",
        error: result.error,
      });
      return;
    }

    res.json({
      ok: true,
      configured: true,
      url: requestedUrl,
      secretProtected: true,
    });
  });

  app.post("/api/telegram/webhook-delete", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`tg-wh-del:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const result = await callTelegramBotApi<boolean>("deleteWebhook", {
      drop_pending_updates: false,
    });
    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.status === 503 ? "TELEGRAM_NOT_CONFIGURED" : "TELEGRAM_API_ERROR",
        error: result.error,
      });
      return;
    }

    res.json({ ok: true, removed: true });
  });

  app.post("/api/telegram/send", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`tg-send:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const { chatId, text, humanApproved } = req.body ?? {};
    if (humanApproved !== true) {
      res.status(400).json({
        ok: false,
        code: "APPROVAL_REQUIRED",
        error: "Explicit human approval is required before dispatching any Telegram message.",
      });
      return;
    }
    if (typeof chatId !== "string" || !isValidTelegramChatId(chatId)) {
      res.status(400).json({
        ok: false,
        error: "Provide a valid numeric Telegram chat ID (e.g. -1001234567890) or @channel handle.",
      });
      return;
    }
    if (typeof text !== "string" || text.trim().length < 1 || text.trim().length > 4000) {
      res.status(400).json({ ok: false, error: "Message text must be between 1 and 4000 characters." });
      return;
    }

    const result = await callTelegramBotApi<{ message_id?: number }>("sendMessage", {
      chat_id: chatId.trim(),
      text: text.trim(),
      disable_web_page_preview: true,
    });

    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.status === 503 ? "TELEGRAM_NOT_CONFIGURED" : "TELEGRAM_API_ERROR",
        error: result.error,
      });
      return;
    }

    res.json({
      ok: true,
      messageId: result.result.message_id ?? null,
      sentAt: new Date().toISOString(),
    });
  });

  app.post("/api/telegram/notify", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`tg-notify:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const { eventKey, chatId, title, summary, amount } = req.body ?? {};
    if (typeof eventKey !== "string" || !ALLOWED_NOTIFICATION_EVENTS.has(eventKey as NotificationRule["eventKey"])) {
      res.status(400).json({ ok: false, error: "Invalid notification event type." });
      return;
    }

    const resolvedChatId =
      typeof chatId === "string" && chatId.trim() ? chatId.trim() : getTelegramDefaultChatId() ?? "";
    if (!resolvedChatId || !isValidTelegramChatId(resolvedChatId)) {
      res.status(400).json({
        ok: false,
        code: "INVALID_CHAT_ID",
        error: "Provide a valid target chat ID or configure TELEGRAM_DEFAULT_CHAT_ID on the server.",
      });
      return;
    }

    const messageText = formatTelegramEventMessage(eventKey as NotificationRule["eventKey"], {
      title: typeof title === "string" ? title : "",
      summary: typeof summary === "string" ? summary : "",
      amount: typeof amount === "string" ? amount : "",
      actor: auth.email || "Admin",
    });

    const result = await callTelegramBotApi<{ message_id?: number }>("sendMessage", {
      chat_id: resolvedChatId,
      text: messageText,
      disable_web_page_preview: true,
    });

    if (!result.ok) {
      res.status(result.status).json({
        ok: false,
        code: result.status === 503 ? "TELEGRAM_NOT_CONFIGURED" : "TELEGRAM_API_ERROR",
        error: result.error,
      });
      return;
    }

    res.json({
      ok: true,
      eventKey,
      messageId: result.result.message_id ?? null,
      sentAt: new Date().toISOString(),
    });
  });

  // Inbound Telegram webhook verified with timing-safe X-Telegram-Bot-Api-Secret-Token
  app.post("/api/telegram/webhook", async (req: Request, res: Response) => {
    const expectedSecret = getTelegramWebhookSecret();
    if (!expectedSecret) {
      res.status(503).json({
        ok: false,
        code: "WEBHOOK_SECRET_NOT_CONFIGURED",
        error: "TELEGRAM_WEBHOOK_SECRET is not configured on the server.",
      });
      return;
    }

    const providedHeader = req.headers["x-telegram-bot-api-secret-token"];
    const provided = typeof providedHeader === "string" ? providedHeader.trim() : "";
    if (!timingSafeSecretEqual(provided, expectedSecret)) {
      res.status(401).json({
        ok: false,
        code: "INVALID_SECRET",
        error: "Unauthorized Telegram webhook signature.",
      });
      return;
    }

    const clientIp = getClientIp(req);
    const ipLimit = telegramWebhookIpLimiter.check(`tg-wh-ip:${clientIp}`);
    if (!ipLimit.allowed) {
      res.setHeader("Retry-After", String(ipLimit.retryAfterSeconds));
      res.status(429).json({ ok: false, code: "RATE_LIMITED", error: "Too many webhook requests." });
      return;
    }

    const update = (req.body ?? {}) as TelegramWebhookUpdate;
    const rawChatId = update.message?.chat?.id;
    if (rawChatId !== undefined && rawChatId !== null) {
      const chatLimit = telegramWebhookChatLimiter.check(`tg-wh-chat:${String(rawChatId)}`);
      if (!chatLimit.allowed) {
        res.json({ ok: true, ignored: true, reason: "chat_rate_limited" });
        return;
      }
    }

    const serviceClient = getSupabaseServiceClient();
    let welcomeMessage: string | undefined;
    let leadSteps: TelegramLeadStep[] | undefined;
    let configuredDefaultChatId: string | null = getTelegramDefaultChatId();

    if (serviceClient) {
      try {
        const { data: cfg, error: cfgErr } = await serviceClient
          .from("telegram_config")
          .select("welcome_message, lead_steps, default_chat_id")
          .eq("id", "default")
          .maybeSingle();
        if (cfgErr) {
          console.error("Telegram webhook config lookup failed:", redactTelegramSecrets(cfgErr.message));
        } else if (cfg) {
          if (typeof cfg.welcome_message === "string" && cfg.welcome_message.trim()) {
            welcomeMessage = cfg.welcome_message.trim();
          }
          if (Array.isArray(cfg.lead_steps)) {
            leadSteps = cfg.lead_steps as TelegramLeadStep[];
          }
          if (
            !configuredDefaultChatId &&
            typeof cfg.default_chat_id === "string" &&
            isValidTelegramChatId(cfg.default_chat_id)
          ) {
            configuredDefaultChatId = cfg.default_chat_id.trim();
          }
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Database lookup error";
        console.error("Telegram webhook config lookup threw:", redactTelegramSecrets(msg));
      }
    }

    const processed = processTelegramLeadUpdate(update, telegramLeadSessions, {
      welcomeMessage,
      leadSteps,
    });

    if (processed.ignored) {
      res.json({
        ok: true,
        ignored: true,
        updateId: typeof update.update_id === "number" ? update.update_id : null,
      });
      return;
    }

    let persistedLeadId: string | null = null;
    let persistenceError: string | null = null;

    if (processed.completedLead) {
      if (serviceClient) {
        try {
          const lead = processed.completedLead;
          const { data: insertedLead, error: leadErr } = await serviceClient
            .from("leads")
            .insert({
              company: lead.company,
              contact_name: lead.contactName,
              email: lead.email,
              phone: lead.phone,
              industry: lead.industry,
              source: "Telegram Bot",
              stage: "New",
              estimated_value: lead.estimatedValue,
              notes: lead.notes,
            })
            .select("id")
            .single();

          if (leadErr) {
            persistenceError = "Unable to save lead to database.";
            console.error("Telegram webhook lead insert failed:", redactTelegramSecrets(leadErr.message));
          } else {
            persistedLeadId = insertedLead?.id ?? null;
            await serviceClient.from("activity_logs").insert({
              type: "lead",
              summary: `Captured lead from Telegram Bot: ${lead.contactName} (${lead.company})`,
              actor: "Telegram Bot",
              client_id: null,
            });
          }

          // Send internal team alert if enabled & token/chat ID are configured
          if (getTelegramBotToken() && configuredDefaultChatId) {
            const { data: rule } = await serviceClient
              .from("notification_rules")
              .select("enabled, target_chat_id")
              .eq("event_key", "new_lead")
              .maybeSingle();

            const ruleEnabled = rule ? Boolean(rule.enabled) : true;
            const notifyChatId =
              rule && typeof rule.target_chat_id === "string" && isValidTelegramChatId(rule.target_chat_id)
                ? rule.target_chat_id.trim()
                : configuredDefaultChatId;

            if (ruleEnabled && notifyChatId) {
              const alertText = formatTelegramEventMessage("new_lead", {
                title: `${lead.contactName} — ${lead.company}`,
                summary: [lead.email, lead.notes].filter(Boolean).join("\n"),
                amount: lead.estimatedValue > 0 ? `$${lead.estimatedValue.toLocaleString()}` : undefined,
                actor: "Telegram Bot Webhook",
              });
              const alertRes = await callTelegramBotApi("sendMessage", {
                chat_id: notifyChatId,
                text: alertText,
                disable_web_page_preview: true,
              });
              if (!alertRes.ok) {
                console.error("Telegram new_lead alert failed:", redactTelegramSecrets(alertRes.error));
              }
            }
          }
        } catch (err: unknown) {
          persistenceError = "Database error while saving lead.";
          const msg = err instanceof Error ? err.message : "Database error";
          console.error("Telegram webhook lead persistence threw:", redactTelegramSecrets(msg));
        }
      } else {
        persistenceError = "SUPABASE_SERVICE_ROLE_KEY is not configured on the server; lead was not persisted.";
      }
    }

    let replySent = false;
    let replyError: string | null = null;
    if (processed.replyText && processed.chatId && getTelegramBotToken()) {
      const replyResult = await callTelegramBotApi("sendMessage", {
        chat_id: processed.chatId,
        text: processed.replyText,
        disable_web_page_preview: true,
      });
      replySent = replyResult.ok;
      if (!replyResult.ok) {
        replyError = replyResult.error;
        console.error("Telegram webhook reply sendMessage failed:", redactTelegramSecrets(replyResult.error));
      }
    }

    res.json({
      ok: true,
      updateId: typeof update.update_id === "number" ? update.update_id : null,
      command: processed.command,
      replySent,
      replyError,
      leadCaptured: Boolean(processed.completedLead),
      persistedLeadId,
      persistenceError,
    });
  });

  // ---------------------------------------------------------------------------
  // Server-Side n8n Automation Execution Routes (Admin JWT + secret signing)
  // ---------------------------------------------------------------------------

  app.post("/api/n8n/execute", async (req: Request, res: Response) => {
    const auth = await verifyAdminFromBearerToken(req);
    if (!auth.ok) {
      res.status(auth.status).json({ ok: false, code: auth.code, error: auth.error });
      return;
    }
    const limit = opsUserLimiter.check(`n8n-exec:${auth.userId}`);
    if (!limit.allowed) {
      res.setHeader("Retry-After", String(limit.retryAfterSeconds));
      res.status(429).json({ ok: false, error: `Rate limit reached. Retry in ${limit.retryAfterSeconds}s.` });
      return;
    }

    const { webhookPath, payload, dryRun, requiresApproval, humanApproved } = req.body ?? {};
    if (typeof webhookPath !== "string" || !isSafeWebhookPath(webhookPath)) {
      res.status(400).json({
        ok: false,
        code: "INVALID_WEBHOOK_PATH",
        error: "Webhook path must be a relative path starting with '/' (no host, protocol, or '..').",
      });
      return;
    }

    if (dryRun === true) {
      res.json({
        ok: true,
        mode: "dry_run",
        httpStatus: null,
        detail: `Dry-run simulation validated payload for ${webhookPath.trim()}. No external HTTP call was sent.`,
        responseExcerpt: "",
        executedAt: new Date().toISOString(),
      });
      return;
    }

    if (requiresApproval === true && humanApproved !== true) {
      res.status(400).json({
        ok: false,
        code: "APPROVAL_REQUIRED",
        error: "Human approval is required before executing this workflow live.",
      });
      return;
    }

    const n8nConfig = getN8nServerConfig();
    if (!n8nConfig) {
      res.status(503).json({
        ok: false,
        code: "N8N_NOT_CONFIGURED",
        error: "N8N_WEBHOOK_BASE_URL is not configured on the server. Add it to your server environment and restart.",
      });
      return;
    }

    const targetUrl = `${n8nConfig.baseUrl}${webhookPath.trim()}`;
    const bodyString = JSON.stringify(payload && typeof payload === "object" ? payload : {});
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      Accept: "application/json, text/plain, */*",
    };
    if (n8nConfig.secret) {
      headers["X-AdNexivo-Webhook-Secret"] = n8nConfig.secret;
      headers["X-AdNexivo-Signature"] = crypto
        .createHmac("sha256", n8nConfig.secret)
        .update(bodyString)
        .digest("hex");
    }

    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 15_000);
    const startedAt = Date.now();
    try {
      const response = await fetch(targetUrl, {
        method: "POST",
        headers,
        body: bodyString,
        signal: controller.signal,
      });
      const elapsedMs = Date.now() - startedAt;
      const excerpt = (await response.text().catch(() => "")).trim().slice(0, 400);
      if (!response.ok) {
        res.status(502).json({
          ok: false,
          mode: "live",
          httpStatus: response.status,
          detail: `n8n returned HTTP ${response.status} in ${elapsedMs}ms.`,
          responseExcerpt: excerpt,
          executedAt: new Date().toISOString(),
        });
        return;
      }
      res.json({
        ok: true,
        mode: "live",
        httpStatus: response.status,
        detail: `Live webhook returned HTTP ${response.status} in ${elapsedMs}ms.`,
        responseExcerpt: excerpt,
        executedAt: new Date().toISOString(),
      });
    } catch (err: unknown) {
      const isTimeout = err instanceof Error && err.name === "AbortError";
      res.status(isTimeout ? 504 : 502).json({
        ok: false,
        mode: "live",
        httpStatus: null,
        detail: isTimeout
          ? "n8n webhook request timed out after 15s."
          : `Could not reach n8n webhook: ${err instanceof Error ? err.message : "Network error"}.`,
        responseExcerpt: "",
        executedAt: new Date().toISOString(),
      });
    } finally {
      globalThis.clearTimeout(timer);
    }
  });

  // Verify inbound n8n callback secret using timing-safe comparison
  app.post("/api/n8n/verify-callback", (req: Request, res: Response) => {
    const expected = (process.env.N8N_WEBHOOK_SECRET || "").trim();
    if (!expected) {
      res.status(503).json({ ok: false, error: "N8N_WEBHOOK_SECRET is not configured on the server." });
      return;
    }
    const providedHeader = req.headers["x-adnexivo-webhook-secret"];
    const provided = typeof providedHeader === "string" ? providedHeader.trim() : "";
    if (!timingSafeSecretEqual(provided, expected)) {
      res.status(401).json({ ok: false, error: "Invalid webhook secret." });
      return;
    }
    res.json({ ok: true, verified: true, receivedAt: new Date().toISOString() });
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname);
    const clientDist = distPath.endsWith("dist") ? distPath : path.resolve(__dirname, "dist");
    app.use(express.static(clientDist));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(clientDist, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`AdNexivo OS server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
