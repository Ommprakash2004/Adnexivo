import type { IntegrationStatusMap } from "../../types/domain";

export const DEFAULT_INTEGRATION_STATUS: IntegrationStatusMap = {
  gemini: "unknown",
  supabase: "not_configured",
  metaAds: "not_connected",
  telegram: "not_connected",
  n8n: "not_connected",
};

export interface IntegrationDescriptor {
  key: keyof IntegrationStatusMap;
  label: string;
  envHint: string;
  summary: string;
}

export const INTEGRATION_DESCRIPTORS: IntegrationDescriptor[] = [
  {
    key: "supabase",
    label: "Supabase Auth & Postgres",
    envHint: "VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY",
    summary: "Stores CRM, client records, invoices, and enforces Row Level Security.",
  },
  {
    key: "gemini",
    label: "Gemini AI (Server Proxy)",
    envHint: "GEMINI_API_KEY (server-only)",
    summary: "Powers AI Sales Assistant and AI Agency Manager via /api/ai/generate.",
  },
  {
    key: "metaAds",
    label: "Meta Ads API",
    envHint: "META_ADS_ACCESS_TOKEN (server-only)",
    summary: "Syncs live campaign spend, leads, and budget edits after approval.",
  },
  {
    key: "telegram",
    label: "Telegram Bot API",
    envHint: "TELEGRAM_BOT_TOKEN (server-only)",
    summary: "Captures bot leads and dispatches approved agency notifications.",
  },
  {
    key: "n8n",
    label: "n8n Webhooks",
    envHint: "N8N_WEBHOOK_BASE_URL, N8N_WEBHOOK_SECRET",
    summary: "Executes external automation pipelines via signed server webhooks.",
  },
];

export async function fetchIntegrationStatus(): Promise<IntegrationStatusMap> {
  try {
    const res = await fetch("/api/health");
    if (!res.ok) return DEFAULT_INTEGRATION_STATUS;
    const data = (await res.json()) as { integrations?: Partial<IntegrationStatusMap> };
    return {
      ...DEFAULT_INTEGRATION_STATUS,
      ...data.integrations,
    };
  } catch {
    return DEFAULT_INTEGRATION_STATUS;
  }
}
