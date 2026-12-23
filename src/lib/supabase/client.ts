import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { AgencyState } from "../../types/domain";

const rawUrl = ((import.meta.env?.VITE_SUPABASE_URL as string | undefined) ?? "").trim();
const rawAnonKey = ((import.meta.env?.VITE_SUPABASE_ANON_KEY as string | undefined) ?? "").trim();

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export const supabaseEnv = {
  url: rawUrl,
  anonKey: rawAnonKey,
};

export const isSupabaseConfigured = Boolean(
  rawUrl &&
    rawAnonKey &&
    isValidHttpUrl(rawUrl) &&
    !rawUrl.includes("MY_SUPABASE") &&
    !rawAnonKey.includes("MY_SUPABASE")
);

let clientSingleton: SupabaseClient | null = null;

/**
 * Reusable browser Supabase client singleton.
 * Reads ONLY public VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY env vars.
 * Never pass a service_role key to the frontend.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured) return null;
  if (!clientSingleton) {
    clientSingleton = createClient(rawUrl, rawAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return clientSingleton;
}

export const SUPABASE_STORAGE_KEY = "adnexivo_os_demo_state_v1";

export interface AgencyRepository {
  mode: "demo_local" | "supabase";
  load(): AgencyState | null;
  save(state: AgencyState): void;
  reset(): void;
}

/**
 * Fallback local browser adapter used ONLY while Supabase env vars
 * (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are not configured.
 */
export const demoLocalRepository: AgencyRepository = {
  mode: "demo_local",
  load() {
    if (typeof window === "undefined") return null;
    try {
      const raw = window.localStorage.getItem(SUPABASE_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as AgencyState) : null;
    } catch {
      return null;
    }
  },
  save(state: AgencyState) {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(SUPABASE_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors in fallback preview mode
    }
  },
  reset() {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.removeItem(SUPABASE_STORAGE_KEY);
    } catch {
      // Ignore
    }
  },
};
