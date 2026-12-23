import type { NotificationRule, TelegramLeadStep } from "../../types/domain";

export interface TelegramUpdateMessage {
  message_id?: number;
  text?: string;
  chat?: { id?: number | string; type?: string };
  from?: { id?: number; is_bot?: boolean; username?: string; first_name?: string };
}

export interface TelegramWebhookUpdate {
  update_id?: number;
  message?: TelegramUpdateMessage;
}

export interface CapturedTelegramLead {
  company: string;
  contactName: string;
  email: string;
  phone: string;
  industry: string;
  source: "Telegram Bot";
  stage: "New";
  estimatedValue: number;
  notes: string;
  telegramChatId: string;
  telegramUsername: string;
}

export interface LeadSession {
  stepIndex: number;
  answers: Record<string, string>;
  updatedAt: number;
}

export interface ProcessTelegramResult {
  ignored: boolean;
  chatId: string | null;
  command: string | null;
  replyText: string | null;
  completedLead: CapturedTelegramLead | null;
}

const DEFAULT_LEAD_STEPS: TelegramLeadStep[] = [
  { id: "name", field: "name", prompt: "What is your full name?", enabled: true },
  { id: "company", field: "company", prompt: "What is your company or brand name?", enabled: true },
  { id: "email", field: "email", prompt: "What is the best email address to reach you?", enabled: true },
  { id: "budget", field: "budget", prompt: "What monthly marketing budget are you planning (optional)?", enabled: true },
  { id: "goal", field: "goal", prompt: "What is your main growth goal over the next 90 days?", enabled: true },
];

const DEFAULT_WELCOME =
  "Welcome to AdNexivo OS. Send /lead to share your project details, /help for commands, or /cancel to reset.";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Accepts numeric Telegram user/group/channel IDs (e.g. "123456789" or "-1001234567890")
 * or public @channel handles (5-32 alphanumeric/underscore chars).
 */
export function isValidTelegramChatId(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return false;
  if (/^-?\d{5,20}$/.test(trimmed)) return true;
  if (/^@[A-Za-z][A-Za-z0-9_]{4,31}$/.test(trimmed)) return true;
  return false;
}

function isPrivateOrLocalHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower.endsWith(".localhost") ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal") ||
    lower === "0.0.0.0" ||
    lower === "::1" ||
    lower === "::"
  ) {
    return true;
  }

  // IPv4 literal check
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true; // link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true; // multicast / reserved
  }

  // IPv6 unique local / link-local / IPv4-mapped loopback
  if (lower.includes(":")) {
    if (
      lower.startsWith("fc") ||
      lower.startsWith("fd") ||
      lower.startsWith("fe80:") ||
      lower.includes("::ffff:127.") ||
      lower.includes("::ffff:10.") ||
      lower.includes("::ffff:169.254.") ||
      lower.includes("::ffff:192.168.")
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Validates that a Telegram webhook registration URL uses HTTPS and points to a public host.
 */
export function isValidWebhookHttpsUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 512) return false;
  if (/(^|\/)\.\.(\/|$)/.test(trimmed) || /%2e%2e/i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (!parsed.hostname || isPrivateOrLocalHostname(parsed.hostname)) return false;
    if (parsed.pathname.includes("..")) return false;
    return true;
  } catch {
    return false;
  }
}

/**
 * Telegram Bot API requires setWebhook secret_token to be 1-256 characters
 * containing only A-Z, a-z, 0-9, '_', and '-'.
 */
export function isValidTelegramWebhookSecretFormat(secret: string): boolean {
  return /^[A-Za-z0-9_-]{1,256}$/.test(secret.trim());
}

/**
 * Detects Google AI Studio dev/preview URLs that return HTTP 302 to
 * /__cookie_check.html and therefore cannot receive Telegram webhook POSTs.
 */
export function isAiStudioPreviewHostname(urlOrHostname: string): boolean {
  const raw = urlOrHostname.trim();
  if (!raw) return false;
  let hostname = raw;
  try {
    if (raw.includes("://")) hostname = new URL(raw).hostname;
  } catch {
    return false;
  }
  return /^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(hostname);
}

/**
 * Strips non-printable control characters and clamps text length.
 */
export function sanitizeTelegramInput(value: string, maxLength = 500): string {
  const cleaned = Array.from(value)
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code === 10 || (code >= 32 && code !== 127);
    })
    .join("")
    .trim();
  return cleaned.slice(0, maxLength);
}

/**
 * Removes Telegram bot tokens or configured secrets from error/log messages.
 */
export function redactTelegramSecrets(
  input: string,
  extraSecrets: Array<string | null | undefined> = []
): string {
  let out = input.replace(/\/bot[^/\s]+/gi, "/bot[REDACTED]");
  out = out.replace(/\b\d{6,12}:[A-Za-z0-9_-]{25,}\b/g, "[REDACTED_TOKEN]");
  for (const secret of extraSecrets) {
    const trimmed = secret?.trim();
    if (trimmed && trimmed.length >= 6) {
      out = out.split(trimmed).join("[REDACTED]");
    }
  }
  return out;
}

export class TelegramLeadSessionStore {
  private readonly sessions = new Map<string, LeadSession>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;

  constructor(ttlMs = 30 * 60_000, maxEntries = 500) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
  }

  private prune(now: number): void {
    for (const [key, session] of this.sessions.entries()) {
      if (now - session.updatedAt > this.ttlMs) {
        this.sessions.delete(key);
      }
    }
    while (this.sessions.size >= this.maxEntries) {
      const oldestKey = this.sessions.keys().next().value;
      if (oldestKey === undefined) break;
      this.sessions.delete(oldestKey);
    }
  }

  get(chatId: string, now = Date.now()): LeadSession | null {
    const existing = this.sessions.get(chatId);
    if (!existing) return null;
    if (now - existing.updatedAt > this.ttlMs) {
      this.sessions.delete(chatId);
      return null;
    }
    return existing;
  }

  set(chatId: string, session: LeadSession, now = Date.now()): void {
    if (!this.sessions.has(chatId)) {
      this.prune(now);
    }
    this.sessions.delete(chatId);
    this.sessions.set(chatId, { ...session, updatedAt: now });
  }

  delete(chatId: string): void {
    this.sessions.delete(chatId);
  }

  get size(): number {
    return this.sessions.size;
  }
}

export function extractEstimatedBudget(rawBudget: string | undefined): number {
  if (!rawBudget) return 0;
  const normalized = rawBudget.replace(/,/g, "");
  const match = normalized.match(/(\d+(?:\.\d+)?)\s*(k)?/i);
  if (!match) return 0;
  const base = Number(match[1]);
  if (!Number.isFinite(base) || base < 0) return 0;
  const multiplier = match[2] ? 1000 : 1;
  return Math.min(Math.round(base * multiplier), 10_000_000);
}

export function processTelegramLeadUpdate(
  update: TelegramWebhookUpdate,
  store: TelegramLeadSessionStore,
  options?: {
    welcomeMessage?: string;
    leadSteps?: TelegramLeadStep[];
    now?: number;
  }
): ProcessTelegramResult {
  const msg = update?.message;
  if (!msg || msg.from?.is_bot === true) {
    return { ignored: true, chatId: null, command: null, replyText: null, completedLead: null };
  }

  const rawChatId = msg.chat?.id;
  const chatId = rawChatId !== undefined && rawChatId !== null ? String(rawChatId).trim() : "";
  if (!chatId || !isValidTelegramChatId(chatId)) {
    return { ignored: true, chatId: null, command: null, replyText: null, completedLead: null };
  }

  const rawText = typeof msg.text === "string" ? msg.text : "";
  const text = sanitizeTelegramInput(rawText, 600);
  if (!text) {
    return { ignored: true, chatId, command: null, replyText: null, completedLead: null };
  }

  const now = options?.now ?? Date.now();
  const configuredSteps = (options?.leadSteps ?? DEFAULT_LEAD_STEPS).filter((s) => s.enabled);
  const steps = configuredSteps.length > 0 ? configuredSteps : DEFAULT_LEAD_STEPS;
  const welcomeMessage = options?.welcomeMessage?.trim() || DEFAULT_WELCOME;

  const commandMatch = text.match(/^\/([a-zA-Z_]+)(?:@[A-Za-z0-9_]+)?(?:\s|$)/);
  const command = commandMatch ? commandMatch[1].toLowerCase() : null;

  if (command === "help") {
    return {
      ignored: false,
      chatId,
      command: "help",
      replyText:
        "Available commands:\n/start — Start a new enquiry\n/lead — Begin lead qualification\n/cancel — Cancel the current enquiry\n/help — Show this message",
      completedLead: null,
    };
  }

  if (command === "cancel") {
    store.delete(chatId);
    return {
      ignored: false,
      chatId,
      command: "cancel",
      replyText: "Current enquiry cleared. Send /lead anytime to start again.",
      completedLead: null,
    };
  }

  if (command === "start" || command === "lead") {
    store.set(chatId, { stepIndex: 0, answers: {}, updatedAt: now }, now);
    const firstPrompt = steps[0].prompt;
    const prefix = command === "start" ? `${welcomeMessage}\n\n` : "";
    return {
      ignored: false,
      chatId,
      command,
      replyText: `${prefix}${firstPrompt}`,
      completedLead: null,
    };
  }

  const session = store.get(chatId, now);
  if (!session) {
    return {
      ignored: false,
      chatId,
      command: null,
      replyText: `${welcomeMessage}\n\nSend /lead to submit your enquiry.`,
      completedLead: null,
    };
  }

  const currentStep = steps[session.stepIndex];
  if (!currentStep) {
    store.delete(chatId);
    return {
      ignored: false,
      chatId,
      command: null,
      replyText: "Send /lead to start a new enquiry.",
      completedLead: null,
    };
  }

  if (currentStep.field === "email" && !EMAIL_REGEX.test(text)) {
    return {
      ignored: false,
      chatId,
      command: null,
      replyText: "Please enter a valid email address (for example: name@company.com), or send /cancel to stop.",
      completedLead: null,
    };
  }

  const updatedAnswers = {
    ...session.answers,
    [currentStep.field]: sanitizeTelegramInput(text, 240),
  };
  const nextIndex = session.stepIndex + 1;

  if (nextIndex < steps.length) {
    store.set(chatId, { stepIndex: nextIndex, answers: updatedAnswers, updatedAt: now }, now);
    return {
      ignored: false,
      chatId,
      command: null,
      replyText: steps[nextIndex].prompt,
      completedLead: null,
    };
  }

  store.delete(chatId);

  const telegramUsername = sanitizeTelegramInput(msg.from?.username ?? "", 64);
  const contactName =
    updatedAnswers.name ||
    sanitizeTelegramInput(msg.from?.first_name ?? "", 80) ||
    "Telegram Lead";
  const company = updatedAnswers.company || "Telegram Enquiry";
  const email = updatedAnswers.email || "";
  const budgetNote = updatedAnswers.budget ? `Budget: ${updatedAnswers.budget}` : "";
  const goalNote = updatedAnswers.goal ? `Goal: ${updatedAnswers.goal}` : "";
  const notesParts = [
    budgetNote,
    goalNote,
    `Telegram Chat ID: ${chatId}`,
    telegramUsername ? `Telegram User: @${telegramUsername}` : "",
  ].filter(Boolean);

  return {
    ignored: false,
    chatId,
    command: null,
    replyText:
      "Thank you! Your enquiry has been received by the AdNexivo team. A strategist will follow up shortly.",
    completedLead: {
      company,
      contactName,
      email,
      phone: "",
      industry: "Telegram Enquiry",
      source: "Telegram Bot",
      stage: "New",
      estimatedValue: extractEstimatedBudget(updatedAnswers.budget),
      notes: notesParts.join(" | "),
      telegramChatId: chatId,
      telegramUsername,
    },
  };
}

export function formatTelegramEventMessage(
  eventKey: NotificationRule["eventKey"],
  details: {
    title?: string;
    summary?: string;
    amount?: string;
    actor?: string;
  }
): string {
  const headingMap: Record<NotificationRule["eventKey"], string> = {
    new_lead: "AdNexivo OS — New Lead",
    budget_alert: "AdNexivo OS — Budget / CPL Alert",
    invoice_paid: "AdNexivo OS — Invoice Paid",
    approval_needed: "AdNexivo OS — Approval Required",
    service_request: "AdNexivo OS — Client Service Request",
  };
  const lines = [headingMap[eventKey] || "AdNexivo OS Notification"];
  const title = sanitizeTelegramInput(details.title ?? "", 160);
  const summary = sanitizeTelegramInput(details.summary ?? "", 600);
  const amount = sanitizeTelegramInput(details.amount ?? "", 64);
  const actor = sanitizeTelegramInput(details.actor ?? "", 100);

  if (title) lines.push(title);
  if (summary) lines.push(summary);
  if (amount) lines.push(`Amount: ${amount}`);
  if (actor) lines.push(`Updated by: ${actor}`);
  return lines.join("\n").slice(0, 3900);
}
