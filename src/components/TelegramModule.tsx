import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Link2,
  PlugZap,
  RefreshCw,
  RotateCcw,
  Save,
  Send,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { IntegrationStatusMap, NotificationRule, TelegramConfig } from "../types/domain";
import { getAuthBearerHeaders } from "../lib/supabase/auth";
import {
  ApprovalNotice,
  DemoDataNote,
  InputField,
  SectionHeading,
  StatusText,
  fieldClass,
  primaryBtnClass,
  secondaryBtnClass,
} from "./ui/Primitives";

interface TelegramModuleProps {
  config: TelegramConfig;
  rules: NotificationRule[];
  telegramStatus: IntegrationStatusMap["telegram"];
  isLiveSupabase: boolean;
  onSaveConfig: (patch: TelegramConfig) => Promise<void> | void;
  onUpdateRule: (
    ruleId: string,
    patch: Partial<Pick<NotificationRule, "enabled" | "targetChatId" | "channel">>
  ) => Promise<void> | void;
  onCaptureSimulatedLead: (name: string, company: string, email: string) => void;
  onLogActivity?: (summary: string) => void;
}

export function TelegramModule({
  config,
  rules,
  telegramStatus,
  isLiveSupabase,
  onSaveConfig,
  onUpdateRule,
  onCaptureSimulatedLead,
  onLogActivity,
}: TelegramModuleProps) {
  // Draft state so we save explicitly via button instead of writing on every keystroke
  const [draftConfig, setDraftConfig] = useState<TelegramConfig>(config);
  const [savingConfig, setSavingConfig] = useState(false);
  const [configSavedNotice, setConfigSavedNotice] = useState("");

  const [ruleDrafts, setRuleDrafts] = useState<Record<string, NotificationRule>>({});
  const [savingRuleId, setSavingRuleId] = useState<string | null>(null);

  // Server Bot API test + readiness states
  const [testingBot, setTestingBot] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [readiness, setReadiness] = useState<{
    tokenConfigured: boolean;
    webhookSecretConfigured: boolean;
    defaultChatConfigured: boolean;
    inboundLeadPersistence: boolean;
  }>({
    tokenConfigured: telegramStatus === "credentials_present",
    webhookSecretConfigured: false,
    defaultChatConfigured: false,
    inboundLeadPersistence: false,
  });

  // Webhook management states
  const currentHostIsPreview =
    typeof window !== "undefined" &&
    /^ais-(dev|pre)-[a-z0-9-]+\.[a-z0-9-]+\.run\.app$/i.test(window.location.hostname);
  const defaultWebhookUrl =
    typeof window !== "undefined" &&
    window.location.origin.startsWith("https://") &&
    !currentHostIsPreview
      ? `${window.location.origin}/api/telegram/webhook`
      : "";
  const [webhookUrlInput, setWebhookUrlInput] = useState(defaultWebhookUrl);
  const [webhookLoading, setWebhookLoading] = useState(false);
  const [webhookInfo, setWebhookInfo] = useState<{
    url: string;
    registeredUrlIsPreviewHost?: boolean;
    pendingUpdateCount: number;
    lastErrorDate: string | null;
    lastErrorMessage: string | null;
    secretConfigured: boolean;
    secretFormatValid?: boolean;
  } | null>(null);
  const [webhookNotice, setWebhookNotice] = useState<{ ok: boolean; message: string } | null>(null);

  // Per-rule test notification state
  const [notifyingRuleId, setNotifyingRuleId] = useState<string | null>(null);
  const [ruleNotice, setRuleNotice] = useState<{ ok: boolean; message: string } | null>(null);

  const [sendChatId, setSendChatId] = useState(config.defaultChatId ?? "");
  const [sendMessage, setSendMessage] = useState("");
  const [humanApprovedSend, setHumanApprovedSend] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [sendResult, setSendResult] = useState<{ ok: boolean; message: string } | null>(null);

  // Local offline preview simulator
  const enabledSteps = draftConfig.leadSteps.filter((s) => s.enabled);
  const [stepIdx, setStepIdx] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [inputValue, setInputValue] = useState("");
  const [chatLog, setChatLog] = useState<Array<{ from: "bot" | "user"; text: string }>>([
    { from: "bot", text: config.welcomeMessage },
  ]);

  useEffect(() => {
    setDraftConfig(config);
    setSendChatId((prev) => prev || config.defaultChatId || "");
  }, [config]);

  useEffect(() => {
    const next: Record<string, NotificationRule> = {};
    for (const r of rules) next[r.id] = { ...r };
    setRuleDrafts(next);
  }, [rules]);

  useEffect(() => {
    let active = true;
    fetch("/api/health")
      .then((res) => (res.ok ? res.json() : null))
      .then(
        (
          data: {
            telegramDetails?: {
              tokenConfigured?: boolean;
              webhookSecretConfigured?: boolean;
              defaultChatConfigured?: boolean;
              inboundLeadPersistence?: boolean;
            };
          } | null
        ) => {
          if (!active || !data?.telegramDetails) return;
          setReadiness({
            tokenConfigured: Boolean(data.telegramDetails.tokenConfigured),
            webhookSecretConfigured: Boolean(data.telegramDetails.webhookSecretConfigured),
            defaultChatConfigured: Boolean(data.telegramDetails.defaultChatConfigured),
            inboundLeadPersistence: Boolean(data.telegramDetails.inboundLeadPersistence),
          });
        }
      )
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [telegramStatus]);

  const currentStep = enabledSteps[stepIdx];

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setConfigSavedNotice("");
    try {
      await onSaveConfig(draftConfig);
      setConfigSavedNotice(
        isLiveSupabase
          ? "Saved to Supabase (telegram_config)."
          : "Saved in local preview state."
      );
    } finally {
      setSavingConfig(false);
    }
  };

  const handleSaveRule = async (ruleId: string) => {
    const row = ruleDrafts[ruleId];
    if (!row) return;
    setSavingRuleId(ruleId);
    try {
      await onUpdateRule(ruleId, {
        enabled: row.enabled,
        targetChatId: row.targetChatId.trim(),
        channel: row.channel,
      });
    } finally {
      setSavingRuleId(null);
    }
  };

  const handleTestBotConnection = async () => {
    setTestingBot(true);
    setTestResult(null);
    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/telegram/test", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
      });
      const data = (await res.json()) as {
        connected?: boolean;
        botUsername?: string;
        firstName?: string;
        webhookSecretConfigured?: boolean;
        defaultChatConfigured?: boolean;
        inboundLeadPersistence?: boolean;
        error?: string;
      };
      setReadiness((prev) => ({
        tokenConfigured: Boolean(data.connected) || prev.tokenConfigured,
        webhookSecretConfigured:
          typeof data.webhookSecretConfigured === "boolean"
            ? data.webhookSecretConfigured
            : prev.webhookSecretConfigured,
        defaultChatConfigured:
          typeof data.defaultChatConfigured === "boolean"
            ? data.defaultChatConfigured
            : prev.defaultChatConfigured,
        inboundLeadPersistence:
          typeof data.inboundLeadPersistence === "boolean"
            ? data.inboundLeadPersistence
            : prev.inboundLeadPersistence,
      }));
      if (!res.ok || !data.connected) {
        setTestResult({
          ok: false,
          message:
            data.error ??
            "Telegram Bot API is not connected. Set TELEGRAM_BOT_TOKEN in server environment variables.",
        });
        return;
      }
      const handle = data.botUsername || data.firstName || "Bot";
      setTestResult({
        ok: true,
        message: `Connected to Telegram Bot API as ${handle}.`,
      });
      onLogActivity?.(`Verified Telegram bot connection (${handle})`);
    } catch {
      setTestResult({ ok: false, message: "Network error calling /api/telegram/test." });
    } finally {
      setTestingBot(false);
    }
  };

  const handleCheckWebhookInfo = async () => {
    setWebhookLoading(true);
    setWebhookNotice(null);
    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/telegram/webhook-info", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
      });
      const data = (await res.json()) as {
        ok?: boolean;
        url?: string;
        registeredUrlIsPreviewHost?: boolean;
        pendingUpdateCount?: number;
        lastErrorDate?: string | null;
        lastErrorMessage?: string | null;
        secretConfigured?: boolean;
        secretFormatValid?: boolean;
        suggestedWebhookUrl?: string | null;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setWebhookNotice({
          ok: false,
          message: data.error ?? "Unable to fetch Telegram webhook status.",
        });
        return;
      }
      setWebhookInfo({
        url: data.url ?? "",
        registeredUrlIsPreviewHost: Boolean(data.registeredUrlIsPreviewHost),
        pendingUpdateCount: data.pendingUpdateCount ?? 0,
        lastErrorDate: data.lastErrorDate ?? null,
        lastErrorMessage: data.lastErrorMessage ?? null,
        secretConfigured: Boolean(data.secretConfigured),
        secretFormatValid:
          typeof data.secretFormatValid === "boolean" ? data.secretFormatValid : undefined,
      });
      if (!webhookUrlInput && (data.url || data.suggestedWebhookUrl)) {
        setWebhookUrlInput(data.url || data.suggestedWebhookUrl || "");
      }
      setWebhookNotice({
        ok: true,
        message: data.url
          ? "Webhook status loaded from Telegram."
          : "No webhook is currently registered with Telegram.",
      });
    } catch {
      setWebhookNotice({ ok: false, message: "Network error calling /api/telegram/webhook-info." });
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleRegisterWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    setWebhookLoading(true);
    setWebhookNotice(null);
    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/telegram/webhook-setup", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({ webhookUrl: webhookUrlInput.trim() }),
      });
      const data = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !data.ok) {
        setWebhookNotice({
          ok: false,
          message: data.error ?? "Could not register Telegram webhook.",
        });
        return;
      }
      setWebhookInfo((prev) => ({
        url: data.url ?? webhookUrlInput.trim(),
        pendingUpdateCount: prev?.pendingUpdateCount ?? 0,
        lastErrorDate: null,
        lastErrorMessage: null,
        secretConfigured: true,
      }));
      setWebhookNotice({
        ok: true,
        message: `Webhook registered with secret verification: ${data.url ?? webhookUrlInput.trim()}`,
      });
      onLogActivity?.("Registered secret-protected Telegram webhook");
    } catch {
      setWebhookNotice({ ok: false, message: "Network error calling /api/telegram/webhook-setup." });
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleRemoveWebhook = async () => {
    setWebhookLoading(true);
    setWebhookNotice(null);
    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/telegram/webhook-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setWebhookNotice({
          ok: false,
          message: data.error ?? "Could not remove Telegram webhook.",
        });
        return;
      }
      setWebhookInfo((prev) =>
        prev
          ? { ...prev, url: "", lastErrorDate: null, lastErrorMessage: null }
          : { url: "", pendingUpdateCount: 0, lastErrorDate: null, lastErrorMessage: null, secretConfigured: readiness.webhookSecretConfigured }
      );
      setWebhookNotice({ ok: true, message: "Telegram webhook removed." });
      onLogActivity?.("Removed Telegram webhook");
    } catch {
      setWebhookNotice({ ok: false, message: "Network error calling /api/telegram/webhook-delete." });
    } finally {
      setWebhookLoading(false);
    }
  };

  const handleSendTestRuleAlert = async (rule: NotificationRule) => {
    setNotifyingRuleId(rule.id);
    setRuleNotice(null);
    try {
      const targetChatId = (ruleDrafts[rule.id]?.targetChatId || draftConfig.defaultChatId || "").trim();
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/telegram/notify", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          eventKey: rule.eventKey,
          chatId: targetChatId || undefined,
          title: `Test Alert: ${rule.label}`,
          summary: "This is a manual test notification sent from AdNexivo OS.",
        }),
      });
      const data = (await res.json()) as { ok?: boolean; messageId?: number; error?: string };
      if (!res.ok || !data.ok) {
        setRuleNotice({
          ok: false,
          message: data.error ?? `Test alert for "${rule.label}" was not sent.`,
        });
        return;
      }
      setRuleNotice({
        ok: true,
        message: `Test alert sent for "${rule.label}" (message ID: ${data.messageId ?? "ok"}).`,
      });
      onLogActivity?.(`Sent Telegram test alert for rule "${rule.label}"`);
    } catch {
      setRuleNotice({ ok: false, message: "Network error calling /api/telegram/notify." });
    } finally {
      setNotifyingRuleId(null);
    }
  };

  const handleSendTelegramMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendResult(null);
    if (!sendChatId.trim() || !sendMessage.trim()) {
      setSendResult({ ok: false, message: "Target chat ID and message text are required." });
      return;
    }
    if (!humanApprovedSend) {
      setSendResult({
        ok: false,
        message: "Confirm explicit human approval before sending a Telegram message.",
      });
      return;
    }
    setSendingMsg(true);
    try {
      const authHeaders = await getAuthBearerHeaders();
      const res = await fetch("/api/telegram/send", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders },
        body: JSON.stringify({
          chatId: sendChatId.trim(),
          text: sendMessage.trim(),
          humanApproved: true,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; messageId?: number; error?: string };
      if (!res.ok || !data.ok) {
        setSendResult({
          ok: false,
          message: data.error ?? "Message was not sent. Check server token and chat ID.",
        });
        return;
      }
      setSendResult({
        ok: true,
        message: `Sent via Telegram Bot API (message ID: ${data.messageId ?? "ok"}).`,
      });
      setSendMessage("");
      setHumanApprovedSend(false);
      onLogActivity?.(`Sent human-approved Telegram message to chat ${sendChatId.trim()}`);
    } catch {
      setSendResult({ ok: false, message: "Network error calling /api/telegram/send." });
    } finally {
      setSendingMsg(false);
    }
  };

  const handleRestartPreview = () => {
    setStepIdx(0);
    setAnswers({});
    setInputValue("");
    setChatLog([{ from: "bot", text: draftConfig.welcomeMessage }]);
  };

  const handleSendSim = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;
    const val = inputValue.trim();
    const updatedChat = [...chatLog, { from: "user" as const, text: val }];
    setInputValue("");

    if (!currentStep) {
      setChatLog([
        ...updatedChat,
        { from: "bot", text: "Preview complete. Click Reset to test again." },
      ]);
      return;
    }

    const nextAnswers = { ...answers, [currentStep.field]: val };
    setAnswers(nextAnswers);
    const nextIdx = stepIdx + 1;
    setStepIdx(nextIdx);

    if (nextIdx < enabledSteps.length) {
      setChatLog([...updatedChat, { from: "bot", text: enabledSteps[nextIdx].prompt }]);
    } else {
      onCaptureSimulatedLead(
        nextAnswers.name || "Telegram Preview Lead",
        nextAnswers.company || "Simulated Company",
        nextAnswers.email || "preview@telegram.example"
      );
      setChatLog([
        ...updatedChat,
        {
          from: "bot",
          text: "Offline simulation complete — saved as a New lead in CRM. (No live Telegram API call was made.)",
        },
      ]);
    }
  };

  const toggleStep = (id: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      leadSteps: prev.leadSteps.map((s) => (s.id === id ? { ...s, enabled: !s.enabled } : s)),
    }));
  };

  const updateStepPrompt = (id: string, prompt: string) => {
    setDraftConfig((prev) => ({
      ...prev,
      leadSteps: prev.leadSteps.map((s) => (s.id === id ? { ...s, prompt } : s)),
    }));
  };

  const isServerTokenPresent = readiness.tokenConfigured || telegramStatus === "credentials_present";

  return (
    <div>
      <SectionHeading
        title="Telegram Automation"
        description="Manage bot welcome copy, lead qualification steps, server-verified Bot API testing, and notification rules."
        action={
          <div className="flex items-center gap-3">
            <StatusText status={isServerTokenPresent ? "Credentials Present" : "Not Connected"} />
            <button
              type="button"
              onClick={handleTestBotConnection}
              disabled={testingBot}
              className={secondaryBtnClass}
            >
              <PlugZap className="w-4 h-4" />
              {testingBot ? "Testing..." : "Test Bot Connection"}
            </button>
          </div>
        }
      />

      <DemoDataNote
        text={
          isServerTokenPresent
            ? "TELEGRAM_BOT_TOKEN is present on the backend server. Click 'Test Bot Connection' to verify live Bot API access. Bot tokens are never stored in browser code or database tables."
            : "Not Connected — set server environment variables TELEGRAM_BOT_TOKEN and TELEGRAM_WEBHOOK_SECRET, then point Telegram's webhook to POST /api/telegram/webhook. Offline preview below is strictly a local simulation."
        }
      />

      {testResult && (
        <div
          className={`mb-5 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs ${
            testResult.ok
              ? "border-emerald-500/40 bg-emerald-950/30 text-emerald-200"
              : "border-rose-500/40 bg-rose-950/30 text-rose-200"
          }`}
        >
          {testResult.ok ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
          )}
          <span>{testResult.message}</span>
        </div>
      )}

      {/* Server Secret Readiness (booleans only, never exposes or requests secrets in UI) */}
      <div className="mb-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: "Bot Token (Server)", ready: isServerTokenPresent, env: "TELEGRAM_BOT_TOKEN" },
          {
            label: "Webhook Secret",
            ready: readiness.webhookSecretConfigured,
            env: "TELEGRAM_WEBHOOK_SECRET",
          },
          {
            label: "Default Alert Chat",
            ready: readiness.defaultChatConfigured || Boolean(draftConfig.defaultChatId?.trim()),
            env: "TELEGRAM_DEFAULT_CHAT_ID",
          },
          {
            label: "Inbound Lead Saving",
            ready: readiness.inboundLeadPersistence,
            env: "SUPABASE_SERVICE_ROLE_KEY",
          },
        ].map((item) => (
          <div
            key={item.env}
            className="rounded-xl border border-slate-800 bg-[#0C1324] px-4 py-3 flex items-start gap-2.5"
          >
            <ShieldCheck
              className={`w-4 h-4 shrink-0 mt-0.5 ${
                item.ready ? "text-emerald-400" : "text-slate-500"
              }`}
            />
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-100">{item.label}</p>
              <p className="text-[11px] font-mono text-slate-400 truncate">{item.env}</p>
              <p
                className={`text-[11px] mt-0.5 ${
                  item.ready ? "text-emerald-400" : "text-amber-300/90"
                }`}
              >
                {item.ready ? "Configured" : "Not configured"}
              </p>
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <div className="xl:col-span-7 space-y-5">
          {/* Webhook Registration & Status Card */}
          <form
            onSubmit={handleRegisterWebhook}
            className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-slate-100 font-display">
                  Webhook Registration
                </h2>
                <p className="text-xs text-slate-400">
                  Register your public HTTPS webhook with Telegram secret-token header verification.
                </p>
              </div>
              <button
                type="button"
                onClick={handleCheckWebhookInfo}
                disabled={webhookLoading}
                className={secondaryBtnClass}
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {webhookLoading ? "Checking..." : "Check Status"}
              </button>
            </div>

            {currentHostIsPreview && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-200 leading-relaxed">
                This preview URL redirects unauthenticated requests to a cookie check (HTTP 302),
                so Telegram cannot deliver webhooks here. Register a published HTTPS app URL that
                reaches <span className="font-mono">/api/telegram/webhook</span> directly without
                redirects.
              </div>
            )}

            <InputField label="Public HTTPS Webhook URL">
              <input
                type="url"
                value={webhookUrlInput}
                onChange={(e) => setWebhookUrlInput(e.target.value)}
                placeholder="https://your-app-domain/api/telegram/webhook"
                className={`${fieldClass} font-mono text-xs`}
              />
            </InputField>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="submit"
                disabled={webhookLoading || !webhookUrlInput.trim()}
                className={primaryBtnClass}
              >
                <Link2 className="w-4 h-4" />
                Register Webhook
              </button>
              <button
                type="button"
                onClick={handleRemoveWebhook}
                disabled={webhookLoading}
                className={secondaryBtnClass}
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove Webhook
              </button>
            </div>

            {webhookNotice && (
              <p
                className={`text-xs ${
                  webhookNotice.ok ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {webhookNotice.message}
              </p>
            )}

            {webhookInfo && (
              <div className="rounded-lg border border-slate-800 bg-[#060B16] p-3 text-[11px] text-slate-300 space-y-1">
                <p>
                  <span className="text-slate-500">Registered URL:</span>{" "}
                  <span className="font-mono text-cyan-300">
                    {webhookInfo.url || "None"}
                  </span>
                </p>
                <p>
                  <span className="text-slate-500">Pending updates:</span>{" "}
                  <span className="font-mono">{webhookInfo.pendingUpdateCount}</span>
                </p>
                <p>
                  <span className="text-slate-500">Server secret configured:</span>{" "}
                  <span className={webhookInfo.secretConfigured ? "text-emerald-400" : "text-amber-300"}>
                    {webhookInfo.secretConfigured ? "Yes" : "No"}
                  </span>
                </p>
                {webhookInfo.secretFormatValid === false && (
                  <p className="text-rose-300">
                    TELEGRAM_WEBHOOK_SECRET contains invalid characters for Telegram. Use only
                    letters, numbers, underscores (_), and hyphens (-).
                  </p>
                )}
                {webhookInfo.registeredUrlIsPreviewHost && (
                  <p className="text-rose-300">
                    The registered URL is a preview host that redirects to a cookie check (HTTP
                    302), blocking Telegram webhook deliveries.
                  </p>
                )}
                {webhookInfo.lastErrorMessage && (
                  <p className="text-rose-300">
                    <span className="text-slate-500">Last Telegram error:</span>{" "}
                    {webhookInfo.lastErrorMessage}
                    {webhookInfo.lastErrorDate ? ` (${new Date(webhookInfo.lastErrorDate).toLocaleString()})` : ""}
                  </p>
                )}
              </div>
            )}
          </form>
          {/* Bot Configuration Form */}
          <form
            onSubmit={handleSaveConfig}
            className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-100 font-display">
                Bot Configuration
              </h2>
              <span className="text-[11px] font-mono text-slate-400">
                Server env: TELEGRAM_BOT_TOKEN · TELEGRAM_WEBHOOK_SECRET
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <InputField label="Planned Bot Handle">
                <input
                  type="text"
                  value={draftConfig.botHandle}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, botHandle: e.target.value }))
                  }
                  className={fieldClass}
                />
              </InputField>
              <InputField label="Default Team Chat ID">
                <input
                  type="text"
                  value={draftConfig.defaultChatId ?? ""}
                  onChange={(e) =>
                    setDraftConfig((prev) => ({ ...prev, defaultChatId: e.target.value }))
                  }
                  placeholder="e.g. -1001234567890"
                  className={`${fieldClass} font-mono`}
                />
              </InputField>
            </div>

            <InputField label="Welcome Message">
              <textarea
                rows={3}
                value={draftConfig.welcomeMessage}
                onChange={(e) =>
                  setDraftConfig((prev) => ({ ...prev, welcomeMessage: e.target.value }))
                }
                className={fieldClass}
              />
            </InputField>

            <div className="pt-1 border-t border-slate-800/80 space-y-2.5">
              <h3 className="text-xs font-semibold text-slate-200">Lead Collection Steps</h3>
              <div className="divide-y divide-slate-800/80">
                {draftConfig.leadSteps.map((step) => (
                  <div
                    key={step.id}
                    className="py-2.5 flex flex-col sm:flex-row sm:items-center gap-3"
                  >
                    <label className="flex items-center gap-2 text-xs text-slate-300 sm:w-28 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={step.enabled}
                        onChange={() => toggleStep(step.id)}
                      />
                      <span className="capitalize">{step.field}</span>
                    </label>
                    <input
                      type="text"
                      value={step.prompt}
                      onChange={(e) => updateStepPrompt(step.id, e.target.value)}
                      aria-label={`Prompt for ${step.field}`}
                      className={fieldClass}
                    />
                  </div>
                ))}
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={draftConfig.requireHumanApprovalForBroadcast}
                onChange={(e) =>
                  setDraftConfig((prev) => ({
                    ...prev,
                    requireHumanApprovalForBroadcast: e.target.checked,
                  }))
                }
              />
              <span>Require explicit human approval before outbound broadcasts</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <span className="text-xs text-emerald-400">{configSavedNotice}</span>
              <button type="submit" disabled={savingConfig} className={primaryBtnClass}>
                <Save className="w-4 h-4" />
                {savingConfig ? "Saving..." : "Save Configuration"}
              </button>
            </div>
          </form>

          {/* Notification Rules Table */}
          <div className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Notification Rules
            </h2>
            <p className="text-xs text-slate-400">
              Control which agency events dispatch alerts and optional per-rule Telegram chat IDs.
            </p>
            <div className="divide-y divide-slate-800/80">
              {rules.map((r) => {
                const draft = ruleDrafts[r.id] ?? r;
                return (
                  <div
                    key={r.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center gap-3"
                  >
                    <label className="flex items-center gap-2.5 text-xs text-slate-200 sm:w-56 shrink-0 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={draft.enabled}
                        onChange={(e) =>
                          setRuleDrafts((prev) => ({
                            ...prev,
                            [r.id]: { ...draft, enabled: e.target.checked },
                          }))
                        }
                      />
                      <span>{r.label}</span>
                    </label>
                    <input
                      type="text"
                      value={draft.targetChatId}
                      onChange={(e) =>
                        setRuleDrafts((prev) => ({
                          ...prev,
                          [r.id]: { ...draft, targetChatId: e.target.value },
                        }))
                      }
                      placeholder="Default chat ID"
                      aria-label={`Target chat ID for ${r.label}`}
                      className={`${fieldClass} font-mono text-xs flex-1`}
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={savingRuleId === r.id}
                        onClick={() => handleSaveRule(r.id)}
                        className={secondaryBtnClass}
                      >
                        {savingRuleId === r.id ? "Saving..." : "Save"}
                      </button>
                      <button
                        type="button"
                        disabled={notifyingRuleId === r.id}
                        onClick={() => handleSendTestRuleAlert(r)}
                        aria-label={`Send test alert for ${r.label}`}
                        className={secondaryBtnClass}
                      >
                        <Bell className="w-3.5 h-3.5" />
                        {notifyingRuleId === r.id ? "Sending..." : "Test"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            {ruleNotice && (
              <p
                className={`text-xs ${
                  ruleNotice.ok ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {ruleNotice.message}
              </p>
            )}
          </div>

          {/* Send Real Human-Approved Message */}
          <form
            onSubmit={handleSendTelegramMessage}
            className="rounded-xl border border-slate-800 bg-[#0C1324] p-5 space-y-4"
          >
            <h2 className="text-sm font-semibold text-slate-100 font-display">
              Send Approved Telegram Message
            </h2>
            <ApprovalNotice text="Messages are sent strictly via the backend proxy (/api/telegram/send). Nothing is simulated when TELEGRAM_BOT_TOKEN is missing." />
            <InputField label="Target Chat ID">
              <input
                type="text"
                value={sendChatId}
                onChange={(e) => setSendChatId(e.target.value)}
                placeholder="Telegram chat ID"
                className={`${fieldClass} font-mono`}
              />
            </InputField>
            <InputField label="Message Text">
              <textarea
                rows={3}
                value={sendMessage}
                onChange={(e) => setSendMessage(e.target.value)}
                placeholder="Write a message to send via Telegram Bot API..."
                className={fieldClass}
              />
            </InputField>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={humanApprovedSend}
                onChange={(e) => setHumanApprovedSend(e.target.checked)}
              />
              <span>I explicitly approve sending this message to the recipient chat.</span>
            </label>
            <button
              type="submit"
              disabled={sendingMsg || !humanApprovedSend}
              className={primaryBtnClass}
            >
              <Send className="w-4 h-4" />
              {sendingMsg ? "Sending..." : "Send via Telegram API"}
            </button>
            {sendResult && (
              <p
                className={`text-xs ${
                  sendResult.ok ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {sendResult.message}
              </p>
            )}
          </form>
        </div>

        {/* Offline Interactive Preview */}
        <div className="xl:col-span-5 rounded-xl border border-slate-800 bg-[#0C1324] p-5 flex flex-col min-h-[480px]">
          <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
            <div>
              <h2 className="text-sm font-semibold text-slate-100 font-display">
                Offline Bot Preview
              </h2>
              <p className="text-xs text-slate-400">
                {draftConfig.botHandle} · Local simulation only
              </p>
            </div>
            <button type="button" onClick={handleRestartPreview} className={secondaryBtnClass}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <div className="flex-1 space-y-3 overflow-y-auto pr-1 mb-4 max-h-[340px]">
            {chatLog.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed max-w-[88%] ${
                  msg.from === "bot"
                    ? "bg-[#060B16] border border-slate-800 text-slate-200"
                    : "bg-blue-600/20 border border-blue-500/40 text-blue-100 ml-auto"
                }`}
              >
                {msg.text}
              </div>
            ))}
            {stepIdx === 0 && chatLog.length === 1 && currentStep && (
              <div className="rounded-lg px-3.5 py-2.5 text-xs bg-[#060B16] border border-slate-800 text-slate-200 max-w-[88%]">
                {currentStep.prompt}
              </div>
            )}
          </div>

          <form onSubmit={handleSendSim} className="flex gap-2">
            <input
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={currentStep ? `Answer (${currentStep.field})...` : "Reset to test again"}
              aria-label="Simulated Telegram reply"
              className={fieldClass}
            />
            <button type="submit" className={primaryBtnClass} aria-label="Send simulated reply">
              <Send className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-4 pt-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
            <p className="font-medium text-slate-300">Server Webhook Endpoint</p>
            <p className="font-mono text-cyan-400/90">POST /api/telegram/webhook</p>
            <p>
              Verifies <span className="font-mono">X-Telegram-Bot-Api-Secret-Token</span> against{" "}
              <span className="font-mono">TELEGRAM_WEBHOOK_SECRET</span>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
