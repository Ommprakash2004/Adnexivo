import React, { useState } from "react";
import { ArrowLeft, Hexagon, Loader2, ShieldCheck, AlertCircle, CheckCircle2 } from "lucide-react";
import { signInWithEmail, signUpWithEmail } from "../lib/supabase/auth";
import type { ProfileRow } from "../lib/supabase/database.types";

interface SupabaseAuthGateProps {
  onAuthenticated: (profile: ProfileRow | null) => void;
  onBackToSite: () => void;
  initialError?: string | null;
}

const fieldClass =
  "w-full rounded-xl bg-[#0B0D12] border border-white/[0.08] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors";

export function SupabaseAuthGate({ onAuthenticated, onBackToSite, initialError }: SupabaseAuthGateProps) {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (!email.trim() || !password) {
      setError("Please enter both your email address and password.");
      return;
    }

    setLoading(true);
    try {
      if (mode === "signin") {
        const res = await signInWithEmail(email, password);
        if (res.error) {
          setError(res.error);
        } else if (res.data) {
          onAuthenticated(res.data.profile);
        }
      } else {
        if (password.length < 6) {
          setError("Password must be at least 6 characters.");
          setLoading(false);
          return;
        }
        const res = await signUpWithEmail(email, password, fullName);
        if (res.error) {
          setError(res.error);
        } else if (res.data) {
          setSuccess(res.data.message);
          if (!res.data.needsEmailConfirmation) {
            setMode("signin");
          }
        }
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0B0D12] text-slate-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#13161E] border border-white/[0.08] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white font-display">
            <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
              <Hexagon className="w-4 h-4 text-white fill-white/20" />
            </span>
            AdNexivo
          </div>
          <button
            type="button"
            onClick={onBackToSite}
            className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Website
          </button>
        </div>

        <div>
          <h1 className="text-xl font-bold text-white font-display">
            {mode === "signin" ? "Sign in to AdNexivo OS" : "Create your account"}
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Authenticated via Supabase Auth with role-based access (admin / client).
          </p>
        </div>

        <div className="inline-flex w-full p-1 rounded-xl bg-[#0B0D12] border border-white/[0.06]">
          <button
            type="button"
            onClick={() => {
              setMode("signin");
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mode === "signin"
                ? "bg-gradient-to-r from-blue-500/30 to-indigo-500/20 text-white border border-blue-400/25"
                : "text-slate-400 hover:text-white border border-transparent"
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
              setSuccess(null);
            }}
            className={`flex-1 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              mode === "signup"
                ? "bg-gradient-to-r from-blue-500/30 to-indigo-500/20 text-white border border-blue-400/25"
                : "text-slate-400 hover:text-white border border-transparent"
            }`}
          >
            Sign Up
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200 flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 flex items-start gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <div className="space-y-1.5">
              <label htmlFor="auth-name" className="text-xs font-medium text-slate-300">
                Full Name
              </label>
              <input
                id="auth-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Rohan Mehta"
                className={fieldClass}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="auth-email" className="text-xs font-medium text-slate-300">
              Email Address
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@agency.com"
              className={fieldClass}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="auth-password" className="text-xs font-medium text-slate-300">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === "signin" ? "current-password" : "new-password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={fieldClass}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-white hover:bg-slate-100 disabled:opacity-60 text-[#0B0D12] py-2.5 text-sm font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-2"
          >
            {loading && <Loader2 className="w-4 h-4 animate-spin" />}
            {mode === "signin" ? "Sign In" : "Create Account"}
          </button>
        </form>

        <div className="pt-4 border-t border-white/[0.06] flex items-start gap-2 text-[11px] text-slate-400">
          <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <span>
            New accounts default to the <strong className="text-slate-200">client</strong> role. Promote your first admin in the Supabase SQL Editor using the snippet at the top of <span className="font-mono text-slate-300">/supabase/schema.sql</span>.
          </span>
        </div>
      </div>
    </div>
  );
}
