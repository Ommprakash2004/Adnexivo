export interface LeadWebhookInput {
  company: string;
  contact_name: string;
  email: string;
  phone: string;
  industry: string;
}

export interface LeadWebhookPayload {
  company: string;
  contact_name: string;
  email: string;
  phone: string;
  industry: string;
  source: "Website Form";
}

export interface LeadWebhookResult {
  ok: boolean;
  configured: boolean;
  status?: number;
  payload?: LeadWebhookPayload;
  error?: string;
}

const rawWebhookUrl = (
  (import.meta.env?.VITE_N8N_LEAD_WEBHOOK_URL as string | undefined) ?? ""
).trim();

export function validateLeadWebhookUrl(rawUrl: string): {
  valid: boolean;
  url: string;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return {
      valid: false,
      url: "",
      error:
        "n8n lead webhook is not configured. Add VITE_N8N_LEAD_WEBHOOK_URL to your .env file and restart the dev server.",
    };
  }
  if (trimmed.includes("MY_N8N") || trimmed.includes("YOUR_")) {
    return {
      valid: false,
      url: "",
      error:
        "VITE_N8N_LEAD_WEBHOOK_URL still contains a placeholder value. Replace it with your real n8n webhook URL.",
    };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        valid: false,
        url: "",
        error: "VITE_N8N_LEAD_WEBHOOK_URL must start with https:// or http://.",
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return {
      valid: false,
      url: "",
      error: "VITE_N8N_LEAD_WEBHOOK_URL is not a valid URL.",
    };
  }
}

export const n8nLeadWebhookCheck = validateLeadWebhookUrl(rawWebhookUrl);
export const isN8nLeadWebhookConfigured = n8nLeadWebhookCheck.valid;

export function buildLeadWebhookPayload(input: LeadWebhookInput): LeadWebhookPayload {
  return {
    company: input.company.trim(),
    contact_name: input.contact_name.trim(),
    email: input.email.trim(),
    phone: input.phone.trim(),
    industry: input.industry.trim(),
    source: "Website Form",
  };
}

export async function submitLeadToN8nWebhook(
  input: LeadWebhookInput,
  options?: {
    webhookUrl?: string;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<LeadWebhookResult> {
  const urlCheck = validateLeadWebhookUrl(options?.webhookUrl ?? rawWebhookUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      configured: false,
      error: urlCheck.error,
    };
  }

  const payload = buildLeadWebhookPayload(input);
  const fetchFn = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 15000;
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchFn(urlCheck.url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json, text/plain, */*",
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    if (!response.ok) {
      let detail = "";
      try {
        detail = (await response.text()).trim().slice(0, 200);
      } catch {
        detail = "";
      }
      return {
        ok: false,
        configured: true,
        status: response.status,
        error: detail
          ? `Webhook returned HTTP ${response.status}: ${detail}`
          : `Webhook returned HTTP ${response.status}. Check that your n8n workflow is active and accepts POST requests.`,
      };
    }

    return {
      ok: true,
      configured: true,
      status: response.status,
      payload,
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        configured: true,
        error: "Webhook request timed out. Please check your n8n endpoint and try again.",
      };
    }
    const message = err instanceof Error ? err.message : "Network error";
    return {
      ok: false,
      configured: true,
      error: `Could not reach n8n webhook (${message}). Verify the webhook URL and CORS settings on your n8n workflow.`,
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export interface ServerEnquiryInput extends LeadWebhookInput {
  notes?: string;
  budget?: string;
  website_url?: string;
  form_started_at?: number;
}

export async function submitEnquiryViaServer(
  input: ServerEnquiryInput,
  fetchImpl: typeof fetch = fetch
): Promise<LeadWebhookResult & { acceptedSilently?: boolean }> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), 18000);
  try {
    const response = await fetchImpl("/api/public/enquiry", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        company: input.company,
        contact_name: input.contact_name,
        email: input.email,
        phone: input.phone,
        industry: input.industry,
        notes: input.notes ?? "",
        budget: input.budget ?? "",
        website_url: input.website_url ?? "",
        form_started_at: input.form_started_at,
      }),
      signal: controller.signal,
    });

    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      accepted?: boolean;
      configured?: boolean;
      status?: number;
      payload?: LeadWebhookPayload;
      error?: string;
    };

    if (!response.ok || !data.ok) {
      return {
        ok: false,
        configured: data.configured ?? response.status !== 503,
        status: data.status ?? response.status,
        error:
          data.error ??
          `Unable to submit enquiry (HTTP ${response.status}). Please try again.`,
      };
    }

    return {
      ok: true,
      configured: true,
      status: data.status ?? response.status,
      payload: data.payload,
      acceptedSilently: Boolean(data.accepted),
    };
  } catch (err: unknown) {
    if (err instanceof Error && err.name === "AbortError") {
      return {
        ok: false,
        configured: true,
        error: "Enquiry request timed out. Please try again.",
      };
    }
    return {
      ok: false,
      configured: true,
      error: "Network error while submitting enquiry. Please check your connection and try again.",
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}
