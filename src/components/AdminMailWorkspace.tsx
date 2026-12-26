import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  Bold,
  Bot,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Code2,
  Copy,
  CornerUpLeft,
  CornerUpRight,
  Download,
  FileText,
  Globe,
  Heading2,
  Inbox,
  Italic,
  KeyRound,
  Layers,
  Link2,
  List,
  Loader2,
  Lock,
  Mail,
  MailOpen,
  Maximize2,
  Minimize2,
  Minus,
  Paperclip,
  PenSquare,
  Plus,
  RefreshCw,
  ReplyAll,
  RotateCcw,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
  Trash2,
  Unlock,
  Users,
  Webhook,
  X,
} from "lucide-react";

interface AdminMailWorkspaceProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  onUnreadCountChange?: (count: number) => void;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
}

type MailView =
  | "messages"
  | "domains"
  | "contacts"
  | "broadcasts"
  | "templates"
  | "webhooks"
  | "mcp";

type MailFolder =
  | "inbox"
  | "starred"
  | "sent"
  | "scheduled"
  | "drafts"
  | "archive"
  | "trash";

interface MailAttachmentMeta {
  id: string;
  filename: string;
  contentType: string;
  sizeBytes?: number;
  downloadUrl?: string | null;
}

interface MailMessageSummary {
  id: number;
  resendEmailId?: string | null;
  direction: string;
  folder: string;
  threadKey: string;
  fromEmail: string;
  fromName?: string | null;
  toEmails: string[];
  ccEmails?: string[];
  subject: string;
  snippet?: string | null;
  attachmentsJson?: MailAttachmentMeta[];
  attachmentCount?: number;
  threadCount?: number;
  status: string;
  scheduledAt?: string | null;
  isRead: boolean;
  isStarred: boolean;
  labelsJson?: string[];
  lastEventAt?: string | null;
  createdAt: string;
}

interface MailMessageFull extends MailMessageSummary {
  messageIdHeader?: string | null;
  inReplyTo?: string | null;
  referencesHeader?: string | null;
  bccEmails?: string[];
  replyToEmails?: string[];
  bodyText?: string | null;
  bodyHtml?: string | null;
  sentByAdmin?: string | null;
}

interface MailEventRow {
  id: number;
  messageId?: number | null;
  resendEmailId?: string | null;
  eventType: string;
  summary?: string | null;
  occurredAt: string;
}

interface MailAlias {
  id: number;
  displayName: string;
  email: string;
  avatarUrl?: string | null;
  signatureHtml?: string | null;
  isDefault: boolean;
  isActive: boolean;
}

const AVATAR_PRESETS = [
  { label: "SweetMarket Logo", url: "/assets/aistudio/sweetmarket_icon_trimmed.png" },
  {
    label: "Sardor (Founder)",
    url: "https://mmomtizirkskl0sb.public.blob.vercel-storage.com/sweetmarket/avatar/5c537cf7-cd15-4e96-9f82-485bc95511f2.jpg",
  },
  { label: "Wentric Logo", url: "/assets/wentric-logo.jpg" },
];

interface MailTemplate {
  id: number;
  name: string;
  category: string;
  subject: string;
  bodyHtml: string;
  bodyText?: string | null;
}

interface ComposeAttachment {
  filename: string;
  contentType: string;
  content: string; // base64
  sizeBytes: number;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  received: { label: "Qabul qilindi", cls: "bg-sky-50 text-sky-700 border-sky-200" },
  draft: { label: "Qoralama", cls: "bg-slate-100 text-slate-600 border-slate-200" },
  scheduled: { label: "Rejalashtirilgan", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  queued: { label: "Navbatda", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  sent: { label: "Yuborildi", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  delivered: { label: "Yetkazildi", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  delivery_delayed: { label: "Kechikdi", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  opened: { label: "Ochildi", cls: "bg-teal-50 text-teal-700 border-teal-200" },
  clicked: { label: "Havola bosildi", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  bounced: { label: "Qaytdi", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  complained: { label: "Shikoyat", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  failed: { label: "Xato", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  canceled: { label: "Bekor qilindi", cls: "bg-slate-100 text-slate-500 border-slate-200" },
};

function formatMailDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("uz-UZ", { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString("uz-UZ", { day: "2-digit", month: "short" });
}

function formatFullDateTime(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("uz-UZ", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function buildIframeSrcDoc(html: string): string {
  return `<!doctype html><html><head><meta charset="utf-8"/><style>
    body{margin:0;padding:12px 14px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:14px;line-height:1.6;color:#1e293b;word-break:break-word;background:#ffffff;}
    img{max-width:100%;height:auto;}
    a{color:#5B2E10;}
    blockquote{border-left:3px solid #cbd5e1;margin:8px 0;padding:4px 12px;color:#475569;}
    pre{background:#f8fafc;padding:10px;border-radius:8px;overflow-x:auto;}
    table{max-width:100%;border-collapse:collapse;}
  </style></head><body>${html}</body></html>`;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf("base64,");
      resolve(idx >= 0 ? result.slice(idx + 7) : result);
    };
    reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
    reader.readAsDataURL(file);
  });
}

export function AdminMailWorkspace({
  apiFetch,
  onUnreadCountChange,
  isFullscreen = false,
  onToggleFullscreen,
}: AdminMailWorkspaceProps) {
  const [view, setView] = useState<MailView>("messages");
  const [folder, setFolder] = useState<MailFolder>("inbox");
  const [activeMailbox, setActiveMailbox] = useState<string>("");
  const [activeLabel, setActiveLabel] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);

  const [statusLoading, setStatusLoading] = useState<boolean>(false);
  const [resendConfigured, setResendConfigured] = useState<boolean>(false);
  const [webhookConfigured, setWebhookConfigured] = useState<boolean>(false);
  const [defaultFrom, setDefaultFrom] = useState<string>("SweetMarket <hello@sweetmarket.uz>");
  const [counts, setCounts] = useState({
    inbox: 0,
    unread: 0,
    starred: 0,
    sent: 0,
    scheduled: 0,
    drafts: 0,
    archive: 0,
    trash: 0,
    bounced: 0,
  });
  const [mailboxUnread, setMailboxUnread] = useState<Record<string, number>>({});
  const [mailboxTotals, setMailboxTotals] = useState<Record<string, number>>({});
  const [labelsList, setLabelsList] = useState<Array<{ name: string; count: number }>>([]);
  const [aliases, setAliases] = useState<MailAlias[]>([]);
  const [templates, setTemplates] = useState<MailTemplate[]>([]);

  const [messages, setMessages] = useState<MailMessageSummary[]>([]);
  const [messagesLoading, setMessagesLoading] = useState<boolean>(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [activeMessageId, setActiveMessageId] = useState<number | null>(null);
  const [activeThread, setActiveThread] = useState<MailMessageFull[]>([]);
  const [activeEvents, setActiveEvents] = useState<MailEventRow[]>([]);
  const [detailLoading, setDetailLoading] = useState<boolean>(false);
  const [renderMode, setRenderMode] = useState<"html" | "text">("html");
  const [newLabelText, setNewLabelText] = useState<string>("");
  const [rescheduleInput, setRescheduleInput] = useState<string>("");

  // Quick reply inline box
  const [replyText, setReplyText] = useState<string>("");
  const [replyIncludeLogo, setReplyIncludeLogo] = useState<boolean>(true);
  const [replySending, setReplySending] = useState<boolean>(false);

  // Sync & Toast feedback
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncWarnings, setSyncWarnings] = useState<string[]>([]);
  const [syncDiagnostics, setSyncDiagnostics] = useState<{
    restrictedApiKey?: boolean;
    receivingEnabled?: boolean;
    receivingDomainCount?: number;
    webhookSecretConfigured?: boolean;
    hasReceivingWebhook?: boolean;
    totalReceivedOnResend?: number;
  } | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const autoSyncedRef = useRef<boolean>(false);
  const syncingRef = useRef<boolean>(false);

  // Composer state
  const [composeOpen, setComposeOpen] = useState<boolean>(false);
  const [composeMinimized, setComposeMinimized] = useState<boolean>(false);
  const [composeExpanded, setComposeExpanded] = useState<boolean>(false);
  const [composeFrom, setComposeFrom] = useState<string>("");
  const [composeSenderLocked, setComposeSenderLocked] = useState<boolean>(false);
  const [composeIncludeLogo, setComposeIncludeLogo] = useState<boolean>(true);
  const [composeTo, setComposeTo] = useState<string>("");
  const [composeCc, setComposeCc] = useState<string>("");
  const [composeBcc, setComposeBcc] = useState<string>("");
  const [composeReplyTo, setComposeReplyTo] = useState<string>("");
  const [showCcBcc, setShowCcBcc] = useState<boolean>(false);
  const [composeSubject, setComposeSubject] = useState<string>("");
  const [composeHtml, setComposeHtml] = useState<string>("");
  const [composePreview, setComposePreview] = useState<boolean>(false);
  const [composeSchedule, setComposeSchedule] = useState<string>("");
  const [composeLabels, setComposeLabels] = useState<string>("");
  const [composeInReplyTo, setComposeInReplyTo] = useState<string | null>(null);
  const [composeReferences, setComposeReferences] = useState<string | null>(null);
  const [composeThreadKey, setComposeThreadKey] = useState<string | null>(null);
  const [composeDraftId, setComposeDraftId] = useState<number | null>(null);
  const [composeAttachments, setComposeAttachments] = useState<ComposeAttachment[]>([]);
  const [composeSending, setComposeSending] = useState<boolean>(false);
  const composeTextareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Domains view state
  const [domains, setDomains] = useState<any[]>([]);
  const [domainsLoading, setDomainsLoading] = useState<boolean>(false);
  const [selectedDomainDetail, setSelectedDomainDetail] = useState<any | null>(null);
  const [newDomainName, setNewDomainName] = useState<string>("");

  // Contacts view state
  const [audiences, setAudiences] = useState<any[]>([]);
  const [activeAudienceId, setActiveAudienceId] = useState<string>("");
  const [contacts, setContacts] = useState<any[]>([]);
  const [contactsLoading, setContactsLoading] = useState<boolean>(false);
  const [newContactEmail, setNewContactEmail] = useState<string>("");
  const [newContactFirst, setNewContactFirst] = useState<string>("");
  const [newContactLast, setNewContactLast] = useState<string>("");
  const [docxDownloading, setDocxDownloading] = useState<boolean>(false);

  // Broadcast & Batch state
  const [broadcasts, setBroadcasts] = useState<any[]>([]);
  const [broadcastLoading, setBroadcastLoading] = useState<boolean>(false);
  const [bcName, setBcName] = useState<string>("");
  const [bcSubject, setBcSubject] = useState<string>("");
  const [bcHtml, setBcHtml] = useState<string>("");
  const [batchRecipients, setBatchRecipients] = useState<string>("");
  const [batchSubject, setBatchSubject] = useState<string>("");
  const [batchHtml, setBatchHtml] = useState<string>("");
  const [batchSending, setBatchSending] = useState<boolean>(false);

  // Aliases & Templates form state
  const [newAliasName, setNewAliasName] = useState<string>("");
  const [newAliasEmail, setNewAliasEmail] = useState<string>("");
  const [newAliasAvatar, setNewAliasAvatar] = useState<string>("");
  const [newAliasSig, setNewAliasSig] = useState<string>("");
  const [editingAliasAvatarId, setEditingAliasAvatarId] = useState<number | null>(null);
  const [editingAliasAvatarUrl, setEditingAliasAvatarUrl] = useState<string>("");
  const [newTplName, setNewTplName] = useState<string>("");
  const [newTplCat, setNewTplCat] = useState<string>("Hamkorlik");
  const [newTplSubject, setNewTplSubject] = useState<string>("");
  const [newTplHtml, setNewTplHtml] = useState<string>("");

  // Webhooks & Events state
  const [webhooks, setWebhooks] = useState<any[]>([]);
  const [webhooksLoading, setWebhooksLoading] = useState<boolean>(false);
  const [eventsLog, setEventsLog] = useState<MailEventRow[]>([]);
  const [newWebhookUrl, setNewWebhookUrl] = useState<string>(() =>
    typeof window !== "undefined" ? `${window.location.origin}/api/webhooks/resend` : "https://www.sweetmarket.uz/api/webhooks/resend"
  );
  const [freshSigningSecret, setFreshSigningSecret] = useState<string | null>(null);

  // ChatGPT MCP & OAuth 2.0 state
  const [oauthClients, setOauthClients] = useState<any[]>([]);
  const [oauthTokens, setOauthTokens] = useState<any[]>([]);
  const [oauthLoading, setOauthLoading] = useState<boolean>(false);
  const [newOauthClientName, setNewOauthClientName] = useState<string>("ChatGPT SweetMail App");
  const [newOauthRedirectUri, setNewOauthRedirectUri] = useState<string>(
    "https://chatgpt.com/connector_platform_oauth_redirect"
  );
  const [newOauthWithSecret, setNewOauthWithSecret] = useState<boolean>(true);
  const [creatingOauthClient, setCreatingOauthClient] = useState<boolean>(false);
  const [freshOauthCredentials, setFreshOauthCredentials] = useState<{
    clientId: string;
    clientSecret: string | null;
    clientName: string;
  } | null>(null);

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const copyText = useCallback(async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((p) => (p === key ? null : p)), 2000);
    } catch {
      showToast("err", "Nusxa olib bo'lmadi.");
    }
  }, [showToast]);

  const activeAlias = useMemo(() => {
    if (!activeMailbox) return null;
    const norm = activeMailbox.toLowerCase().trim();
    return aliases.find((a) => a.email.toLowerCase().trim() === norm) || null;
  }, [aliases, activeMailbox]);

  const totalUnreadAllMailboxes = useMemo(() => {
    const vals = Object.values(mailboxUnread);
    if (vals.length === 0) return counts.unread;
    return vals.reduce((acc, n) => acc + Number(n || 0), 0);
  }, [mailboxUnread, counts.unread]);

  const renderAliasAvatar = useCallback(
    (alias: { displayName?: string | null; email?: string | null; avatarUrl?: string | null } | null, size: "sm" | "md" = "md") => {
      const dim = size === "sm" ? "w-5 h-5 text-[10px]" : "w-8 h-8 text-xs";
      const label = (alias?.displayName || alias?.email || "S").trim();
      const initials = label.slice(0, 2).toUpperCase();
      if (alias?.avatarUrl) {
        return (
          <img
            src={alias.avatarUrl}
            alt={label}
            referrerPolicy="no-referrer"
            className={`${dim} rounded-full object-cover border border-slate-200 bg-white shrink-0`}
          />
        );
      }
      return (
        <span
          className={`${dim} rounded-full bg-[#5B2E10] text-white font-bold flex items-center justify-center shrink-0`}
        >
          {initials}
        </span>
      );
    },
    []
  );

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const qs = activeMailbox ? `?mailbox=${encodeURIComponent(activeMailbox)}` : "";
      const data = await apiFetch(`/api/admin/mail/status${qs}`);
      setResendConfigured(Boolean(data?.configured));
      setWebhookConfigured(Boolean(data?.webhookSecretConfigured));
      if (data?.defaultFrom) setDefaultFrom(String(data.defaultFrom));
      if (data?.mailboxUnread && typeof data.mailboxUnread === "object") {
        setMailboxUnread(data.mailboxUnread);
      }
      if (data?.mailboxTotals && typeof data.mailboxTotals === "object") {
        setMailboxTotals(data.mailboxTotals);
      }
      if (data?.counts) {
        setCounts(data.counts);
        const globalUnread = activeMailbox
          ? Object.values(data?.mailboxUnread || {}).reduce(
              (s: number, n: any) => s + Number(n || 0),
              0
            )
          : Number(data.counts.unread || 0);
        onUnreadCountChange?.(globalUnread);
      }
      if (Array.isArray(data?.labels)) setLabelsList(data.labels);
      if (Array.isArray(data?.aliases)) {
        setAliases(data.aliases);
        setComposeFrom((prev) => {
          if (prev) return prev;
          const matchingActive = activeMailbox
            ? data.aliases.find(
                (a: MailAlias) => a.email.toLowerCase() === activeMailbox.toLowerCase()
              )
            : null;
          const def =
            matchingActive ||
            data.aliases.find((a: MailAlias) => a.isDefault && a.isActive) ||
            data.aliases[0];
          return def ? `${def.displayName} <${def.email}>` : data.defaultFrom || "";
        });
      }
      if (Array.isArray(data?.templates)) setTemplates(data.templates);
    } catch (err: any) {
      showToast("err", err?.message || "Mail holatini yuklab bo'lmadi.");
    } finally {
      setStatusLoading(false);
    }
  }, [apiFetch, activeMailbox, onUnreadCountChange, showToast]);

  const loadMessages = useCallback(async () => {
    setMessagesLoading(true);
    try {
      const qs = new URLSearchParams();
      qs.set("folder", folder);
      if (searchQuery.trim()) qs.set("search", searchQuery.trim());
      if (activeLabel) qs.set("label", activeLabel);
      if (activeMailbox) qs.set("mailbox", activeMailbox);
      if (unreadOnly) qs.set("unread", "1");
      const data = await apiFetch(`/api/admin/mail/messages?${qs.toString()}`);
      setMessages(Array.isArray(data?.messages) ? data.messages : []);
      setSelectedIds([]);
    } catch (err: any) {
      showToast("err", err?.message || "Xabarlarni yuklab bo'lmadi.");
    } finally {
      setMessagesLoading(false);
    }
  }, [apiFetch, folder, searchQuery, activeLabel, activeMailbox, unreadOnly, showToast]);

  const openMessage = useCallback(
    async (id: number) => {
      setActiveMessageId(id);
      setDetailLoading(true);
      setReplyText("");
      setRescheduleInput("");
      try {
        const data = await apiFetch(`/api/admin/mail/messages/${id}`);
        setActiveThread(Array.isArray(data?.thread) ? data.thread : data?.message ? [data.message] : []);
        setActiveEvents(Array.isArray(data?.events) ? data.events : []);
        setMessages((prev) => prev.map((m) => (m.id === id ? { ...m, isRead: true } : m)));
        void loadStatus();
      } catch (err: any) {
        showToast("err", err?.message || "Xabarni ochib bo'lmadi.");
      } finally {
        setDetailLoading(false);
      }
    },
    [apiFetch, loadStatus, showToast]
  );

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (view === "messages") {
      if (!searchQuery.trim()) {
        void loadMessages();
        return;
      }
      const t = window.setTimeout(() => {
        void loadMessages();
      }, 220);
      return () => window.clearTimeout(t);
    }
  }, [view, searchQuery, loadMessages]);

  // Load sub-view data lazily
  const loadDomains = useCallback(async () => {
    setDomainsLoading(true);
    try {
      const data = await apiFetch("/api/admin/mail/domains");
      const list = Array.isArray(data?.domains) ? data.domains : [];
      setDomains(list);
      if (list[0]?.id && !selectedDomainDetail) {
        const det = await apiFetch(`/api/admin/mail/domains/${encodeURIComponent(list[0].id)}`);
        if (det?.domain) setSelectedDomainDetail(det.domain);
      }
    } catch (err: any) {
      showToast("err", err?.message || "Domenlarni yuklab bo'lmadi.");
    } finally {
      setDomainsLoading(false);
    }
  }, [apiFetch, selectedDomainDetail, showToast]);

  const loadContactsAndAudiences = useCallback(
    async (audId?: string) => {
      setContactsLoading(true);
      try {
        const audData = await apiFetch("/api/admin/mail/audiences").catch(() => ({ audiences: [] }));
        const audList = Array.isArray(audData?.audiences) ? audData.audiences : [];
        setAudiences(audList);
        const targetAud = audId !== undefined ? audId : activeAudienceId || audList[0]?.id || "";
        if (targetAud && targetAud !== activeAudienceId) setActiveAudienceId(targetAud);
        const cData = await apiFetch(
          `/api/admin/mail/contacts${targetAud ? `?audienceId=${encodeURIComponent(targetAud)}` : ""}`
        );
        setContacts(Array.isArray(cData?.contacts) ? cData.contacts : []);
      } catch (err: any) {
        showToast("err", err?.message || "Kontaktlarni yuklab bo'lmadi.");
      } finally {
        setContactsLoading(false);
      }
    },
    [apiFetch, activeAudienceId, showToast]
  );

  const loadBroadcasts = useCallback(async () => {
    setBroadcastLoading(true);
    try {
      const [bcData, audData] = await Promise.all([
        apiFetch("/api/admin/mail/broadcasts"),
        apiFetch("/api/admin/mail/audiences").catch(() => ({ audiences: [] })),
      ]);
      setBroadcasts(Array.isArray(bcData?.broadcasts) ? bcData.broadcasts : []);
      setAudiences(Array.isArray(audData?.audiences) ? audData.audiences : []);
    } catch (err: any) {
      showToast("err", err?.message || "Broadcastlarni yuklab bo'lmadi.");
    } finally {
      setBroadcastLoading(false);
    }
  }, [apiFetch, showToast]);

  const loadWebhooksAndEvents = useCallback(async () => {
    setWebhooksLoading(true);
    try {
      const [whRes, evRes] = await Promise.all([
        apiFetch("/api/admin/mail/webhooks").catch(() => ({ webhooks: [] })),
        apiFetch("/api/admin/mail/events").catch(() => ({ events: [] })),
      ]);
      setWebhooks(Array.isArray(whRes?.webhooks) ? whRes.webhooks : []);
      setEventsLog(Array.isArray(evRes?.events) ? evRes.events : []);
    } catch (err: any) {
      showToast("err", err?.message || "Webhook ma'lumotlarini yuklab bo'lmadi.");
    } finally {
      setWebhooksLoading(false);
    }
  }, [apiFetch, showToast]);

  const loadMcpOauth = useCallback(async () => {
    setOauthLoading(true);
    try {
      const data = await apiFetch("/api/admin/mail/oauth/clients");
      setOauthClients(Array.isArray(data?.clients) ? data.clients : []);
      setOauthTokens(Array.isArray(data?.tokens) ? data.tokens : []);
    } catch (err: any) {
      showToast("err", err?.message || "MCP OAuth ma'lumotlarini yuklab bo'lmadi.");
    } finally {
      setOauthLoading(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    if (view === "domains") void loadDomains();
    if (view === "contacts") void loadContactsAndAudiences();
    if (view === "broadcasts") void loadBroadcasts();
    if (view === "webhooks") void loadWebhooksAndEvents();
    if (view === "mcp") void loadMcpOauth();
  }, [view]);

  const handleSync = useCallback(
    async (silent = false) => {
      if (syncingRef.current) return;
      syncingRef.current = true;
      if (!silent) setSyncing(true);
      try {
        const data = await apiFetch("/api/admin/mail/sync", { method: "POST" });
        const warns = Array.isArray(data?.warnings) ? data.warnings : [];
        setSyncWarnings(warns);
        if (data?.diagnostics) setSyncDiagnostics(data.diagnostics);

        const inCount = Number(data?.inboundImported || 0);
        const outCount = Number(data?.outboundImported || 0);

        if (!silent) {
          showToast(
            "ok",
            `Sinxronizatsiya tugadi: +${inCount} kiruvchi, +${outCount} yuborilgan.`
          );
          if (warns.length > 0) {
            showToast("err", warns[0]);
          }
        } else if (inCount > 0) {
          showToast("ok", `+${inCount} ta yangi kiruvchi xabar keldi!`);
        }

        if (!silent || inCount > 0 || outCount > 0) {
          await Promise.all([loadStatus(), loadMessages()]);
        }
      } catch (err: any) {
        if (!silent) {
          showToast("err", err?.message || "Sinxronizatsiyada xatolik.");
        }
      } finally {
        syncingRef.current = false;
        if (!silent) setSyncing(false);
      }
    },
    [apiFetch, loadMessages, loadStatus, showToast]
  );

  // Auto-sync once on mount when Resend API is configured, and poll every 25s if webhook isn't active yet
  useEffect(() => {
    if (!resendConfigured) return;
    if (!autoSyncedRef.current) {
      autoSyncedRef.current = true;
      void handleSync(true);
    }
    if (webhookConfigured || view !== "messages") return;
    const timer = window.setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "visible") {
        void handleSync(true);
      }
    }, 25000);
    return () => window.clearInterval(timer);
  }, [resendConfigured, webhookConfigured, view, handleSync]);

  const switchMailbox = (email: string) => {
    setActiveMailbox(email);
    setView("messages");
    setFolder("inbox");
    setActiveLabel("");
    setActiveMessageId(null);
    setActiveThread([]);
    setReplyText("");
  };

  const openComposeNew = (prefill?: {
    fromAccountEmail?: string;
    to?: string;
    cc?: string;
    subject?: string;
    html?: string;
    inReplyTo?: string | null;
    references?: string | null;
    threadKey?: string | null;
    draftId?: number | null;
  }) => {
    const preferredEmail = activeAlias?.email || prefill?.fromAccountEmail || "";
    const chosenAlias =
      (preferredEmail
        ? aliases.find((a) => a.email.toLowerCase() === preferredEmail.toLowerCase())
        : null) ||
      aliases.find((a) => a.isDefault && a.isActive) ||
      aliases[0];

    setComposeFrom(chosenAlias ? `${chosenAlias.displayName} <${chosenAlias.email}>` : defaultFrom);
    setComposeSenderLocked(Boolean(activeAlias));
    setComposeIncludeLogo(Boolean(chosenAlias?.avatarUrl));
    setComposeTo(prefill?.to || "");
    setComposeCc(prefill?.cc || "");
    setComposeBcc("");
    setComposeReplyTo("");
    setShowCcBcc(Boolean(prefill?.cc));
    setComposeSubject(prefill?.subject || "");
    setComposeHtml(
      prefill?.html !== undefined
        ? prefill.html
        : chosenAlias?.signatureHtml
          ? `\n\n${chosenAlias.signatureHtml}`
          : ""
    );
    setComposeSchedule("");
    setComposeLabels("");
    setComposeInReplyTo(prefill?.inReplyTo || null);
    setComposeReferences(prefill?.references || null);
    setComposeThreadKey(prefill?.threadKey || null);
    setComposeDraftId(prefill?.draftId || null);
    setComposeAttachments([]);
    setComposePreview(false);
    setComposeMinimized(false);
    setComposeOpen(true);
  };

  const insertFormatSnippet = (before: string, after = "") => {
    const el = composeTextareaRef.current;
    if (!el) {
      setComposeHtml((prev) => `${prev}${before}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = composeHtml.slice(start, end);
    const next = `${composeHtml.slice(0, start)}${before}${selected || "matn"}${after}${composeHtml.slice(end)}`;
    setComposeHtml(next);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + (selected || "matn").length);
    }, 0);
  };

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const next: ComposeAttachment[] = [...composeAttachments];
    for (const file of files) {
      if (next.length >= 10) {
        showToast("err", "Maksimal 10 ta fayl biriktirish mumkin.");
        break;
      }
      if (file.size > 4.5 * 1024 * 1024) {
        showToast("err", `${file.name} hajmi juda katta (maks 4.5 MB).`);
        continue;
      }
      try {
        const b64 = await readFileAsBase64(file);
        next.push({
          filename: file.name,
          contentType: file.type || "application/octet-stream",
          content: b64,
          sizeBytes: file.size,
        });
      } catch {
        showToast("err", `${file.name} o'qilmadi.`);
      }
    }
    setComposeAttachments(next);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handleSendCompose = async (saveAsDraft = false) => {
    setComposeSending(true);
    try {
      const payload = {
        from: composeFrom || defaultFrom,
        to: composeTo,
        cc: composeCc,
        bcc: composeBcc,
        replyTo: composeReplyTo,
        subject: composeSubject,
        html: composeHtml.includes("<") ? composeHtml : composeHtml.replace(/\n/g, "<br/>"),
        text: composeHtml.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(),
        includeLogo: composeIncludeLogo,
        scheduledAt: composeSchedule ? new Date(composeSchedule).toISOString() : undefined,
        labels: composeLabels
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        inReplyTo: composeInReplyTo,
        references: composeReferences,
        threadKey: composeThreadKey,
        draftId: composeDraftId,
        saveAsDraft,
        attachments: composeAttachments.map((a) => ({
          filename: a.filename,
          contentType: a.contentType,
          content: a.content,
        })),
      };
      await apiFetch("/api/admin/mail/messages/send", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      showToast(
        "ok",
        saveAsDraft
          ? "Qoralama saqlandi."
          : composeSchedule
            ? "Xabar rejalashtirildi!"
            : "Xabar Resend orqali yuborildi!"
      );
      setComposeOpen(false);
      await Promise.all([loadStatus(), loadMessages()]);
    } catch (err: any) {
      showToast("err", err?.message || "Xabar yuborilmadi.");
    } finally {
      setComposeSending(false);
    }
  };

  const activeMessage = useMemo(() => {
    if (!activeMessageId) return null;
    return activeThread.find((t) => t.id === activeMessageId) || activeThread[activeThread.length - 1] || null;
  }, [activeMessageId, activeThread]);

  const detectMessageOwnerAlias = useCallback(
    (msg: MailMessageFull | null): MailAlias | null => {
      if (!msg) return null;
      const partyEmails = [
        msg.fromEmail,
        ...(msg.toEmails || []),
        ...(msg.ccEmails || []),
      ].map((e) => String(e || "").toLowerCase().trim());
      return (
        aliases.find((a) => partyEmails.includes(a.email.toLowerCase().trim())) || null
      );
    },
    [aliases]
  );

  const effectiveReplyAlias = useMemo(() => {
    if (activeAlias) return activeAlias;
    return (
      detectMessageOwnerAlias(activeMessage) ||
      aliases.find((a) => a.isDefault && a.isActive) ||
      aliases[0] ||
      null
    );
  }, [activeAlias, detectMessageOwnerAlias, activeMessage, aliases]);

  const detectedMsgAlias = useMemo(
    () => detectMessageOwnerAlias(activeMessage),
    [detectMessageOwnerAlias, activeMessage]
  );

  const handleQuickReply = async () => {
    if (!activeMessage || !replyText.trim()) return;
    setReplySending(true);
    try {
      const targetEmail =
        activeMessage.direction === "inbound"
          ? activeMessage.replyToEmails?.[0] || activeMessage.fromEmail
          : (activeMessage.toEmails || []).find((e) => e && e !== "unknown@sweetmarket.uz") || "";
      const chosenAlias = effectiveReplyAlias;
      const fromVal = chosenAlias ? `${chosenAlias.displayName} <${chosenAlias.email}>` : defaultFrom;
      const htmlBody = `<p>${replyText.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>")}</p>${chosenAlias?.signatureHtml || ""}`;
      await apiFetch("/api/admin/mail/messages/send", {
        method: "POST",
        body: JSON.stringify({
          from: fromVal,
          to: [targetEmail],
          subject: activeMessage.subject.toLowerCase().startsWith("re:")
            ? activeMessage.subject
            : `Re: ${activeMessage.subject}`,
          html: htmlBody,
          text: replyText,
          includeLogo: replyIncludeLogo && Boolean(chosenAlias?.avatarUrl),
          inReplyTo: activeMessage.messageIdHeader || undefined,
          references: [activeMessage.referencesHeader, activeMessage.messageIdHeader]
            .filter(Boolean)
            .join(" ") || undefined,
          threadKey: activeMessage.threadKey,
        }),
      });
      setReplyText("");
      showToast("ok", `Javob ${chosenAlias?.email || "SweetMarket"} nomidan yuborildi!`);
      await Promise.all([openMessage(activeMessage.id), loadStatus(), loadMessages()]);
    } catch (err: any) {
      showToast("err", err?.message || "Javob yuborilmadi.");
    } finally {
      setReplySending(false);
    }
  };

  const updateMessage = async (id: number, patch: Record<string, any>) => {
    try {
      await apiFetch(`/api/admin/mail/messages/${id}`, {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
      if (patch.folder && patch.folder !== folder && activeMessageId === id) {
        setActiveMessageId(null);
        setActiveThread([]);
      }
      await Promise.all([loadStatus(), loadMessages()]);
      if (activeMessageId === id && !patch.folder) {
        await openMessage(id);
      }
    } catch (err: any) {
      showToast("err", err?.message || "Yangilab bo'lmadi.");
    }
  };

  const handleBulkAction = async (action: string) => {
    if (!selectedIds.length) return;
    try {
      await apiFetch("/api/admin/mail/messages/bulk", {
        method: "POST",
        body: JSON.stringify({ ids: selectedIds, action }),
      });
      showToast("ok", `${selectedIds.length} ta xabar yangilandi.`);
      setSelectedIds([]);
      await Promise.all([loadStatus(), loadMessages()]);
    } catch (err: any) {
      showToast("err", err?.message || "Ommaviy amal bajarilmadi.");
    }
  };

  const handleDownloadAttachment = async (msgId: number, att: MailAttachmentMeta) => {
    try {
      const res = await apiFetch(`/api/admin/mail/messages/${msgId}/attachments/${encodeURIComponent(att.id)}`);
      const url = res?.attachment?.download_url;
      if (url && /^https?:\/\//i.test(url)) {
        const a = document.createElement("a");
        a.href = url;
        a.target = "_blank";
        a.rel = "noopener noreferrer";
        a.download = att.filename;
        a.click();
      } else {
        showToast("err", "Yuklab olish havolasi mavjud emas.");
      }
    } catch (err: any) {
      showToast("err", err?.message || "Faylni yuklab bo'lmadi.");
    }
  };

  const handleDownloadDocx = async (endpoint: string, fallbackName: string) => {
    setDocxDownloading(true);
    try {
      const data = await apiFetch(`${endpoint}?format=json`);
      const base64 = String(data?.base64 || "");
      if (!base64) throw new Error("DOCX fayl bo'sh qaytdi.");
      const binStr = atob(base64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      const blob = new Blob([bytes], {
        type:
          data?.contentType ||
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = String(data?.filename || fallbackName);
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast("ok", "DOCX hujjat yuklab olindi!");
    } catch (err: any) {
      showToast("err", err?.message || "DOCX yuklab bo'lmadi.");
    } finally {
      setDocxDownloading(false);
    }
  };

  const folderItems: Array<{ id: MailFolder; label: string; icon: any; badge?: number }> = [
    { id: "inbox", label: "Kiruvchi", icon: Inbox, badge: counts.unread },
    { id: "starred", label: "Yulduzchali", icon: Star, badge: counts.starred },
    { id: "sent", label: "Yuborilgan", icon: Send },
    { id: "scheduled", label: "Rejalashtirilgan", icon: CalendarClock, badge: counts.scheduled },
    { id: "drafts", label: "Qoralamalar", icon: FileText, badge: counts.drafts },
    { id: "archive", label: "Arxiv", icon: Archive },
    { id: "trash", label: "Chiqindi", icon: Trash2 },
  ];

  const workspaceTools: Array<{ id: MailView; label: string; icon: any }> = [
    { id: "domains", label: "Domenlar & DNS", icon: Globe },
    { id: "contacts", label: "Kontaktlar", icon: Users },
    { id: "broadcasts", label: "Broadcast & Batch", icon: Layers },
    { id: "templates", label: "Shablonlar & Aliaslar", icon: Sparkles },
    { id: "webhooks", label: "Webhooks & Jurnal", icon: Webhook },
    { id: "mcp", label: "ChatGPT & MCP", icon: Bot },
  ];

  return (
    <div className="space-y-4">
      {/* Top Status Strip */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          {activeAlias ? (
            renderAliasAvatar(activeAlias, "md")
          ) : (
            <div className="w-9 h-9 rounded-lg bg-[#5B2E10] text-white flex items-center justify-center shrink-0">
              <Mail className="w-4 h-4" />
            </div>
          )}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-slate-900">SweetMarket Mail Workspace</h2>
              <span
                className={`px-2 py-0.5 rounded-md border text-[10px] font-bold truncate max-w-[220px] ${
                  activeAlias
                    ? "bg-[#5B2E10]/10 text-[#5B2E10] border-[#5B2E10]/20"
                    : "bg-slate-100 text-slate-700 border-slate-200"
                }`}
              >
                {activeAlias ? `Faol hisob: ${activeAlias.email}` : "Barcha pochtalar"}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 truncate">
              Resend API orqali kiruvchi, chiquvchi, rejalashtirilgan xatlar va Telegram boshqaruvi
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <span
            className={`px-2.5 py-1 rounded-md border font-semibold ${
              resendConfigured
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-amber-50 text-amber-800 border-amber-200"
            }`}
          >
            {resendConfigured ? "Resend API ulangan" : "RESEND_API_KEY kiritilmagan"}
          </span>
          <span
            className={`px-2.5 py-1 rounded-md border font-semibold ${
              webhookConfigured
                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                : "bg-slate-100 text-slate-600 border-slate-200"
            }`}
          >
            {webhookConfigured ? "Webhook himoyalangan" : "Webhook secret kutilmoqda"}
          </span>
          {onToggleFullscreen && (
            <button
              type="button"
              onClick={onToggleFullscreen}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
              title={isFullscreen ? "Admin CRM ga qaytish" : "Alohida katta sahifada ochish (/admin/mail)"}
            >
              {isFullscreen ? (
                <>
                  <ArrowLeft className="w-3.5 h-3.5" />
                  CRM ga qaytish
                </>
              ) : (
                <>
                  <Maximize2 className="w-3.5 h-3.5" />
                  To‘liq sahifa (/admin/mail)
                </>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              handleDownloadDocx(
                "/api/admin/mail/guide/docx",
                "SweetMarket_Mail_Workspace_Resend_Guide.docx"
              )
            }
            disabled={docxDownloading}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 font-semibold hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            DOCX Qo'llanma
          </button>
          <button
            type="button"
            onClick={() => handleSync(false)}
            disabled={syncing || !resendConfigured}
            className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold hover:bg-slate-800 disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
            Resend Sync
          </button>
        </div>
      </div>

      {/* Inbound / Webhook Diagnostic Notice */}
      {resendConfigured &&
        (syncWarnings.length > 0 ||
          !webhookConfigured ||
          syncDiagnostics?.receivingEnabled === false ||
          syncDiagnostics?.hasReceivingWebhook === false) && (
          <div className="bg-amber-50/90 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-950 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 flex-1 min-w-[260px]">
              <div className="font-bold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                Kiruvchi xatlar (Inbound) holati
              </div>
              {syncWarnings.map((w, idx) => (
                <p key={idx} className="text-[11px] text-rose-800 font-medium">
                  • {w}
                </p>
              ))}
              {!webhookConfigured && (
                <p className="text-[11px] text-amber-900">
                  • <strong>RESEND_WEBHOOK_SECRET</strong> kiritilmagan — real-vaqt webhook o‘rniga hozircha har 25 soniyada avtomatik sinxronizatsiya ishlayapti. Darhol kelishi uchun{" "}
                  <strong>Webhooks &amp; Jurnal</strong> bo‘limida webhook qo‘shib secret’ni Vercel’ga kiriting.
                </p>
              )}
              {syncDiagnostics && !syncDiagnostics.restrictedApiKey && syncDiagnostics.totalReceivedOnResend === 0 && (
                <p className="text-[11px] text-amber-800">
                  • Hozircha Resend Inbound bazasida kiruvchi xat ko‘rinmadi — Resend Dashboard → Domains → <strong>sweetmarket.uz</strong> ichida <strong>Enable Receiving</strong> yoqilganini va MX yozuvi tasdiqlanganini tekshiring.
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSync(false)}
                disabled={syncing}
                className="px-2.5 py-1.5 rounded-lg bg-amber-900 text-white text-[11px] font-semibold hover:bg-amber-800 cursor-pointer"
              >
                Tekshirish (Sync)
              </button>
              <button
                type="button"
                onClick={() => setView("domains")}
                className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
              >
                Domenlar &amp; DNS
              </button>
              <button
                type="button"
                onClick={() => setView("webhooks")}
                className="px-2.5 py-1.5 rounded-lg border border-amber-300 bg-white text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
              >
                Webhooks sozlash →
              </button>
            </div>
          </div>
        )}

      {/* Inline Toast */}
      {toast && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-rose-50 border-rose-200 text-rose-800"
          }`}
        >
          <span className="flex items-center gap-2">
            {toast.type === "ok" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0" />
            )}
            {toast.text}
          </span>
          <button type="button" onClick={() => setToast(null)} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main Gmail Layout */}
      <div
        className={`bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-[265px_1fr] ${
          isFullscreen ? "min-h-[calc(100vh-140px)]" : "min-h-[680px]"
        }`}
      >
        {/* Left Navigation Rail */}
        <aside className="border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-3 flex flex-col gap-3.5">
          {/* Telegram-Style Account Switcher */}
          <div className="bg-white border border-slate-200 rounded-xl p-2 space-y-1 shadow-2xs">
            <div className="px-1.5 pb-1 flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <span>Pochta hisoblari</span>
              <button
                type="button"
                onClick={() => setView("templates")}
                className="text-[#5B2E10] hover:underline normal-case font-semibold cursor-pointer"
              >
                + Sozlash
              </button>
            </div>

            <button
              type="button"
              onClick={() => switchMailbox("")}
              className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                activeMailbox === ""
                  ? "bg-slate-900 text-white"
                  : "hover:bg-slate-100 text-slate-700"
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <span
                  className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                    activeMailbox === "" ? "bg-white/15 text-white" : "bg-slate-200 text-slate-700"
                  }`}
                >
                  <Layers className="w-3.5 h-3.5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[11px] font-bold truncate">Barcha pochtalar</span>
                  <span
                    className={`block text-[10px] truncate ${
                      activeMailbox === "" ? "text-slate-300" : "text-slate-400"
                    }`}
                  >
                    Umumiy kiruvchi quti
                  </span>
                </span>
              </span>
              {totalUnreadAllMailboxes > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                    activeMailbox === ""
                      ? "bg-emerald-400 text-slate-950"
                      : "bg-[#5B2E10] text-white"
                  }`}
                >
                  {totalUnreadAllMailboxes}
                </span>
              )}
            </button>

            <div className="space-y-1 max-h-[210px] overflow-y-auto pt-0.5">
              {aliases.map((al) => {
                const emailKey = al.email.toLowerCase();
                const isSelected = activeMailbox.toLowerCase() === emailKey;
                const unreadCnt = mailboxUnread[emailKey] || 0;
                const totalCnt = mailboxTotals[emailKey] || 0;
                return (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => switchMailbox(al.email)}
                    className={`w-full px-2 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left transition cursor-pointer ${
                      isSelected
                        ? "bg-[#5B2E10] text-white shadow-xs"
                        : "hover:bg-slate-100 text-slate-700"
                    }`}
                    title={`${al.displayName} <${al.email}>`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      {renderAliasAvatar(al, "md")}
                      <span className="min-w-0">
                        <span className="block text-[11px] font-bold truncate">
                          {al.displayName}
                        </span>
                        <span
                          className={`block text-[10px] truncate ${
                            isSelected ? "text-amber-100" : "text-slate-400"
                          }`}
                        >
                          {al.email}
                        </span>
                      </span>
                    </span>
                    <span className="flex items-center gap-1 shrink-0">
                      {unreadCnt > 0 ? (
                        <span
                          className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                            isSelected
                              ? "bg-amber-300 text-[#5B2E10]"
                              : "bg-emerald-600 text-white"
                          }`}
                        >
                          {unreadCnt}
                        </span>
                      ) : totalCnt > 0 ? (
                        <span
                          className={`text-[10px] tabular-nums ${
                            isSelected ? "text-amber-100/80" : "text-slate-400"
                          }`}
                        >
                          {totalCnt}
                        </span>
                      ) : null}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={() => openComposeNew()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#5B2E10] text-white text-xs font-semibold hover:bg-[#4a240c] transition flex items-center justify-center gap-2 cursor-pointer shadow-sm"
          >
            <PenSquare className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {activeAlias ? `${activeAlias.email.split("@")[0]}@ dan yozish` : "Yozish"}
            </span>
          </button>

          {/* Folders (scoped to active account when one is selected) */}
          <div className="space-y-0.5">
            {folderItems.map((item) => {
              const Icon = item.icon;
              const isActive = view === "messages" && folder === item.id && !activeLabel;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setView("messages");
                    setFolder(item.id);
                    setActiveLabel("");
                    setActiveMessageId(null);
                  }}
                  className={`w-full px-3 py-2 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition cursor-pointer ${
                    isActive
                      ? "bg-[#5B2E10]/10 text-[#5B2E10] font-semibold"
                      : "text-slate-600 hover:bg-slate-200/60"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge && item.badge > 0 ? (
                    <span className="text-[11px] font-bold tabular-nums text-[#5B2E10]">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>

          {/* Labels Filter */}
          {labelsList.length > 0 && (
            <div className="pt-2 border-t border-slate-200 space-y-1">
              <div className="px-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Yorliqlar
              </div>
              {labelsList.map((lbl) => {
                const active = view === "messages" && activeLabel === lbl.name;
                return (
                  <button
                    key={lbl.name}
                    type="button"
                    onClick={() => {
                      setView("messages");
                      setActiveLabel(active ? "" : lbl.name);
                      setActiveMessageId(null);
                    }}
                    className={`w-full px-2.5 py-1.5 rounded-lg text-[12px] flex items-center justify-between gap-2 cursor-pointer ${
                      active ? "bg-amber-100 text-[#5B2E10] font-semibold" : "text-slate-600 hover:bg-slate-200/60"
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <Tag className="w-3 h-3 shrink-0" />
                      {lbl.name}
                    </span>
                    <span className="text-[10px] tabular-nums">{lbl.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Resend Tools */}
          <div className="pt-2 border-t border-slate-200 space-y-0.5 mt-auto">
            <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Resend Asboblar
            </div>
            {workspaceTools.map((tool) => {
              const Icon = tool.icon;
              const active = view === tool.id;
              return (
                <button
                  key={tool.id}
                  type="button"
                  onClick={() => setView(tool.id)}
                  className={`w-full px-3 py-2 rounded-lg text-[12px] font-medium flex items-center gap-2.5 cursor-pointer ${
                    active
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-200/60"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{tool.label}</span>
                </button>
              );
            })}
          </div>
        </aside>

        {/* Right Main Area */}
        <div className="min-w-0 flex flex-col">
          {/* ===== VIEW 1: MESSAGES (LIST + READER) ===== */}
          {view === "messages" && (
            <div
              className={`flex-1 grid grid-cols-1 xl:grid-cols-[360px_1fr] ${
                isFullscreen ? "min-h-[calc(100vh-140px)]" : "min-h-[680px]"
              }`}
            >
              {/* List Column */}
              <div
                className={`border-b xl:border-b-0 xl:border-r border-slate-200 flex flex-col min-w-0 ${
                  activeMessageId ? "hidden xl:flex" : "flex"
                }`}
              >
                {/* Search + Filter Toolbar */}
                <div className="p-3 border-b border-slate-200 space-y-2 bg-white">
                  <div className="relative">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Xabarlar, email yoki mavzu bo'yicha qidirish..."
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-xs focus:outline-none focus:border-[#5B2E10]"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={messages.length > 0 && selectedIds.length === messages.length}
                        onChange={(e) =>
                          setSelectedIds(e.target.checked ? messages.map((m) => m.id) : [])
                        }
                        className="rounded border-slate-300 cursor-pointer"
                      />
                      <button
                        type="button"
                        onClick={() => setUnreadOnly((p) => !p)}
                        className={`px-2 py-1 rounded-md border font-medium cursor-pointer ${
                          unreadOnly
                            ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        O'qilmagan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void loadMessages();
                          void loadStatus();
                        }}
                        className="p-1.5 rounded-md border border-slate-200 hover:bg-slate-50 cursor-pointer"
                        title="Yangilash"
                      >
                        <RefreshCw className={`w-3 h-3 ${messagesLoading || statusLoading ? "animate-spin" : ""}`} />
                      </button>
                    </div>
                    <span className="text-slate-400 tabular-nums">{messages.length} ta</span>
                  </div>

                  {/* Bulk Actions */}
                  {selectedIds.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100">
                      <span className="text-[11px] font-bold text-slate-700 mr-1">
                        {selectedIds.length} tanlandi:
                      </span>
                      <button
                        type="button"
                        onClick={() => handleBulkAction("mark_read")}
                        className="px-2 py-1 rounded border border-slate-200 text-[10px] font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        O'qildi
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBulkAction("archive")}
                        className="px-2 py-1 rounded border border-slate-200 text-[10px] font-semibold hover:bg-slate-50 cursor-pointer"
                      >
                        Arxiv
                      </button>
                      {folder === "trash" ? (
                        <>
                          <button
                            type="button"
                            onClick={() => handleBulkAction("restore")}
                            className="px-2 py-1 rounded border border-emerald-200 text-emerald-700 text-[10px] font-semibold cursor-pointer"
                          >
                            Tiklash
                          </button>
                          <button
                            type="button"
                            onClick={() => handleBulkAction("delete")}
                            className="px-2 py-1 rounded border border-rose-200 text-rose-700 text-[10px] font-semibold cursor-pointer"
                          >
                            Butunlay o'chirish
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleBulkAction("trash")}
                          className="px-2 py-1 rounded border border-rose-200 text-rose-700 text-[10px] font-semibold cursor-pointer"
                        >
                          Chiqindiga
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Message Rows */}
                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {messagesLoading && messages.length === 0 ? (
                    <div className="p-10 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                      <Loader2 className="w-5 h-5 animate-spin" />
                      Xabarlar yuklanmoqda...
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="p-10 text-center space-y-3">
                      <MailOpen className="w-8 h-8 text-slate-300 mx-auto" />
                      <div className="text-xs font-semibold text-slate-600">
                        Bu bo‘limda hozircha xabar yo‘q
                      </div>
                      <p className="text-[11px] text-slate-400 max-w-[240px] mx-auto">
                        {resendConfigured
                          ? "Resend’dan oxirgi xatlarni tortish uchun “Resend Sync” tugmasini bosing yoki yangi xat yozing."
                          : "Server sozlamalariga RESEND_API_KEY kiriting va domain MX/Webhook’ni ulang."}
                      </p>
                    </div>
                  ) : (
                    messages.map((m) => {
                      const active = activeMessageId === m.id;
                      const badge = STATUS_BADGE[m.status];
                      const displayParty =
                        m.direction === "inbound"
                          ? m.fromName || m.fromEmail
                          : `Kimga: ${m.toEmails?.[0] || "—"}`;
                      return (
                        <div
                          key={m.id}
                          onClick={() => {
                            if (m.folder === "drafts") {
                              void apiFetch(`/api/admin/mail/messages/${m.id}?markRead=0`).then((d) => {
                                const msg = d?.message;
                                if (msg) {
                                  openComposeNew({
                                    to: (msg.toEmails || []).join(", "),
                                    cc: (msg.ccEmails || []).join(", "),
                                    subject: msg.subject,
                                    html: msg.bodyHtml || msg.bodyText || "",
                                    draftId: msg.id,
                                    threadKey: msg.threadKey,
                                  });
                                }
                              });
                            } else {
                              void openMessage(m.id);
                            }
                          }}
                          className={`px-3 py-3 cursor-pointer transition flex gap-2.5 items-start ${
                            active
                              ? "bg-[#5B2E10]/8 border-l-2 border-l-[#5B2E10]"
                              : !m.isRead
                                ? "bg-sky-50/40 hover:bg-slate-50"
                                : "hover:bg-slate-50"
                          }`}
                        >
                          <div
                            className="flex flex-col items-center gap-2 pt-0.5 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <input
                              type="checkbox"
                              checked={selectedIds.includes(m.id)}
                              onChange={(e) =>
                                setSelectedIds((prev) =>
                                  e.target.checked
                                    ? [...prev, m.id]
                                    : prev.filter((id) => id !== m.id)
                                )
                              }
                              className="rounded border-slate-300 cursor-pointer"
                            />
                            <button
                              type="button"
                              onClick={() => updateMessage(m.id, { isStarred: !m.isStarred })}
                              className="cursor-pointer"
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  m.isStarred
                                    ? "fill-amber-400 text-amber-500"
                                    : "text-slate-300 hover:text-amber-400"
                                }`}
                              />
                            </button>
                          </div>

                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-xs truncate flex items-center gap-1.5 ${
                                  !m.isRead ? "font-bold text-slate-900" : "font-medium text-slate-700"
                                }`}
                              >
                                {!m.isRead && (
                                  <span className="w-1.5 h-1.5 rounded-full bg-sky-600 shrink-0" />
                                )}
                                <span className="truncate">{displayParty}</span>
                                {(m.threadCount || 1) > 1 && (
                                  <span className="text-[10px] text-slate-400 font-normal">
                                    ({m.threadCount})
                                  </span>
                                )}
                              </span>
                              <span className="text-[10px] text-slate-400 shrink-0 tabular-nums">
                                {formatMailDate(m.scheduledAt || m.createdAt)}
                              </span>
                            </div>

                            <div
                              className={`text-xs truncate ${
                                !m.isRead ? "font-semibold text-slate-900" : "text-slate-700"
                              }`}
                            >
                              {m.subject || "(Mavzusiz)"}
                            </div>

                            <div className="text-[11px] text-slate-500 line-clamp-1">
                              {m.snippet || ""}
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {badge && (
                                <span className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              )}
                              {(m.attachmentCount || 0) > 0 && (
                                <span className="text-[10px] text-slate-500 inline-flex items-center gap-0.5">
                                  <Paperclip className="w-3 h-3" />
                                  {m.attachmentCount}
                                </span>
                              )}
                              {(m.labelsJson || []).map((l) => (
                                <span
                                  key={l}
                                  className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#5B2E10] text-[9px] font-semibold"
                                >
                                  {l}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Conversation Thread Reader */}
              <div
                className={`flex flex-col min-w-0 bg-slate-50/40 ${
                  activeMessageId ? "flex" : "hidden xl:flex"
                }`}
              >
                {!activeMessage ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-10 text-center text-slate-400 gap-2">
                    <Mail className="w-10 h-10 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-500">Xabarni tanlang</p>
                    <p className="text-xs max-w-xs">
                      O‘qish, javob berish, fayl yuklash yoki yetkazilish tarixini ko‘rish uchun chap ro‘yxatdan xatni bosing.
                    </p>
                  </div>
                ) : detailLoading ? (
                  <div className="flex-1 flex items-center justify-center text-slate-400 text-xs gap-2">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    Yuklanmoqda...
                  </div>
                ) : (
                  <>
                    {/* Reader Toolbar */}
                    <div className="px-4 py-3 bg-white border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <button
                          type="button"
                          onClick={() => setActiveMessageId(null)}
                          className="xl:hidden p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                        >
                          <ArrowLeft className="w-4 h-4" />
                        </button>
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {activeMessage.subject}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setRenderMode((m) => (m === "html" ? "text" : "html"))}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Code2 className="w-3.5 h-3.5" />
                          {renderMode === "html" ? "Matn" : "HTML"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleDownloadDocx(
                              `/api/admin/mail/messages/${activeMessage.id}/docx`,
                              `SweetMarket_Mail_${activeMessage.id}.docx`
                            )
                          }
                          disabled={docxDownloading}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                          title="Suhbatni Word (.docx) ga yuklash"
                        >
                          <Download className="w-3.5 h-3.5" />
                          DOCX
                        </button>
                        <button
                          type="button"
                          onClick={() => updateMessage(activeMessage.id, { isRead: false })}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                          title="O'qilmagan qilish"
                        >
                          <Mail className="w-3.5 h-3.5 text-slate-600" />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateMessage(activeMessage.id, { folder: "archive" })}
                          className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                          title="Arxivlash"
                        >
                          <Archive className="w-3.5 h-3.5 text-slate-600" />
                        </button>
                        {activeMessage.folder === "trash" ? (
                          <button
                            type="button"
                            onClick={() => updateMessage(activeMessage.id, { folder: "inbox" })}
                            className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                            title="Tiklash"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateMessage(activeMessage.id, { folder: "trash" })}
                            className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Chiqindiga"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Thread Content */}
                    <div className="flex-1 overflow-y-auto p-4 space-y-4">
                      {/* Labels Bar */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(activeMessage.labelsJson || []).map((lbl) => (
                          <span
                            key={lbl}
                            className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[#5B2E10] text-[10px] font-semibold inline-flex items-center gap-1"
                          >
                            {lbl}
                            <button
                              type="button"
                              onClick={() =>
                                updateMessage(activeMessage.id, {
                                  labels: (activeMessage.labelsJson || []).filter((x) => x !== lbl),
                                })
                              }
                              className="cursor-pointer hover:text-rose-600"
                            >
                              <X className="w-2.5 h-2.5" />
                            </button>
                          </span>
                        ))}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            const v = newLabelText.trim();
                            if (!v) return;
                            const next = Array.from(new Set([...(activeMessage.labelsJson || []), v]));
                            setNewLabelText("");
                            void updateMessage(activeMessage.id, { labels: next });
                          }}
                          className="inline-flex items-center gap-1"
                        >
                          <input
                            type="text"
                            value={newLabelText}
                            onChange={(e) => setNewLabelText(e.target.value)}
                            placeholder="+ yorliq"
                            className="w-24 px-2 py-0.5 rounded border border-slate-200 bg-white text-[10px] focus:outline-none focus:border-[#5B2E10]"
                          />
                        </form>
                      </div>

                      {/* Scheduled Email Controls */}
                      {activeMessage.status === "scheduled" && activeMessage.resendEmailId && (
                        <div className="bg-violet-50 border border-violet-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 text-violet-900 font-semibold">
                            <CalendarClock className="w-4 h-4" />
                            <span>Rejalashtirilgan: {formatFullDateTime(activeMessage.scheduledAt)}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <input
                              type="datetime-local"
                              value={rescheduleInput}
                              onChange={(e) => setRescheduleInput(e.target.value)}
                              className="px-2 py-1 rounded border border-violet-200 bg-white text-[11px]"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (!rescheduleInput) return;
                                void updateMessage(activeMessage.id, {
                                  scheduledAt: new Date(rescheduleInput).toISOString(),
                                });
                              }}
                              className="px-2.5 py-1 rounded bg-violet-700 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Vaqtni o'zgartirish
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiFetch(`/api/admin/mail/messages/${activeMessage.id}/cancel`, {
                                    method: "POST",
                                  });
                                  showToast("ok", "Rejalashtirilgan xat bekor qilindi va qoralamaga o'tdi.");
                                  await Promise.all([loadStatus(), loadMessages(), openMessage(activeMessage.id)]);
                                } catch (err: any) {
                                  showToast("err", err?.message || "Bekor qilib bo'lmadi.");
                                }
                              }}
                              className="px-2.5 py-1 rounded border border-rose-300 text-rose-700 bg-white text-[11px] font-semibold cursor-pointer"
                            >
                              Bekor qilish
                            </button>
                          </div>
                        </div>
                      )}

                      {/* Thread Cards */}
                      {activeThread.map((msg) => {
                        const badge = STATUS_BADGE[msg.status];
                        return (
                          <article
                            key={msg.id}
                            className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-xs"
                          >
                            <div className="px-4 py-3 border-b border-slate-100 flex flex-wrap items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-xs font-bold text-slate-900">
                                    {msg.fromName ? `${msg.fromName} ` : ""}
                                    <span className="font-normal text-slate-500">&lt;{msg.fromEmail}&gt;</span>
                                  </span>
                                  {badge && (
                                    <span className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${badge.cls}`}>
                                      {badge.label}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5">
                                  Kimga: {(msg.toEmails || []).join(", ")}
                                  {msg.ccEmails && msg.ccEmails.length > 0 && (
                                    <> · CC: {msg.ccEmails.join(", ")}</>
                                  )}
                                </div>
                              </div>
                              <span className="text-[11px] text-slate-400 shrink-0">
                                {formatFullDateTime(msg.createdAt)}
                              </span>
                            </div>

                            {/* Safe Sandboxed Email Body */}
                            {renderMode === "html" && msg.bodyHtml ? (
                              <iframe
                                title={`mail-body-${msg.id}`}
                                sandbox=""
                                srcDoc={buildIframeSrcDoc(msg.bodyHtml)}
                                className="w-full min-h-[180px] border-0 bg-white"
                                style={{ height: "260px" }}
                              />
                            ) : (
                              <pre className="p-4 text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                                {msg.bodyText || msg.snippet || "(Bo'sh xabar)"}
                              </pre>
                            )}

                            {/* Attachments */}
                            {Array.isArray(msg.attachmentsJson) && msg.attachmentsJson.length > 0 && (
                              <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 flex flex-wrap gap-2">
                                {msg.attachmentsJson.map((att) => (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={() => handleDownloadAttachment(msg.id, att)}
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <Paperclip className="w-3 h-3 text-slate-500" />
                                    <span className="max-w-[180px] truncate">{att.filename}</span>
                                    {att.sizeBytes ? (
                                      <span className="text-slate-400">{formatBytes(att.sizeBytes)}</span>
                                    ) : null}
                                    <Download className="w-3 h-3 text-[#5B2E10]" />
                                  </button>
                                ))}
                              </div>
                            )}

                            {/* Action Buttons */}
                            <div className="px-4 py-2 border-t border-slate-100 flex flex-wrap items-center gap-2 text-[11px]">
                              <button
                                type="button"
                                onClick={() => {
                                  const msgOwner = detectMessageOwnerAlias(msg);
                                  openComposeNew({
                                    fromAccountEmail: activeAlias?.email || msgOwner?.email,
                                    to:
                                      msg.direction === "inbound"
                                        ? msg.replyToEmails?.[0] || msg.fromEmail
                                        : msg.toEmails?.[0] || "",
                                    subject: msg.subject.toLowerCase().startsWith("re:")
                                      ? msg.subject
                                      : `Re: ${msg.subject}`,
                                    inReplyTo: msg.messageIdHeader || null,
                                    references:
                                      [msg.referencesHeader, msg.messageIdHeader]
                                        .filter(Boolean)
                                        .join(" ") || null,
                                    threadKey: msg.threadKey,
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CornerUpLeft className="w-3 h-3" />
                                Javob berish
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const msgOwner = detectMessageOwnerAlias(msg);
                                  const allCc = Array.from(
                                    new Set([...(msg.toEmails || []), ...(msg.ccEmails || [])])
                                  ).filter((e) => e !== msg.fromEmail);
                                  openComposeNew({
                                    fromAccountEmail: activeAlias?.email || msgOwner?.email,
                                    to: msg.fromEmail,
                                    cc: allCc.join(", "),
                                    subject: msg.subject.toLowerCase().startsWith("re:")
                                      ? msg.subject
                                      : `Re: ${msg.subject}`,
                                    inReplyTo: msg.messageIdHeader || null,
                                    references:
                                      [msg.referencesHeader, msg.messageIdHeader]
                                        .filter(Boolean)
                                        .join(" ") || null,
                                    threadKey: msg.threadKey,
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ReplyAll className="w-3 h-3" />
                                Hammaga
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const msgOwner = detectMessageOwnerAlias(msg);
                                  const esc = (s: string) =>
                                    String(s || "")
                                      .replace(/&/g, "&amp;")
                                      .replace(/</g, "&lt;")
                                      .replace(/>/g, "&gt;");
                                  openComposeNew({
                                    fromAccountEmail: activeAlias?.email || msgOwner?.email,
                                    subject: msg.subject.toLowerCase().startsWith("fwd:")
                                      ? msg.subject
                                      : `Fwd: ${msg.subject}`,
                                    html: `<p><br/></p><blockquote><strong>--- Yo'naltirilgan xabar ---</strong><br/>Kimdan: ${esc(msg.fromEmail)}<br/>Mavzu: ${esc(msg.subject)}<br/><br/>${msg.bodyHtml || esc(msg.bodyText || "").replace(/\n/g, "<br/>")}</blockquote>`,
                                  });
                                }}
                                className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <CornerUpRight className="w-3 h-3" />
                                Yo'naltirish
                              </button>
                            </div>
                          </article>
                        );
                      })}

                      {/* Inline Quick Reply Box */}
                      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-700">
                            {renderAliasAvatar(effectiveReplyAlias, "sm")}
                            <span>
                              Javob yuboruvchi:{" "}
                              <strong className="text-[#5B2E10]">
                                {effectiveReplyAlias
                                  ? `${effectiveReplyAlias.displayName} <${effectiveReplyAlias.email}>`
                                  : defaultFrom}
                              </strong>
                            </span>
                          </div>
                          {effectiveReplyAlias?.avatarUrl && (
                            <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={replyIncludeLogo}
                                onChange={(e) => setReplyIncludeLogo(e.target.checked)}
                                className="rounded border-slate-300"
                              />
                              Logotip qo‘shish
                            </label>
                          )}
                        </div>

                        {activeAlias &&
                          detectedMsgAlias &&
                          detectedMsgAlias.email.toLowerCase() !== activeAlias.email.toLowerCase() && (
                            <div className="px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                              <span>
                                Eslatma: bu xat <strong>{detectedMsgAlias.email}</strong> qutisiga tegishli.
                              </span>
                              <button
                                type="button"
                                onClick={() => switchMailbox(detectedMsgAlias.email)}
                                className="px-2 py-0.5 rounded bg-amber-900 text-white font-semibold cursor-pointer"
                              >
                                {detectedMsgAlias.email} hisobiga o‘tish
                              </button>
                            </div>
                          )}

                        <textarea
                          rows={3}
                          value={replyText}
                          onChange={(e) => setReplyText(e.target.value)}
                          placeholder={`${effectiveReplyAlias?.email || "SweetMarket"} nomidan javob yozing...`}
                          className="w-full p-2.5 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#5B2E10]"
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={handleQuickReply}
                            disabled={replySending || !replyText.trim()}
                            className="px-4 py-1.5 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold hover:bg-[#4a240c] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            {replySending ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                            Javob yuborish
                          </button>
                        </div>
                      </div>

                      {/* Delivery Events Timeline */}
                      {activeEvents.length > 0 && (
                        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                          <div className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            Resend yetkazilish tarixi
                          </div>
                          <div className="space-y-1.5">
                            {activeEvents.map((ev) => (
                              <div
                                key={ev.id}
                                className="flex items-center justify-between gap-2 text-[11px] text-slate-600"
                              >
                                <span className="truncate">
                                  <strong className="text-slate-800">{ev.eventType}</strong>
                                  {ev.summary ? ` — ${ev.summary}` : ""}
                                </span>
                                <span className="text-[10px] text-slate-400 shrink-0">
                                  {formatFullDateTime(ev.occurredAt)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* ===== VIEW 2: DOMAINS & DNS ===== */}
          {view === "domains" && (
            <div className="p-5 space-y-5 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Domenlar &amp; DNS (Resend API)</h3>
                  <p className="text-xs text-slate-500">
                    Yuborish (SPF/DKIM) va qabul qilish (MX inbound) holatini shu yerdan tekshiring.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={loadDomains}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${domainsLoading ? "animate-spin" : ""}`} />
                  Yangilash
                </button>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newDomainName.trim()) return;
                  try {
                    const res = await apiFetch("/api/admin/mail/domains", {
                      method: "POST",
                      body: JSON.stringify({ name: newDomainName.trim() }),
                    });
                    setNewDomainName("");
                    if (res?.domain) setSelectedDomainDetail(res.domain);
                    showToast("ok", "Domen Resend’ga qo‘shildi!");
                    await loadDomains();
                  } catch (err: any) {
                    showToast("err", err?.message || "Domen qo'shilmadi.");
                  }
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={newDomainName}
                  onChange={(e) => setNewDomainName(e.target.value)}
                  placeholder="Masalan: sweetmarket.uz"
                  className="flex-1 min-w-[220px] px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Domen qo'shish
                </button>
              </form>

              <div className="space-y-2">
                {domains.length === 0 ? (
                  <div className="p-6 text-center border border-dashed border-slate-200 rounded-xl text-xs text-slate-500">
                    {domainsLoading ? "Yuklanmoqda..." : "Hozircha Resend’da domen topilmadi."}
                  </div>
                ) : (
                  domains.map((d) => (
                    <div
                      key={d.id}
                      className="p-4 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                          {d.name}
                          <span
                            className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                              d.status === "verified"
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-amber-50 text-amber-700 border-amber-200"
                            }`}
                          >
                            {d.status}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          Region: {d.region} · Yuborish: {d.capabilities?.sending || "enabled"} · Qabul qilish:{" "}
                          {d.capabilities?.receiving || "disabled"}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            const det = await apiFetch(`/api/admin/mail/domains/${encodeURIComponent(d.id)}`);
                            setSelectedDomainDetail(det?.domain || null);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          DNS yozuvlari
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin/mail/domains/${encodeURIComponent(d.id)}/verify`, {
                                method: "POST",
                              });
                              showToast("ok", "DNS tekshiruv so'rovi yuborildi!");
                              await loadDomains();
                            } catch (err: any) {
                              showToast("err", err?.message || "Tekshirib bo'lmadi.");
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                        >
                          Tekshirish
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/mail/domains/${encodeURIComponent(d.id)}`, {
                              method: "DELETE",
                            });
                            showToast("ok", "Domen o'chirildi.");
                            if (selectedDomainDetail?.id === d.id) setSelectedDomainDetail(null);
                            await loadDomains();
                          }}
                          className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {selectedDomainDetail?.records && Array.isArray(selectedDomainDetail.records) && (
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                    {selectedDomainDetail.name} — DNS Yozuvlari (Cloudflare / Eskiz’ga qo‘shing)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-[11px]">
                      <thead className="bg-slate-50/70 border-b border-slate-200 text-slate-500">
                        <tr>
                          <th className="px-3 py-2">Turi</th>
                          <th className="px-3 py-2">Nomi (Host)</th>
                          <th className="px-3 py-2">Qiymat (Value)</th>
                          <th className="px-3 py-2">Holat</th>
                          <th className="px-3 py-2"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {selectedDomainDetail.records.map((r: any, idx: number) => (
                          <tr key={idx}>
                            <td className="px-3 py-2 font-bold text-slate-800">{r.type}</td>
                            <td className="px-3 py-2 font-mono text-slate-600 max-w-[180px] truncate">{r.name}</td>
                            <td className="px-3 py-2 font-mono text-slate-600 max-w-[280px] truncate" title={r.value}>
                              {r.value}
                            </td>
                            <td className="px-3 py-2">{r.status}</td>
                            <td className="px-3 py-2 text-right">
                              <button
                                type="button"
                                onClick={() => copyText(`dns-${idx}`, String(r.value || ""))}
                                className="px-2 py-1 rounded border border-slate-200 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                {copiedKey === `dns-${idx}` ? (
                                  <Check className="w-3 h-3 text-emerald-600" />
                                ) : (
                                  <Copy className="w-3 h-3" />
                                )}
                                Nusxa
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* BIMI External Inbox Avatar Note */}
              <div className="border border-sky-200 bg-sky-50/70 rounded-xl p-4 space-y-2 text-xs text-slate-700">
                <div className="font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-sky-700" />
                  Gmail / Apple Mail kiruvchi xatlarida doira profil logotipi (BIMI) haqida
                </div>
                <p className="text-[11px] leading-relaxed text-slate-600">
                  <strong>Shablonlar &amp; Aliaslar</strong> bo‘limida qo‘yilgan logotip Mail Workspace hisoblarida va yuboriladigan xatlarning yuqori header qismida darhol ko‘rinadi. Qabul qiluvchining tashqi <strong>Gmail / Apple Mail</strong> ro‘yxatidagi kichik doira avatar esa tashqi pochtaning <strong>BIMI</strong> (<code>default._bimi.sweetmarket.uz</code> TXT DNS + tasdiqlangan SVG + VMC sertifikat) yoki Google Account profili orqali boshqariladi.
                </p>
              </div>
            </div>
          )}

          {/* ===== VIEW 3: CONTACTS & AUDIENCES ===== */}
          {view === "contacts" && (
            <div className="p-5 space-y-5 overflow-y-auto">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Kontaktlar &amp; Auditoriyalar</h3>
                  <p className="text-xs text-slate-500">Resend Contacts bazasini boshqaring va bir klikda xat yozing.</p>
                </div>
                <div className="flex items-center gap-2">
                  {audiences.length > 0 && (
                    <select
                      value={activeAudienceId}
                      onChange={(e) => {
                        setActiveAudienceId(e.target.value);
                        void loadContactsAndAudiences(e.target.value);
                      }}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs bg-white"
                    >
                      {audiences.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => loadContactsAndAudiences()}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${contactsLoading ? "animate-spin" : ""}`} />
                  </button>
                </div>
              </div>

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newContactEmail.trim()) return;
                  try {
                    await apiFetch("/api/admin/mail/contacts", {
                      method: "POST",
                      body: JSON.stringify({
                        email: newContactEmail.trim(),
                        firstName: newContactFirst.trim(),
                        lastName: newContactLast.trim(),
                        audienceId: activeAudienceId || undefined,
                      }),
                    });
                    setNewContactEmail("");
                    setNewContactFirst("");
                    setNewContactLast("");
                    showToast("ok", "Kontakt qo'shildi!");
                    await loadContactsAndAudiences();
                  } catch (err: any) {
                    showToast("err", err?.message || "Kontakt qo'shilmadi.");
                  }
                }}
                className="grid grid-cols-1 md:grid-cols-4 gap-2"
              >
                <input
                  type="email"
                  required
                  value={newContactEmail}
                  onChange={(e) => setNewContactEmail(e.target.value)}
                  placeholder="email@domain.com"
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  value={newContactFirst}
                  onChange={(e) => setNewContactFirst(e.target.value)}
                  placeholder="Ism"
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  value={newContactLast}
                  onChange={(e) => setNewContactLast(e.target.value)}
                  placeholder="Familiya"
                  className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold cursor-pointer"
                >
                  + Kontakt qo'shish
                </button>
              </form>

              <div className="border border-slate-200 rounded-xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 text-[11px]">
                    <tr>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2">Ism</th>
                      <th className="px-3 py-2">Holat</th>
                      <th className="px-3 py-2 text-right">Amallar</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {contacts.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-400">
                          {contactsLoading ? "Yuklanmoqda..." : "Kontaktlar yo‘q."}
                        </td>
                      </tr>
                    ) : (
                      contacts.map((c) => (
                        <tr key={c.id}>
                          <td className="px-3 py-2 font-medium text-slate-900">{c.email}</td>
                          <td className="px-3 py-2 text-slate-600">
                            {[c.first_name, c.last_name].filter(Boolean).join(" ") || "—"}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${
                                c.unsubscribed
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : "bg-emerald-50 text-emerald-700 border-emerald-200"
                              }`}
                            >
                              {c.unsubscribed ? "Obunani bekor qilgan" : "Faol"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right space-x-1.5">
                            <button
                              type="button"
                              onClick={() => openComposeNew({ to: c.email })}
                              className="px-2 py-1 rounded border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              Xat yozish
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(
                                  `/api/admin/mail/contacts/${encodeURIComponent(c.id)}${activeAudienceId ? `?audienceId=${encodeURIComponent(activeAudienceId)}` : ""}`,
                                  { method: "DELETE" }
                                );
                                showToast("ok", "Kontakt o'chirildi.");
                                await loadContactsAndAudiences();
                              }}
                              className="p-1 rounded border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ===== VIEW 4: BROADCASTS & BATCH SEND ===== */}
          {view === "broadcasts" && (
            <div className="p-5 space-y-6 overflow-y-auto">
              {/* Batch Send Card */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tezkor Batch Yuborish (100 tagacha email)</h3>
                  <p className="text-xs text-slate-500">
                    Har bir qabul qiluvchiga alohida shaxsiy xat sifatida Resend Batch API orqali bir klikda yuboriladi.
                  </p>
                </div>
                <textarea
                  rows={2}
                  value={batchRecipients}
                  onChange={(e) => setBatchRecipients(e.target.value)}
                  placeholder="partner1@mail.uz, partner2@mail.uz (vergul yoki yangi qatordan)"
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs"
                />
                <input
                  type="text"
                  value={batchSubject}
                  onChange={(e) => setBatchSubject(e.target.value)}
                  placeholder="Mavzu"
                  className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                />
                <textarea
                  rows={4}
                  value={batchHtml}
                  onChange={(e) => setBatchHtml(e.target.value)}
                  placeholder="Xabar matni yoki HTML"
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={batchSending}
                    onClick={async () => {
                      const list = batchRecipients
                        .split(/[,;\n]+/)
                        .map((s) => s.trim())
                        .filter(Boolean);
                      if (!list.length || !batchSubject.trim() || !batchHtml.trim()) {
                        showToast("err", "Qabul qiluvchilar, mavzu va matnni to'ldiring.");
                        return;
                      }
                      setBatchSending(true);
                      try {
                        const res = await apiFetch("/api/admin/mail/messages/batch", {
                          method: "POST",
                          body: JSON.stringify({
                            from: composeFrom || defaultFrom,
                            emails: list.map((email) => ({
                              to: [email],
                              subject: batchSubject.trim(),
                              html: batchHtml.includes("<")
                                ? batchHtml
                                : batchHtml.replace(/\n/g, "<br/>"),
                            })),
                          }),
                        });
                        showToast("ok", `${res?.sentCount || list.length} ta xat yuborildi!`);
                        setBatchRecipients("");
                        await Promise.all([loadStatus(), loadMessages()]);
                      } catch (err: any) {
                        showToast("err", err?.message || "Batch yuborilmadi.");
                      } finally {
                        setBatchSending(false);
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {batchSending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                    Batch yuborish
                  </button>
                </div>
              </div>

              {/* Resend Broadcasts */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Resend Broadcast (Ommaviy kampaniyalar)</h3>
                    <p className="text-xs text-slate-500">Auditoriyaga newsletter va aksiya xatlarini yarating va yuboring.</p>
                  </div>
                  <button
                    type="button"
                    onClick={loadBroadcasts}
                    className="p-1.5 rounded-lg border border-slate-200 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${broadcastLoading ? "animate-spin" : ""}`} />
                  </button>
                </div>

                {audiences.length > 0 && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={bcName}
                      onChange={(e) => setBcName(e.target.value)}
                      placeholder="Kampaniya nomi"
                      className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      value={bcSubject}
                      onChange={(e) => setBcSubject(e.target.value)}
                      placeholder="Email mavzusi"
                      className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <textarea
                      rows={3}
                      value={bcHtml}
                      onChange={(e) => setBcHtml(e.target.value)}
                      placeholder="HTML matn..."
                      className="md:col-span-2 p-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await apiFetch("/api/admin/mail/broadcasts", {
                            method: "POST",
                            body: JSON.stringify({
                              name: bcName || bcSubject,
                              audienceId: audiences[0].id,
                              from: composeFrom || defaultFrom,
                              subject: bcSubject,
                              html: bcHtml.includes("<") ? bcHtml : `<p>${bcHtml}</p>`,
                            }),
                          });
                          setBcName("");
                          setBcSubject("");
                          setBcHtml("");
                          showToast("ok", "Broadcast qoralamasi yaratildi!");
                          await loadBroadcasts();
                        } catch (err: any) {
                          showToast("err", err?.message || "Yaratib bo'lmadi.");
                        }
                      }}
                      className="md:col-span-2 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                    >
                      + Broadcast yaratish
                    </button>
                  </div>
                )}

                <div className="divide-y divide-slate-100">
                  {broadcasts.length === 0 ? (
                    <div className="py-4 text-center text-xs text-slate-400">
                      Hozircha broadcastlar yo‘q.
                    </div>
                  ) : (
                    broadcasts.map((b) => (
                      <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div>
                          <div className="font-bold text-slate-800">{b.name || b.id}</div>
                          <div className="text-[11px] text-slate-500">Holat: {b.status}</div>
                        </div>
                        <div className="flex gap-2">
                          {b.status === "draft" && (
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/mail/broadcasts/${encodeURIComponent(b.id)}/send`, {
                                  method: "POST",
                                });
                                showToast("ok", "Broadcast yuborildi!");
                                await loadBroadcasts();
                              }}
                              className="px-3 py-1 rounded bg-[#5B2E10] text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Yuborish
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/mail/broadcasts/${encodeURIComponent(b.id)}`, {
                                method: "DELETE",
                              });
                              showToast("ok", "O'chirildi.");
                              await loadBroadcasts();
                            }}
                            className="p-1.5 rounded border border-rose-200 text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ===== VIEW 5: TEMPLATES & ALIASES ===== */}
          {view === "templates" && (
            <div className="p-5 grid grid-cols-1 xl:grid-cols-2 gap-6 overflow-y-auto">
              {/* Sender Aliases */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Yuboruvchi Pochtalar (Hisoblar &amp; Logotiplar)</h3>
                  <p className="text-xs text-slate-500">
                    Har bir pochta uchun alohida ism, profil logotipi va HTML imzo sozlang.
                  </p>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiFetch("/api/admin/mail/aliases", {
                        method: "POST",
                        body: JSON.stringify({
                          displayName: newAliasName,
                          email: newAliasEmail,
                          avatarUrl: newAliasAvatar.trim() || null,
                          signatureHtml: newAliasSig || null,
                        }),
                      });
                      setNewAliasName("");
                      setNewAliasEmail("");
                      setNewAliasAvatar("");
                      setNewAliasSig("");
                      showToast("ok", "Yangi pochta hisobi qo'shildi!");
                      await loadStatus();
                    } catch (err: any) {
                      showToast("err", err?.message || "Alias qo'shilmadi.");
                    }
                  }}
                  className="border border-slate-200 rounded-xl p-3 space-y-2"
                >
                  <input
                    type="text"
                    required
                    value={newAliasName}
                    onChange={(e) => setNewAliasName(e.target.value)}
                    placeholder="Ko'rinadigan ism (masalan: Sardor Tuyginov)"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <input
                    type="email"
                    required
                    value={newAliasEmail}
                    onChange={(e) => setNewAliasEmail(e.target.value)}
                    placeholder="sardor@sweetmarket.uz"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      {renderAliasAvatar(
                        { displayName: newAliasName || newAliasEmail, avatarUrl: newAliasAvatar || null },
                        "md"
                      )}
                      <input
                        type="text"
                        value={newAliasAvatar}
                        onChange={(e) => setNewAliasAvatar(e.target.value)}
                        placeholder="Logotip / profil rasmi URL (ixtiyoriy)"
                        className="flex-1 px-3 py-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {AVATAR_PRESETS.map((preset) => (
                        <button
                          key={preset.url}
                          type="button"
                          onClick={() => setNewAliasAvatar(preset.url)}
                          className="px-2 py-1 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] font-medium cursor-pointer"
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={newAliasSig}
                    onChange={(e) => setNewAliasSig(e.target.value)}
                    placeholder="HTML imzo (ixtiyoriy)"
                    className="w-full p-2.5 rounded-lg border border-slate-200 text-xs font-mono"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold cursor-pointer"
                  >
                    + Pochta hisobi qo'shish
                  </button>
                </form>

                <div className="space-y-2">
                  {aliases.map((al) => {
                    const editingThis = editingAliasAvatarId === al.id;
                    return (
                      <div
                        key={al.id}
                        className="p-3 border border-slate-200 rounded-xl space-y-2 text-xs"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            {renderAliasAvatar(al, "md")}
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 flex items-center gap-1.5 truncate">
                                {al.displayName}
                                {al.isDefault && (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[9px] font-bold">
                                    Asosiy
                                  </span>
                                )}
                              </div>
                              <div className="text-slate-500 text-[11px] truncate">{al.email}</div>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                if (editingThis) {
                                  setEditingAliasAvatarId(null);
                                  setEditingAliasAvatarUrl("");
                                } else {
                                  setEditingAliasAvatarId(al.id);
                                  setEditingAliasAvatarUrl(al.avatarUrl || "");
                                }
                              }}
                              className="px-2 py-1 rounded border border-slate-200 text-[10px] font-semibold hover:bg-slate-50 cursor-pointer"
                            >
                              {editingThis ? "Yopish" : "Logotip"}
                            </button>
                            {!al.isDefault && (
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/mail/aliases/${al.id}`, {
                                    method: "PATCH",
                                    body: JSON.stringify({ isDefault: true }),
                                  });
                                  await loadStatus();
                                }}
                                className="px-2 py-1 rounded border border-slate-200 text-[10px] font-semibold cursor-pointer"
                              >
                                Asosiy qilish
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch(`/api/admin/mail/aliases/${al.id}`, { method: "DELETE" });
                                await loadStatus();
                              }}
                              className="p-1.5 rounded border border-rose-200 text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>

                        {editingThis && (
                          <div className="pt-2 border-t border-slate-100 space-y-2">
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={editingAliasAvatarUrl}
                                onChange={(e) => setEditingAliasAvatarUrl(e.target.value)}
                                placeholder="https://... yoki /assets/..."
                                className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px]"
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/admin/mail/aliases/${al.id}`, {
                                      method: "PATCH",
                                      body: JSON.stringify({
                                        avatarUrl: editingAliasAvatarUrl.trim() || null,
                                      }),
                                    });
                                    showToast("ok", `${al.email} logotipi saqlandi!`);
                                    setEditingAliasAvatarId(null);
                                    await loadStatus();
                                  } catch (err: any) {
                                    showToast("err", err?.message || "Logotip saqlanmadi.");
                                  }
                                }}
                                className="px-3 py-1.5 rounded-lg bg-[#5B2E10] text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Saqlash
                              </button>
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {AVATAR_PRESETS.map((preset) => (
                                <button
                                  key={preset.url}
                                  type="button"
                                  onClick={() => setEditingAliasAvatarUrl(preset.url)}
                                  className="px-2 py-0.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10px] cursor-pointer"
                                >
                                  {preset.label}
                                </button>
                              ))}
                              {editingAliasAvatarUrl && (
                                <button
                                  type="button"
                                  onClick={() => setEditingAliasAvatarUrl("")}
                                  className="px-2 py-0.5 rounded border border-rose-200 text-rose-700 text-[10px] cursor-pointer"
                                >
                                  Tozalash
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Templates */}
              <div className="space-y-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Tezkor Email Shablonlari</h3>
                  <p className="text-xs text-slate-500">Yozish oynasida bir klikda qo‘llanadigan tayyor xatlar.</p>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiFetch("/api/admin/mail/templates", {
                        method: "POST",
                        body: JSON.stringify({
                          name: newTplName,
                          category: newTplCat,
                          subject: newTplSubject,
                          bodyHtml: newTplHtml.includes("<")
                            ? newTplHtml
                            : `<p>${newTplHtml.replace(/\n/g, "<br/>")}</p>`,
                        }),
                      });
                      setNewTplName("");
                      setNewTplSubject("");
                      setNewTplHtml("");
                      showToast("ok", "Shablon saqlandi!");
                      await loadStatus();
                    } catch (err: any) {
                      showToast("err", err?.message || "Shablon saqlanmadi.");
                    }
                  }}
                  className="border border-slate-200 rounded-xl p-3 space-y-2"
                >
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={newTplName}
                      onChange={(e) => setNewTplName(e.target.value)}
                      placeholder="Shablon nomi"
                      className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                    <input
                      type="text"
                      value={newTplCat}
                      onChange={(e) => setNewTplCat(e.target.value)}
                      placeholder="Kategoriya"
                      className="px-3 py-2 rounded-lg border border-slate-200 text-xs"
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={newTplSubject}
                    onChange={(e) => setNewTplSubject(e.target.value)}
                    placeholder="Mavzu"
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                  />
                  <textarea
                    rows={3}
                    required
                    value={newTplHtml}
                    onChange={(e) => setNewTplHtml(e.target.value)}
                    placeholder="HTML yoki oddiy matn..."
                    className="w-full p-2.5 rounded-lg border border-slate-200 text-xs"
                  />
                  <button
                    type="submit"
                    className="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    + Shablon saqlash
                  </button>
                </form>

                <div className="space-y-2">
                  {templates.map((t) => (
                    <div
                      key={t.id}
                      className="p-3 border border-slate-200 rounded-xl flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-900 truncate">{t.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {t.category} · {t.subject}
                        </div>
                      </div>
                      <div className="flex gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => openComposeNew({ subject: t.subject, html: t.bodyHtml })}
                          className="px-2.5 py-1 rounded border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                        >
                          Ishlatish
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await apiFetch(`/api/admin/mail/templates/${t.id}`, { method: "DELETE" });
                            await loadStatus();
                          }}
                          className="p-1.5 rounded border border-rose-200 text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ===== VIEW 6: WEBHOOKS & EVENTS LOG ===== */}
          {view === "webhooks" && (
            <div className="p-5 space-y-5 overflow-y-auto">
              <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/70">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <Settings className="w-4 h-4 text-[#5B2E10]" />
                  Kiruvchi xatlar (Inbound) va Webhook sozlash yo‘riqnomasi
                </div>
                <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-5">
                  <li>
                    Server muhitida (Vercel → Settings → Environment Variables) <strong><code>RESEND_API_KEY</code></strong> va{" "}
                    <strong><code>RESEND_WEBHOOK_SECRET</code></strong> o‘zgaruvchilarini kiriting.
                  </li>
                  <li>
                    Resend Dashboard → <strong>Domains</strong> bo‘limida domeningizda <strong>Receiving (MX)</strong> ni yoqing.
                  </li>
                  <li>
                    Quyidagi endpoint URL’ni Resend <strong>Webhooks</strong> bo‘limida ro‘yxatdan o‘tkazing va{" "}
                    <strong><code>email.received</code>, <code>email.delivered</code>, <code>email.bounced</code>, <code>email.opened</code></strong> hodisalarini belgilang:
                  </li>
                </ol>
                <div className="flex flex-wrap gap-2 pt-1">
                  <input
                    type="text"
                    value={newWebhookUrl}
                    onChange={(e) => setNewWebhookUrl(e.target.value)}
                    className="flex-1 min-w-[260px] px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("wh-url", newWebhookUrl)}
                    className="px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedKey === "wh-url" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    Nusxa
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await apiFetch("/api/admin/mail/webhooks", {
                          method: "POST",
                          body: JSON.stringify({ endpoint: newWebhookUrl }),
                        });
                        if (res?.webhook?.signing_secret) {
                          setFreshSigningSecret(res.webhook.signing_secret);
                        }
                        showToast("ok", "Webhook Resend’da ro‘yxatdan o‘tkazildi!");
                        await loadWebhooksAndEvents();
                      } catch (err: any) {
                        showToast("err", err?.message || "Webhook qo'shilmadi.");
                      }
                    }}
                    className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold cursor-pointer"
                  >
                    Resend’da ro‘yxatdan o‘tkazish
                  </button>
                </div>

                {freshSigningSecret && (
                  <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-900 space-y-1">
                    <div className="font-bold">
                      Yangi <code>RESEND_WEBHOOK_SECRET</code> (bir marta ko‘rsatiladi — hoziroq nusxalab Vercel’ga qo‘ying):
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="break-all bg-white px-2 py-1 rounded border border-amber-200">{freshSigningSecret}</code>
                      <button
                        type="button"
                        onClick={() => copyText("wh-sec", freshSigningSecret)}
                        className="px-2 py-1 rounded bg-amber-700 text-white font-semibold shrink-0 cursor-pointer"
                      >
                        Nusxa
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Active Webhooks */}
              <div className="border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-900">Faol Resend Webhooklar</h4>
                  <button
                    type="button"
                    onClick={loadWebhooksAndEvents}
                    className="p-1 rounded border border-slate-200 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${webhooksLoading ? "animate-spin" : ""}`} />
                  </button>
                </div>
                {webhooks.length === 0 ? (
                  <div className="text-xs text-slate-400 py-3">Webhooklar topilmadi.</div>
                ) : (
                  webhooks.map((wh) => (
                    <div
                      key={wh.id}
                      className="p-3 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-800 truncate">{wh.endpoint}</div>
                        <div className="text-[10px] text-slate-500">
                          {wh.status} · {(wh.events || []).join(", ")}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/mail/webhooks/${encodeURIComponent(wh.id)}`, {
                            method: "DELETE",
                          });
                          showToast("ok", "Webhook o'chirildi.");
                          await loadWebhooksAndEvents();
                        }}
                        className="p-1.5 rounded border border-rose-200 text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>

              {/* Delivery Events Log */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
                  Oxirgi Email Hodisalar Jurnali ({eventsLog.length})
                </div>
                <div className="max-h-[300px] overflow-y-auto divide-y divide-slate-100">
                  {eventsLog.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">Hali hodisalar yo‘q.</div>
                  ) : (
                    eventsLog.map((ev) => (
                      <div key={ev.id} className="px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <span className="font-bold text-slate-800 mr-2">{ev.eventType}</span>
                          <span className="text-slate-600">{ev.summary || ""}</span>
                        </div>
                        <span className="text-[10px] text-slate-400 shrink-0">
                          {formatFullDateTime(ev.occurredAt)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ===== VIEW 7: CHATGPT MCP & OAUTH 2.0 ===== */}
          {view === "mcp" && (() => {
            const origin =
              typeof window !== "undefined" ? window.location.origin : "https://www.sweetmarket.uz";
            const mcpUrl = `${origin}/mcp`;
            const apiMcpUrl = "https://api.sweetmarket.uz/mcp";
            const oauthMetaUrl = `${origin}/.well-known/oauth-authorization-server`;
            const resourceMetaUrl = `${origin}/.well-known/oauth-protected-resource`;

            return (
              <div className="p-5 space-y-5 overflow-y-auto">
                {/* Header & Endpoints */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-4 bg-slate-50/70">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Bot className="w-4 h-4 text-[#5B2E10]" />
                      SweetMail MCP Server + OAuth 2.0 (ChatGPT & AI Apps)
                    </div>
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                      PKCE S256 · OAuth 2.0 · MCP 2025-03-26
                    </span>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    ChatGPT (<strong>Settings → Apps & Connectors → Developer Mode</strong>), Claude yoki boshqa MCP mijozlarini SweetMarket pochtasiga xavfsiz OAuth 2.0 orqali ulang. Har bir token faqat admin ruxsat bergan pochtalarga (yoki barcha pochtalarga) kira oladi.
                  </p>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-700">
                        Asosiy MCP Server URL (ChatGPT’ga kiritiladigan manzil)
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs font-mono bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200 truncate">
                          {mcpUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText("mcp-url", mcpUrl)}
                          className="px-2.5 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedKey === "mcp-url" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          Nusxa
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        Subdomen ulanganda: <code>{apiMcpUrl}</code>
                      </div>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-700">
                        OAuth 2.0 Discovery Metadata URL
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 text-xs font-mono bg-slate-50 px-2.5 py-1.5 rounded border border-slate-200 truncate">
                          {oauthMetaUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText("oauth-meta", oauthMetaUrl)}
                          className="px-2.5 py-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          {copiedKey === "oauth-meta" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          Nusxa
                        </button>
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">
                        Resource metadata: <code>{resourceMetaUrl}</code>
                      </div>
                    </div>
                  </div>
                </div>

                {/* ChatGPT Step-by-step & Plan Note */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                    <div className="text-xs font-bold text-slate-900">
                      ChatGPT’ga ulash bo‘yicha qadamlar
                    </div>
                    <ol className="text-xs text-slate-600 space-y-1.5 list-decimal pl-5">
                      <li>ChatGPT Web’ni oching va <strong>Settings → Apps & Connectors</strong> bo‘limiga kiring.</li>
                      <li><strong>Advanced settings</strong> ichidan <strong>Developer Mode</strong> ni yoqing.</li>
                      <li><strong>Create / Add MCP App</strong> bosib, Server URL ga <code>{mcpUrl}</code> manzilini kiriting.</li>
                      <li>Autentifikatsiyani <strong>OAuth 2.0</strong> qilib tanlang (ChatGPT avtomatik ro‘yxatdan o‘tadi; zarur bo‘lsa quyidan Client ID/Secret yarating).</li>
                      <li>Ochilgan SweetMarket tasdiqlash oynasida qaysi pochtalarga ruxsat berishni tanlab <strong>Tasdiqlash</strong> bosing.</li>
                    </ol>
                    <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 leading-relaxed">
                      <strong>Muhim tarif eslatmasi:</strong> OpenAI hujjatlariga ko‘ra Custom MCP ulanishlari hozircha ChatGPT <strong>Business, Enterprise va Edu</strong> tariflarida rasman qo‘llab-quvvatlanadi (Plus yoki Free hisoblarda bu bo‘lim ko‘rinmasligi mumkin).
                    </div>
                  </div>

                  {/* REST API + MCP Tools Reference */}
                  <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                    <div className="text-xs font-bold text-slate-900">
                      SweetMail REST API & MCP Asboblar
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Bearer token bilan REST API (<code>/api/sweetmail/*</code> yoki <code>https://api.sweetmarket.uz/*</code>):
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] font-mono">
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">GET /emails</div>
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">GET /emails/{"{id}"}</div>
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">POST /emails/send</div>
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">POST /emails/reply</div>
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">GET /folders</div>
                      <div className="px-2 py-1 rounded bg-slate-50 border border-slate-200">GET /contacts</div>
                    </div>
                    <div className="text-[11px] text-slate-500 pt-1">
                      MCP Tools (<code>tools/call</code>):{" "}
                      <span className="font-mono text-slate-700">
                        list_mailboxes, list_folders, list_emails, search_emails, read_email, list_contacts, send_email, reply_email
                      </span>
                    </div>
                  </div>
                </div>

                {/* Manual OAuth Client Generator */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <KeyRound className="w-4 h-4 text-[#5B2E10]" />
                    Qo‘lda OAuth 2.0 Client yaratish (agar mijoz Dynamic Registration ishlatmasa)
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-2.5 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Ilova nomi
                      </label>
                      <input
                        type="text"
                        value={newOauthClientName}
                        onChange={(e) => setNewOauthClientName(e.target.value)}
                        placeholder="ChatGPT SweetMail App"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Redirect URI (HTTPS)
                      </label>
                      <input
                        type="text"
                        value={newOauthRedirectUri}
                        onChange={(e) => setNewOauthRedirectUri(e.target.value)}
                        placeholder="https://chatgpt.com/connector_platform_oauth_redirect"
                        className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs font-mono"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={creatingOauthClient || !newOauthClientName.trim() || !newOauthRedirectUri.trim()}
                      onClick={async () => {
                        setCreatingOauthClient(true);
                        try {
                          const data = await apiFetch("/api/admin/mail/oauth/clients", {
                            method: "POST",
                            body: JSON.stringify({
                              clientName: newOauthClientName.trim(),
                              redirectUri: newOauthRedirectUri.trim(),
                              withSecret: newOauthWithSecret,
                            }),
                          });
                          if (data?.client?.clientId) {
                            setFreshOauthCredentials({
                              clientId: data.client.clientId,
                              clientSecret: data.clientSecret || null,
                              clientName: data.client.clientName,
                            });
                          }
                          showToast("ok", "OAuth Client muvaffaqiyatli yaratildi!");
                          await loadMcpOauth();
                        } catch (err: any) {
                          showToast("err", err?.message || "OAuth Client yaratib bo'lmadi.");
                        } finally {
                          setCreatingOauthClient(false);
                        }
                      }}
                      className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold hover:bg-[#4a240c] disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                    >
                      {creatingOauthClient ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                      Client yaratish
                    </button>
                  </div>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={newOauthWithSecret}
                      onChange={(e) => setNewOauthWithSecret(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Client Secret ham generatsiya qilish (Confidential OAuth app uchun)
                  </label>

                  {freshOauthCredentials && (
                    <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2">
                      <div className="font-bold">
                        Yangi OAuth ma’lumotlari ({freshOauthCredentials.clientName}) — Client Secret faqat bir marta ko‘rsatiladi:
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold">Client ID:</span>
                        <code className="bg-white px-2 py-1 rounded border border-amber-200 font-mono">
                          {freshOauthCredentials.clientId}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText("fresh-cid", freshOauthCredentials.clientId)}
                          className="px-2 py-1 rounded bg-amber-800 text-white text-[11px] font-semibold cursor-pointer"
                        >
                          {copiedKey === "fresh-cid" ? "Nusxalandi" : "Nusxa"}
                        </button>
                      </div>
                      {freshOauthCredentials.clientSecret && (
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">Client Secret:</span>
                          <code className="bg-white px-2 py-1 rounded border border-amber-200 font-mono break-all">
                            {freshOauthCredentials.clientSecret}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyText("fresh-csec", freshOauthCredentials.clientSecret || "")}
                            className="px-2 py-1 rounded bg-amber-800 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            {copiedKey === "fresh-csec" ? "Nusxalandi" : "Nusxa"}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Connected OAuth Apps */}
                <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-slate-900">
                      Ro‘yxatdan o‘tgan OAuth Ilovalar ({oauthClients.length})
                    </h4>
                    <button
                      type="button"
                      onClick={loadMcpOauth}
                      className="p-1.5 rounded border border-slate-200 hover:bg-slate-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${oauthLoading ? "animate-spin" : ""}`} />
                    </button>
                  </div>
                  {oauthClients.length === 0 ? (
                    <div className="text-xs text-slate-400 py-3">
                      Hali ulangan OAuth ilova yo‘q. ChatGPT ulanganda avtomatik shu yerda paydo bo‘ladi.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {oauthClients.map((cl) => (
                        <div
                          key={cl.id}
                          className="p-3 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-bold text-slate-900 flex flex-wrap items-center gap-2">
                              <span>{cl.clientName}</span>
                              <code className="text-[11px] font-normal px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                {cl.clientId}
                              </code>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              Redirect: {(cl.redirectUris || []).join(", ")} · Auth: {cl.tokenEndpointAuthMethod}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/admin/mail/oauth/clients/${cl.id}`, {
                                  method: "DELETE",
                                });
                                showToast("ok", "OAuth ilova va uning tokenlari o'chirildi.");
                                await loadMcpOauth();
                              } catch (err: any) {
                                showToast("err", err?.message || "O'chirib bo'lmadi.");
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            O‘chirish
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Active Issued Access Sessions */}
                <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800 flex items-center justify-between">
                    <span>Faol Access/Refresh Token Sessiyalari ({oauthTokens.length})</span>
                  </div>
                  {oauthTokens.length === 0 ? (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Hozircha faol OAuth token sessiyalari yo‘q.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100">
                      {oauthTokens.map((tok) => (
                        <div
                          key={tok.id}
                          className="px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-semibold text-slate-900">
                              {tok.clientName}{" "}
                              <span className="text-[11px] font-normal text-slate-500">
                                ({Array.isArray(tok.allowedMailboxes) && tok.allowedMailboxes.length > 0
                                  ? tok.allowedMailboxes.join(", ")
                                  : "Barcha pochtalar"})
                              </span>
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Scopes: <code>{tok.scope}</code> · Oxirgi faollik:{" "}
                              {tok.lastUsedAt ? formatFullDateTime(tok.lastUsedAt) : "Hali ishlatilmagan"}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await apiFetch(`/api/admin/mail/oauth/tokens/${tok.id}/revoke`, {
                                  method: "POST",
                                });
                                showToast("ok", "Token sessiyasi bekor qilindi.");
                                await loadMcpOauth();
                              } catch (err: any) {
                                showToast("err", err?.message || "Bekor qilib bo'lmadi.");
                              }
                            }}
                            className="px-2.5 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
                          >
                            Bekor qilish
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        </div>
      </div>

      {/* ===== FLOATING GMAIL-STYLE COMPOSER ===== */}
      {composeOpen && (
        <div
          className={`fixed z-50 bg-white border border-slate-300 shadow-2xl rounded-t-xl flex flex-col overflow-hidden transition-all ${
            composeExpanded
              ? "inset-4 rounded-xl"
              : composeMinimized
                ? "bottom-0 right-4 w-[300px] h-11"
                : "bottom-0 right-4 w-[min(600px,calc(100vw-2rem))] max-h-[82vh]"
          }`}
        >
          {/* Header */}
          <div className="px-4 py-2.5 bg-[#2A160B] text-white flex items-center justify-between gap-2 shrink-0">
            <span className="text-xs font-bold truncate">
              {composeSubject || (composeDraftId ? "Qoralama" : "Yangi xabar")}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setComposeMinimized((p) => !p)}
                className="p-1 hover:bg-white/15 rounded cursor-pointer"
              >
                <Minus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setComposeMinimized(false);
                  setComposeExpanded((p) => !p);
                }}
                className="p-1 hover:bg-white/15 rounded cursor-pointer"
              >
                {composeExpanded ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="p-1 hover:bg-white/15 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {!composeMinimized && (
            <>
              <div className="p-3 space-y-2 border-b border-slate-200 text-xs shrink-0">
                <div className="flex items-center gap-2">
                  <span className="w-14 text-slate-400 font-medium">Kimdan</span>
                  {composeSenderLocked ? (
                    <div className="flex-1 px-2.5 py-1.5 rounded border border-[#5B2E10]/25 bg-[#5B2E10]/5 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 min-w-0">
                        {renderAliasAvatar(
                          aliases.find((a) => `${a.displayName} <${a.email}>` === composeFrom) || activeAlias,
                          "sm"
                        )}
                        <span className="font-semibold text-slate-900 truncate">{composeFrom}</span>
                        <Lock className="w-3 h-3 text-[#5B2E10] shrink-0" />
                      </span>
                      <button
                        type="button"
                        onClick={() => setComposeSenderLocked(false)}
                        className="text-[10px] font-semibold text-[#5B2E10] hover:underline shrink-0 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Unlock className="w-3 h-3" />
                        Almashtirish
                      </button>
                    </div>
                  ) : aliases.length > 0 ? (
                    <select
                      value={composeFrom}
                      onChange={(e) => {
                        setComposeFrom(e.target.value);
                        const chosen = aliases.find(
                          (a) => `${a.displayName} <${a.email}>` === e.target.value
                        );
                        setComposeIncludeLogo(Boolean(chosen?.avatarUrl));
                      }}
                      className="flex-1 px-2 py-1 rounded border border-slate-200 bg-white text-xs"
                    >
                      {aliases.map((a) => {
                        const val = `${a.displayName} <${a.email}>`;
                        return (
                          <option key={a.id} value={val}>
                            {val}
                          </option>
                        );
                      })}
                      {!aliases.some((a) => `${a.displayName} <${a.email}>` === composeFrom) && composeFrom && (
                        <option value={composeFrom}>{composeFrom}</option>
                      )}
                    </select>
                  ) : (
                    <input
                      type="text"
                      value={composeFrom}
                      onChange={(e) => setComposeFrom(e.target.value)}
                      className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs"
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pl-16">
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={composeIncludeLogo}
                      onChange={(e) => setComposeIncludeLogo(e.target.checked)}
                      className="rounded border-slate-300"
                    />
                    Xat yuqorisiga hisob logotipini qo‘shish
                  </label>
                </div>

                <div className="flex items-center gap-2">
                  <span className="w-14 text-slate-400 font-medium">Kimga</span>
                  <input
                    type="text"
                    value={composeTo}
                    onChange={(e) => setComposeTo(e.target.value)}
                    placeholder="user@gmail.com (bir nechta bo'lsa vergul bilan)"
                    className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => setShowCcBcc((p) => !p)}
                    className="text-[11px] font-semibold text-[#5B2E10] hover:underline shrink-0 cursor-pointer"
                  >
                    CC/BCC
                  </button>
                </div>

                {showCcBcc && (
                  <>
                    <div className="flex items-center gap-2">
                      <span className="w-14 text-slate-400 font-medium">CC</span>
                      <input
                        type="text"
                        value={composeCc}
                        onChange={(e) => setComposeCc(e.target.value)}
                        className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-14 text-slate-400 font-medium">BCC</span>
                      <input
                        type="text"
                        value={composeBcc}
                        onChange={(e) => setComposeBcc(e.target.value)}
                        className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="w-14 text-slate-400 font-medium">Reply-To</span>
                      <input
                        type="text"
                        value={composeReplyTo}
                        onChange={(e) => setComposeReplyTo(e.target.value)}
                        className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs"
                      />
                    </div>
                  </>
                )}

                <div className="flex items-center gap-2">
                  <span className="w-14 text-slate-400 font-medium">Mavzu</span>
                  <input
                    type="text"
                    value={composeSubject}
                    onChange={(e) => setComposeSubject(e.target.value)}
                    placeholder="Xabar mavzusi..."
                    className="flex-1 px-2 py-1 rounded border border-slate-200 text-xs font-medium"
                  />
                  {templates.length > 0 && (
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const tpl = templates.find((t) => String(t.id) === e.target.value);
                        if (tpl) {
                          if (!composeSubject) setComposeSubject(tpl.subject);
                          setComposeHtml(tpl.bodyHtml);
                        }
                        e.target.value = "";
                      }}
                      className="px-2 py-1 rounded border border-slate-200 bg-slate-50 text-[11px] max-w-[130px]"
                    >
                      <option value="">Shablon...</option>
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>

              {/* Formatting Bar */}
              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => insertFormatSnippet("<strong>", "</strong>")}
                    className="p-1.5 rounded hover:bg-slate-200 cursor-pointer"
                    title="Qalin"
                  >
                    <Bold className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatSnippet("<em>", "</em>")}
                    className="p-1.5 rounded hover:bg-slate-200 cursor-pointer"
                    title="Kursiv"
                  >
                    <Italic className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatSnippet("<h3>", "</h3>")}
                    className="p-1.5 rounded hover:bg-slate-200 cursor-pointer"
                    title="Sarlavha"
                  >
                    <Heading2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatSnippet("<ul>\n  <li>", "</li>\n</ul>")}
                    className="p-1.5 rounded hover:bg-slate-200 cursor-pointer"
                    title="Ro'yxat"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormatSnippet('<a href="https://www.sweetmarket.uz">', "</a>")}
                    className="p-1.5 rounded hover:bg-slate-200 cursor-pointer"
                    title="Havola"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setComposePreview((p) => !p)}
                  className="px-2 py-1 rounded border border-slate-200 bg-white text-[11px] font-semibold cursor-pointer"
                >
                  {composePreview ? "Tahrirlash" : "Ko'rish (Preview)"}
                </button>
              </div>

              {/* Editor / Preview */}
              <div className="flex-1 min-h-[200px] overflow-y-auto">
                {composePreview ? (
                  <iframe
                    title="compose-preview"
                    sandbox=""
                    srcDoc={buildIframeSrcDoc(
                      composeHtml.includes("<") ? composeHtml : composeHtml.replace(/\n/g, "<br/>")
                    )}
                    className="w-full h-full min-h-[220px] border-0"
                  />
                ) : (
                  <textarea
                    ref={composeTextareaRef}
                    value={composeHtml}
                    onChange={(e) => setComposeHtml(e.target.value)}
                    placeholder="Xabar matnini yozing (oddiy matn yoki HTML)..."
                    className="w-full h-full min-h-[220px] p-3 text-xs focus:outline-none resize-none"
                  />
                )}
              </div>

              {/* Attached files chips */}
              {composeAttachments.length > 0 && (
                <div className="px-3 py-2 border-t border-slate-100 bg-slate-50 flex flex-wrap gap-1.5 shrink-0">
                  {composeAttachments.map((att, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-1 rounded-lg bg-white border border-slate-200 text-[11px] inline-flex items-center gap-1.5"
                    >
                      <Paperclip className="w-3 h-3 text-slate-400" />
                      <span className="max-w-[140px] truncate">{att.filename}</span>
                      <span className="text-slate-400">{formatBytes(att.sizeBytes)}</span>
                      <button
                        type="button"
                        onClick={() => setComposeAttachments((prev) => prev.filter((_, i) => i !== idx))}
                        className="cursor-pointer hover:text-rose-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Bottom Action Bar */}
              <div className="px-3 py-2.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={composeSending}
                    onClick={() => handleSendCompose(false)}
                    className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white text-xs font-semibold hover:bg-[#4a240c] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {composeSending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : composeSchedule ? (
                      <CalendarClock className="w-3.5 h-3.5" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    {composeSchedule ? "Rejalashtirish" : "Yuborish"}
                  </button>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    onChange={handleAttachFiles}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="p-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                    title="Fayl biriktirish"
                  >
                    <Paperclip className="w-3.5 h-3.5 text-slate-600" />
                  </button>

                  <input
                    type="datetime-local"
                    value={composeSchedule}
                    onChange={(e) => setComposeSchedule(e.target.value)}
                    className="px-2 py-1.5 rounded-lg border border-slate-200 text-[10px]"
                    title="Keyinroq yuborish (30 kungacha)"
                  />

                  <input
                    type="text"
                    value={composeLabels}
                    onChange={(e) => setComposeLabels(e.target.value)}
                    placeholder="Yorliq..."
                    className="w-24 px-2 py-1.5 rounded-lg border border-slate-200 text-[10px]"
                  />
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={composeSending}
                    onClick={() => handleSendCompose(true)}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    Qoralama
                  </button>
                  <button
                    type="button"
                    onClick={() => setComposeOpen(false)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                    title="Yopish"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
