import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { getSupabaseClient } from "./client";
import type { ProfileRow, UserRole } from "./database.types";

export interface AuthResult<T> {
  data: T | null;
  error: string | null;
}

export async function fetchProfileForUser(userId: string): Promise<AuthResult<ProfileRow>> {
  const client = getSupabaseClient();
  if (!client) return { data: null, error: "Supabase is not configured." };

  const { data, error } = await client
    .from("profiles")
    .select("id, email, full_name, role, client_id, created_at")
    .eq("id", userId)
    .maybeSingle();

  if (error) return { data: null, error: error.message };
  if (!data) {
    return {
      data: null,
      error: "Profile row not found. Run /supabase/schema.sql in the Supabase SQL Editor.",
    };
  }
  return {
    data: {
      ...(data as ProfileRow),
      role: ((data.role as UserRole) === "admin" ? "admin" : "client") as UserRole,
    },
    error: null,
  };
}

export async function getActiveSession(): Promise<{
  session: Session | null;
  profile: ProfileRow | null;
  error: string | null;
}> {
  const client = getSupabaseClient();
  if (!client) return { session: null, profile: null, error: null };

  const { data, error } = await client.auth.getSession();
  if (error) return { session: null, profile: null, error: error.message };
  if (!data.session) return { session: null, profile: null, error: null };

  const profileRes = await fetchProfileForUser(data.session.user.id);
  return {
    session: data.session,
    profile: profileRes.data,
    error: profileRes.error,
  };
}

export async function signInWithEmail(
  email: string,
  password: string
): Promise<AuthResult<{ session: Session; profile: ProfileRow | null }>> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      data: null,
      error: "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
    };
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error || !data.session) {
    return { data: null, error: error?.message ?? "Sign in failed." };
  }

  const profileRes = await fetchProfileForUser(data.session.user.id);
  return {
    data: { session: data.session, profile: profileRes.data },
    error: profileRes.error,
  };
}

export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string
): Promise<AuthResult<{ needsEmailConfirmation: boolean; message: string }>> {
  const client = getSupabaseClient();
  if (!client) {
    return {
      data: null,
      error: "Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.",
    };
  }

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: { full_name: fullName.trim() || email.trim().split("@")[0] },
    },
  });

  if (error) return { data: null, error: error.message };

  const needsEmailConfirmation = !data.session;
  return {
    data: {
      needsEmailConfirmation,
      message: needsEmailConfirmation
        ? "Account created! Check your inbox to confirm your email before signing in. New accounts start with the 'client' role until promoted to 'admin' in Supabase."
        : "Account created and signed in. New accounts start with the 'client' role until promoted to 'admin' in Supabase.",
    },
    error: null,
  };
}

export async function signOutUser(): Promise<{ error: string | null }> {
  const client = getSupabaseClient();
  if (!client) return { error: null };
  const { error } = await client.auth.signOut();
  return { error: error ? error.message : null };
}

export function onSupabaseAuthChange(
  callback: (event: AuthChangeEvent, session: Session | null) => void
): () => void {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange(callback);
  return () => {
    data.subscription.unsubscribe();
  };
}

export async function getAuthBearerHeaders(): Promise<Record<string, string>> {
  const client = getSupabaseClient();
  if (!client) return {};
  const { data } = await client.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
