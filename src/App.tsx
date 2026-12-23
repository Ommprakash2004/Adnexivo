import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  LayoutDashboard,
  Users,
  Building2,
  Sparkles,
  Megaphone,
  MessageSquare,
  Workflow,
  FileText,
  BarChart3,
  Bot,
  Menu,
  X,
  RotateCcw,
  ExternalLink,
  Plug,
  Search,
  Bell,
  ChevronDown,
  Hexagon,
  ShieldCheck,
  LogOut,
  Loader2,
  AlertCircle,
  CheckCircle2,
  Database,
} from "lucide-react";
import type {
  AdminModule,
  AgencyState,
  AiConversationEntry,
  AiDraft,
  AppSurface,
  Campaign,
  CampaignStatus,
  Client,
  ClientReport,
  IntegrationStatusMap,
  Invoice,
  InvoicePaymentHistoryItem,
  InvoiceStatus,
  Lead,
  N8nLog,
  N8nWorkflow,
  NotificationRule,
  Proposal,
  ProposalStatus,
  ServiceRequest,
  ServiceRequestStatus,
  TelegramConfig,
} from "./types/domain";
import { EMPTY_AGENCY_STATE, INITIAL_DEMO_STATE } from "./data/demoData";
import { demoLocalRepository, isSupabaseConfigured } from "./lib/supabase/client";
import {
  fetchProfileForUser,
  getActiveSession,
  getAuthBearerHeaders,
  onSupabaseAuthChange,
  signOutUser,
} from "./lib/supabase/auth";
import type { ProfileRow } from "./lib/supabase/database.types";
import {
  CORE_REQUIRED_TABLES,
  dbClearAiConversations,
  dbDeleteAiDraft,
  dbDeleteCampaign,
  dbDeleteClient,
  dbDeleteClientReport,
  dbDeleteInvoice,
  dbDeleteLead,
  dbDeleteProposal,
  dbDeleteWorkflow,
  dbGetNextInvoiceNumber,
  dbGetNextProposalNumber,
  dbInsertActivityLog,
  dbInsertAiConversation,
  dbInsertAiDraft,
  dbInsertApproval,
  dbInsertCampaign,
  dbInsertClient,
  dbInsertClientReport,
  dbInsertInvoice,
  dbInsertInvoicePaymentHistory,
  dbInsertLead,
  dbInsertProposal,
  dbInsertServiceRequest,
  dbInsertTask,
  dbInsertWorkflow,
  dbInsertWorkflowLog,
  dbLinkProfileToClient,
  dbListProfiles,
  dbResolveApproval,
  dbSaveTelegramConfig,
  dbToggleTask,
  dbUpdateAiDraft,
  dbUpdateCampaign,
  dbUpdateClient,
  dbUpdateCplAlertThreshold,
  dbUpdateInvoice,
  dbUpdateInvoiceStatus,
  dbUpdateLead,
  dbUpdateNotificationRule,
  dbUpdateProposal,
  dbUpdateProposalStatus,
  dbUpdateServiceRequestStatus,
  dbUpdateWorkflow,
  loadAgencyStateFromSupabase,
  testSupabaseConnection,
  TOTAL_REQUIRED_TABLES,
  type ConnectionCheckResult,
} from "./lib/supabase/repository";
import {
  isN8nLeadWebhookConfigured,
  submitEnquiryViaServer,
} from "./lib/n8n/leadWebhook";
import {
  DEFAULT_INTEGRATION_STATUS,
  INTEGRATION_DESCRIPTORS,
  fetchIntegrationStatus,
} from "./lib/integrations/status";
import { calculateTotalLineItems, formatCurrency } from "./utils/agencyMetrics";
import { PublicWebsite } from "./components/PublicWebsite";
import { AdminDashboard } from "./components/AdminDashboard";
import { CrmModule } from "./components/CrmModule";
import { ClientsModule } from "./components/ClientsModule";
import { AiSalesModule } from "./components/AiSalesModule";
import { CampaignsModule } from "./components/CampaignsModule";
import { TelegramModule } from "./components/TelegramModule";
import { AutomationModule } from "./components/AutomationModule";
import { BillingModule } from "./components/BillingModule";
import { AnalyticsModule } from "./components/AnalyticsModule";
import { AiManagerModule } from "./components/AiManagerModule";
import { ClientPortalModule } from "./components/ClientPortalModule";
import { SupabaseAuthGate } from "./components/SupabaseAuthGate";
import { ModalShell, StatusText, secondaryBtnClass } from "./components/ui/Primitives";

const NAV_ITEMS: Array<{
  id: AdminModule;
  label: string;
  icon: React.FC<{ className?: string }>;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "crm", label: "CRM Pipeline", icon: Users },
  { id: "clients", label: "Clients", icon: Building2 },
  { id: "campaigns", label: "Campaigns", icon: Megaphone },
  { id: "billing", label: "Invoices", icon: FileText },
  { id: "analytics", label: "Analytics", icon: BarChart3 },
  { id: "ai-sales", label: "AI Sales", icon: Sparkles },
  { id: "ai-manager", label: "AI Manager", icon: Bot },
  { id: "telegram", label: "Telegram", icon: MessageSquare },
  { id: "automation", label: "Automation", icon: Workflow },
];

function nowStamp(): string {
  return new Date().toISOString().slice(0, 16).replace("T", " ");
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function nextMonotonicDocNumber(prefix: "PRP" | "INV", existingNumbers: string[], floor: number): string {
  const year = new Date().getFullYear();
  let maxSeq = floor - 1;
  for (const num of existingNumbers) {
    const match = /(\d+)$/.exec(num.trim());
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) maxSeq = parsed;
    }
  }
  const nextSeq = maxSeq + 1;
  return prefix === "PRP"
    ? `PRP-${year}-${String(nextSeq).padStart(4, "0")}`
    : `INV-${year}-${String(nextSeq).padStart(4, "0")}`;
}

function describeLeadChanges(target: Lead | undefined, patch: Partial<Lead>): string | null {
  if (!target) return null;
  const changes: string[] = [];
  if (patch.stage && patch.stage !== target.stage) {
    changes.push(`stage ${target.stage} → ${patch.stage}`);
  }
  if (patch.estimatedValue !== undefined && patch.estimatedValue !== target.estimatedValue) {
    changes.push(`value ${formatCurrency(target.estimatedValue)} → ${formatCurrency(patch.estimatedValue)}`);
  }
  if (patch.notes !== undefined && patch.notes.trim() !== target.notes.trim()) {
    changes.push("notes updated");
  }
  if (patch.contactName !== undefined && patch.contactName !== target.contactName) {
    changes.push(`contact → ${patch.contactName}`);
  }
  if (patch.email !== undefined && patch.email !== target.email) {
    changes.push("email updated");
  }
  if (changes.length === 0) return null;
  return `Updated lead ${target.company}: ${changes.join(", ")}`;
}

function describeClientChanges(target: Client | undefined, patch: Partial<Client>): string | null {
  if (!target) return null;
  const changes: string[] = [];
  if (patch.status && patch.status !== target.status) {
    changes.push(`status ${target.status} → ${patch.status}`);
  }
  if (patch.monthlyRetainer !== undefined && patch.monthlyRetainer !== target.monthlyRetainer) {
    changes.push(`retainer ${formatCurrency(target.monthlyRetainer)} → ${formatCurrency(patch.monthlyRetainer)}`);
  }
  if (patch.accountManager !== undefined && patch.accountManager !== target.accountManager) {
    changes.push(`owner → ${patch.accountManager || "Unassigned"}`);
  }
  if (patch.notes !== undefined && patch.notes.trim() !== target.notes.trim()) {
    changes.push("notes updated");
  }
  if (changes.length === 0) return null;
  return `Updated client ${target.companyName}: ${changes.join(", ")}`;
}

export default function App() {
  const [surface, setSurface] = useState<AppSurface>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("view") === "public") return "public";
      if (params.get("autostart") === "1" || params.get("view") === "admin") return "admin";
      if (params.get("view") === "portal") return "portal";
    }
    return isSupabaseConfigured ? "admin" : "public";
  });

  const [activeModule, setActiveModule] = useState<AdminModule>("dashboard");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [integrationsOpen, setIntegrationsOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState("");
  const [searchFocused, setSearchFocused] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const loadedUserIdRef = useRef<string | null>(null);

  const [portalClientId, setPortalClientId] = useState<string>("cli-1");
  const [aiLeadId, setAiLeadId] = useState<string | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusMap>(DEFAULT_INTEGRATION_STATUS);
  const [toast, setToast] = useState<{ msg: string; tone: "info" | "success" | "error" } | null>(null);

  // Supabase Auth & DB lifecycle state
  const [authChecking, setAuthChecking] = useState<boolean>(isSupabaseConfigured);
  const [authProfile, setAuthProfile] = useState<ProfileRow | null>(null);
  const [profilesList, setProfilesList] = useState<ProfileRow[]>([]);
  const [missingPhase3Tables, setMissingPhase3Tables] = useState<string[]>([]);
  const [dbLoading, setDbLoading] = useState<boolean>(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [connCheck, setConnCheck] = useState<ConnectionCheckResult | null>(null);
  const [connTesting, setConnTesting] = useState<boolean>(false);

  const [state, setState] = useState<AgencyState>(() => {
    if (isSupabaseConfigured) {
      return EMPTY_AGENCY_STATE;
    }
    const saved = demoLocalRepository.load();
    return saved ?? INITIAL_DEMO_STATE;
  });

  // Only persist to browser localStorage when Supabase is NOT configured
  useEffect(() => {
    if (!isSupabaseConfigured) {
      demoLocalRepository.save(state);
    }
  }, [state]);

  useEffect(() => {
    fetchIntegrationStatus().then((status) =>
      setIntegrations({
        ...status,
        supabase: isSupabaseConfigured ? "configured" : status.supabase,
      })
    );
  }, []);

  // Load Supabase session & subscribe to auth changes when configured
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let active = true;
    const explicitPublic =
      typeof window !== "undefined" &&
      new URLSearchParams(window.location.search).get("view") === "public";

    getActiveSession().then(async ({ profile, error }) => {
      if (!active) return;
      if (error) setDbError(error);
      setAuthProfile(profile);
      setAuthChecking(false);
      if (profile) {
        if (!explicitPublic) {
          setSurface(profile.role === "client" ? "portal" : "admin");
        }
        if (profile.role === "client" && profile.client_id) {
          setPortalClientId(profile.client_id);
        }
        loadedUserIdRef.current = profile.id;
        setDbLoading(true);
        const loaded = await loadAgencyStateFromSupabase(profile.role, profile.client_id);
        if (!active) return;
        if (loaded.error) {
          setDbError(loaded.error);
        } else if (loaded.data) {
          setState(loaded.data);
          setMissingPhase3Tables(loaded.missingPhase3Tables ?? []);
          setDbError(null);
        }
        if (profile.role === "admin") {
          const profRes = await dbListProfiles();
          if (active && profRes.data) setProfilesList(profRes.data);
        }
        setDbLoading(false);
      } else {
        loadedUserIdRef.current = null;
      }
    });

    const unsubscribe = onSupabaseAuthChange(async (event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT" || !session) {
        loadedUserIdRef.current = null;
        setAuthProfile(null);
        setProfilesList([]);
        setMissingPhase3Tables([]);
        setDbError(null);
        setState(EMPTY_AGENCY_STATE);
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED") {
        const res = await fetchProfileForUser(session.user.id);
        if (!active) return;
        if (res.data) {
          setAuthProfile(res.data);
          setDbError(null);
          if (res.data.role === "client" && res.data.client_id) {
            setPortalClientId(res.data.client_id);
          }
          if (event === "SIGNED_IN") {
            if (!explicitPublic) {
              setSurface(res.data.role === "client" ? "portal" : "admin");
            }
            if (loadedUserIdRef.current !== res.data.id) {
              loadedUserIdRef.current = res.data.id;
              setDbLoading(true);
              const loaded = await loadAgencyStateFromSupabase(res.data.role, res.data.client_id);
              if (!active) return;
              if (loaded.error) {
                setDbError(loaded.error);
              } else if (loaded.data) {
                setState(loaded.data);
                setMissingPhase3Tables(loaded.missingPhase3Tables ?? []);
                setDbError(null);
              }
              if (res.data.role === "admin") {
                const profRes = await dbListProfiles();
                if (active && profRes.data) setProfilesList(profRes.data);
              }
              setDbLoading(false);
            }
          }
        } else if (res.error) {
          setAuthProfile(null);
          setDbError(res.error);
        }
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const refreshFromSupabase = async (profile: ProfileRow | null) => {
    if (!isSupabaseConfigured || !profile) return;
    setDbLoading(true);
    setDbError(null);
    const loaded = await loadAgencyStateFromSupabase(profile.role, profile.client_id);
    if (loaded.error) {
      setDbError(loaded.error);
    } else if (loaded.data) {
      setState(loaded.data);
      setMissingPhase3Tables(loaded.missingPhase3Tables ?? []);
      if (profile.role === "client" && profile.client_id) {
        setPortalClientId(profile.client_id);
      }
    }
    if (profile.role === "admin") {
      const profRes = await dbListProfiles();
      if (profRes.data) setProfilesList(profRes.data);
    }
    setDbLoading(false);
  };

  // Keyboard shortcut Cmd/Ctrl + K for global search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape") {
        setSearchFocused(false);
        setAlertsOpen(false);
        setProfileOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const showToast = (msg: string, tone: "info" | "success" | "error" = "info") => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 3800);
  };

  const canViewIntegrations = isSupabaseConfigured ? authProfile?.role === "admin" : true;

  const handleRunConnectionTest = async () => {
    setConnTesting(true);
    const res = await testSupabaseConnection();
    setConnCheck(res);
    setConnTesting(false);
  };

  // Run a real live check whenever an authorized admin opens the Integrations modal
  useEffect(() => {
    if (integrationsOpen && canViewIntegrations && isSupabaseConfigured && !connCheck && !connTesting) {
      void handleRunConnectionTest();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [integrationsOpen, canViewIntegrations]);

  const handleSignOut = async () => {
    setProfileOpen(false);
    const { error } = await signOutUser();
    if (error) {
      showToast(`Sign out failed: ${error}`, "error");
      return;
    }
    loadedUserIdRef.current = null;
    setAuthProfile(null);
    setProfilesList([]);
    setMissingPhase3Tables([]);
    setDbError(null);
    setState(EMPTY_AGENCY_STATE);
    setSurface(isSupabaseConfigured ? "admin" : "public");
    showToast("Signed out", "info");
  };

  const logActivity = (
    prev: AgencyState,
    type: AgencyState["activities"][number]["type"],
    summary: string,
    actor = "Agency Admin"
  ) => [
    {
      id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      summary,
      actor,
      timestamp: nowStamp(),
    },
    ...prev.activities,
  ];

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ label: string; meta: string; module: AdminModule }> = [];
    for (const nav of NAV_ITEMS) {
      if (nav.label.toLowerCase().includes(q)) {
        results.push({ label: nav.label, meta: "Module", module: nav.id });
      }
    }
    for (const lead of state.leads) {
      if (`${lead.company} ${lead.contactName}`.toLowerCase().includes(q)) {
        results.push({ label: lead.company, meta: `Lead · ${lead.stage}`, module: "crm" });
      }
    }
    for (const client of state.clients) {
      if (client.companyName.toLowerCase().includes(q)) {
        results.push({ label: client.companyName, meta: `Client · ${client.status}`, module: "clients" });
      }
    }
    for (const cmp of state.campaigns) {
      if (cmp.name.toLowerCase().includes(q)) {
        results.push({ label: cmp.name, meta: `Campaign · ${cmp.platform}`, module: "campaigns" });
      }
    }
    return results.slice(0, 7);
  }, [globalSearch, state.leads, state.clients, state.campaigns]);

  const handlePublicEnquiry = async (enquiry: {
    name: string;
    company: string;
    email: string;
    phone: string;
    industry: string;
    budget: string;
    message: string;
    website_url?: string;
    form_started_at?: number;
  }): Promise<{ ok: boolean; message?: string; error?: string }> => {
    const result = await submitEnquiryViaServer({
      company: enquiry.company,
      contact_name: enquiry.name,
      email: enquiry.email,
      phone: enquiry.phone,
      industry: enquiry.industry,
      notes: enquiry.message,
      budget: enquiry.budget,
      website_url: enquiry.website_url,
      form_started_at: enquiry.form_started_at,
    });

    if (!result.ok) {
      const errorMsg =
        result.error ??
        "Could not send enquiry to n8n webhook. Verify VITE_N8N_LEAD_WEBHOOK_URL and try again.";
      showToast(errorMsg, "error");
      return { ok: false, error: errorMsg };
    }

    if (result.acceptedSilently) {
      return {
        ok: true,
        message: "Thank you — your enquiry has been received.",
      };
    }

    const successMsg =
      "Enquiry validated and sent to your n8n webhook (HTTP " +
      (result.status ?? 200) +
      "). Please check your n8n execution log and Supabase leads table to confirm it was saved.";
    showToast("Enquiry sent to n8n webhook", "success");
    if (isSupabaseConfigured && authProfile?.role === "admin") {
      refreshFromSupabase(authProfile);
    }
    return { ok: true, message: successMsg };
  };

  const handleAddLead = async (
    lead: Omit<Lead, "id" | "createdAt" | "lastContactedAt">
  ): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const res = await dbInsertLead(lead);
      if (res.error || !res.data) {
        showToast(`Failed to create lead: ${res.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "lead",
        `Created lead ${res.data.company} in stage ${res.data.stage}`,
        authProfile?.full_name || "Admin"
      );
      setState((prev) => ({
        ...prev,
        leads: [res.data!, ...prev.leads],
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Lead saved to Supabase: ${res.data.company}`, "success");
      return true;
    }
    const created: Lead = {
      ...lead,
      id: `lead-${Date.now()}`,
      createdAt: todayIso(),
      lastContactedAt: todayIso(),
    };
    setState((prev) => ({
      ...prev,
      leads: [created, ...prev.leads],
      activities: logActivity(prev, "lead", `Created lead ${created.company} in stage ${created.stage}`),
    }));
    showToast(`Lead added: ${created.company}`, "success");
    return true;
  };

  const handleUpdateLead = async (leadId: string, patch: Partial<Lead>): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const target = state.leads.find((l) => l.id === leadId);
      const res = await dbUpdateLead(leadId, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update lead: ${res.error}`, "error");
        return false;
      }
      const summary = describeLeadChanges(target, patch);
      let nextAct: AgencyState["activities"][number] | null = null;
      if (summary) {
        const logRes = await dbInsertActivityLog(
          "lead",
          summary,
          authProfile?.full_name || "Admin"
        );
        nextAct = logRes.data;
      }
      setState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) => (l.id === leadId ? res.data! : l)),
        activities: nextAct ? [nextAct, ...prev.activities] : prev.activities,
      }));
      showToast("Lead updated", "success");
      return true;
    }
    setState((prev) => {
      const target = prev.leads.find((l) => l.id === leadId);
      const summary = describeLeadChanges(target, patch);
      return {
        ...prev,
        leads: prev.leads.map((l) => (l.id === leadId ? { ...l, ...patch } : l)),
        activities: summary ? logActivity(prev, "lead", summary) : prev.activities,
      };
    });
    showToast("Lead updated", "success");
    return true;
  };

  const handleDeleteLead = async (leadId: string): Promise<boolean> => {
    const target = state.leads.find((l) => l.id === leadId);
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteLead(leadId);
      if (error) {
        showToast(`Failed to delete lead: ${error}`, "error");
        return false;
      }
      const logRes = target
        ? await dbInsertActivityLog(
            "lead",
            `Deleted lead ${target.company}`,
            authProfile?.full_name || "Admin"
          )
        : { data: null };
      setState((prev) => ({
        ...prev,
        leads: prev.leads.filter((l) => l.id !== leadId),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Lead deleted", "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      leads: prev.leads.filter((l) => l.id !== leadId),
      activities: target
        ? logActivity(prev, "lead", `Deleted lead ${target.company}`)
        : prev.activities,
    }));
    showToast("Lead deleted", "success");
    return true;
  };

  const handleConvertLeadToClient = async (lead: Lead): Promise<boolean> => {
    const ok = await handleAddClient({
      companyName: lead.company,
      primaryContact: lead.contactName,
      email: lead.email,
      phone: lead.phone,
      industry: lead.industry || "General",
      website: "",
      services: ["Paid Acquisition"],
      monthlyRetainer: lead.estimatedValue > 0 ? lead.estimatedValue : 0,
      status: "Onboarding",
      accountManager: authProfile?.full_name || "Agency Admin",
      notes: `Converted from CRM lead (${lead.source}). ${lead.notes}`.trim(),
    });
    if (!ok) return false;
    await handleUpdateLead(lead.id, { stage: "Won" });
    showToast(`Converted ${lead.company} to client`, "success");
    return true;
  };

  const handleAddClient = async (client: Omit<Client, "id" | "joinedDate">): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const res = await dbInsertClient(client);
      if (res.error || !res.data) {
        showToast(`Failed to create client: ${res.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "client",
        `Added client profile: ${res.data.companyName}`,
        authProfile?.full_name || "Admin",
        res.data.id
      );
      setState((prev) => ({
        ...prev,
        clients: [res.data!, ...prev.clients],
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Client saved to Supabase: ${res.data.companyName}`, "success");
      return true;
    }
    const created: Client = { ...client, id: `cli-${Date.now()}`, joinedDate: todayIso() };
    setState((prev) => ({
      ...prev,
      clients: [created, ...prev.clients],
      activities: logActivity(prev, "client", `Added client profile: ${created.companyName}`),
    }));
    showToast(`Client added: ${created.companyName}`, "success");
    return true;
  };

  const handleUpdateClient = async (clientId: string, patch: Partial<Client>): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const target = state.clients.find((c) => c.id === clientId);
      const res = await dbUpdateClient(clientId, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update client: ${res.error}`, "error");
        return false;
      }
      const summary = describeClientChanges(target, patch);
      let nextAct: AgencyState["activities"][number] | null = null;
      if (summary) {
        const logRes = await dbInsertActivityLog(
          "client",
          summary,
          authProfile?.full_name || "Admin",
          clientId
        );
        nextAct = logRes.data;
      }
      setState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === clientId ? res.data! : c)),
        activities: nextAct ? [nextAct, ...prev.activities] : prev.activities,
      }));
      showToast("Client updated", "success");
      return true;
    }
    setState((prev) => {
      const target = prev.clients.find((c) => c.id === clientId);
      const summary = describeClientChanges(target, patch);
      return {
        ...prev,
        clients: prev.clients.map((c) => (c.id === clientId ? { ...c, ...patch } : c)),
        activities: summary ? logActivity(prev, "client", summary) : prev.activities,
      };
    });
    showToast("Client updated", "success");
    return true;
  };

  const handleDeleteClient = async (clientId: string): Promise<boolean> => {
    const target = state.clients.find((c) => c.id === clientId);
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteClient(clientId);
      if (error) {
        showToast(`Failed to delete client: ${error}`, "error");
        return false;
      }
      const logRes = target
        ? await dbInsertActivityLog(
            "client",
            `Deleted client ${target.companyName}`,
            authProfile?.full_name || "Admin"
          )
        : { data: null };
      setState((prev) => ({
        ...prev,
        clients: prev.clients.filter((c) => c.id !== clientId),
        campaigns: prev.campaigns.filter((c) => c.clientId !== clientId),
        proposals: prev.proposals.filter((p) => p.clientId !== clientId),
        invoices: prev.invoices.filter((i) => i.clientId !== clientId),
        serviceRequests: prev.serviceRequests.filter((r) => r.clientId !== clientId),
        clientReports: prev.clientReports.filter((r) => r.clientId !== clientId),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Client deleted", "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      clients: prev.clients.filter((c) => c.id !== clientId),
      campaigns: prev.campaigns.filter((c) => c.clientId !== clientId),
      proposals: prev.proposals.filter((p) => p.clientId !== clientId),
      invoices: prev.invoices.filter((i) => i.clientId !== clientId),
      serviceRequests: prev.serviceRequests.filter((r) => r.clientId !== clientId),
      clientReports: prev.clientReports.filter((r) => r.clientId !== clientId),
      activities: target
        ? logActivity(prev, "client", `Deleted client ${target.companyName}`)
        : prev.activities,
    }));
    showToast("Client deleted", "success");
    return true;
  };

  const handleLinkProfile = async (
    profileId: string,
    clientId: string | null
  ): Promise<boolean> => {
    if (!isSupabaseConfigured) {
      showToast("Profile linking is active when connected to Supabase.", "info");
      return false;
    }
    const res = await dbLinkProfileToClient(profileId, clientId);
    if (res.error || !res.data) {
      showToast(`Failed to link profile: ${res.error}`, "error");
      return false;
    }
    setProfilesList((prev) => prev.map((p) => (p.id === profileId ? res.data! : p)));
    await dbInsertActivityLog(
      "client",
      `Linked portal account ${res.data.email} ${clientId ? "to client" : "(unlinked)"}`,
      authProfile?.full_name || "Admin",
      clientId
    );
    showToast(clientId ? "Account linked to client" : "Account unlinked", "success");
    return true;
  };

  const handleUpdateServiceRequestStatus = async (
    id: string,
    status: ServiceRequestStatus
  ): Promise<boolean> => {
    const target = state.serviceRequests.find((r) => r.id === id);
    if (isSupabaseConfigured) {
      const { error } = await dbUpdateServiceRequestStatus(id, status);
      if (error) {
        showToast(`Failed to update request status: ${error}`, "error");
        return false;
      }
      const logRes = target
        ? await dbInsertActivityLog(
            "client",
            `Updated service request "${target.title}" → ${status}`,
            authProfile?.full_name || "Admin",
            target.clientId
          )
        : { data: null };
      setState((prev) => ({
        ...prev,
        serviceRequests: prev.serviceRequests.map((r) => (r.id === id ? { ...r, status } : r)),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Request marked ${status}`, "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      serviceRequests: prev.serviceRequests.map((r) => (r.id === id ? { ...r, status } : r)),
      activities: target
        ? logActivity(prev, "client", `Updated service request "${target.title}" → ${status}`)
        : prev.activities,
    }));
    showToast(`Request marked ${status}`, "success");
    return true;
  };

  const handleCreateReport = async (report: Omit<ClientReport, "id">): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const res = await dbInsertClientReport(report);
      if (res.error || !res.data) {
        showToast(`Failed to publish report: ${res.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "client",
        `Published ${report.period} client report`,
        authProfile?.full_name || "Admin",
        report.clientId
      );
      setState((prev) => ({
        ...prev,
        clientReports: [res.data!, ...prev.clientReports],
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Client report published", "success");
      return true;
    }
    const created: ClientReport = { ...report, id: `rep-${Date.now()}` };
    setState((prev) => ({
      ...prev,
      clientReports: [created, ...prev.clientReports],
      activities: logActivity(prev, "client", `Published ${report.period} client report`),
    }));
    showToast("Client report published", "success");
    return true;
  };

  const handleDeleteReport = async (id: string): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteClientReport(id);
      if (error) {
        showToast(`Failed to delete report: ${error}`, "error");
        return false;
      }
    }
    setState((prev) => ({
      ...prev,
      clientReports: prev.clientReports.filter((r) => r.id !== id),
    }));
    showToast("Report deleted", "success");
    return true;
  };

  const handleCreateCampaign = async (
    cmp: Omit<Campaign, "id" | "lastModifiedAt" | "spend" | "leads" | "clicks" | "impressions">
  ): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const res = await dbInsertCampaign(cmp);
      if (res.error || !res.data) {
        showToast(`Failed to create campaign: ${res.error}`, "error");
        return false;
      }
      const aprRes = await dbInsertApproval({
        type: "campaign_launch",
        title: `Launch: ${res.data.name}`,
        summary: `New ${res.data.platform} campaign draft awaiting human launch approval (${formatCurrency(res.data.budget)}/mo budget).`,
        requestedBy: authProfile?.full_name || "Admin",
        status: "Pending",
        targetId: res.data.id,
        proposedValue: `${formatCurrency(res.data.budget)}/mo · Active`,
      });
      const logRes = await dbInsertActivityLog(
        "campaign",
        `Created campaign draft "${res.data.name}" and queued for launch approval`,
        authProfile?.full_name || "Admin",
        res.data.clientId
      );
      setState((prev) => ({
        ...prev,
        campaigns: [res.data!, ...prev.campaigns],
        approvals: aprRes.data ? [aprRes.data, ...prev.approvals] : prev.approvals,
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Campaign saved & queued for approval", "success");
      return true;
    }
    const id = `cmp-${Date.now()}`;
    const created: Campaign = {
      ...cmp,
      id,
      spend: 0,
      leads: 0,
      clicks: 0,
      impressions: 0,
      lastModifiedAt: todayIso(),
    };
    setState((prev) => ({
      ...prev,
      campaigns: [created, ...prev.campaigns],
      approvals: [
        {
          id: `apr-${Date.now()}`,
          type: "campaign_launch",
          title: `Launch: ${created.name}`,
          summary: `New ${created.platform} campaign draft awaiting human launch approval (${formatCurrency(created.budget)}/mo budget).`,
          requestedBy: "Agency Admin",
          requestedAt: nowStamp(),
          status: "Pending",
          targetId: id,
          proposedValue: `${formatCurrency(created.budget)}/mo · Active`,
        },
        ...prev.approvals,
      ],
      activities: logActivity(prev, "campaign", `Created campaign draft "${created.name}" and queued for launch approval`),
    }));
    showToast("Campaign queued for human approval", "success");
    return true;
  };

  const handleUpdateCampaign = async (
    campaignId: string,
    patch: Partial<Omit<Campaign, "id" | "lastModifiedAt">>
  ): Promise<boolean> => {
    const target = state.campaigns.find((c) => c.id === campaignId);
    if (isSupabaseConfigured) {
      const res = await dbUpdateCampaign(campaignId, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update campaign: ${res.error}`, "error");
        return false;
      }
      const logRes = target
        ? await dbInsertActivityLog(
            "campaign",
            `Updated campaign "${res.data.name}" details/metrics`,
            authProfile?.full_name || "Admin",
            res.data.clientId
          )
        : { data: null };
      setState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => (c.id === campaignId ? res.data! : c)),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Campaign updated", "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      campaigns: prev.campaigns.map((c) =>
        c.id === campaignId ? { ...c, ...patch, lastModifiedAt: todayIso() } : c
      ),
      activities: target
        ? logActivity(prev, "campaign", `Updated campaign "${target.name}" details/metrics`)
        : prev.activities,
    }));
    showToast("Campaign updated", "success");
    return true;
  };

  const handleDeleteCampaign = async (campaignId: string): Promise<boolean> => {
    const target = state.campaigns.find((c) => c.id === campaignId);
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteCampaign(campaignId);
      if (error) {
        showToast(`Failed to delete campaign: ${error}`, "error");
        return false;
      }
      const logRes = target
        ? await dbInsertActivityLog(
            "campaign",
            `Deleted campaign "${target.name}"`,
            authProfile?.full_name || "Admin",
            target.clientId
          )
        : { data: null };
      setState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.filter((c) => c.id !== campaignId),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Campaign deleted", "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      campaigns: prev.campaigns.filter((c) => c.id !== campaignId),
      activities: target
        ? logActivity(prev, "campaign", `Deleted campaign "${target.name}"`)
        : prev.activities,
    }));
    showToast("Campaign deleted", "success");
    return true;
  };

  const handleQueueBudgetApproval = async (
    campaignId: string,
    newBudget: number,
    note: string
  ): Promise<boolean> => {
    const target = state.campaigns.find((c) => c.id === campaignId);
    if (!target) return false;
    const summary = `Requested budget change for "${target.name}": ${formatCurrency(target.budget)} → ${formatCurrency(newBudget)}${note ? ` (${note})` : ""}`;
    if (isSupabaseConfigured) {
      const aprRes = await dbInsertApproval({
        type: "budget_change",
        title: `Budget Change: ${target.name}`,
        summary,
        requestedBy: authProfile?.full_name || "Admin",
        status: "Pending",
        targetId: campaignId,
        proposedValue: String(newBudget),
      });
      if (aprRes.error || !aprRes.data) {
        showToast(`Failed to queue budget approval: ${aprRes.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "approval",
        `Queued ${summary}`,
        authProfile?.full_name || "Admin",
        target.clientId
      );
      setState((prev) => ({
        ...prev,
        approvals: [aprRes.data!, ...prev.approvals],
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Budget change queued in Human Approval Queue", "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      approvals: [
        {
          id: `apr-${Date.now()}`,
          type: "budget_change",
          title: `Budget Change: ${target.name}`,
          summary,
          requestedBy: "Agency Admin",
          requestedAt: nowStamp(),
          status: "Pending",
          targetId: campaignId,
          proposedValue: String(newBudget),
        },
        ...prev.approvals,
      ],
      activities: logActivity(prev, "approval", `Queued ${summary}`),
    }));
    showToast("Budget change queued for approval", "success");
    return true;
  };

  const handleQueueStatusApproval = async (
    campaignId: string,
    newStatus: CampaignStatus,
    note: string
  ): Promise<boolean> => {
    const target = state.campaigns.find((c) => c.id === campaignId);
    if (!target) return false;
    const summary = `Requested status change for "${target.name}": ${target.status} → ${newStatus}${note ? ` (${note})` : ""}`;
    if (isSupabaseConfigured) {
      const aprRes = await dbInsertApproval({
        type: "campaign_launch",
        title: `Status Change: ${target.name} → ${newStatus}`,
        summary,
        requestedBy: authProfile?.full_name || "Admin",
        status: "Pending",
        targetId: campaignId,
        proposedValue: `Status:${newStatus}`,
      });
      if (aprRes.error || !aprRes.data) {
        showToast(`Failed to queue status approval: ${aprRes.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "approval",
        `Queued ${summary}`,
        authProfile?.full_name || "Admin",
        target.clientId
      );
      setState((prev) => ({
        ...prev,
        approvals: [aprRes.data!, ...prev.approvals],
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast("Status change queued in Human Approval Queue", "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      approvals: [
        {
          id: `apr-${Date.now()}`,
          type: "campaign_launch",
          title: `Status Change: ${target.name} → ${newStatus}`,
          summary,
          requestedBy: "Agency Admin",
          requestedAt: nowStamp(),
          status: "Pending",
          targetId: campaignId,
          proposedValue: `Status:${newStatus}`,
        },
        ...prev.approvals,
      ],
      activities: logActivity(prev, "approval", `Queued ${summary}`),
    }));
    showToast("Status change queued for approval", "success");
    return true;
  };

  const handleResolveApproval = (
    approvalId: string,
    decision: "Approved" | "Rejected",
    reviewerNote: string
  ) => {
    const item = state.approvals.find((a) => a.id === approvalId);
    const parseApprovedStatus = (val?: string): CampaignStatus => {
      if (val && val.startsWith("Status:")) {
        const s = val.slice("Status:".length) as CampaignStatus;
        if (s === "Active" || s === "Paused" || s === "Draft" || s === "Pending Approval") return s;
      }
      return "Active";
    };
    if (isSupabaseConfigured && item) {
      dbResolveApproval(approvalId, decision, authProfile?.full_name || "Admin").then(async ({ error }) => {
        if (error) {
          showToast(`Failed to resolve approval: ${error}`, "error");
          return;
        }
        if (decision === "Approved" && item.targetId) {
          if (item.type === "campaign_launch") {
            await dbUpdateCampaign(item.targetId, { status: parseApprovedStatus(item.proposedValue) });
          } else if (item.type === "budget_change" && item.proposedValue) {
            const parsed = Number(item.proposedValue.replace(/[^0-9.]/g, ""));
            if (parsed > 0) await dbUpdateCampaign(item.targetId, { budget: parsed });
          }
        }
        await dbInsertActivityLog(
          "approval",
          `${decision}: ${item.title}${reviewerNote ? ` — ${reviewerNote}` : ""}`,
          authProfile?.full_name || "Admin"
        );
        await refreshFromSupabase(authProfile);
        showToast(`Approval ${decision.toLowerCase()}`, "success");
      });
      return;
    }
    setState((prev) => {
      const it = prev.approvals.find((a) => a.id === approvalId);
      if (!it) return prev;
      let nextCampaigns = prev.campaigns;
      if (decision === "Approved" && it.targetId) {
        if (it.type === "campaign_launch") {
          const nextStatus = parseApprovedStatus(it.proposedValue);
          nextCampaigns = nextCampaigns.map((c) =>
            c.id === it.targetId ? { ...c, status: nextStatus, lastModifiedAt: todayIso() } : c
          );
        } else if (it.type === "budget_change" && it.proposedValue) {
          const parsed = Number(it.proposedValue.replace(/[^0-9.]/g, ""));
          if (parsed > 0) {
            nextCampaigns = nextCampaigns.map((c) =>
              c.id === it.targetId ? { ...c, budget: parsed, lastModifiedAt: todayIso() } : c
            );
          }
        }
      }
      return {
        ...prev,
        campaigns: nextCampaigns,
        approvals: prev.approvals.map((a) =>
          a.id === approvalId
            ? { ...a, status: decision, reviewedBy: "Rohan Mehta", reviewedAt: nowStamp() }
            : a
        ),
        activities: logActivity(
          prev,
          "approval",
          `${decision}: ${it.title}${reviewerNote ? ` — ${reviewerNote}` : ""}`
        ),
      };
    });
    showToast(`Approval ${decision.toLowerCase()}`, "success");
  };

  const handleToggleTask = (taskId: string) => {
    const target = state.tasks.find((t) => t.id === taskId);
    if (isSupabaseConfigured && target) {
      const nextCompleted = !target.completed;
      dbToggleTask(taskId, nextCompleted).then(({ error }) => {
        if (error) {
          showToast(`Failed to update task: ${error}`, "error");
          return;
        }
        setState((prev) => ({
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: nextCompleted } : t)),
        }));
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, completed: !t.completed } : t)),
    }));
  };

  const handleAddTask = (
    title: string,
    category: AgencyState["tasks"][number]["category"],
    dueDate: string,
    priority: AgencyState["tasks"][number]["priority"]
  ) => {
    if (isSupabaseConfigured) {
      dbInsertTask({ title, category, dueDate, priority, completed: false }).then((res) => {
        if (res.error || !res.data) {
          showToast(`Failed to save task: ${res.error}`, "error");
          return;
        }
        setState((prev) => ({ ...prev, tasks: [res.data!, ...prev.tasks] }));
        showToast("Task saved to Supabase", "success");
      });
      return;
    }
    setState((prev) => ({
      ...prev,
      tasks: [
        { id: `tsk-${Date.now()}`, title, category, dueDate, priority, completed: false },
        ...prev.tasks,
      ],
    }));
    showToast("Task added to schedule", "success");
  };

  const handleCreateProposal = async (
    proposal: Omit<Proposal, "id" | "number" | "createdAt">
  ): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const numRes = await dbGetNextProposalNumber();
      if (numRes.error || !numRes.data) {
        showToast(`Failed to generate proposal number: ${numRes.error}`, "error");
        return false;
      }
      const res = await dbInsertProposal({ ...proposal, number: numRes.data });
      if (res.error || !res.data) {
        showToast(`Failed to create proposal: ${res.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "billing",
        `Created proposal ${res.data.number}: ${res.data.title}`,
        authProfile?.full_name || "Admin",
        res.data.clientId
      );
      setState((prev) => ({
        ...prev,
        proposals: [res.data!, ...prev.proposals],
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Proposal ${res.data.number} saved`, "success");
      return true;
    }
    const number = nextMonotonicDocNumber(
      "PRP",
      state.proposals.map((p) => p.number),
      44
    );
    const created: Proposal = { ...proposal, id: `prp-${Date.now()}`, number, createdAt: todayIso() };
    setState((prev) => ({
      ...prev,
      proposals: [created, ...prev.proposals],
      activities: logActivity(prev, "billing", `Created proposal ${number}: ${created.title}`),
    }));
    showToast(`Proposal ${number} created`, "success");
    return true;
  };

  const handleUpdateProposal = async (
    id: string,
    patch: Partial<Omit<Proposal, "id" | "number" | "createdAt">>
  ): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const res = await dbUpdateProposal(id, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update proposal: ${res.error}`, "error");
        return false;
      }
      const logRes = await dbInsertActivityLog(
        "billing",
        `Updated proposal ${res.data.number}: ${res.data.title}`,
        authProfile?.full_name || "Admin",
        res.data.clientId
      );
      setState((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) => (p.id === id ? res.data! : p)),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Updated ${res.data.number}`, "success");
      return true;
    }
    setState((prev) => ({
      ...prev,
      proposals: prev.proposals.map((p) => (p.id === id ? { ...p, ...patch } : p)),
    }));
    showToast("Proposal updated", "success");
    return true;
  };

  const handleDeleteProposal = async (id: string): Promise<boolean> => {
    const target = state.proposals.find((p) => p.id === id);
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteProposal(id);
      if (error) {
        showToast(`Failed to delete proposal: ${error}`, "error");
        return false;
      }
      if (target) {
        await dbInsertActivityLog(
          "billing",
          `Deleted proposal ${target.number}`,
          authProfile?.full_name || "Admin",
          target.clientId
        );
      }
    }
    setState((prev) => ({
      ...prev,
      proposals: prev.proposals.filter((p) => p.id !== id),
    }));
    showToast("Proposal deleted", "success");
    return true;
  };

  const handleUpdateProposalStatus = async (
    id: string,
    status: ProposalStatus
  ): Promise<boolean> => {
    const target = state.proposals.find((p) => p.id === id);
    if (isSupabaseConfigured) {
      const { error } = await dbUpdateProposalStatus(id, status);
      if (error) {
        showToast(`Failed to update proposal: ${error}`, "error");
        return false;
      }
      const logRes =
        target && target.status !== status
          ? await dbInsertActivityLog(
              "billing",
              `Updated proposal ${target.number} status: ${target.status} → ${status}`,
              authProfile?.full_name || "Admin",
              target.clientId
            )
          : { data: null };
      setState((prev) => ({
        ...prev,
        proposals: prev.proposals.map((p) => (p.id === id ? { ...p, status } : p)),
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      return true;
    }
    setState((prev) => {
      const t = prev.proposals.find((p) => p.id === id);
      return {
        ...prev,
        proposals: prev.proposals.map((p) => (p.id === id ? { ...p, status } : p)),
        activities:
          t && t.status !== status
            ? logActivity(prev, "billing", `Updated proposal ${t.number} status: ${t.status} → ${status}`)
            : prev.activities,
      };
    });
    return true;
  };

  const handleConvertProposalToInvoice = async (proposalId: string): Promise<boolean> => {
    const prp = state.proposals.find((p) => p.id === proposalId);
    if (!prp) return false;
    const total = calculateTotalLineItems(prp.lineItems, prp.taxRate).total;
    if (isSupabaseConfigured) {
      const numRes = await dbGetNextInvoiceNumber();
      if (numRes.error || !numRes.data) {
        showToast(`Failed to generate invoice number: ${numRes.error}`, "error");
        return false;
      }
      const res = await dbInsertInvoice({
        number: numRes.data,
        clientId: prp.clientId,
        proposalId: prp.id,
        title: prp.title,
        lineItems: prp.lineItems,
        taxRate: prp.taxRate,
        dueDate: "2027-01-25",
        status: "Draft",
      });
      if (res.error || !res.data) {
        showToast(`Failed to convert proposal: ${res.error}`, "error");
        return false;
      }
      const histRes = await dbInsertInvoicePaymentHistory({
        invoiceId: res.data.id,
        previousStatus: null,
        newStatus: "Draft",
        note: `Created from proposal ${prp.number}`,
        changedBy: authProfile?.full_name || "Admin",
      });
      const logRes = await dbInsertActivityLog(
        "billing",
        `Converted ${prp.number} to draft invoice ${res.data.number} (${formatCurrency(total)})`,
        authProfile?.full_name || "Admin",
        prp.clientId
      );
      setState((prev) => ({
        ...prev,
        invoices: [res.data!, ...prev.invoices],
        invoicePaymentHistory: histRes.data
          ? [histRes.data, ...prev.invoicePaymentHistory]
          : prev.invoicePaymentHistory,
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Created invoice ${res.data.number}`, "success");
      return true;
    }
    const number = nextMonotonicDocNumber(
      "INV",
      state.invoices.map((i) => i.number),
      113
    );
    const created: Invoice = {
      id: `inv-${Date.now()}`,
      number,
      clientId: prp.clientId,
      proposalId: prp.id,
      title: prp.title,
      lineItems: prp.lineItems,
      taxRate: prp.taxRate,
      issuedDate: todayIso(),
      dueDate: "2027-01-25",
      status: "Draft",
    };
    const hist: InvoicePaymentHistoryItem = {
      id: `hist-${Date.now()}`,
      invoiceId: created.id,
      previousStatus: null,
      newStatus: "Draft",
      note: `Created from proposal ${prp.number}`,
      changedBy: "Agency Admin",
      createdAt: nowStamp(),
    };
    setState((prev) => ({
      ...prev,
      invoices: [created, ...prev.invoices],
      invoicePaymentHistory: [hist, ...prev.invoicePaymentHistory],
      activities: logActivity(prev, "billing", `Converted ${prp.number} to draft invoice ${number} (${formatCurrency(total)})`),
    }));
    showToast(`Created draft invoice ${number}`, "success");
    return true;
  };

  const handleCreateInvoice = async (
    invoice: Omit<Invoice, "id" | "number" | "issuedDate">
  ): Promise<boolean> => {
    if (isSupabaseConfigured) {
      const numRes = await dbGetNextInvoiceNumber();
      if (numRes.error || !numRes.data) {
        showToast(`Failed to generate invoice number: ${numRes.error}`, "error");
        return false;
      }
      const res = await dbInsertInvoice({ ...invoice, number: numRes.data });
      if (res.error || !res.data) {
        showToast(`Failed to create invoice: ${res.error}`, "error");
        return false;
      }
      const histRes = await dbInsertInvoicePaymentHistory({
        invoiceId: res.data.id,
        previousStatus: null,
        newStatus: res.data.status,
        paidAt: res.data.status === "Paid" ? todayIso() : null,
        note: "Invoice created",
        changedBy: authProfile?.full_name || "Admin",
      });
      const logRes = await dbInsertActivityLog(
        "billing",
        `Created invoice ${res.data.number}: ${res.data.title}`,
        authProfile?.full_name || "Admin",
        res.data.clientId
      );
      setState((prev) => ({
        ...prev,
        invoices: [res.data!, ...prev.invoices],
        invoicePaymentHistory: histRes.data
          ? [histRes.data, ...prev.invoicePaymentHistory]
          : prev.invoicePaymentHistory,
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Invoice ${res.data.number} saved`, "success");
      return true;
    }
    const number = nextMonotonicDocNumber(
      "INV",
      state.invoices.map((i) => i.number),
      113
    );
    const created: Invoice = { ...invoice, id: `inv-${Date.now()}`, number, issuedDate: todayIso() };
    const hist: InvoicePaymentHistoryItem = {
      id: `hist-${Date.now()}`,
      invoiceId: created.id,
      previousStatus: null,
      newStatus: created.status,
      paidAt: created.status === "Paid" ? todayIso() : undefined,
      note: "Invoice created",
      changedBy: "Agency Admin",
      createdAt: nowStamp(),
    };
    setState((prev) => ({
      ...prev,
      invoices: [created, ...prev.invoices],
      invoicePaymentHistory: [hist, ...prev.invoicePaymentHistory],
      activities: logActivity(prev, "billing", `Created invoice ${number}: ${created.title}`),
    }));
    showToast(`Invoice ${number} created`, "success");
    return true;
  };

  const handleUpdateInvoice = async (
    id: string,
    patch: Partial<Omit<Invoice, "id" | "number" | "issuedDate">>
  ): Promise<boolean> => {
    const target = state.invoices.find((i) => i.id === id);
    if (isSupabaseConfigured) {
      const res = await dbUpdateInvoice(id, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update invoice: ${res.error}`, "error");
        return false;
      }
      let nextHist: InvoicePaymentHistoryItem | null = null;
      if (target && patch.status && patch.status !== target.status) {
        const histRes = await dbInsertInvoicePaymentHistory({
          invoiceId: id,
          previousStatus: target.status,
          newStatus: patch.status,
          paidAt: patch.status === "Paid" ? todayIso() : null,
          note: "Updated via invoice editor",
          changedBy: authProfile?.full_name || "Admin",
        });
        nextHist = histRes.data;
      }
      const logRes = await dbInsertActivityLog(
        "billing",
        `Updated invoice ${res.data.number}: ${res.data.title}`,
        authProfile?.full_name || "Admin",
        res.data.clientId
      );
      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((i) => (i.id === id ? res.data! : i)),
        invoicePaymentHistory: nextHist
          ? [nextHist, ...prev.invoicePaymentHistory]
          : prev.invoicePaymentHistory,
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(`Updated ${res.data.number}`, "success");
      return true;
    }
    setState((prev) => {
      const t = prev.invoices.find((i) => i.id === id);
      const nextStatus = patch.status ?? t?.status ?? "Draft";
      const histItem: InvoicePaymentHistoryItem | null =
        t && patch.status && patch.status !== t.status
          ? {
              id: `hist-${Date.now()}`,
              invoiceId: id,
              previousStatus: t.status,
              newStatus: patch.status,
              paidAt: patch.status === "Paid" ? todayIso() : undefined,
              note: "Updated via invoice editor",
              changedBy: "Agency Admin",
              createdAt: nowStamp(),
            }
          : null;
      return {
        ...prev,
        invoices: prev.invoices.map((i) =>
          i.id === id
            ? {
                ...i,
                ...patch,
                paidAt: nextStatus === "Paid" ? (patch.paidAt ?? i.paidAt ?? todayIso()) : undefined,
              }
            : i
        ),
        invoicePaymentHistory: histItem
          ? [histItem, ...prev.invoicePaymentHistory]
          : prev.invoicePaymentHistory,
      };
    });
    showToast("Invoice updated", "success");
    return true;
  };

  const handleDeleteInvoice = async (id: string): Promise<boolean> => {
    const target = state.invoices.find((i) => i.id === id);
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteInvoice(id);
      if (error) {
        showToast(`Failed to delete invoice: ${error}`, "error");
        return false;
      }
      if (target) {
        await dbInsertActivityLog(
          "billing",
          `Deleted invoice ${target.number}`,
          authProfile?.full_name || "Admin",
          target.clientId
        );
      }
    }
    setState((prev) => ({
      ...prev,
      invoices: prev.invoices.filter((i) => i.id !== id),
      invoicePaymentHistory: prev.invoicePaymentHistory.filter((h) => h.invoiceId !== id),
    }));
    showToast("Invoice deleted", "success");
    return true;
  };

  const handleUpdateInvoiceStatus = async (
    id: string,
    status: InvoiceStatus
  ): Promise<boolean> => {
    const target = state.invoices.find((i) => i.id === id);
    const clearedPaidAt = target?.status === "Paid" && status !== "Paid";
    const paidAtVal = status === "Paid" ? todayIso() : undefined;
    if (isSupabaseConfigured) {
      const { error } = await dbUpdateInvoiceStatus(id, status, paidAtVal);
      if (error) {
        showToast(`Failed to update invoice: ${error}`, "error");
        return false;
      }
      let nextHist: InvoicePaymentHistoryItem | null = null;
      if (target && target.status !== status) {
        const histRes = await dbInsertInvoicePaymentHistory({
          invoiceId: id,
          previousStatus: target.status,
          newStatus: status,
          paidAt: paidAtVal ?? null,
          note: clearedPaidAt ? "Cleared paid date" : "Status updated",
          changedBy: authProfile?.full_name || "Admin",
        });
        nextHist = histRes.data;
      }
      const summary = target
        ? clearedPaidAt
          ? `Updated invoice ${target.number} status: Paid → ${status} (cleared paid date)`
          : `Updated invoice ${target.number} status: ${target.status} → ${status}`
        : null;
      const logRes =
        summary && target
          ? await dbInsertActivityLog(
              "billing",
              summary,
              authProfile?.full_name || "Admin",
              target.clientId
            )
          : { data: null };
      setState((prev) => ({
        ...prev,
        invoices: prev.invoices.map((i) =>
          i.id === id ? { ...i, status, paidAt: paidAtVal } : i
        ),
        invoicePaymentHistory: nextHist
          ? [nextHist, ...prev.invoicePaymentHistory]
          : prev.invoicePaymentHistory,
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      return true;
    }
    setState((prev) => {
      const t = prev.invoices.find((i) => i.id === id);
      const summary = t
        ? t.status === "Paid" && status !== "Paid"
          ? `Updated invoice ${t.number} status: Paid → ${status} (cleared paid date)`
          : `Updated invoice ${t.number} status: ${t.status} → ${status}`
        : null;
      const histItem: InvoicePaymentHistoryItem | null =
        t && t.status !== status
          ? {
              id: `hist-${Date.now()}`,
              invoiceId: id,
              previousStatus: t.status,
              newStatus: status,
              paidAt: paidAtVal,
              note: t.status === "Paid" && status !== "Paid" ? "Cleared paid date" : "Status updated",
              changedBy: "Agency Admin",
              createdAt: nowStamp(),
            }
          : null;
      return {
        ...prev,
        invoices: prev.invoices.map((i) =>
          i.id === id ? { ...i, status, paidAt: paidAtVal } : i
        ),
        invoicePaymentHistory: histItem
          ? [histItem, ...prev.invoicePaymentHistory]
          : prev.invoicePaymentHistory,
        activities: summary ? logActivity(prev, "billing", summary) : prev.activities,
      };
    });
    return true;
  };

  const handleSaveAiDraft = async (draft: Omit<AiDraft, "id" | "createdAt">) => {
    if (isSupabaseConfigured) {
      const res = await dbInsertAiDraft(draft);
      if (res.error || !res.data) {
        showToast(`Failed to save AI draft: ${res.error}`, "error");
        return;
      }
      let nextApr = null;
      if (res.data.status === "Pending Approval") {
        const aprRes = await dbInsertApproval({
          type: "outreach_send",
          title: `Review Draft: ${res.data.recipient}`,
          summary: `AI Sales Assistant draft (${res.data.source === "live_gemini" ? "Gemini" : "Demo Sample"}) waiting for human review.`,
          requestedBy: "AI Sales Assistant",
          status: "Pending",
          targetId: res.data.id,
          proposedValue: "Outreach draft",
        });
        nextApr = aprRes.data;
      }
      const logRes = await dbInsertActivityLog(
        "ai",
        `${res.data.status === "Approved" ? "Approved" : "Queued"} sales draft for ${res.data.recipient}`,
        authProfile?.full_name || "Admin"
      );
      setState((prev) => ({
        ...prev,
        aiDrafts: [res.data!, ...prev.aiDrafts],
        approvals: nextApr ? [nextApr, ...prev.approvals] : prev.approvals,
        activities: logRes.data ? [logRes.data, ...prev.activities] : prev.activities,
      }));
      showToast(
        res.data.status === "Approved" ? "Draft approved & saved to Supabase" : "Draft queued for approval",
        "success"
      );
      return;
    }
    const created: AiDraft = { ...draft, id: `drf-${Date.now()}`, createdAt: nowStamp() };
    setState((prev) => ({
      ...prev,
      aiDrafts: [created, ...prev.aiDrafts],
      approvals:
        created.status === "Pending Approval"
          ? [
              {
                id: `apr-${Date.now()}`,
                type: "outreach_send",
                title: `Review Draft: ${created.recipient}`,
                summary: `AI Sales Assistant draft (${created.source === "live_gemini" ? "Gemini" : "Demo Sample"}) waiting for human review.`,
                requestedBy: "AI Sales Assistant",
                requestedAt: nowStamp(),
                status: "Pending",
                proposedValue: "Outreach draft",
              },
              ...prev.approvals,
            ]
          : prev.approvals,
      activities: logActivity(prev, "ai", `${created.status === "Approved" ? "Approved" : "Queued"} sales draft for ${created.recipient}`),
    }));
    showToast(created.status === "Approved" ? "Draft approved & saved" : "Draft queued for approval");
  };

  const handleUpdateAiDraft = async (
    draftId: string,
    patch: Partial<Pick<AiDraft, "recipient" | "content" | "status" | "approvedAt">>
  ) => {
    if (isSupabaseConfigured) {
      const res = await dbUpdateAiDraft(draftId, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update draft: ${res.error}`, "error");
        return;
      }
      setState((prev) => ({
        ...prev,
        aiDrafts: prev.aiDrafts.map((d) => (d.id === draftId ? res.data! : d)),
      }));
      showToast("Draft updated", "success");
      return;
    }
    setState((prev) => ({
      ...prev,
      aiDrafts: prev.aiDrafts.map((d) => (d.id === draftId ? { ...d, ...patch } : d)),
    }));
    showToast("Draft updated", "success");
  };

  const handleDeleteAiDraft = async (draftId: string) => {
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteAiDraft(draftId);
      if (error) {
        showToast(`Failed to delete draft: ${error}`, "error");
        return;
      }
    }
    setState((prev) => ({
      ...prev,
      aiDrafts: prev.aiDrafts.filter((d) => d.id !== draftId),
    }));
    showToast("Draft deleted", "success");
  };

  const handleSaveAiConversation = async (
    entry: Omit<AiConversationEntry, "id" | "createdAt">
  ) => {
    if (isSupabaseConfigured) {
      const res = await dbInsertAiConversation(entry);
      if (res.error || !res.data) {
        showToast(`Failed to save conversation: ${res.error}`, "error");
        return;
      }
      setState((prev) => ({
        ...prev,
        aiConversations: [...prev.aiConversations, res.data!],
      }));
      return;
    }
    const created: AiConversationEntry = {
      ...entry,
      id: `conv-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      createdAt: nowStamp(),
    };
    setState((prev) => ({
      ...prev,
      aiConversations: [...prev.aiConversations, created],
    }));
  };

  const handleClearAiConversations = async () => {
    if (isSupabaseConfigured) {
      const { error } = await dbClearAiConversations();
      if (error) {
        showToast(`Failed to clear history: ${error}`, "error");
        return;
      }
    }
    setState((prev) => ({ ...prev, aiConversations: [] }));
    showToast("Conversation history cleared", "success");
  };

  const handleUpdateCplThreshold = async (threshold: number) => {
    if (isSupabaseConfigured) {
      const { error } = await dbUpdateCplAlertThreshold(threshold);
      if (error) {
        showToast(`Failed to save CPL threshold: ${error}`, "error");
        return;
      }
    }
    setState((prev) => ({ ...prev, agencySettings: { cplAlertThreshold: threshold } }));
    showToast(`CPL alert threshold updated to $${threshold}`, "success");
  };

  const handleCreateTaskFromInsight = async (
    title: string,
    category: AgencyState["tasks"][number]["category"],
    priority: AgencyState["tasks"][number]["priority"]
  ) => {
    handleAddTask(title, category, todayIso(), priority);
  };

  const handleCreateApprovalFromInsight = async (title: string, summary: string) => {
    if (isSupabaseConfigured) {
      const res = await dbInsertApproval({
        type: "workflow_live",
        title: `Action Review: ${title}`,
        summary,
        requestedBy: "AI Agency Manager",
        status: "Pending",
        proposedValue: "Manager recommendation",
      });
      if (res.error || !res.data) {
        showToast(`Failed to queue approval: ${res.error}`, "error");
        return;
      }
      setState((prev) => ({ ...prev, approvals: [res.data!, ...prev.approvals] }));
      showToast("Recommendation queued for approval", "success");
      return;
    }
    setState((prev) => ({
      ...prev,
      approvals: [
        {
          id: `apr-${Date.now()}`,
          type: "workflow_live",
          title: `Action Review: ${title}`,
          summary,
          requestedBy: "AI Agency Manager",
          requestedAt: nowStamp(),
          status: "Pending",
          proposedValue: "Manager recommendation",
        },
        ...prev.approvals,
      ],
    }));
    showToast("Recommendation queued for approval", "success");
  };

  const handleSaveTelegramConfig = async (config: TelegramConfig) => {
    if (isSupabaseConfigured) {
      const { error } = await dbSaveTelegramConfig(config);
      if (error) {
        showToast(`Failed to save Telegram config: ${error}`, "error");
        return;
      }
      await dbInsertActivityLog(
        "automation",
        "Updated Telegram bot configuration",
        authProfile?.full_name || "Admin"
      );
    }
    setState((prev) => ({ ...prev, telegramConfig: config }));
    showToast("Telegram configuration saved", "success");
  };

  const handleUpdateNotificationRule = async (
    ruleId: string,
    patch: Partial<Pick<NotificationRule, "enabled" | "targetChatId" | "channel">>
  ) => {
    const existing = state.notificationRules.find((r) => r.id === ruleId);
    if (!existing) return;
    const updated: NotificationRule = { ...existing, ...patch };
    if (isSupabaseConfigured) {
      const { error } = await dbUpdateNotificationRule(updated);
      if (error) {
        showToast(`Failed to save notification rule: ${error}`, "error");
        return;
      }
    }
    setState((prev) => ({
      ...prev,
      notificationRules: prev.notificationRules.map((r) => (r.id === ruleId ? updated : r)),
    }));
    showToast(`Updated rule: ${updated.label}`, "success");
  };

  const handleTelegramSimulatedLead = (name: string, company: string, email: string) => {
    if (isSupabaseConfigured) {
      void handleAddLead({
        company,
        contactName: name,
        email,
        phone: "",
        industry: "Telegram Intake",
        source: "Telegram Bot",
        stage: "New",
        estimatedValue: 4000,
        notes: "Captured via offline Telegram bot preview (local simulation).",
      });
      return;
    }
    const created: Lead = {
      id: `lead-${Date.now()}`,
      company,
      contactName: name,
      email,
      phone: "",
      industry: "Telegram Intake",
      source: "Telegram Bot",
      stage: "New",
      estimatedValue: 4000,
      notes: "Captured via offline Telegram bot preview (demo data).",
      lastContactedAt: todayIso(),
      createdAt: todayIso(),
    };
    setState((prev) => ({
      ...prev,
      leads: [created, ...prev.leads],
      activities: logActivity(prev, "automation", `Simulated Telegram bot lead saved for ${company}`, "Offline Preview"),
    }));
    showToast(`Simulated lead added: ${company}`);
  };

  const handleCreateWorkflow = async (
    wf: Omit<N8nWorkflow, "id" | "lastRunAt" | "lastStatus">
  ) => {
    if (isSupabaseConfigured) {
      const res = await dbInsertWorkflow(wf);
      if (res.error || !res.data) {
        showToast(`Failed to create workflow: ${res.error}`, "error");
        return;
      }
      setState((prev) => ({ ...prev, workflows: [res.data!, ...prev.workflows] }));
      showToast(`Created workflow: ${res.data.name}`, "success");
      return;
    }
    const created: N8nWorkflow = {
      ...wf,
      id: `wf-${Date.now()}`,
      lastRunAt: "Never",
      lastStatus: "Idle",
    };
    setState((prev) => ({ ...prev, workflows: [created, ...prev.workflows] }));
    showToast(`Created workflow: ${created.name}`, "success");
  };

  const handleUpdateWorkflow = async (id: string, patch: Partial<N8nWorkflow>) => {
    if (isSupabaseConfigured) {
      const res = await dbUpdateWorkflow(id, patch);
      if (res.error || !res.data) {
        showToast(`Failed to update workflow: ${res.error}`, "error");
        return;
      }
      setState((prev) => ({
        ...prev,
        workflows: prev.workflows.map((w) => (w.id === id ? res.data! : w)),
      }));
      return;
    }
    setState((prev) => ({
      ...prev,
      workflows: prev.workflows.map((w) => (w.id === id ? { ...w, ...patch } : w)),
    }));
  };

  const handleDeleteWorkflow = async (id: string) => {
    if (isSupabaseConfigured) {
      const { error } = await dbDeleteWorkflow(id);
      if (error) {
        showToast(`Failed to delete workflow: ${error}`, "error");
        return;
      }
    }
    setState((prev) => ({
      ...prev,
      workflows: prev.workflows.filter((w) => w.id !== id),
    }));
    showToast("Workflow deleted", "success");
  };

  const handleExecuteWorkflow = async (
    workflow: N8nWorkflow,
    options: { dryRun: boolean; humanApproved: boolean }
  ): Promise<{ ok: boolean; message: string }> => {
    const actor = authProfile?.full_name || "Admin";
    const modeLabel: N8nLog["mode"] = options.dryRun ? "Dry Run (Demo)" : "Live Execution";

    if (isSupabaseConfigured) {
      try {
        const authHeaders = await getAuthBearerHeaders();
        const res = await fetch("/api/n8n/execute", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            webhookPath: workflow.webhookPath,
            payload: workflow.samplePayload,
            dryRun: options.dryRun,
            requiresApproval: workflow.requiresApproval,
            humanApproved: options.humanApproved,
          }),
        });
        const data = (await res.json()) as {
          ok?: boolean;
          dryRun?: boolean;
          httpStatus?: number | null;
          responseExcerpt?: string;
          error?: string;
          message?: string;
        };
        const succeeded = Boolean(res.ok && data.ok);
        const detail = data.message || data.error || (succeeded ? "Executed." : "Execution failed.");
        const logRes = await dbInsertWorkflowLog({
          workflowId: workflow.id,
          workflowName: workflow.name,
          mode: modeLabel,
          status: succeeded ? "Succeeded" : "Failed",
          httpStatus: data.httpStatus ?? res.status,
          detail,
          responseExcerpt: data.responseExcerpt ?? "",
          executedBy: actor,
        });
        const nextStatus: N8nWorkflow["lastStatus"] = succeeded
          ? options.dryRun
            ? "Success (Demo)"
            : "Success (Live)"
          : "Failed";
        await dbUpdateWorkflow(workflow.id, { lastStatus: nextStatus, lastRunAt: nowStamp() });
        setState((prev) => ({
          ...prev,
          workflows: prev.workflows.map((w) =>
            w.id === workflow.id ? { ...w, lastStatus: nextStatus, lastRunAt: nowStamp() } : w
          ),
          workflowLogs: logRes.data ? [logRes.data, ...prev.workflowLogs] : prev.workflowLogs,
        }));
        showToast(detail, succeeded ? "success" : "error");
        return { ok: succeeded, message: detail };
      } catch {
        const detail = "Network error calling /api/n8n/execute.";
        showToast(detail, "error");
        return { ok: false, message: detail };
      }
    }

    // Local preview mode (no live Supabase / auth session)
    if (!options.dryRun) {
      const detail =
        "Not Connected — sign in with Supabase admin and configure N8N_WEBHOOK_BASE_URL + N8N_WEBHOOK_SECRET on the server to run live executions.";
      return { ok: false, message: detail };
    }
    const localLog: N8nLog = {
      id: `log-${Date.now()}`,
      workflowId: workflow.id,
      workflowName: workflow.name,
      mode: "Dry Run (Demo)",
      status: "Succeeded",
      httpStatus: null,
      timestamp: nowStamp(),
      detail: "Simulation only — payload validated locally (no external n8n request sent).",
    };
    setState((prev) => ({
      ...prev,
      workflows: prev.workflows.map((w) =>
        w.id === workflow.id ? { ...w, lastRunAt: nowStamp(), lastStatus: "Success (Demo)" } : w
      ),
      workflowLogs: [localLog, ...prev.workflowLogs],
      activities: logActivity(prev, "automation", `Simulated dry run for "${workflow.name}"`),
    }));
    showToast(`Dry-run simulation complete: ${workflow.name}`, "info");
    return { ok: true, message: localLog.detail };
  };

  const handleSubmitServiceRequest = (req: Omit<ServiceRequest, "id" | "createdAt" | "status">) => {
    if (isSupabaseConfigured) {
      dbInsertServiceRequest(req).then(async (res) => {
        if (res.error || !res.data) {
          showToast(`Failed to submit request: ${res.error}`, "error");
          return;
        }
        setState((prev) => ({
          ...prev,
          serviceRequests: [res.data!, ...prev.serviceRequests],
        }));
        showToast("Service request saved to Supabase", "success");
      });
      return;
    }
    const created: ServiceRequest = { ...req, id: `req-${Date.now()}`, status: "Open", createdAt: todayIso() };
    const clientName = state.clients.find((c) => c.id === req.clientId)?.companyName ?? "Client";
    setState((prev) => ({
      ...prev,
      serviceRequests: [created, ...prev.serviceRequests],
      tasks: [
        {
          id: `tsk-${Date.now()}`,
          title: `Portal Request: ${created.title}`,
          category: "Client",
          dueDate: "2026-12-28",
          priority: created.priority,
          completed: false,
          relatedLabel: clientName,
        },
        ...prev.tasks,
      ],
      activities: logActivity(prev, "client", `Client request submitted by ${clientName}: "${created.title}"`, "Client Portal"),
    }));
    showToast("Service request submitted & synced to tasks", "success");
  };

  const handleResetDemo = () => {
    if (isSupabaseConfigured) {
      setProfileOpen(false);
      refreshFromSupabase(authProfile);
      showToast("Reloaded live data from Supabase", "info");
      return;
    }
    demoLocalRepository.reset();
    setState(INITIAL_DEMO_STATE);
    setProfileOpen(false);
    showToast("Demo data restored to default state", "info");
  };

  const toastNode = toast ? (
    <div
      role="status"
      className={`fixed bottom-5 right-5 z-50 rounded-xl border px-4 py-2.5 text-xs font-medium shadow-2xl flex items-center gap-2 ${
        toast.tone === "error"
          ? "border-rose-500/40 bg-[#1B1217] text-rose-200"
          : toast.tone === "success"
          ? "border-emerald-500/40 bg-[#111B18] text-emerald-200"
          : "border-blue-400/30 bg-[#13161E] text-blue-200"
      }`}
    >
      {toast.tone === "error" ? (
        <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
      ) : toast.tone === "success" ? (
        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
      ) : null}
      {toast.msg}
    </div>
  ) : null;

  if (surface === "public") {
    const openWorkspaceByRole = () => {
      if (isSupabaseConfigured && authProfile?.role === "client") {
        setSurface("portal");
        return;
      }
      setSurface("admin");
    };
    return (
      <>
        <PublicWebsite
          onOpenAdmin={openWorkspaceByRole}
          onOpenPortal={() => setSurface("portal")}
          onSignIn={openWorkspaceByRole}
          onSignOut={isSupabaseConfigured && authProfile ? handleSignOut : undefined}
          authUserEmail={isSupabaseConfigured ? authProfile?.email ?? null : null}
          authRole={isSupabaseConfigured ? authProfile?.role ?? null : null}
          n8nWebhookConfigured={isN8nLeadWebhookConfigured}
          onSubmitEnquiry={handlePublicEnquiry}
        />
        {toastNode}
      </>
    );
  }

  // When Supabase IS configured, enforce real Supabase Auth before entering Admin or Portal
  if (isSupabaseConfigured && authChecking) {
    return (
      <div className="min-h-screen bg-[#0B0D12] text-slate-300 flex items-center justify-center gap-2.5 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-blue-400" />
        Checking Supabase session...
      </div>
    );
  }

  if (isSupabaseConfigured && !authProfile) {
    return (
      <>
        <SupabaseAuthGate
          key={dbError ?? "auth-ready"}
          initialError={dbError}
          onAuthenticated={(profile) => {
            setAuthProfile(profile);
            setDbError(null);
            if (profile?.role === "client") {
              setSurface("portal");
              if (profile.client_id) setPortalClientId(profile.client_id);
            } else if (profile?.role === "admin") {
              setSurface("admin");
            }
            if (profile) {
              loadedUserIdRef.current = profile.id;
              refreshFromSupabase(profile);
            }
          }}
          onBackToSite={() => setSurface("public")}
        />
        {toastNode}
      </>
    );
  }

  // Strict client role routing when signed in via Supabase
  if (surface === "portal" || (isSupabaseConfigured && authProfile?.role === "client")) {
    return (
      <>
        <ClientPortalModule
          state={state}
          activeClientId={
            isSupabaseConfigured && authProfile?.role === "client" && authProfile.client_id
              ? authProfile.client_id
              : portalClientId
          }
          onChangeClient={
            isSupabaseConfigured && authProfile?.role === "client" ? () => {} : setPortalClientId
          }
          onBackToAdmin={() => {
            if (isSupabaseConfigured && authProfile?.role === "client") {
              showToast("Admin workspace requires the admin role.", "error");
              return;
            }
            setSurface("admin");
          }}
          onBackToSite={() => setSurface("public")}
          onSubmitServiceRequest={handleSubmitServiceRequest}
          authUserEmail={isSupabaseConfigured ? authProfile?.email ?? null : null}
          authRole={isSupabaseConfigured ? authProfile?.role ?? null : null}
          isLiveSupabase={isSupabaseConfigured}
          onSignOut={isSupabaseConfigured && authProfile ? handleSignOut : undefined}
        />
        {toastNode}
      </>
    );
  }

  const pendingApprovals = state.approvals.filter((a) => a.status === "Pending");

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      {/* Brand Lockup with glowing blue cube mark matching reference */}
      <div className="px-5 pt-6 pb-5 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setSurface("public")}
          className="flex items-center gap-2.5 text-lg font-bold tracking-tight text-white font-display whitespace-nowrap cursor-pointer"
        >
          <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/25">
            <Hexagon className="w-4 h-4 text-white fill-white/20" />
          </span>
          AdNexivo
        </button>
        <button
          type="button"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close sidebar"
          className="lg:hidden p-1.5 rounded-lg text-slate-400 hover:bg-white/[0.06]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Nav Items */}
      <nav className="flex-1 overflow-y-auto px-3 space-y-1" aria-label="Workspace modules">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeModule === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveModule(item.id);
                setSidebarOpen(false);
              }}
              className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-gradient-to-r from-blue-500/25 to-indigo-500/15 border border-blue-400/20 text-white font-medium"
                  : "border border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]"
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-blue-400" : "text-slate-400"}`} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === "dashboard" && pendingApprovals.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-amber-300">
                  {pendingApprovals.length}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Settings + Floating Portal Card matching reference */}
      <div className="p-3.5 space-y-3 shrink-0">
        {canViewIntegrations && (
          <button
            type="button"
            onClick={() => {
              setSidebarOpen(false);
              setIntegrationsOpen(true);
            }}
            className="w-full flex items-center gap-3 px-3 py-2 rounded-xl text-sm text-slate-400 hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
          >
            <Plug className="w-4 h-4" />
            <span>Integrations</span>
          </button>
        )}

        <div className="rounded-2xl bg-gradient-to-b from-[#1D2436] to-[#141824] border border-white/[0.08] p-4 space-y-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-500/20 flex items-center justify-center">
            <ShieldCheck className="w-4 h-4 text-blue-400" />
          </div>
          <div>
            <p className="text-xs font-semibold text-white">Client Portal Ready</p>
            <p className="text-[11px] text-slate-400 mt-0.5 leading-snug">
              Preview isolated RLS-ready client views and requests.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSurface("portal")}
            className="w-full rounded-xl bg-white hover:bg-slate-100 text-[#0B0D12] py-2 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
          >
            Open Portal →
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#0B0D12] text-slate-100 flex p-2 sm:p-4 gap-4">
      {/* Floating Rounded Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 rounded-2xl bg-[#13161E] border border-white/[0.065] sticky top-4 h-[calc(100vh-2rem)]">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-[#13161E] border-r border-white/[0.08] h-full shadow-2xl">
            {renderSidebarContent()}
          </div>
          <button
            type="button"
            aria-label="Dismiss sidebar overlay"
            className="flex-1 bg-black/65"
            onClick={() => setSidebarOpen(false)}
          />
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0 gap-4">
        {/* Top Floating Search + Bell + Profile Bar */}
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2.5 rounded-xl bg-[#13161E] border border-white/[0.065] text-slate-300 hover:text-white shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="relative flex-1 max-w-md">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchRef}
                type="search"
                value={globalSearch}
                onFocus={() => setSearchFocused(true)}
                onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search anything..."
                aria-label="Global workspace search"
                className="w-full rounded-xl bg-[#13161E] border border-white/[0.065] pl-10 pr-3 sm:pr-14 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
              />
              <span className="hidden sm:inline-flex items-center rounded-md bg-white/[0.06] border border-white/[0.06] px-1.5 py-0.5 text-[10px] font-mono text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
                ⌘ K
              </span>

              {searchFocused && searchResults.length > 0 && (
                <div className="absolute left-0 right-0 mt-2 rounded-xl bg-[#181C26] border border-white/[0.1] shadow-2xl overflow-hidden z-40">
                  {searchResults.map((res, i) => (
                    <button
                      key={`${res.module}-${i}`}
                      type="button"
                      onMouseDown={() => {
                        setActiveModule(res.module);
                        setGlobalSearch("");
                        setSearchFocused(false);
                      }}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-white/[0.06] flex items-center justify-between gap-2 text-xs cursor-pointer"
                    >
                      <span className="text-slate-100 font-medium truncate">{res.label}</span>
                      <span className="text-slate-400 whitespace-nowrap">{res.meta}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Admin Top-Nav Integrations Button */}
            {canViewIntegrations && (
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen(false);
                  setProfileOpen(false);
                  setIntegrationsOpen(true);
                }}
                aria-label="Integrations"
                className="h-10 rounded-full sm:rounded-xl bg-[#13161E] border border-white/[0.065] hover:border-blue-400/35 hover:bg-[#171B25] px-3 sm:px-3.5 flex items-center gap-2 text-xs font-medium text-slate-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plug className="w-4 h-4 text-blue-400 shrink-0" />
                <span className="hidden sm:inline">Integrations</span>
              </button>
            )}

            {/* Visible Sign Out Button for authenticated Supabase sessions */}
            {isSupabaseConfigured && authProfile && (
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                className="h-10 rounded-full sm:rounded-xl bg-[#13161E] border border-white/[0.065] hover:border-rose-400/35 hover:bg-rose-500/10 px-3 sm:px-3.5 flex items-center gap-2 text-xs font-medium text-slate-300 hover:text-rose-200 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span className="hidden md:inline">Sign Out</span>
              </button>
            )}

            {/* Approvals Bell */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setAlertsOpen((v) => !v);
                  setProfileOpen(false);
                }}
                aria-label="Open pending approvals"
                className="relative w-10 h-10 rounded-full bg-[#13161E] border border-white/[0.065] hover:border-white/[0.15] flex items-center justify-center text-slate-300 hover:text-white transition-colors cursor-pointer"
              >
                <Bell className="w-4 h-4" />
                {pendingApprovals.length > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-blue-500" />
                )}
              </button>

              {alertsOpen && (
                <div className="absolute right-0 mt-2 w-80 rounded-2xl bg-[#181C26] border border-white/[0.1] shadow-2xl p-4 z-40 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">Approval Queue</span>
                    <span className="text-[11px] font-mono text-amber-300">
                      {pendingApprovals.length} pending
                    </span>
                  </div>
                  {pendingApprovals.length === 0 ? (
                    <p className="text-xs text-slate-400">No actions waiting for review.</p>
                  ) : (
                    <ul className="divide-y divide-white/[0.06] text-xs">
                      {pendingApprovals.slice(0, 4).map((apr) => (
                        <li key={apr.id} className="py-2">
                          <p className="text-slate-100 font-medium">{apr.title}</p>
                          <p className="text-slate-400 mt-0.5 line-clamp-1">{apr.summary}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAlertsOpen(false);
                      setActiveModule("dashboard");
                    }}
                    className="w-full text-center text-xs font-medium text-blue-400 hover:text-blue-300 pt-1 cursor-pointer"
                  >
                    Open Dashboard Queue →
                  </button>
                </div>
              )}
            </div>

            {/* Profile Pill */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setProfileOpen((v) => !v);
                  setAlertsOpen(false);
                }}
                aria-label="Open workspace account menu"
                className="flex items-center gap-2.5 rounded-full bg-[#13161E] border border-white/[0.065] hover:border-white/[0.15] pl-1.5 pr-3 py-1 transition-colors cursor-pointer"
              >
                <span className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500/30 to-indigo-500/30 border border-blue-400/30 flex items-center justify-center text-xs font-semibold text-white">
                  {authProfile?.full_name
                    ? authProfile.full_name
                        .split(" ")
                        .map((w) => w[0])
                        .join("")
                        .slice(0, 2)
                        .toUpperCase()
                    : "RM"}
                </span>
                <span className="hidden sm:block text-left leading-tight">
                  <span className="block text-xs font-semibold text-white">
                    {authProfile?.full_name || "Rohan Mehta"}
                  </span>
                  <span className="block text-[10px] text-slate-400">
                    {isSupabaseConfigured && authProfile
                      ? `${authProfile.role === "admin" ? "Admin" : "Client"} · Supabase`
                      : "Preview Mode (Local)"}
                  </span>
                </span>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 hidden sm:block" />
              </button>

              {profileOpen && (
                <div className="absolute right-0 mt-2 w-56 rounded-2xl bg-[#181C26] border border-white/[0.1] shadow-2xl p-1.5 z-40 text-xs">
                  {isSupabaseConfigured && authProfile && (
                    <div className="px-3 py-2 mb-1 border-b border-white/[0.06]">
                      <p className="text-slate-100 font-medium truncate">{authProfile.email}</p>
                      <p className="text-[10px] text-blue-300 mt-0.5 uppercase tracking-wide">
                        Role: {authProfile.role}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setSurface("portal");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
                  >
                    <span>Client Portal</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileOpen(false);
                      setSurface("public");
                    }}
                    className="w-full text-left px-3 py-2 rounded-xl text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
                  >
                    <span>Public Website</span>
                    <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                  </button>
                  {canViewIntegrations && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileOpen(false);
                        setIntegrationsOpen(true);
                      }}
                      className="w-full text-left px-3 py-2 rounded-xl text-slate-200 hover:bg-white/[0.06] flex items-center justify-between cursor-pointer"
                    >
                      <span>Integrations Status</span>
                      <Plug className="w-3.5 h-3.5 text-slate-400" />
                    </button>
                  )}
                  <div className="my-1 border-t border-white/[0.06]" />
                  {isSupabaseConfigured && authProfile ? (
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="w-full text-left px-3 py-2 rounded-xl text-rose-300 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleResetDemo}
                      className="w-full text-left px-3 py-2 rounded-xl text-slate-400 hover:text-rose-300 hover:bg-white/[0.06] flex items-center gap-2 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>Reset Demo Data</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Honest Database Connection Banner */}
        {!isSupabaseConfigured && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/[0.07] px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>Supabase Not Connected:</strong> Showing local preview data until{" "}
                <span className="font-mono text-amber-100">VITE_SUPABASE_URL</span> and{" "}
                <span className="font-mono text-amber-100">VITE_SUPABASE_ANON_KEY</span> are set and{" "}
                <span className="font-mono text-amber-100">/supabase/schema.sql</span> is executed.
              </span>
            </span>
            <button
              type="button"
              onClick={() => setIntegrationsOpen(true)}
              className="text-amber-100 underline underline-offset-2 hover:text-white whitespace-nowrap self-start sm:self-auto cursor-pointer"
            >
              Check Status
            </button>
          </div>
        )}

        {isSupabaseConfigured && missingPhase3Tables.length > 0 && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <Database className="w-3.5 h-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>Phase 3 Migration Pending:</strong> Run{" "}
                <span className="font-mono text-amber-100">
                  /supabase/migrations/20261223_phase3_full_functionality.sql
                </span>{" "}
                in Supabase SQL Editor to enable: {missingPhase3Tables.join(", ")}.
              </span>
            </span>
          </div>
        )}

        {dbError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 flex items-center justify-between gap-2 text-xs text-rose-200"
          >
            <span className="flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-400" />
              <span>{dbError}</span>
            </span>
            <button
              type="button"
              onClick={() => setDbError(null)}
              className="text-rose-200 hover:text-white cursor-pointer"
              aria-label="Dismiss database error"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {dbLoading && (
          <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 px-4 py-2 flex items-center gap-2 text-xs text-blue-200">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
            Syncing records with Supabase...
          </div>
        )}

        {/* Active Module Content */}
        <main className="flex-1 w-full pb-6">
          {activeModule === "dashboard" && (
            <AdminDashboard
              state={state}
              onNavigate={setActiveModule}
              onToggleTask={handleToggleTask}
              onAddTask={handleAddTask}
              onResolveApproval={handleResolveApproval}
            />
          )}
          {activeModule === "crm" && (
            <CrmModule
              leads={state.leads}
              isLiveSupabase={isSupabaseConfigured}
              onAddLead={handleAddLead}
              onUpdateLead={handleUpdateLead}
              onDeleteLead={handleDeleteLead}
              onConvertLeadToClient={handleConvertLeadToClient}
              onDraftForLead={(lead) => {
                setAiLeadId(lead.id);
                setActiveModule("ai-sales");
              }}
            />
          )}
          {activeModule === "clients" && (
            <ClientsModule
              clients={state.clients}
              campaigns={state.campaigns}
              proposals={state.proposals}
              invoices={state.invoices}
              serviceRequests={state.serviceRequests}
              clientReports={state.clientReports}
              activities={state.activities}
              profiles={profilesList}
              isLiveSupabase={isSupabaseConfigured}
              onAddClient={handleAddClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onLinkProfile={handleLinkProfile}
              onUpdateServiceRequestStatus={handleUpdateServiceRequestStatus}
              onCreateReport={handleCreateReport}
              onDeleteReport={handleDeleteReport}
              onViewInPortal={(clientId) => {
                setPortalClientId(clientId);
                setSurface("portal");
              }}
            />
          )}
          {activeModule === "ai-sales" && (
            <AiSalesModule
              leads={state.leads}
              drafts={state.aiDrafts}
              preselectedLeadId={aiLeadId}
              geminiStatus={integrations.gemini}
              isLiveSupabase={isSupabaseConfigured}
              onSaveDraft={handleSaveAiDraft}
              onUpdateDraft={handleUpdateAiDraft}
              onDeleteDraft={handleDeleteAiDraft}
              onClearPreselect={() => setAiLeadId(null)}
            />
          )}
          {activeModule === "campaigns" && (
            <CampaignsModule
              campaigns={state.campaigns}
              clients={state.clients}
              approvals={state.approvals}
              isLiveSupabase={isSupabaseConfigured}
              onCreateCampaign={handleCreateCampaign}
              onUpdateCampaign={handleUpdateCampaign}
              onDeleteCampaign={handleDeleteCampaign}
              onQueueBudgetApproval={handleQueueBudgetApproval}
              onQueueStatusApproval={handleQueueStatusApproval}
            />
          )}
          {activeModule === "telegram" && (
            <TelegramModule
              config={state.telegramConfig}
              rules={state.notificationRules}
              telegramStatus={integrations.telegram}
              isLiveSupabase={isSupabaseConfigured}
              onSaveConfig={handleSaveTelegramConfig}
              onUpdateRule={handleUpdateNotificationRule}
              onCaptureSimulatedLead={handleTelegramSimulatedLead}
              onLogActivity={async (summary) => {
                if (isSupabaseConfigured) {
                  await dbInsertActivityLog(
                    "automation",
                    summary,
                    authProfile?.full_name || "Admin"
                  );
                }
              }}
            />
          )}
          {activeModule === "automation" && (
            <AutomationModule
              workflows={state.workflows}
              logs={state.workflowLogs}
              n8nStatus={integrations.n8n}
              isLiveSupabase={isSupabaseConfigured}
              onCreateWorkflow={handleCreateWorkflow}
              onUpdateWorkflow={handleUpdateWorkflow}
              onDeleteWorkflow={handleDeleteWorkflow}
              onExecuteWorkflow={handleExecuteWorkflow}
            />
          )}
          {activeModule === "billing" && (
            <BillingModule
              clients={state.clients}
              proposals={state.proposals}
              invoices={state.invoices}
              paymentHistory={state.invoicePaymentHistory}
              isLiveSupabase={isSupabaseConfigured}
              onCreateProposal={handleCreateProposal}
              onUpdateProposal={handleUpdateProposal}
              onDeleteProposal={handleDeleteProposal}
              onUpdateProposalStatus={handleUpdateProposalStatus}
              onConvertProposalToInvoice={handleConvertProposalToInvoice}
              onCreateInvoice={handleCreateInvoice}
              onUpdateInvoice={handleUpdateInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onUpdateInvoiceStatus={handleUpdateInvoiceStatus}
            />
          )}
          {activeModule === "analytics" && (
            <AnalyticsModule state={state} isLiveSupabase={isSupabaseConfigured} />
          )}
          {activeModule === "ai-manager" && (
            <AiManagerModule
              state={state}
              geminiStatus={integrations.gemini}
              isLiveSupabase={isSupabaseConfigured}
              onNavigate={setActiveModule}
              onSaveConversation={handleSaveAiConversation}
              onClearConversations={handleClearAiConversations}
              onUpdateCplThreshold={handleUpdateCplThreshold}
              onCreateTaskFromInsight={handleCreateTaskFromInsight}
              onCreateApprovalFromInsight={handleCreateApprovalFromInsight}
            />
          )}
        </main>
      </div>

      {/* Honest Integrations Status Modal (Admin Only) */}
      <ModalShell
        open={integrationsOpen && canViewIntegrations}
        onClose={() => setIntegrationsOpen(false)}
        title="Backend Integration Status"
        subtitle="No secret keys are stored in frontend code. Below is the live integration state and Supabase diagnostic check."
      >
        <div className="divide-y divide-white/[0.06]">
          {INTEGRATION_DESCRIPTORS.map((desc) => {
            const st = integrations[desc.key];
            return (
              <div key={desc.key} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-white">{desc.label}</span>
                  <StatusText status={st} />
                </div>
                <p className="text-xs text-slate-400">{desc.summary}</p>
                <p className="text-[11px] font-mono text-slate-500">Env: {desc.envHint}</p>
              </div>
            );
          })}
        </div>

        {/* Real Supabase Connection Diagnostic */}
        <div className="mt-5 pt-4 border-t border-white/[0.06] space-y-3">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs font-semibold text-white">Supabase Read/Table Check</span>
            <button
              type="button"
              disabled={connTesting}
              onClick={handleRunConnectionTest}
              className="rounded-lg bg-blue-500/15 hover:bg-blue-500/25 border border-blue-400/25 px-3 py-1.5 text-xs font-medium text-blue-200 transition-colors cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              {connTesting && <Loader2 className="w-3 h-3 animate-spin" />}
              Test Supabase Connection
            </button>
          </div>
          {connCheck && (
            <div
              className={`rounded-xl border p-3 text-xs space-y-1 ${
                connCheck.connected
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : "border-amber-500/30 bg-amber-500/10 text-amber-200"
              }`}
            >
              <p className="font-medium">{connCheck.message}</p>
              <p className="text-[11px] opacity-80">
                Checked at {connCheck.checkedAt} · Verified tables: {connCheck.tablesVerified.length}/{TOTAL_REQUIRED_TABLES} ({CORE_REQUIRED_TABLES.length} core + {TOTAL_REQUIRED_TABLES - CORE_REQUIRED_TABLES.length} Phase 3)
              </p>
            </div>
          )}
        </div>

        <div className="mt-5 pt-4 border-t border-white/[0.06] flex justify-end">
          <button type="button" onClick={() => setIntegrationsOpen(false)} className={secondaryBtnClass}>
            Close
          </button>
        </div>
      </ModalShell>

      {toastNode}
    </div>
  );
}
