export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Lightweight in-memory sliding-window rate limiter keyed by scope (IP or user ID).
 * Suitable for single-instance Node/Express processes; swap for Redis/Upstash in multi-instance production.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private lastCleanupAt = 0;

  constructor(maxRequests: number, windowMs: number) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  check(key: string, nowMs = Date.now()): RateLimitResult {
    this.cleanupIfNeeded(nowMs);
    const cutoff = nowMs - this.windowMs;
    const recent = (this.buckets.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxRequests) {
      const oldest = recent[0] ?? nowMs;
      const retryAfterMs = Math.max(1000, oldest + this.windowMs - nowMs);
      this.buckets.set(key, recent);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
      };
    }

    recent.push(nowMs);
    this.buckets.set(key, recent);
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - recent.length),
      retryAfterSeconds: 0,
    };
  }

  private cleanupIfNeeded(nowMs: number) {
    if (nowMs - this.lastCleanupAt < this.windowMs) return;
    this.lastCleanupAt = nowMs;
    const cutoff = nowMs - this.windowMs;
    for (const [k, timestamps] of this.buckets.entries()) {
      const kept = timestamps.filter((ts) => ts > cutoff);
      if (kept.length === 0) {
        this.buckets.delete(k);
      } else {
        this.buckets.set(k, kept);
      }
    }
  }
}

export interface PublicEnquiryServerInput {
  company?: unknown;
  contact_name?: unknown;
  email?: unknown;
  phone?: unknown;
  industry?: unknown;
  notes?: unknown;
  budget?: unknown;
  website_url?: unknown;
  form_started_at?: unknown;
}

export interface ValidatedPublicEnquiry {
  valid: boolean;
  isSpam: boolean;
  error?: string;
  payload?: {
    company: string;
    contact_name: string;
    email: string;
    phone: string;
    industry: string;
    source: "Website Form";
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const URL_COUNT_RE = /https?:\/\/|www\./gi;

function cleanSingleLine(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\r\n\t]+/g, " ").trim().slice(0, maxLen);
}

/**
 * Validates public website enquiry submissions on the server and catches common spam patterns:
 * - Honeypot field populated (`website_url`)
 * - Unrealistically fast submit (`< 1200ms` after form load)
 * - Excessive URLs in free-text fields (`> 2` links)
 * - Invalid/missing required fields or overly long payloads
 */
export function validatePublicEnquiryPayload(
  raw: PublicEnquiryServerInput,
  nowMs = Date.now()
): ValidatedPublicEnquiry {
  // Honeypot trap — silent spam flag
  if (typeof raw.website_url === "string" && raw.website_url.trim().length > 0) {
    return { valid: true, isSpam: true };
  }

  // Timing trap — bots submitting instantly
  if (typeof raw.form_started_at === "number" && Number.isFinite(raw.form_started_at)) {
    const elapsed = nowMs - raw.form_started_at;
    if (elapsed >= 0 && elapsed < 1200) {
      return { valid: true, isSpam: true };
    }
  }

  const company = cleanSingleLine(raw.company, 160);
  const contactName = cleanSingleLine(raw.contact_name, 120);
  const email = cleanSingleLine(raw.email, 254).toLowerCase();
  const phone = cleanSingleLine(raw.phone, 40);
  const industry = cleanSingleLine(raw.industry, 100);
  const notes = typeof raw.notes === "string" ? raw.notes.trim().slice(0, 2000) : "";

  if (company.length < 2) {
    return { valid: false, isSpam: false, error: "Please enter a valid company name (min 2 characters)." };
  }
  if (contactName.length < 2) {
    return { valid: false, isSpam: false, error: "Please enter your full name (min 2 characters)." };
  }
  if (!EMAIL_RE.test(email) || /[\r\n]/.test(String(raw.email ?? ""))) {
    return { valid: false, isSpam: false, error: "Please enter a valid work email address." };
  }
  if (industry.length < 2) {
    return { valid: false, isSpam: false, error: "Please enter your industry (min 2 characters)." };
  }
  if (phone && !/^[0-9+\-().\s]{5,40}$/.test(phone)) {
    return { valid: false, isSpam: false, error: "Phone number contains invalid characters." };
  }
  if (typeof raw.notes === "string" && raw.notes.trim().length > 2000) {
    return { valid: false, isSpam: false, error: "Project goals must be 2000 characters or fewer." };
  }

  // Excessive links in notes/industry/company indicate link-spam bots
  const linkMatches = `${company} ${industry} ${notes}`.match(URL_COUNT_RE) ?? [];
  if (linkMatches.length > 2) {
    return { valid: false, isSpam: true, error: "Submission rejected due to excessive links." };
  }

  return {
    valid: true,
    isSpam: false,
    payload: {
      company,
      contact_name: contactName,
      email,
      phone,
      industry,
      source: "Website Form",
    },
  };
}
