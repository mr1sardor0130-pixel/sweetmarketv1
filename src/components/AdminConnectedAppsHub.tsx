import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Lock,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";

export interface OAuthClientRecord {
  id: number;
  clientId: string;
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod: string;
  scopes: string;
  createdByAdmin?: string | null;
  isActive: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface OAuthTokenRecord {
  id: number;
  clientId: string;
  clientName: string;
  scope: string;
  allowedMailboxes: string[];
  accessExpiresAt: string;
  refreshExpiresAt: string;
  lastUsedAt?: string | null;
  createdAt: string;
}

export interface IntegrationAuditItem {
  id: number;
  actor: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: string | null;
  createdAt: string;
}

export interface IntegrationsHubServices {
  telegram: { configured: boolean; botUsername: string | null };
  resend: { configured: boolean; activeAliasesCount: number; aliases: string[] };
  tolovgo: { enabled: boolean; merchantConfigured: boolean; webhookDomain: string };
  androidApi: {
    enabled: boolean;
    minVersionCode: number;
    activeKeysCount: number;
    totalKeysCount: number;
    totalRequests: number;
  };
  blob: { configured: boolean };
  storefront: { paused: boolean; pauseMessage: string; storeName: string };
}

interface AdminConnectedAppsHubProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
  showToast: (msg: string) => void;
  isMasterAdmin: boolean;
  onNavigateSection: (section: any) => void;
}

type BrandKind =
  | "chatgpt"
  | "claude"
  | "cursor"
  | "vscode"
  | "sweetmarket"
  | "telegram"
  | "resend"
  | "tolovgo"
  | "android"
  | "vercel";

interface ScopeDefinition {
  id: string;
  group: "store" | "mail";
  label: string;
  description: string;
  masterOnly?: boolean;
}

const SCOPE_DEFINITIONS: ScopeDefinition[] = [
  {
    id: "store:read",
    group: "store",
    label: "Do'kon ma'lumotlarini o'qish",
    description: "Statistika, buyurtmalar, mahsulotlar va hamkorlar ro'yxatini ko'rish",
  },
  {
    id: "store:orders:write",
    group: "store",
    label: "Buyurtma va kuryerni boshqarish",
    description: "Buyurtma statusini yangilash, kuryer biriktirish va mijozga Telegram yuborish",
  },
  {
    id: "store:catalog:write",
    group: "store",
    label: "Mavjud mahsulotlarni tahrirlash (narx, ustama, zaxira)",
    description: "Qoldiq, faollik, hamkor tannarxi va ustamani yangilash",
  },
  {
    id: "store:catalog:create",
    group: "store",
    label: "Yangi mahsulot qo'shish va do'konga biriktirish",
    description: "Yangi mahsulot yaratish, hamkor sex/restoranga ulash, tannarx + ustama (% yoki so'm) belgilash",
  },
  {
    id: "store:media:write",
    group: "store",
    label: "Mahsulot rasmini yuklash va yaratish (Upload)",
    description: "Rasmni do'kon CDN xotirasiga yuklash yoki yaratish",
  },
  {
    id: "store:security:read",
    group: "store",
    label: "Xavfsizlik va audit hisobotlari",
    description: "Bloklangan IPlar, hujum urinishlari va audit jurnalini ko'rish",
  },
  {
    id: "store:settings:write",
    group: "store",
    label: "Do'konni pauza / ishga tushirish",
    description: "Butun platforma vitrinasini vaqtincha to'xtatish yoki ochish",
    masterOnly: true,
  },
  {
    id: "mail:read",
    group: "mail",
    label: "SweetMail pochtasini o'qish",
    description: "Kiruvchi/chiquvchi xatlar, papkalar va pochta qutilarini ko'rish",
  },
  {
    id: "mail:write",
    group: "mail",
    label: "SweetMail orqali xat yuborish",
    description: "hello@ / sardor@ / support@ manzillaridan email yuborish va javob berish",
  },
  {
    id: "contacts:read",
    group: "mail",
    label: "Kontaktlar ro'yxatini ko'rish",
    description: "Resend va yozishma kontaktlarini o'qish",
  },
];

function detectClientBrand(client: OAuthClientRecord): {
  brand: BrandKind;
  vendorLabel: string;
} {
  const name = String(client.clientName || "").toLowerCase();
  const uris = (client.redirectUris || []).join(" ").toLowerCase();
  if (uris.includes("claude.ai") || name.includes("claude") || name.includes("anthropic")) {
    return { brand: "claude", vendorLabel: "Anthropic Claude" };
  }
  if (
    uris.includes("cursor://") ||
    uris.includes("anysphere") ||
    name.includes("cursor")
  ) {
    return { brand: "cursor", vendorLabel: "Cursor AI IDE" };
  }
  if (uris.includes("vscode://") || name.includes("vscode") || name.includes("copilot")) {
    return { brand: "vscode", vendorLabel: "VS Code MCP" };
  }
  if (
    uris.includes("chatgpt.com") ||
    uris.includes("openai.com") ||
    name.includes("chatgpt") ||
    name.includes("openai") ||
    name.includes("sweet crm") ||
    name.includes("sweetmail")
  ) {
    return { brand: "chatgpt", vendorLabel: "OpenAI ChatGPT" };
  }
  return { brand: "sweetmarket", vendorLabel: "Custom MCP Client" };
}

function BrandLogo({ brand, size = 44 }: { brand: BrandKind; size?: number }) {
  const boxStyle = { width: size, height: size };
  const radiusClass = size >= 52 ? "rounded-xl" : "rounded-lg";

  switch (brand) {
    case "chatgpt":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#0D0D0D] text-white flex items-center justify-center shrink-0 border border-slate-800`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-7 h-7" : "w-5 h-5"}
            fill="currentColor"
            aria-label="ChatGPT"
          >
            <path d="M22.282 9.821a5.985 5.985 0 0 0-.516-4.91 6.046 6.046 0 0 0-6.51-2.9A6.065 6.065 0 0 0 4.981 4.18a5.985 5.985 0 0 0-3.998 2.9 6.046 6.046 0 0 0 .743 7.097 5.98 5.98 0 0 0 .51 4.911 6.051 6.051 0 0 0 6.515 2.9A5.985 5.985 0 0 0 13.26 24a6.056 6.056 0 0 0 5.772-4.206 5.99 5.99 0 0 0 3.997-2.9 6.056 6.056 0 0 0-.747-7.073zM13.26 22.43a4.476 4.476 0 0 1-2.876-1.04l.141-.081 4.779-2.758a.795.795 0 0 0 .392-.681v-6.737l2.02 1.168a.071.071 0 0 1 .038.052v5.583a4.504 4.504 0 0 1-4.494 4.494zM3.6 18.304a4.47 4.47 0 0 1-.535-3.014l.142.085 4.783 2.759a.771.771 0 0 0 .78 0l5.843-3.369v2.332a.08.08 0 0 1-.033.062L9.74 19.95a4.5 4.5 0 0 1-6.14-1.646zM2.34 7.896a4.485 4.485 0 0 1 2.366-1.973V11.6a.766.766 0 0 0 .388.676l5.815 3.355-2.02 1.168a.076.076 0 0 1-.071 0l-4.83-2.786A4.504 4.504 0 0 1 2.34 7.896zm16.597 3.855l-5.843-3.38 2.02-1.164a.076.076 0 0 1 .071 0l4.83 2.791a4.494 4.494 0 0 1-.676 8.105v-5.678a.79.79 0 0 0-.402-.674zm2.01-3.023l-.141-.085-4.774-2.782a.776.776 0 0 0-.785 0L9.409 9.23V6.897a.066.066 0 0 1 .028-.061l4.83-2.787a4.5 4.5 0 0 1 6.68 4.66zm-12.64 4.135l-2.02-1.164a.08.08 0 0 1-.038-.057V6.075a4.5 4.5 0 0 1 7.375-3.453l-.142.08-4.778 2.758a.795.795 0 0 0-.393.681zm1.097-2.365l2.602-1.5 2.607 1.5v2.999l-2.597 1.5-2.607-1.5z" />
          </svg>
        </div>
      );

    case "claude":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#FAF6F0] text-[#D97757] flex items-center justify-center shrink-0 border border-[#EADFD2]`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-7 h-7" : "w-5 h-5"}
            fill="currentColor"
            aria-label="Claude"
          >
            <path d="M11.15 2h1.7l-.3 7.1 5.05-5.05 1.2 1.2-5.05 5.05L20.85 10v1.7l-7.1-.3 5.05 5.05-1.2 1.2-5.05-5.05.3 7.1h-1.7l.3-7.1-5.05 5.05-1.2-1.2 5.05-5.05L3.15 11.7V10l7.1.3-5.05-5.05 1.2-1.2 5.05 5.05z" />
          </svg>
        </div>
      );

    case "cursor":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#111215] text-white flex items-center justify-center shrink-0 border border-slate-800`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-7 h-7" : "w-5 h-5"}
            fill="none"
            aria-label="Cursor"
          >
            <path
              d="M12 2.5L20.5 7.4V16.6L12 21.5L3.5 16.6V7.4L12 2.5Z"
              stroke="currentColor"
              strokeWidth="1.6"
              fill="#1E2028"
            />
            <path d="M12 2.5L20.5 7.4L12 12.2L3.5 7.4L12 2.5Z" fill="#FFFFFF" fillOpacity="0.92" />
            <path d="M12 12.2L20.5 7.4V16.6L12 21.5V12.2Z" fill="#9CA3AF" fillOpacity="0.55" />
          </svg>
        </div>
      );

    case "vscode":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#0066B8] text-white flex items-center justify-center shrink-0`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-6 h-6" : "w-5 h-5"}
            fill="currentColor"
            aria-label="VS Code"
          >
            <path d="M17.5 2.5L21 4.2v15.6l-3.5 1.7-8.7-8L4.7 17 3 15.8V8.2L4.7 7l4.1 3.5 8.7-8zm0 4.6l-5.9 4.9 5.9 4.9V7.1z" />
          </svg>
        </div>
      );

    case "telegram":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#229ED9] text-white flex items-center justify-center shrink-0`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-7 h-7" : "w-5 h-5"}
            fill="currentColor"
            aria-label="Telegram"
          >
            <path d="M20.665 3.717l-17.73 6.837c-1.21.486-1.203 1.161-.222 1.462l4.552 1.42 10.532-6.645c.498-.303.953-.14.579.192l-8.533 7.701-.314 4.692c.46 0 .663-.211.921-.46l2.211-2.15 4.599 3.397c.848.467 1.457.227 1.668-.785l3.019-14.228c.309-1.239-.473-1.8-1.282-1.434z" />
          </svg>
        </div>
      );

    case "resend":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#09090B] text-white flex items-center justify-center shrink-0 border border-slate-800`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-6 h-6" : "w-5 h-5"}
            fill="currentColor"
            aria-label="Resend"
          >
            <path d="M5 4h8.2c2.9 0 4.8 1.6 4.8 4.2 0 2-1.1 3.4-2.9 3.9L18.8 20h-3.6l-3.2-7.2H8.4V20H5V4zm3.4 2.8v3.4h4.4c1.3 0 2.1-.6 2.1-1.7s-.8-1.7-2.1-1.7H8.4z" />
          </svg>
        </div>
      );

    case "tolovgo":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#047857] text-white flex items-center justify-center shrink-0`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-7 h-7" : "w-5 h-5"}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            aria-label="TolovGo"
          >
            <rect x="3" y="5" width="18" height="14" rx="2.5" />
            <path d="M3 10h18" />
            <path d="M7 15h4" strokeLinecap="round" />
          </svg>
        </div>
      );

    case "android":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#111827] text-[#3DDC84] flex items-center justify-center shrink-0`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-7 h-7" : "w-5 h-5"}
            fill="currentColor"
            aria-label="Android Kotlin"
          >
            <path d="M17.523 15.341a1.003 1.003 0 1 1 0-2.006 1.003 1.003 0 0 1 0 2.006m-11.046 0a1.003 1.003 0 1 1 0-2.006 1.003 1.003 0 0 1 0 2.006M17.9 9.57l1.86-3.22a.387.387 0 0 0-.67-.387L17.2 9.22a11.35 11.35 0 0 0-10.4 0L4.91 5.963a.387.387 0 1 0-.67.387L6.1 9.57C2.96 11.27.9 14.44.9 18.1h22.2c0-3.66-2.06-6.83-5.2-8.53" />
          </svg>
        </div>
      );

    case "vercel":
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-black text-white flex items-center justify-center shrink-0`}
        >
          <svg
            viewBox="0 0 24 24"
            className={size >= 52 ? "w-6 h-6" : "w-4 h-4"}
            fill="currentColor"
            aria-label="Vercel"
          >
            <path d="M12 4L21.5 20H2.5L12 4Z" />
          </svg>
        </div>
      );

    case "sweetmarket":
    default:
      return (
        <div
          style={boxStyle}
          className={`${radiusClass} bg-[#FFF8F3] border border-[#EBD8C8] flex items-center justify-center overflow-hidden shrink-0`}
        >
          <img
            src="/assets/aistudio/sweetmarket_icon_trimmed.png"
            alt="SweetMarket"
            referrerPolicy="no-referrer"
            className="w-7 h-7 object-contain"
          />
        </div>
      );
  }
}

export function AdminConnectedAppsHub({
  apiFetch,
  showToast,
  isMasterAdmin,
  onNavigateSection,
}: AdminConnectedAppsHubProps) {
  const [loading, setLoading] = useState(true);
  const [clients, setClients] = useState<OAuthClientRecord[]>([]);
  const [tokens, setTokens] = useState<OAuthTokenRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<IntegrationAuditItem[]>([]);
  const [services, setServices] = useState<IntegrationsHubServices | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<"all" | "ai" | "platform">("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedKey, setSelectedKey] = useState<string>("");

  // Per-client inspector form state
  const [editName, setEditName] = useState("");
  const [editScopes, setEditScopes] = useState<string[]>([]);
  const [savingClient, setSavingClient] = useState(false);
  const [togglingPauseClient, setTogglingPauseClient] = useState(false);
  const [revokingClientTokens, setRevokingClientTokens] = useState(false);
  const [confirmDeleteClientId, setConfirmDeleteClientId] = useState<number | null>(null);
  const [deletingClient, setDeletingClient] = useState(false);

  // Built-in quick controls state
  const [pauseMessageDraft, setPauseMessageDraft] = useState("");
  const [savingPlatformControl, setSavingPlatformControl] = useState(false);

  // New OAuth Client Modal
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newPreset, setNewPreset] = useState<"chatgpt" | "claude" | "cursor" | "custom">("chatgpt");
  const [newResourceType, setNewResourceType] = useState<"store" | "mail">("store");
  const [newClientName, setNewClientName] = useState("Sweet CRM (ChatGPT)");
  const [newRedirectUri, setNewRedirectUri] = useState(
    "https://chatgpt.com/connector_platform_oauth_redirect"
  );
  const [newWithSecret, setNewWithSecret] = useState(true);
  const [creatingClient, setCreatingClient] = useState(false);
  const [freshCreds, setFreshCreds] = useState<{
    clientId: string;
    clientSecret: string | null;
    clientName: string;
    mcpUrl: string;
  } | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = (id: string, text: string, label: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    showToast(`${label} nusxalandi`);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  const loadHub = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/api/admin/integrations/hub");
      const nextClients: OAuthClientRecord[] = data?.clients || [];
      setClients(nextClients);
      setTokens(data?.tokens || []);
      setAuditLogs(data?.auditLogs || []);
      setServices(data?.services || null);
      if (data?.services?.storefront?.pauseMessage !== undefined) {
        setPauseMessageDraft(data.services.storefront.pauseMessage || "");
      }
      setSelectedKey((prev) => {
        if (prev) return prev;
        if (nextClients.length > 0) return `oauth:${nextClients[0].id}`;
        return "sys:storefront";
      });
    } catch (err: any) {
      showToast(err?.message || "Ulangan ilovalar ma'lumoti yuklanmadi.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    void loadHub();
  }, [loadHub]);

  const selectedClient = useMemo(() => {
    if (!selectedKey.startsWith("oauth:")) return null;
    const id = Number(selectedKey.slice(6));
    return clients.find((c) => c.id === id) || null;
  }, [clients, selectedKey]);

  useEffect(() => {
    if (selectedClient) {
      setEditName(selectedClient.clientName);
      setEditScopes(selectedClient.scopes.split(/\s+/).filter(Boolean));
      setConfirmDeleteClientId(null);
    }
  }, [selectedClient]);

  const platformApps = useMemo(() => {
    if (!services) return [];
    return [
      {
        key: "sys:storefront",
        brand: "sweetmarket" as BrandKind,
        name: "SweetMarket Vitrina & Buyurtma Oqimi",
        subtitle: services.storefront.paused ? "Vaqtinchalik pauzada" : "Ishlab turibdi",
        active: !services.storefront.paused,
        kindLabel: "Asosiy Do'kon",
      },
      {
        key: "sys:telegram",
        brand: "telegram" as BrandKind,
        name: "Telegram Bot & Mijozlar Chati",
        subtitle: services.telegram.botUsername
          ? `@${services.telegram.botUsername}`
          : "Bot ulanishi",
        active: services.telegram.configured,
        kindLabel: "Xabarlar & OTP",
      },
      {
        key: "sys:resend",
        brand: "resend" as BrandKind,
        name: "Resend Pochta Dvigateli (SweetMail)",
        subtitle: `${services.resend.activeAliasesCount} ta pochta manzili`,
        active: services.resend.configured,
        kindLabel: "Korporativ Email",
      },
      {
        key: "sys:tolovgo",
        brand: "tolovgo" as BrandKind,
        name: "TolovGo To'lov Shlyuzi",
        subtitle: services.tolovgo.webhookDomain,
        active: services.tolovgo.enabled && services.tolovgo.merchantConfigured,
        kindLabel: "Onlayn To'lovlar",
      },
      {
        key: "sys:android",
        brand: "android" as BrandKind,
        name: "Android Kotlin Native Ilovasi (v1)",
        subtitle: `${services.androidApi.activeKeysCount} ta faol kalit · v${services.androidApi.minVersionCode}+`,
        active: services.androidApi.enabled,
        kindLabel: "Mobil API",
      },
      {
        key: "sys:blob",
        brand: "vercel" as BrandKind,
        name: "Vercel Blob Media Ombori",
        subtitle: services.blob.configured ? "Rasmlar CDN ulangan" : "Sozlanmagan",
        active: services.blob.configured,
        kindLabel: "Media CDN",
      },
    ];
  }, [services]);

  const filteredClients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return clients.filter((c) => {
      if (!q) return true;
      return (
        c.clientName.toLowerCase().includes(q) ||
        c.clientId.toLowerCase().includes(q) ||
        c.scopes.toLowerCase().includes(q)
      );
    });
  }, [clients, searchQuery]);

  const filteredPlatformApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return platformApps.filter((p) => {
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.subtitle.toLowerCase().includes(q) ||
        p.kindLabel.toLowerCase().includes(q)
      );
    });
  }, [platformApps, searchQuery]);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://www.sweetmarket.uz";

  const activeOAuthClientsCount = clients.filter((c) => c.isActive).length;
  const activeServicesCount = platformApps.filter((p) => p.active).length;

  const selectedClientTokens = useMemo(() => {
    if (!selectedClient) return [];
    return tokens.filter((t) => t.clientId === selectedClient.clientId);
  }, [selectedClient, tokens]);

  const selectedClientAudits = useMemo(() => {
    if (!selectedClient) return auditLogs.slice(0, 10);
    const needle = selectedClient.clientName.toLowerCase();
    const matched = auditLogs.filter(
      (l) =>
        (l.actor || "").toLowerCase().includes(needle) ||
        (l.entityId || "") === selectedClient.clientId ||
        (l.details || "").toLowerCase().includes(needle)
    );
    return matched.length > 0 ? matched.slice(0, 12) : auditLogs.slice(0, 8);
  }, [selectedClient, auditLogs]);

  const applyPreset = (preset: "chatgpt" | "claude" | "cursor" | "custom") => {
    setNewPreset(preset);
    if (preset === "chatgpt") {
      setNewRedirectUri("https://chatgpt.com/connector_platform_oauth_redirect");
      setNewClientName(
        newResourceType === "store" ? "Sweet CRM (ChatGPT)" : "SweetMail (ChatGPT)"
      );
    } else if (preset === "claude") {
      setNewRedirectUri("https://claude.ai/api/mcp/auth_callback");
      setNewClientName(
        newResourceType === "store" ? "Claude Sweet CRM" : "Claude SweetMail"
      );
    } else if (preset === "cursor") {
      setNewRedirectUri("cursor://anysphere.cursor-mcp/oauth/callback");
      setNewClientName("Cursor AI IDE");
    }
  };

  const handleSaveClientSettings = async () => {
    if (!selectedClient) return;
    if (editScopes.length === 0) {
      showToast("Kamida bitta ruxsat (scope) belgilangan bo'lishi shart.");
      return;
    }
    setSavingClient(true);
    try {
      await apiFetch(`/api/admin/mail/oauth/clients/${selectedClient.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          clientName: editName.trim(),
          scopes: editScopes,
        }),
      });
      showToast("Ilova sozlamalari va ruxsatlari saqlandi!");
      await loadHub();
    } catch (err: any) {
      showToast(err?.message || "Sozlamalarni saqlab bo'lmadi.");
    } finally {
      setSavingClient(false);
    }
  };

  const handleToggleClientActive = async (client: OAuthClientRecord) => {
    setTogglingPauseClient(true);
    try {
      await apiFetch(`/api/admin/mail/oauth/clients/${client.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !client.isActive }),
      });
      showToast(
        client.isActive
          ? `${client.clientName} vaqtincha pauzaga olindi`
          : `${client.clientName} qayta faollashtirildi`
      );
      await loadHub();
    } catch (err: any) {
      showToast(err?.message || "Holatni o'zgartirib bo'lmadi.");
    } finally {
      setTogglingPauseClient(false);
    }
  };

  const handleRevokeAllClientTokens = async (client: OAuthClientRecord) => {
    setRevokingClientTokens(true);
    try {
      const res = await apiFetch(`/api/admin/mail/oauth/clients/${client.id}/revoke-tokens`, {
        method: "POST",
      });
      showToast(`${res?.revokedCount || 0} ta faol sessiya uzildi`);
      await loadHub();
    } catch (err: any) {
      showToast(err?.message || "Sessiyalarni uzib bo'lmadi.");
    } finally {
      setRevokingClientTokens(false);
    }
  };

  const handleDeleteClient = async (client: OAuthClientRecord) => {
    setDeletingClient(true);
    try {
      await apiFetch(`/api/admin/mail/oauth/clients/${client.id}`, { method: "DELETE" });
      showToast(`${client.clientName} o'chirildi`);
      setConfirmDeleteClientId(null);
      setSelectedKey("sys:storefront");
      await loadHub();
    } catch (err: any) {
      showToast(err?.message || "Ilovani o'chirib bo'lmadi.");
    } finally {
      setDeletingClient(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Top Action Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-base font-bold text-slate-900">
            Ulangan Ilovalar &amp; Mega Boshqaruv Markazi
          </h2>
          <p className="text-xs text-slate-500">
            SweetMarket&apos;ga ulangan AI ilovalar (ChatGPT, Claude, Cursor) va tizim xizmatlarining
            huquqlarini, token sessiyalarini hamda tezkor sozlamalarini bir joydan boshqaring.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void loadHub()}
            disabled={loading}
            className="px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Yangilash</span>
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yangi Ilova Ulash</span>
          </button>
        </div>
      </div>

      {/* 4-Column Tabular KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Ulangan AI &amp; OAuth Ilovalar</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {activeOAuthClientsCount} / {clients.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Faol tashqi ulanishlar</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Faol OAuth Sessiyalar</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {tokens.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Amaldagi Bearer tokenlar</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Tizim Integratsiyalari</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {activeServicesCount} / {platformApps.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Ichki ekotizim servislari</div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="text-xs text-slate-500">Oxirgi MCP &amp; OAuth Amallar</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1">
            {auditLogs.length}
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5">Audit jurnalida qayd etilgan</div>
        </div>
      </div>

      {/* Segmented Filter & Search Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start">
          {[
            { id: "all", label: "Barcha Ilovalar" },
            { id: "ai", label: `AI & MCP (${clients.length})` },
            { id: "platform", label: `Tizim (${platformApps.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategoryFilter(tab.id as any)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                categoryFilter === tab.id
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Ilova nomi yoki client ID..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
          />
        </div>
      </div>

      {/* Master-Detail Mega Control Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Directory List (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          {(categoryFilter === "all" || categoryFilter === "ai") && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  Ulangan AI &amp; MCP Ilovalar
                </span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {filteredClients.length} ta
                </span>
              </div>

              {loading && clients.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">Yuklanmoqda...</div>
              ) : filteredClients.length === 0 ? (
                <div className="p-6 text-center space-y-3">
                  <p className="text-xs text-slate-500">
                    Hozircha tashqi AI ilovasi ro&apos;yxatdan o&apos;tmagan. ChatGPT yoki Claude
                    ulanganda shu yerda paydo bo&apos;ladi.
                  </p>
                  <button
                    type="button"
                    onClick={() => setShowCreateModal(true)}
                    className="px-3.5 py-2 bg-[#5B2E10] text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Birinchi Ilovani Ulash</span>
                  </button>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {filteredClients.map((cl) => {
                    const meta = detectClientBrand(cl);
                    const isSelected = selectedKey === `oauth:${cl.id}`;
                    const clTokens = tokens.filter((t) => t.clientId === cl.clientId);
                    const isStore = cl.scopes.includes("store:");
                    const isMail = cl.scopes.includes("mail:");
                    const domainText =
                      isStore && isMail
                        ? "Do'kon + SweetMail"
                        : isStore
                        ? "Do'kon Boshqaruvi"
                        : "SweetMail Pochta";

                    return (
                      <button
                        key={cl.id}
                        type="button"
                        onClick={() => setSelectedKey(`oauth:${cl.id}`)}
                        className={`w-full text-left px-4 py-3.5 flex items-center gap-3.5 transition-colors cursor-pointer ${
                          isSelected ? "bg-[#FBF7F4]" : "hover:bg-slate-50"
                        }`}
                      >
                        <BrandLogo brand={meta.brand} size={42} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[13px] font-bold text-slate-900 truncate">
                              {cl.clientName}
                            </span>
                            <span
                              className={`text-[11px] font-semibold shrink-0 ${
                                cl.isActive ? "text-emerald-700" : "text-amber-700"
                              }`}
                            >
                              {cl.isActive ? "Faol" : "Pauzada"}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 truncate flex items-center gap-1.5">
                            <span>{meta.vendorLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>{domainText}</span>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono tabular-nums">
                              {clTokens.length} sessiya
                            </span>
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {(categoryFilter === "all" || categoryFilter === "platform") && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="text-xs font-bold text-slate-900">
                  SweetMarket Tizim Integratsiyalari
                </span>
                <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                  {filteredPlatformApps.length} ta
                </span>
              </div>
              <div className="divide-y divide-slate-100">
                {filteredPlatformApps.map((svc) => {
                  const isSelected = selectedKey === svc.key;
                  return (
                    <button
                      key={svc.key}
                      type="button"
                      onClick={() => setSelectedKey(svc.key)}
                      className={`w-full text-left px-4 py-3.5 flex items-center gap-3.5 transition-colors cursor-pointer ${
                        isSelected ? "bg-[#FBF7F4]" : "hover:bg-slate-50"
                      }`}
                    >
                      <BrandLogo brand={svc.brand} size={42} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-bold text-slate-900 truncate">
                            {svc.name}
                          </span>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              svc.active ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {svc.active ? "Faol" : "O'chirilgan"}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 truncate flex items-center gap-1.5">
                          <span>{svc.kindLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{svc.subtitle}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right Mega Control Inspector (7 cols) */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
          {selectedClient ? (
            (() => {
              const meta = detectClientBrand(selectedClient);
              const isStoreCapable = editScopes.some((s) => s.startsWith("store:"));
              const isMailCapable = editScopes.some(
                (s) => s.startsWith("mail:") || s.startsWith("contacts:")
              );
              const recommendedUrl =
                isStoreCapable && !isMailCapable
                  ? `${origin}/store-mcp`
                  : `${origin}/mcp`;

              return (
                <>
                  {/* Inspector Header */}
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                    <div className="flex items-center gap-4 min-w-0">
                      <BrandLogo brand={meta.brand} size={56} />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="text-base font-bold text-slate-900 truncate">
                            {selectedClient.clientName}
                          </h3>
                          <span
                            className={`text-xs font-semibold ${
                              selectedClient.isActive ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {selectedClient.isActive ? "Faol ulangan" : "Pauzada (bloklangan)"}
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                          <span>{meta.vendorLabel}</span>
                          <span aria-hidden="true">·</span>
                          <code className="font-mono text-[11px] text-slate-700">
                            {selectedClient.clientId}
                          </code>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={togglingPauseClient}
                        onClick={() => void handleToggleClientActive(selectedClient)}
                        className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer border ${
                          selectedClient.isActive
                            ? "border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100"
                            : "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        }`}
                      >
                        {selectedClient.isActive ? (
                          <>
                            <Pause className="w-3.5 h-3.5" />
                            <span>Pauza Qilish</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5" />
                            <span>Qayta Yoqish</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>

                  {/* Connection Endpoints & Details */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="font-semibold text-slate-600">Ulangan MCP Server Manzil</div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 font-mono text-[11px] text-slate-900 truncate">
                          {recommendedUrl}
                        </code>
                        <button
                          type="button"
                          onClick={() => copyText("mcp-url", recommendedUrl, "MCP URL")}
                          className="p-1.5 rounded bg-white border border-slate-200 hover:bg-slate-100 cursor-pointer"
                          title="Nusxalash"
                        >
                          {copiedId === "mcp-url" ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 text-slate-600" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="font-semibold text-slate-600">Redirect URI &amp; Auth</div>
                      <div className="font-mono text-[11px] text-slate-800 truncate">
                        {(selectedClient.redirectUris || [])[0] || "—"}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Auth usuli: {selectedClient.tokenEndpointAuthMethod} · Yaratilgan:{" "}
                        {new Date(selectedClient.createdAt).toLocaleDateString("uz-UZ")}
                      </div>
                    </div>
                  </div>

                  {/* Editable Name & Granular Permission Matrix */}
                  <div className="space-y-4 border-t border-slate-100 pt-5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          Ilova Nomi &amp; Huquqlar Boshqaruvi (Scopes)
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Qaysi bo&apos;limlarga ruxsat berilishini yoqing yoki o&apos;chiring —
                          saqlanganda faol tokenlarga ham darhol tatbiq etiladi.
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={savingClient || !editName.trim() || editScopes.length === 0}
                        onClick={() => void handleSaveClientSettings()}
                        className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        {savingClient ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-3.5 h-3.5" />
                        )}
                        <span>Sozlamalarni Saqlash</span>
                      </button>
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Ko&apos;rinadigan Ilova Nomi
                      </label>
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full max-w-md px-3 py-2 border border-slate-200 rounded-lg text-xs font-medium"
                      />
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {SCOPE_DEFINITIONS.map((sc) => {
                        const checked = editScopes.includes(sc.id);
                        const lockedForNonMaster = Boolean(sc.masterOnly && !isMasterAdmin && !checked);
                        return (
                          <label
                            key={sc.id}
                            className={`p-3 rounded-lg border flex items-start gap-2.5 text-xs transition-colors ${
                              lockedForNonMaster
                                ? "bg-slate-50 border-slate-200 opacity-60 cursor-not-allowed"
                                : checked
                                ? "bg-[#FBF7F4] border-[#D6B89C] cursor-pointer"
                                : "bg-white border-slate-200 hover:bg-slate-50 cursor-pointer"
                            }`}
                          >
                            <input
                              type="checkbox"
                              disabled={lockedForNonMaster}
                              checked={checked}
                              onChange={(e) => {
                                const on = e.target.checked;
                                setEditScopes((prev) =>
                                  on ? Array.from(new Set([...prev, sc.id])) : prev.filter((x) => x !== sc.id)
                                );
                              }}
                              className="mt-0.5 rounded border-slate-300"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                <span>{sc.label}</span>
                                {sc.masterOnly && <Lock className="w-3 h-3 text-amber-700 shrink-0" />}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {sc.description}
                              </div>
                              <code className="text-[10px] font-mono text-slate-400">{sc.id}</code>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Token Sessions for Selected App */}
                  <div className="space-y-3 border-t border-slate-100 pt-5">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-900">
                        Faol Token Sessiyalari ({selectedClientTokens.length})
                      </h4>
                      {selectedClientTokens.length > 0 && (
                        <button
                          type="button"
                          disabled={revokingClientTokens}
                          onClick={() => void handleRevokeAllClientTokens(selectedClient)}
                          className="px-3 py-1.5 rounded-lg border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
                        >
                          Barcha Tokenlarni Uzish
                        </button>
                      )}
                    </div>

                    {selectedClientTokens.length === 0 ? (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-500">
                        Ushbu ilova uchun hozircha faol token sessiyasi yo&apos;q. Foydalanuvchi OAuth
                        orqali qayta kirganda sessiya yaratiladi.
                      </div>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                        {selectedClientTokens.map((tok) => (
                          <div
                            key={tok.id}
                            className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0 space-y-0.5">
                              <div className="font-mono text-[11px] text-slate-800">
                                Scopes: {tok.scope}
                              </div>
                              <div className="text-[11px] text-slate-500 tabular-nums">
                                Oxirgi faollik:{" "}
                                {tok.lastUsedAt
                                  ? new Date(tok.lastUsedAt).toLocaleString("uz-UZ")
                                  : "Hali so'rov yuborilmagan"}{" "}
                                · Muddat:{" "}
                                {new Date(tok.refreshExpiresAt).toLocaleDateString("uz-UZ")}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await apiFetch(`/api/admin/mail/oauth/tokens/${tok.id}/revoke`, {
                                    method: "POST",
                                  });
                                  showToast("Token sessiyasi bekor qilindi");
                                  await loadHub();
                                } catch (err: any) {
                                  showToast(err?.message || "Bekor qilib bo'lmadi.");
                                }
                              }}
                              className="px-2.5 py-1 rounded border border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer"
                            >
                              Sessiyani Uzish
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* App Activity Audit Trail */}
                  <div className="space-y-2.5 border-t border-slate-100 pt-5">
                    <h4 className="text-xs font-bold text-slate-900">
                      Oxirgi Harakatlar &amp; Audit Tarixi
                    </h4>
                    {selectedClientAudits.length === 0 ? (
                      <div className="text-xs text-slate-400">Hali amallar qayd etilmagan.</div>
                    ) : (
                      <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-56 overflow-y-auto">
                        {selectedClientAudits.map((log) => (
                          <div key={log.id} className="px-3.5 py-2 text-[11px] flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <span className="font-semibold text-slate-900">{log.actor}</span>
                              <span className="text-slate-400 mx-1.5">·</span>
                              <span className="font-mono text-slate-600">{log.action}</span>
                              {log.details && (
                                <div className="text-slate-600 mt-0.5 break-words">{log.details}</div>
                              )}
                            </div>
                            <span className="text-slate-400 font-mono tabular-nums shrink-0">
                              {new Date(log.createdAt).toLocaleString("uz-UZ")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Danger Zone */}
                  <div className="border-t border-slate-100 pt-5 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-[11px] text-slate-500">
                      Ilovani butunlay uzish uning Client ID sini va barcha tokenlarini bekor qiladi.
                    </div>
                    {confirmDeleteClientId === selectedClient.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteClientId(null)}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                        >
                          Bekor
                        </button>
                        <button
                          type="button"
                          disabled={deletingClient}
                          onClick={() => void handleDeleteClient(selectedClient)}
                          className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer"
                        >
                          {deletingClient ? "O'chirilmoqda..." : "Ha, O'chirilsin"}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteClientId(selectedClient.id)}
                        className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Ilovani O&apos;chirish</span>
                      </button>
                    )}
                  </div>
                </>
              );
            })()
          ) : (
            /* Platform System Integration Inspector */
            (() => {
              const activeSvc =
                platformApps.find((p) => p.key === selectedKey) || platformApps[0];
              if (!activeSvc || !services) {
                return (
                  <div className="py-12 text-center text-xs text-slate-400">
                    Chap ro&apos;yxatdan ilova tanlang.
                  </div>
                );
              }

              return (
                <div className="space-y-6">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-5">
                    <div className="flex items-center gap-4">
                      <BrandLogo brand={activeSvc.brand} size={56} />
                      <div className="space-y-1">
                        <h3 className="text-base font-bold text-slate-900">{activeSvc.name}</h3>
                        <div className="text-xs text-slate-500 flex items-center gap-2">
                          <span>{activeSvc.kindLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              activeSvc.active ? "text-emerald-700" : "text-rose-700"
                            }`}
                          >
                            {activeSvc.active ? "Faol ishlamoqda" : "To'xtatilgan / Sozlanmagan"}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {activeSvc.key === "sys:storefront" && (
                    <div className="space-y-4 text-xs">
                      <p className="text-slate-600 leading-relaxed">
                        SweetMarket asosiy do&apos;kon vitrinasi va buyurtma qabul qilish oqimini
                        boshqaradi. Zarur holatda do&apos;konni vaqtinchalik tanaffusga qo&apos;yishingiz
                        yoki qayta ishga tushirishingiz mumkin.
                      </p>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Tanaffus vaqtidagi e&apos;lon matni
                        </label>
                        <input
                          type="text"
                          value={pauseMessageDraft}
                          onChange={(e) => setPauseMessageDraft(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={savingPlatformControl}
                          onClick={async () => {
                            setSavingPlatformControl(true);
                            try {
                              await apiFetch("/api/admin/settings", {
                                method: "PATCH",
                                body: JSON.stringify({
                                  platformPaused: !services.storefront.paused,
                                  platformPauseMessage: pauseMessageDraft.trim() || undefined,
                                }),
                              });
                              showToast(
                                services.storefront.paused
                                  ? "Do'kon qayta ishga tushirildi!"
                                  : "Do'kon vaqtinchalik pauzaga qo'yildi!"
                              );
                              await loadHub();
                            } catch (err: any) {
                              showToast(err?.message || "Saqlab bo'lmadi.");
                            } finally {
                              setSavingPlatformControl(false);
                            }
                          }}
                          className={`px-4 py-2 rounded-lg text-white font-semibold cursor-pointer ${
                            services.storefront.paused
                              ? "bg-emerald-600 hover:bg-emerald-700"
                              : "bg-rose-600 hover:bg-rose-700"
                          }`}
                        >
                          {services.storefront.paused
                            ? "Do'konni Qayta Yoqish"
                            : "Do'konni Pauza Qilish"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateSection("settings")}
                          className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>To&apos;liq Sozlamalar</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {activeSvc.key === "sys:android" && (
                    <div className="space-y-4 text-xs">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <div className="text-slate-500">Faol API Kalitlar</div>
                          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                            {services.androidApi.activeKeysCount} / {services.androidApi.totalKeysCount}
                          </div>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <div className="text-slate-500">Umumiy So&apos;rovlar</div>
                          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                            {services.androidApi.totalRequests.toLocaleString()}
                          </div>
                        </div>
                        <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
                          <div className="text-slate-500">Minimal Versiya</div>
                          <div className="text-lg font-bold font-mono tabular-nums mt-0.5">
                            v{services.androidApi.minVersionCode}+
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={savingPlatformControl}
                          onClick={async () => {
                            setSavingPlatformControl(true);
                            try {
                              await apiFetch("/api/admin/api-security", {
                                method: "PATCH",
                                body: JSON.stringify({
                                  androidApiEnabled: !services.androidApi.enabled,
                                }),
                              });
                              showToast(
                                services.androidApi.enabled
                                  ? "Android API vaqtincha to'xtatildi"
                                  : "Android API yoqildi"
                              );
                              await loadHub();
                            } catch (err: any) {
                              showToast(err?.message || "Yangilab bo'lmadi.");
                            } finally {
                              setSavingPlatformControl(false);
                            }
                          }}
                          className={`px-4 py-2 rounded-lg text-white font-semibold cursor-pointer ${
                            services.androidApi.enabled
                              ? "bg-amber-600 hover:bg-amber-700"
                              : "bg-emerald-600 hover:bg-emerald-700"
                          }`}
                        >
                          {services.androidApi.enabled
                            ? "Android API ni To'xtatish"
                            : "Android API ni Yoqish"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateSection("api_system")}
                          className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>API Kalitlar &amp; DOCX</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {activeSvc.key === "sys:tolovgo" && (
                    <div className="space-y-4 text-xs">
                      <p className="text-slate-600">
                        Onlayn to&apos;lovlar (Payme, Click, Uzum Bank, Uzcard, Humo) yagona TolovGo
                        tizimi orqali qayta ishlanadi. Webhook domeni:{" "}
                        <code className="font-mono font-semibold text-slate-900">
                          {services.tolovgo.webhookDomain}
                        </code>
                        .
                      </p>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          disabled={savingPlatformControl}
                          onClick={async () => {
                            setSavingPlatformControl(true);
                            try {
                              await apiFetch("/api/admin/settings", {
                                method: "PATCH",
                                body: JSON.stringify({ tolovgoEnabled: !services.tolovgo.enabled }),
                              });
                              showToast(
                                services.tolovgo.enabled
                                  ? "TolovGo vaqtincha o'chirildi"
                                  : "TolovGo yoqildi"
                              );
                              await loadHub();
                            } catch (err: any) {
                              showToast(err?.message || "Saqlab bo'lmadi.");
                            } finally {
                              setSavingPlatformControl(false);
                            }
                          }}
                          className={`px-4 py-2 rounded-lg text-white font-semibold cursor-pointer ${
                            services.tolovgo.enabled
                              ? "bg-amber-600 hover:bg-amber-700"
                              : "bg-emerald-600 hover:bg-emerald-700"
                          }`}
                        >
                          {services.tolovgo.enabled
                            ? "TolovGo ni O'chirish"
                            : "TolovGo ni Yoqish"}
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateSection("settings")}
                          className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>Merchant &amp; Kalit Sozlamalari</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {activeSvc.key === "sys:resend" && (
                    <div className="space-y-4 text-xs">
                      <p className="text-slate-600">
                        SweetMail korporativ pochtasi va AI Mail MCP (<code className="font-mono">/mcp</code>)
                        uchun faol manzillar:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {services.resend.aliases.map((email) => (
                          <code
                            key={email}
                            className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-mono text-slate-800"
                          >
                            {email}
                          </code>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigateSection("mail")}
                        className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Mail Workspace ga O&apos;tish</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}

                  {activeSvc.key === "sys:telegram" && (
                    <div className="space-y-4 text-xs">
                      <p className="text-slate-600">
                        Mijozlar, hamkorlar va admin OTP tasdiqlashlari uchun Telegram bot:{" "}
                        <strong>
                          {services.telegram.botUsername
                            ? `@${services.telegram.botUsername}`
                            : "Token ulangan"}
                        </strong>
                        .
                      </p>
                      <div className="flex flex-wrap gap-2.5">
                        <button
                          type="button"
                          onClick={() => onNavigateSection("chats")}
                          className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>Mijozlar Chati</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigateSection("settings")}
                          className="px-4 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-semibold text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <span>Webhook Diagnostika</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}

                  {activeSvc.key === "sys:blob" && (
                    <div className="space-y-4 text-xs">
                      <p className="text-slate-600">
                        Mahsulot rasmlari, AI tort dizaynlari va mijoz fayllari Vercel Blob CDN da
                        saqlanadi.
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigateSection("media")}
                        className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Media Kutubxonasini Ochish</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })()
          )}
        </div>
      </div>

      {/* Create New OAuth / AI App Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#5B2E10]" />
                <h3 className="text-sm font-bold text-slate-900">
                  Yangi AI / OAuth Ilova Ulash
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(false);
                  setFreshCreds(null);
                }}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-xs">
              <div>
                <div className="font-semibold text-slate-700 mb-2">1. Ilova Platformasini Tanlang</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {[
                    { id: "chatgpt", label: "ChatGPT", brand: "chatgpt" as BrandKind },
                    { id: "claude", label: "Claude", brand: "claude" as BrandKind },
                    { id: "cursor", label: "Cursor", brand: "cursor" as BrandKind },
                    { id: "custom", label: "Boshqa", brand: "sweetmarket" as BrandKind },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => applyPreset(p.id as any)}
                      className={`p-2.5 rounded-lg border flex flex-col items-center gap-1.5 cursor-pointer transition-colors ${
                        newPreset === p.id
                          ? "border-[#5B2E10] bg-[#FBF7F4] text-slate-900 font-bold"
                          : "border-slate-200 hover:bg-slate-50 text-slate-600"
                      }`}
                    >
                      <BrandLogo brand={p.brand} size={32} />
                      <span className="text-[11px]">{p.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="font-semibold text-slate-700 mb-2">2. Ulanish Turi</div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewResourceType("store")}
                    className={`p-3 rounded-lg border text-left cursor-pointer ${
                      newResourceType === "store"
                        ? "border-[#5B2E10] bg-[#FBF7F4]"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="font-bold text-slate-900">Do&apos;kon Boshqaruvi</div>
                    <div className="text-[11px] text-slate-500 font-mono">/store-mcp</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewResourceType("mail")}
                    className={`p-3 rounded-lg border text-left cursor-pointer ${
                      newResourceType === "mail"
                        ? "border-[#5B2E10] bg-[#FBF7F4]"
                        : "border-slate-200"
                    }`}
                  >
                    <div className="font-bold text-slate-900">SweetMail Pochta</div>
                    <div className="text-[11px] text-slate-500 font-mono">/mcp</div>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ilova Nomi</label>
                  <input
                    type="text"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Redirect URI
                  </label>
                  <input
                    type="text"
                    value={newRedirectUri}
                    onChange={(e) => setNewRedirectUri(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg font-mono"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newWithSecret}
                    onChange={(e) => setNewWithSecret(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  <span>Client Secret generatsiya qilish</span>
                </label>
              </div>

              {freshCreds && (
                <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 space-y-2">
                  <div className="font-bold">
                    Tayyor! ({freshCreds.clientName}) — Secret faqat bir marta ko&apos;rsatiladi:
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-[11px] truncate">{freshCreds.mcpUrl}</code>
                    <button
                      type="button"
                      onClick={() => copyText("new-mcp", freshCreds.mcpUrl, "MCP URL")}
                      className="px-2 py-1 bg-amber-800 text-white rounded text-[11px] cursor-pointer shrink-0"
                    >
                      MCP URL
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <code className="font-mono text-[11px] truncate">{freshCreds.clientId}</code>
                    <button
                      type="button"
                      onClick={() => copyText("new-cid", freshCreds.clientId, "Client ID")}
                      className="px-2 py-1 bg-amber-800 text-white rounded text-[11px] cursor-pointer shrink-0"
                    >
                      Client ID
                    </button>
                  </div>
                  {freshCreds.clientSecret && (
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono text-[11px] truncate">
                        {freshCreds.clientSecret}
                      </code>
                      <button
                        type="button"
                        onClick={() =>
                          copyText("new-csec", freshCreds.clientSecret || "", "Client Secret")
                        }
                        className="px-2 py-1 bg-amber-800 text-white rounded text-[11px] cursor-pointer shrink-0"
                      >
                        Secret
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    setShowCreateModal(false);
                    setFreshCreds(null);
                  }}
                  className="px-4 py-2 border border-slate-200 rounded-lg font-semibold text-slate-700 cursor-pointer"
                >
                  Yopish
                </button>
                <button
                  type="button"
                  disabled={creatingClient || !newClientName.trim() || !newRedirectUri.trim()}
                  onClick={async () => {
                    setCreatingClient(true);
                    try {
                      const data = await apiFetch("/api/admin/mail/oauth/clients", {
                        method: "POST",
                        body: JSON.stringify({
                          clientName: newClientName.trim(),
                          redirectUri: newRedirectUri.trim(),
                          withSecret: newWithSecret,
                          resourceType: newResourceType,
                        }),
                      });
                      if (data?.client?.clientId) {
                        setFreshCreds({
                          clientId: data.client.clientId,
                          clientSecret: data.clientSecret || null,
                          clientName: data.client.clientName,
                          mcpUrl: `${origin}${newResourceType === "store" ? "/store-mcp" : "/mcp"}`,
                        });
                        setSelectedKey(`oauth:${data.client.id}`);
                      }
                      showToast("Yangi ilova muvaffaqiyatli ulandi!");
                      await loadHub();
                    } catch (err: any) {
                      showToast(err?.message || "Ilovani yaratib bo'lmadi.");
                    } finally {
                      setCreatingClient(false);
                    }
                  }}
                  className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {creatingClient ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Shield className="w-3.5 h-3.5" />
                  )}
                  <span>Yaratish</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
