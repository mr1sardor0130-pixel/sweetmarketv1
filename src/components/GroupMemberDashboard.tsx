import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Phone,
  Plus,
  Send,
  Trash2,
  Upload,
  X,
} from "lucide-react";

export interface DashboardActor {
  kind: "admin" | "member";
  memberId: number | null;
  username: string;
  displayName: string;
  title: string;
  department: string;
  role: "owner" | "strategist" | "manager" | "viewer";
  telegramId: string | null;
  telegramUsername: string | null;
  isMasterAdmin: boolean;
}

export interface DashboardMemberProfile {
  id: number;
  username: string;
  displayName: string;
  title: string;
  department: string;
  role: "owner" | "strategist" | "manager" | "viewer";
  avatarUrl?: string | null;
  bio?: string | null;
  journalTitle?: string | null;
  statusNote?: string | null;
  founderQuote?: string | null;
  websiteUrl?: string | null;
  instagramUrl?: string | null;
  linkedinUrl?: string | null;
  youtubeUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  isPublicProfile: boolean;
  telegramId?: string | null;
  telegramUsername?: string | null;
  telegramLinked: boolean;
}

export interface DashboardBox {
  id: number;
  memberId: number;
  title: string;
  category: string;
  body: string;
  linkLabel?: string | null;
  linkUrl?: string | null;
  isVisible: boolean;
  sortOrder: number;
}

export interface DashboardInquiry {
  id: number;
  fullName: string;
  contact: string;
  subject?: string | null;
  message: string;
  targetMemberUsername?: string | null;
  status: "new" | "read" | "replied";
  createdAt: string;
}

export interface DashboardJournalEntry {
  id: number;
  title: string;
  body: string;
  entryDate: string;
  category: string;
  visibility: string;
  isPublic: boolean;
}

export interface DashboardAnnouncement {
  id: number;
  kind: "news" | "announcement" | "note";
  title: string;
  summary?: string | null;
  body: string;
  publishedDate: string;
  isPinned: boolean;
  isPublished: boolean;
  authorUsername: string;
  authorName: string;
}

export interface DashboardTariff {
  id: number;
  name: string;
  priceLabel: string;
  billingNote?: string | null;
  summary?: string | null;
  featuresJson: string[];
  isFeatured: boolean;
  sortOrder: number;
  isActive: boolean;
}

interface DashboardCompany {
  companyName: string;
  tagline: string;
  domain: string;
  description: string;
  legalEntity?: string | null;
  headquarters: string;
  instagramUrl?: string | null;
  telegramUrl?: string | null;
  linkedinUrl?: string | null;
  youtubeUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  contactAddress?: string | null;
  workingHours?: string | null;
}

interface DashboardPayload {
  dbConnected: boolean;
  actor: DashboardActor;
  profile: DashboardMemberProfile | null;
  company: DashboardCompany;
  boxes: DashboardBox[];
  inquiries: DashboardInquiry[];
  unreadCount: number;
  journalEntries: DashboardJournalEntry[];
  announcements: DashboardAnnouncement[];
  tariffs: DashboardTariff[];
  telegramConfigured: boolean;
  botUsername: string | null;
}

interface GroupMemberDashboardProps {
  onClose: () => void;
  onPublicDataChanged: () => void;
  onNavigateMemberPage: (username: string) => void;
  onOpenFullTeamPanel: () => void;
  onActorChange?: (actor: DashboardActor | null, unreadCount?: number) => void;
}

type DashTab = "inbox" | "boxes" | "profile" | "publish" | "company";

const TOKEN_STORAGE_KEY = "sweetteam_session_token";

async function resizeAvatarToSquare(
  file: File
): Promise<{ dataBase64: string; contentType: string }> {
  const mime = (file.type || "").toLowerCase();
  if (mime === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg")) {
    throw new Error("SVG ruxsat etilmaydi. PNG, JPG yoki WEBP tanlang.");
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Rasmni o‘qib bo‘lmadi."));
      el.src = objectUrl;
    });
    const target = 400;
    const canvas = document.createElement("canvas");
    canvas.width = target;
    canvas.height = target;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Tasvirni qayta ishlab bo‘lmadi.");
    const side = Math.min(img.width, img.height);
    const sx = Math.max(0, Math.floor((img.width - side) / 2));
    const sy = Math.max(0, Math.floor((img.height - side) / 2));
    ctx.drawImage(img, sx, sy, side, side, 0, 0, target, target);
    const outType = mime === "image/png" ? "image/png" : "image/jpeg";
    const dataBase64 = canvas.toDataURL(outType, 0.88);
    return { dataBase64, contentType: outType };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function formatContactHref(contact: string): string | null {
  const c = contact.trim();
  if (!c) return null;
  if (c.startsWith("@") && c.length > 2) {
    return `https://t.me/${c.slice(1).replace(/[^a-zA-Z0-9_]/g, "")}`;
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c)) {
    return `mailto:${c}`;
  }
  const digits = c.replace(/[^\d+]/g, "");
  if (digits.replace(/\D/g, "").length >= 7) {
    return `tel:${digits}`;
  }
  return null;
}

export default function GroupMemberDashboard({
  onClose,
  onPublicDataChanged,
  onNavigateMemberPage,
  onOpenFullTeamPanel,
  onActorChange,
}: GroupMemberDashboardProps) {
  const [token, setToken] = useState<string>(() => {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [activeTab, setActiveTab] = useState<DashTab>("inbox");
  const [banner, setBanner] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Auth form states
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [authSubmitting, setAuthSubmitting] = useState(false);
  const [tgLinkUrl, setTgLinkUrl] = useState<string | null>(null);
  const [tgPolling, setTgPolling] = useState(false);
  const pollTimerRef = useRef<number | null>(null);

  // Inbox filter
  const [inboxFilter, setInboxFilter] = useState<"all" | "new" | "read" | "replied">("all");
  const [copiedId, setCopiedId] = useState<number | null>(null);

  // Quick member profile bootstrap (for passcode Master Admin without memberId)
  const [bootstrapUsername, setBootstrapUsername] = useState("founder");
  const [bootstrapDisplayName, setBootstrapDisplayName] = useState("");
  const [bootstrapping, setBootstrapping] = useState(false);

  // Telegram notification self-link
  const [selfTgLink, setSelfTgLink] = useState<string | null>(null);
  const [generatingTgLink, setGeneratingTgLink] = useState(false);

  // Custom Box editor states
  const [editingBoxId, setEditingBoxId] = useState<number | null>(null);
  const [boxTitle, setBoxTitle] = useState("");
  const [boxCategory, setBoxCategory] = useState("Yo‘nalish");
  const [boxBody, setBoxBody] = useState("");
  const [boxLinkLabel, setBoxLinkLabel] = useState("");
  const [boxLinkUrl, setBoxLinkUrl] = useState("");
  const [boxSortOrder, setBoxSortOrder] = useState(0);
  const [boxVisible, setBoxVisible] = useState(true);
  const [savingBox, setSavingBox] = useState(false);

  // Profile & contacts form states
  const [profDisplayName, setProfDisplayName] = useState("");
  const [profTitle, setProfTitle] = useState("");
  const [profDepartment, setProfDepartment] = useState("");
  const [profBio, setProfBio] = useState("");
  const [profQuote, setProfQuote] = useState("");
  const [profStatusNote, setProfStatusNote] = useState("");
  const [profJournalTitle, setProfJournalTitle] = useState("");
  const [profPhone, setProfPhone] = useState("");
  const [profEmail, setProfEmail] = useState("");
  const [profInstagram, setProfInstagram] = useState("");
  const [profLinkedin, setProfLinkedin] = useState("");
  const [profYoutube, setProfYoutube] = useState("");
  const [profWebsite, setProfWebsite] = useState("");
  const [profIsPublic, setProfIsPublic] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  // News / Announcements / Notes form states
  const [pubMode, setPubMode] = useState<"announcement" | "journal">("announcement");
  const [annKind, setAnnKind] = useState<"news" | "announcement" | "note">("news");
  const [annTitle, setAnnTitle] = useState("");
  const [annSummary, setAnnSummary] = useState("");
  const [annBody, setAnnBody] = useState("");
  const [annPinned, setAnnPinned] = useState(false);
  const [jTitle, setJTitle] = useState("");
  const [jCategory, setJCategory] = useState("update");
  const [jBody, setJBody] = useState("");
  const [jPublic, setJPublic] = useState(true);
  const [savingPub, setSavingPub] = useState(false);

  // Tariffs & Company form states
  const [tariffName, setTariffName] = useState("");
  const [tariffPrice, setTariffPrice] = useState("");
  const [tariffBilling, setTariffBilling] = useState("oyiga");
  const [tariffSummary, setTariffSummary] = useState("");
  const [tariffFeaturesText, setTariffFeaturesText] = useState("");
  const [tariffFeatured, setTariffFeatured] = useState(false);
  const [savingTariff, setSavingTariff] = useState(false);

  const [compTagline, setCompTagline] = useState("");
  const [compDescription, setCompDescription] = useState("");
  const [compLegalEntity, setCompLegalEntity] = useState("");
  const [compPhone, setCompPhone] = useState("");
  const [compEmail, setCompEmail] = useState("");
  const [compAddress, setCompAddress] = useState("");
  const [compHours, setCompHours] = useState("");
  const [compTelegram, setCompTelegram] = useState("");
  const [compInstagram, setCompInstagram] = useState("");
  const [compLinkedin, setCompLinkedin] = useState("");
  const [compYoutube, setCompYoutube] = useState("");
  const [savingCompany, setSavingCompany] = useState(false);

  const authHeaders = useMemo<Record<string, string>>(() => {
    const h: Record<string, string> = { "Content-Type": "application/json" };
    if (token) h.Authorization = `Bearer ${token}`;
    return h;
  }, [token]);

  const hydrateForms = useCallback((payload: DashboardPayload) => {
    const p = payload.profile;
    if (p) {
      setProfDisplayName(p.displayName || "");
      setProfTitle(p.title || "");
      setProfDepartment(p.department || "");
      setProfBio(p.bio || "");
      setProfQuote(p.founderQuote || "");
      setProfStatusNote(p.statusNote || "");
      setProfJournalTitle(p.journalTitle || "");
      setProfPhone(p.contactPhone || "");
      setProfEmail(p.contactEmail || "");
      setProfInstagram(p.instagramUrl || "");
      setProfLinkedin(p.linkedinUrl || "");
      setProfYoutube(p.youtubeUrl || "");
      setProfWebsite(p.websiteUrl || "");
      setProfIsPublic(p.isPublicProfile !== false);
    }
    const c = payload.company;
    if (c) {
      setCompTagline(c.tagline || "");
      setCompDescription(c.description || "");
      setCompLegalEntity(c.legalEntity || "");
      setCompPhone(c.contactPhone || "");
      setCompEmail(c.contactEmail || "");
      setCompAddress(c.contactAddress || c.headquarters || "");
      setCompHours(c.workingHours || "");
      setCompTelegram(c.telegramUrl || "");
      setCompInstagram(c.instagramUrl || "");
      setCompLinkedin(c.linkedinUrl || "");
      setCompYoutube(c.youtubeUrl || "");
    }
  }, []);

  const loadDashboard = useCallback(
    async (explicitToken?: string) => {
      setLoading(true);
      try {
        const useToken = explicitToken !== undefined ? explicitToken : token;
        const res = await fetch("/api/team/me/dashboard", {
          headers: useToken ? { Authorization: `Bearer ${useToken}` } : undefined,
        });
        if (res.status === 401 || res.status === 403) {
          setAuthenticated(false);
          setData(null);
          onActorChange?.(null, 0);
          setLoading(false);
          return;
        }
        const json = (await res.json().catch(() => null)) as DashboardPayload | null;
        if (!res.ok || !json) {
          setBanner({ type: "err", text: (json as any)?.error || "Ma’lumotlarni yuklab bo‘lmadi." });
          setLoading(false);
          return;
        }
        setAuthenticated(true);
        setData(json);
        hydrateForms(json);
        onActorChange?.(json.actor, json.unreadCount || 0);
      } catch {
        setBanner({ type: "err", text: "Server bilan aloqa o‘rnatib bo‘lmadi." });
      } finally {
        setLoading(false);
      }
    },
    [hydrateForms, onActorChange, token]
  );

  useEffect(() => {
    loadDashboard();
    return () => {
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
    };
  }, [loadDashboard]);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setAuthSubmitting(true);
    try {
      const res = await fetch("/api/team/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Kirish rad etildi." });
        setAuthSubmitting(false);
        return;
      }
      if (json.token) {
        try {
          localStorage.setItem(TOKEN_STORAGE_KEY, json.token);
        } catch {
          // ignore
        }
        setToken(json.token);
        await loadDashboard(json.token);
      } else {
        await loadDashboard();
      }
      setLoginPassword("");
    } catch {
      setBanner({ type: "err", text: "Kirishda xatolik yuz berdi." });
    } finally {
      setAuthSubmitting(false);
    }
  };

  const startTelegramAuth = async () => {
    setBanner(null);
    setTgPolling(true);
    try {
      const res = await fetch("/api/team/auth/telegram/start", { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.sessionToken || !json.deepLink) {
        setBanner({ type: "err", text: json.error || "Telegram havolasini yaratib bo‘lmadi." });
        setTgPolling(false);
        return;
      }
      setTgLinkUrl(json.deepLink);
      if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);

      const startedAt = Date.now();
      pollTimerRef.current = window.setInterval(async () => {
        if (Date.now() - startedAt > 5 * 60 * 1000) {
          if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
          setTgPolling(false);
          return;
        }
        try {
          const pollRes = await fetch(
            `/api/team/auth/telegram/poll/${encodeURIComponent(json.sessionToken)}`
          );
          const pollData = await pollRes.json().catch(() => ({}));
          if (pollData.status === "verified") {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            setTgPolling(false);
            setTgLinkUrl(null);
            if (pollData.token) {
              try {
                localStorage.setItem(TOKEN_STORAGE_KEY, pollData.token);
              } catch {
                // ignore
              }
              setToken(pollData.token);
              await loadDashboard(pollData.token);
            } else {
              await loadDashboard();
            }
          } else if (pollData.status === "denied" || pollData.status === "expired") {
            if (pollTimerRef.current) window.clearInterval(pollTimerRef.current);
            setTgPolling(false);
            setBanner({
              type: "err",
              text: pollData.error || "Telegram kirish muddati tugadi yoki ruxsat berilmadi.",
            });
          }
        } catch {
          // continue polling
        }
      }, 2200);
    } catch {
      setBanner({ type: "err", text: "Telegram bilan bog‘lanib bo‘lmadi." });
      setTgPolling(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/team/auth/logout", { method: "POST", headers: authHeaders });
    } catch {
      // ignore
    }
    try {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
      // ignore
    }
    setToken("");
    setAuthenticated(false);
    setData(null);
    onActorChange?.(null, 0);
  };

  const handleUpdateInquiryStatus = async (id: number, status: "read" | "replied") => {
    setBanner(null);
    try {
      const res = await fetch(`/api/team/inquiries/${id}`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ status }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Holatni yangilab bo‘lmadi." });
        return;
      }
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    }
  };

  const handleDeleteInquiry = async (id: number) => {
    setBanner(null);
    try {
      const res = await fetch(`/api/team/inquiries/${id}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setBanner({ type: "err", text: json.error || "O‘chirib bo‘lmadi." });
        return;
      }
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    }
  };

  const handleGenerateSelfTelegramLink = async () => {
    setGeneratingTgLink(true);
    setBanner(null);
    try {
      const res = await fetch("/api/team/members/me/telegram-link", {
        method: "POST",
        headers: authHeaders,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.telegramLinkUrl) {
        setBanner({ type: "err", text: json.error || "Telegram ulash havolasini yaratib bo‘lmadi." });
        return;
      }
      setSelfTgLink(json.telegramLinkUrl);
    } catch {
      setBanner({ type: "err", text: "Havola yaratishda xatolik." });
    } finally {
      setGeneratingTgLink(false);
    }
  };

  const handleBootstrapFounderProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBootstrapping(true);
    setBanner(null);
    try {
      const res = await fetch("/api/team/members", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          username: bootstrapUsername.trim(),
          displayName: bootstrapDisplayName.trim() || data?.actor.displayName || "Asoschi",
          title: "Asoschi va Rahbar",
          department: "Boshqaruv",
          role: "owner",
          telegramId: data?.actor.telegramId || undefined,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Profil yaratib bo‘lmadi." });
        return;
      }
      setBanner({
        type: "ok",
        text: "Profil yaratildi. Endi quticha va shaxsiy qutilaringizni boshqarishingiz mumkin.",
      });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Profil yaratishda xatolik." });
    } finally {
      setBootstrapping(false);
    }
  };

  const resetBoxForm = () => {
    setEditingBoxId(null);
    setBoxTitle("");
    setBoxCategory("Yo‘nalish");
    setBoxBody("");
    setBoxLinkLabel("");
    setBoxLinkUrl("");
    setBoxSortOrder(data?.boxes.length || 0);
    setBoxVisible(true);
  };

  const handleEditBox = (b: DashboardBox) => {
    setEditingBoxId(b.id);
    setBoxTitle(b.title);
    setBoxCategory(b.category || "Yo‘nalish");
    setBoxBody(b.body);
    setBoxLinkLabel(b.linkLabel || "");
    setBoxLinkUrl(b.linkUrl || "");
    setBoxSortOrder(b.sortOrder || 0);
    setBoxVisible(b.isVisible);
  };

  const handleSaveBox = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingBox(true);
    try {
      const url = editingBoxId ? `/api/team/me/boxes/${editingBoxId}` : "/api/team/me/boxes";
      const method = editingBoxId ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: authHeaders,
        body: JSON.stringify({
          title: boxTitle.trim(),
          category: boxCategory.trim() || "Yo‘nalish",
          body: boxBody.trim(),
          linkLabel: boxLinkLabel.trim() || null,
          linkUrl: boxLinkUrl.trim() || null,
          sortOrder: Number(boxSortOrder) || 0,
          isVisible: boxVisible,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Qutini saqlab bo‘lmadi." });
        setSavingBox(false);
        return;
      }
      setBanner({
        type: "ok",
        text: editingBoxId ? "Sahifa qutisi yangilandi." : "Yangi sahifa qutisi qo‘shildi.",
      });
      resetBoxForm();
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    } finally {
      setSavingBox(false);
    }
  };

  const handleToggleBoxVisibility = async (b: DashboardBox) => {
    try {
      const res = await fetch(`/api/team/me/boxes/${b.id}`, {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({ isVisible: !b.isVisible }),
      });
      if (res.ok) {
        onPublicDataChanged();
        await loadDashboard();
      }
    } catch {
      // ignore
    }
  };

  const handleDeleteBox = async (id: number) => {
    try {
      const res = await fetch(`/api/team/me/boxes/${id}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (res.ok) {
        if (editingBoxId === id) resetBoxForm();
        onPublicDataChanged();
        await loadDashboard();
      }
    } catch {
      // ignore
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingProfile(true);
    try {
      const res = await fetch("/api/team/me/profile", {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({
          displayName: profDisplayName.trim(),
          title: profTitle.trim(),
          department: profDepartment.trim(),
          bio: profBio.trim(),
          founderQuote: profQuote.trim(),
          statusNote: profStatusNote.trim(),
          journalTitle: profJournalTitle.trim(),
          contactPhone: profPhone.trim(),
          contactEmail: profEmail.trim(),
          instagramUrl: profInstagram.trim(),
          linkedinUrl: profLinkedin.trim(),
          youtubeUrl: profYoutube.trim(),
          websiteUrl: profWebsite.trim(),
          isPublicProfile: profIsPublic,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Profilni saqlab bo‘lmadi." });
        setSavingProfile(false);
        return;
      }
      setBanner({ type: "ok", text: "Shaxsiy profil va aloqa tarmoqlari saqlandi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarBusy(true);
    setBanner(null);
    try {
      const { dataBase64, contentType } = await resizeAvatarToSquare(file);
      const res = await fetch("/api/team/me/avatar", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          dataBase64,
          contentType,
          originalName: file.name,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Rasmni yuklab bo‘lmadi." });
        return;
      }
      setBanner({ type: "ok", text: "Profil rasmi yangilandi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch (err: any) {
      setBanner({ type: "err", text: err?.message || "Rasm yuklashda xatolik." });
    } finally {
      setAvatarBusy(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handleSyncTelegramAvatar = async () => {
    setAvatarBusy(true);
    setBanner(null);
    try {
      const res = await fetch("/api/team/me/avatar/telegram", {
        method: "POST",
        headers: authHeaders,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Telegram rasmini yuklab bo‘lmadi." });
        return;
      }
      setBanner({ type: "ok", text: "Telegram profil rasmi olindi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Telegram rasmini olishda xatolik." });
    } finally {
      setAvatarBusy(false);
    }
  };

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingPub(true);
    try {
      const res = await fetch("/api/team/announcements", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          kind: annKind,
          title: annTitle.trim(),
          summary: annSummary.trim() || undefined,
          body: annBody.trim(),
          isPinned: annPinned,
          isPublished: true,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Yozuvni e’lon qilib bo‘lmadi." });
        return;
      }
      setAnnTitle("");
      setAnnSummary("");
      setAnnBody("");
      setAnnPinned(false);
      setBanner({ type: "ok", text: "Yozuv saytga muvaffaqiyatli chiqarildi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    } finally {
      setSavingPub(false);
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    try {
      const res = await fetch(`/api/team/announcements/${id}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (res.ok) {
        onPublicDataChanged();
        await loadDashboard();
      }
    } catch {
      // ignore
    }
  };

  const handlePublishJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingPub(true);
    try {
      const res = await fetch("/api/team/journals", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          title: jTitle.trim(),
          category: jCategory,
          body: jBody.trim(),
          visibility: "team",
          isPublic: jPublic,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Jurnal yozuvini saqlab bo‘lmadi." });
        return;
      }
      setJTitle("");
      setJBody("");
      setBanner({ type: "ok", text: "Jurnal qaydi saqlandi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    } finally {
      setSavingPub(false);
    }
  };

  const handleDeleteJournal = async (id: number) => {
    try {
      const res = await fetch(`/api/team/journals/${id}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (res.ok) {
        onPublicDataChanged();
        await loadDashboard();
      }
    } catch {
      // ignore
    }
  };

  const handleCreateTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingTariff(true);
    try {
      const features = tariffFeaturesText
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = await fetch("/api/team/tariffs", {
        method: "POST",
        headers: authHeaders,
        body: JSON.stringify({
          name: tariffName.trim(),
          priceLabel: tariffPrice.trim(),
          billingNote: tariffBilling.trim() || undefined,
          summary: tariffSummary.trim() || undefined,
          features,
          isFeatured: tariffFeatured,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Tarifni saqlab bo‘lmadi." });
        return;
      }
      setTariffName("");
      setTariffPrice("");
      setTariffSummary("");
      setTariffFeaturesText("");
      setTariffFeatured(false);
      setBanner({ type: "ok", text: "Yangi tarif qo‘shildi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    } finally {
      setSavingTariff(false);
    }
  };

  const handleDeleteTariff = async (id: number) => {
    try {
      const res = await fetch(`/api/team/tariffs/${id}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (res.ok) {
        onPublicDataChanged();
        await loadDashboard();
      }
    } catch {
      // ignore
    }
  };

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    setSavingCompany(true);
    try {
      const res = await fetch("/api/team/company", {
        method: "PATCH",
        headers: authHeaders,
        body: JSON.stringify({
          tagline: compTagline.trim(),
          description: compDescription.trim(),
          legalEntity: compLegalEntity.trim(),
          contactPhone: compPhone.trim(),
          contactEmail: compEmail.trim(),
          contactAddress: compAddress.trim(),
          workingHours: compHours.trim(),
          telegramUrl: compTelegram.trim(),
          instagramUrl: compInstagram.trim(),
          linkedinUrl: compLinkedin.trim(),
          youtubeUrl: compYoutube.trim(),
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBanner({ type: "err", text: json.error || "Kompaniya ma’lumotlarini saqlab bo‘lmadi." });
        return;
      }
      setBanner({ type: "ok", text: "Kompaniya aloqa va tarmoq ma’lumotlari saqlandi." });
      onPublicDataChanged();
      await loadDashboard();
    } catch {
      setBanner({ type: "err", text: "Server bilan aloqa uzildi." });
    } finally {
      setSavingCompany(false);
    }
  };

  const filteredInquiries = useMemo(() => {
    if (!data?.inquiries) return [];
    if (inboxFilter === "all") return data.inquiries;
    return data.inquiries.filter((i) => i.status === inboxFilter);
  }, [data?.inquiries, inboxFilter]);

  const canManageCompanyOrTariffs = Boolean(
    data?.actor && data.actor.role !== "viewer"
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#F8F6F2] text-[#141413] overflow-y-auto flex flex-col">
      {/* Top Bar Contract (3 zones) */}
      <header className="sticky top-0 z-20 bg-[#F8F6F2]/95 backdrop-blur-md border-b border-[#E5E0D8]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-6">
          <div className="font-display text-lg sm:text-xl font-semibold tracking-tight text-[#141413] whitespace-nowrap shrink-0">
            O‘z dashboardim
          </div>

          {authenticated && data ? (
            <nav className="hidden md:flex items-center gap-6 text-[13px] font-medium text-[#57534E]">
              {[
                {
                  id: "inbox" as const,
                  label: `Quticha${data.unreadCount > 0 ? ` (${data.unreadCount})` : ""}`,
                },
                { id: "boxes" as const, label: "Sahifa qutilari" },
                { id: "profile" as const, label: "Kontakt va profil" },
                { id: "publish" as const, label: "Yangilik va izohlar" },
                ...(canManageCompanyOrTariffs
                  ? [{ id: "company" as const, label: "Kompaniya va tariflar" }]
                  : []),
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                    activeTab === t.id
                      ? "text-[#141413] border-b border-[#141413]"
                      : "hover:text-[#141413]"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </nav>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium tracking-wide inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Yopish</span>
            </button>
          </div>
        </div>

        {/* Mobile Tab Strip */}
        {authenticated && data && (
          <div className="md:hidden border-t border-[#E5E0D8] px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
            {[
              {
                id: "inbox" as const,
                label: `Quticha${data.unreadCount > 0 ? ` (${data.unreadCount})` : ""}`,
              },
              { id: "boxes" as const, label: "Qutilar" },
              { id: "profile" as const, label: "Kontakt" },
              { id: "publish" as const, label: "Yangilik" },
              ...(canManageCompanyOrTariffs
                ? [{ id: "company" as const, label: "Tarif/Kompaniya" }]
                : []),
            ].map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTab(t.id)}
                className={`whitespace-nowrap shrink-0 pb-1 cursor-pointer ${
                  activeTab === t.id
                    ? "text-[#141413] border-b border-[#141413]"
                    : "text-[#57534E]"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-10 space-y-8">
        {banner && (
          <div
            className={`px-4 py-3 text-xs border flex items-center justify-between gap-4 ${
              banner.type === "ok"
                ? "bg-[#F4F7F4] border-[#C6D4C6] text-[#1E3A24]"
                : "bg-[#FBF3F2] border-[#E4C2BE] text-[#7A271A]"
            }`}
          >
            <span>{banner.text}</span>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="text-current opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {loading ? (
          <div className="py-28 flex items-center justify-center gap-3 text-sm text-[#57534E]">
            <Loader2 className="w-5 h-5 animate-spin text-[#141413]" />
            <span>Kabinet yuklanmoqda...</span>
          </div>
        ) : !authenticated || !data ? (
          /* ================= AUTH GATE ================= */
          <div className="max-w-lg mx-auto py-8 space-y-8">
            <div className="space-y-2">
              <div className="text-xs font-medium text-[#7C6238]">Shaxsiy boshqaruv</div>
              <h1 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413]">
                O‘z dashboardingizga kiring
              </h1>
              <p className="text-sm text-[#57534E] leading-relaxed">
                Bu yerda sayt orqali kelgan murojaatlar qutichasini ko‘rish, shaxsiy sahifangiz
                qutilarini boshqarish, aloqa tarmoqlari va yangiliklarni tahrirlash mumkin.
              </p>
            </div>

            {/* 1-tap Telegram auth */}
            <div className="bg-white border border-[#E5E0D8] p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h2 className="font-display text-lg font-medium text-[#141413]">
                    Telegram orqali tezkor kirish
                  </h2>
                  <p className="text-xs text-[#57534E] mt-1">
                    Telegram hisobingiz bog‘langan bo‘lsa, parolsiz 1 tugma bilan kiring.
                  </p>
                </div>
              </div>

              {!tgLinkUrl ? (
                <button
                  type="button"
                  onClick={startTelegramAuth}
                  disabled={tgPolling}
                  className="w-full py-3 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                >
                  {tgPolling ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Telegram orqali kirish</span>
                </button>
              ) : (
                <div className="space-y-3 p-4 bg-[#FAFAF8] border border-[#E5E0D8]">
                  <p className="text-xs text-[#44403C]">
                    Botga o‘tib <strong>Start</strong> tugmasini bosing — sahifa avtomatik ochiladi:
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <a
                      href={tgLinkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-[#141413] text-[#F8F6F2] text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <span>Telegram botni ochish</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </a>
                    <span className="text-xs text-[#78716C] inline-flex items-center gap-1.5">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Tasdiq kutilmoqda...
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Login & Password form */}
            <form
              onSubmit={handlePasswordLogin}
              className="bg-white border border-[#E5E0D8] p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-medium text-[#141413]">
                Login va parol bilan kirish
              </h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">
                    Login (yoki Telegram ID)
                  </label>
                  <input
                    type="text"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder="masalan: founder"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">
                    Parol (yoki Master Admin kodi)
                  </label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full py-3 border border-[#141413] text-[#141413] hover:bg-[#141413] hover:text-[#F8F6F2] text-xs font-medium transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {authSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Kirish</span>
              </button>
            </form>
          </div>
        ) : (
          /* ================= AUTHENTICATED WORKSPACE ================= */
          <div className="space-y-8">
            {/* Actor Identity Strip */}
            <div className="bg-white border border-[#E5E0D8] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs font-medium text-[#7C6238]">
                  @{data.actor.username} · {data.actor.department}
                </div>
                <h1 className="font-display text-2xl sm:text-3xl font-medium text-[#141413]">
                  {data.profile?.displayName || data.actor.displayName}
                </h1>
                <p className="text-xs text-[#57534E]">
                  {data.profile?.title || data.actor.title}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                {data.profile && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateMemberPage(data.profile!.username);
                      onClose();
                    }}
                    className="px-4 py-2 border border-[#D8D1C5] hover:border-[#141413] text-xs font-medium text-[#141413] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Sahifam: /group/{data.profile.username}</span>
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleLogout}
                  className="px-3.5 py-2 border border-[#E5E0D8] text-xs font-medium text-[#57534E] hover:text-[#7A271A] hover:border-[#E4C2BE] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Chiqish</span>
                </button>
              </div>
            </div>

            {!data.dbConnected && (
              <div className="p-4 bg-white border border-[#E5E0D8] text-xs text-[#57534E]">
                Oldindan ko‘rish muhitida ma’lumotlar bazasi ulanmagan. Ishchi serverda (sweetmarket.uz)
                barcha xabarlar, qutilar va o‘zgarishlar PostgreSQL bazada saqlanadi.
              </div>
            )}

            {/* If logged in as Master Admin without member record */}
            {!data.profile && data.actor.role === "owner" && data.dbConnected && (
              <form
                onSubmit={handleBootstrapFounderProfile}
                className="bg-white border border-[#E5E0D8] p-6 space-y-4"
              >
                <div className="space-y-1">
                  <div className="text-xs font-medium text-[#7C6238]">Birinchi qadam</div>
                  <h2 className="font-display text-xl font-medium text-[#141413]">
                    O‘zingiz uchun shaxsiy /group sahifa va qutilar profilini yarating
                  </h2>
                  <p className="text-xs text-[#57534E]">
                    Hozir tizim Master Admin sessiyasidasiz. Shaxsiy sahifa (/group/login) va maxsus
                    qutilarni boshqarish uchun qisqa login yarating:
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <input
                    type="text"
                    required
                    value={bootstrapUsername}
                    onChange={(e) => setBootstrapUsername(e.target.value)}
                    placeholder="Login (masalan: founder)"
                    className="px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={bootstrapDisplayName}
                    onChange={(e) => setBootstrapDisplayName(e.target.value)}
                    placeholder="To‘liq ismingiz"
                    className="px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={bootstrapping}
                  className="px-5 py-2.5 bg-[#141413] text-[#F8F6F2] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
                >
                  {bootstrapping && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Shaxsiy profilni yaratish</span>
                </button>
              </form>
            )}

            {/* ================= TAB 1: QUTICHA (WEB + TELEGRAM INBOX) ================= */}
            {activeTab === "inbox" && (
              <div className="space-y-6">
                {/* Telegram notification link card */}
                <div className="bg-white border border-[#E5E0D8] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="text-xs font-medium text-[#7C6238]">
                      Telegram + Web xabarnoma tizimi
                    </div>
                    <p className="text-xs text-[#44403C]">
                      {data.profile?.telegramLinked || data.actor.telegramId
                        ? `Yangi murojaat kelganda ham ushbu Qutichaga, ham Telegramingizga (${
                            data.profile?.telegramUsername
                              ? `@${data.profile.telegramUsername}`
                              : "ulangan ID"
                          }) darhol xabar boradi.`
                        : "Hozircha Telegramingiz ulanmagan — murojaatlar faqat Web qutichaga tushadi. Telegram botga ulasangiz darhol xabar keladi."}
                    </p>
                  </div>
                  {data.profile && !data.profile.telegramLinked && data.telegramConfigured && (
                    <div className="shrink-0">
                      {!selfTgLink ? (
                        <button
                          type="button"
                          onClick={handleGenerateSelfTelegramLink}
                          disabled={generatingTgLink}
                          className="px-4 py-2 bg-[#141413] text-[#F8F6F2] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          {generatingTgLink ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Send className="w-3.5 h-3.5" />
                          )}
                          <span>Telegramga ulash</span>
                        </button>
                      ) : (
                        <a
                          href={selfTgLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-4 py-2 bg-[#141413] text-[#F8F6F2] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <span>Botda Start bosing</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  )}
                </div>

                {/* Filters */}
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-1 p-1 bg-[#F3EFE8] border border-[#E5E0D8]">
                    {[
                      { id: "all" as const, label: `Barchasi (${data.inquiries.length})` },
                      {
                        id: "new" as const,
                        label: `Yangi (${data.inquiries.filter((i) => i.status === "new").length})`,
                      },
                      {
                        id: "read" as const,
                        label: `O‘qilgan (${data.inquiries.filter((i) => i.status === "read").length})`,
                      },
                      {
                        id: "replied" as const,
                        label: `Javob berildi (${
                          data.inquiries.filter((i) => i.status === "replied").length
                        })`,
                      },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setInboxFilter(f.id)}
                        className={`px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                          inboxFilter === f.id
                            ? "bg-white text-[#141413]"
                            : "text-[#57534E] hover:text-[#141413]"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                {filteredInquiries.length === 0 ? (
                  <div className="bg-white border border-[#E5E0D8] p-12 text-center text-sm text-[#78716C]">
                    Bu bo‘limda hozircha murojaatlar yo‘q.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5E0D8] border border-[#E5E0D8] bg-white">
                    {filteredInquiries.map((inq) => {
                      const href = formatContactHref(inq.contact);
                      return (
                        <article key={inq.id} className="p-6 space-y-4">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                            <div className="space-y-1">
                              <div className="flex flex-wrap items-center gap-2 text-xs">
                                <span
                                  className={`font-medium ${
                                    inq.status === "new"
                                      ? "text-[#7C6238]"
                                      : inq.status === "replied"
                                      ? "text-[#1E3A24]"
                                      : "text-[#78716C]"
                                  }`}
                                >
                                  {inq.status === "new"
                                    ? "Yangi murojaat"
                                    : inq.status === "replied"
                                    ? "Javob berilgan"
                                    : "O‘qilgan"}
                                </span>
                                <span className="text-[#C7BFB3]">·</span>
                                <span className="font-mono-num text-[#78716C]">
                                  {inq.targetMemberUsername
                                    ? `@${inq.targetMemberUsername}`
                                    : "Umumiy (/group)"}
                                </span>
                                <span className="text-[#C7BFB3]">·</span>
                                <span className="font-mono-num text-[#78716C]">
                                  {new Date(inq.createdAt).toLocaleString("uz-UZ")}
                                </span>
                              </div>
                              <h3 className="font-display text-xl font-medium text-[#141413]">
                                {inq.fullName}
                              </h3>
                              {inq.subject && (
                                <div className="text-xs font-medium text-[#57534E]">
                                  Mavzu: {inq.subject}
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {href ? (
                                <a
                                  href={href}
                                  target={href.startsWith("http") ? "_blank" : undefined}
                                  rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
                                  className="px-3 py-1.5 border border-[#D8D1C5] hover:border-[#141413] text-xs font-medium text-[#141413] inline-flex items-center gap-1.5"
                                >
                                  {href.startsWith("tel:") ? (
                                    <Phone className="w-3 h-3" />
                                  ) : href.startsWith("mailto:") ? (
                                    <Mail className="w-3 h-3" />
                                  ) : (
                                    <Send className="w-3 h-3" />
                                  )}
                                  <span>{inq.contact}</span>
                                </a>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(inq.contact).catch(() => {});
                                    setCopiedId(inq.id);
                                    setTimeout(() => setCopiedId(null), 1800);
                                  }}
                                  className="px-3 py-1.5 border border-[#D8D1C5] text-xs font-mono-num text-[#141413] inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  {copiedId === inq.id ? (
                                    <Check className="w-3 h-3 text-[#1E3A24]" />
                                  ) : (
                                    <Copy className="w-3 h-3" />
                                  )}
                                  <span>{inq.contact}</span>
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="text-sm text-[#292524] leading-[1.7] whitespace-pre-wrap bg-[#FAFAF8] p-4 border border-[#F0ECE4]">
                            {inq.message}
                          </p>

                          <div className="flex flex-wrap items-center gap-2.5">
                            {inq.status !== "read" && (
                              <button
                                type="button"
                                onClick={() => handleUpdateInquiryStatus(inq.id, "read")}
                                className="px-3 py-1.5 border border-[#D8D1C5] hover:border-[#141413] text-xs font-medium text-[#44403C] cursor-pointer"
                              >
                                O‘qildi
                              </button>
                            )}
                            {inq.status !== "replied" && (
                              <button
                                type="button"
                                onClick={() => handleUpdateInquiryStatus(inq.id, "replied")}
                                className="px-3 py-1.5 bg-[#141413] text-[#F8F6F2] text-xs font-medium cursor-pointer"
                              >
                                Javob berildi
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteInquiry(inq.id)}
                              className="ml-auto px-3 py-1.5 text-xs text-[#78716C] hover:text-[#7A271A] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>O‘chirish</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ================= TAB 2: SAHIFA QUTILARI (CUSTOM BOXES) ================= */}
            {activeTab === "boxes" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <form
                  onSubmit={handleSaveBox}
                  className="lg:col-span-5 bg-white border border-[#E5E0D8] p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-xl font-medium text-[#141413]">
                      {editingBoxId ? "Qutini tahrirlash" : "Yangi sahifa qutisi"}
                    </h2>
                    {editingBoxId && (
                      <button
                        type="button"
                        onClick={resetBoxForm}
                        className="text-xs text-[#57534E] hover:text-[#141413] cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#57534E] leading-relaxed">
                    Bu qutilar sizning <span className="font-mono-num">/group/{data.actor.username}</span>{" "}
                    sahifangizda xizmatlar, loyihalar, hamkorlik shartlari yoki muhim bloklar sifatida
                    chiqadi.
                  </p>

                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">Sarlavha</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={boxTitle}
                      onChange={(e) => setBoxTitle(e.target.value)}
                      placeholder="Masalan: Strategik hamkorlik va investitsiya"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">Toifa</label>
                      <input
                        type="text"
                        maxLength={40}
                        value={boxCategory}
                        onChange={(e) => setBoxCategory(e.target.value)}
                        placeholder="Yo‘nalish"
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">Tartib</label>
                      <input
                        type="number"
                        value={boxSortOrder}
                        onChange={(e) => setBoxSortOrder(Number(e.target.value))}
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">Matn</label>
                    <textarea
                      rows={4}
                      required
                      maxLength={1500}
                      value={boxBody}
                      onChange={(e) => setBoxBody(e.target.value)}
                      placeholder="Qisqa va aniq tavsif..."
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none resize-none"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">
                        Tugma nomi (ixtiyoriy)
                      </label>
                      <input
                        type="text"
                        maxLength={60}
                        value={boxLinkLabel}
                        onChange={(e) => setBoxLinkLabel(e.target.value)}
                        placeholder="Batafsil ko‘rish"
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">
                        Havola (URL)
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        value={boxLinkUrl}
                        onChange={(e) => setBoxLinkUrl(e.target.value)}
                        placeholder="https://wentric.uz"
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs text-[#44403C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={boxVisible}
                      onChange={(e) => setBoxVisible(e.target.checked)}
                      className="accent-[#141413]"
                    />
                    <span>Ommaviy sahifada ko‘rinsin</span>
                  </label>

                  <button
                    type="submit"
                    disabled={savingBox || !data.profile}
                    className="w-full py-3 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {savingBox ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" />
                    )}
                    <span>{editingBoxId ? "O‘zgarishlarni saqlash" : "Quti qo‘shish"}</span>
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-medium text-[#141413]">
                      Mavjud qutilar ({data.boxes.length})
                    </h2>
                  </div>

                  {data.boxes.length === 0 ? (
                    <div className="bg-white border border-[#E5E0D8] p-10 text-center text-sm text-[#78716C]">
                      Hali shaxsiy qutilar qo‘shilmagan. Chap tomondan birinchi qutingizni yarating.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {data.boxes.map((b) => (
                        <article
                          key={b.id}
                          className={`bg-white border p-5 flex flex-col justify-between gap-4 ${
                            b.isVisible ? "border-[#E5E0D8]" : "border-dashed border-[#D8D1C5] opacity-75"
                          }`}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-[#7C6238]">{b.category}</span>
                              <span className="text-[#78716C] font-mono-num">
                                #{b.sortOrder} · {b.isVisible ? "Ochiq" : "Yashirin"}
                              </span>
                            </div>
                            <h3 className="font-display text-lg font-medium text-[#141413]">
                              {b.title}
                            </h3>
                            <p className="text-xs text-[#44403C] leading-relaxed whitespace-pre-wrap">
                              {b.body}
                            </p>
                            {b.linkUrl && (
                              <a
                                href={b.linkUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-medium text-[#141413] underline underline-offset-4 pt-1"
                              >
                                <span>{b.linkLabel || b.linkUrl}</span>
                                <ArrowUpRight className="w-3 h-3" />
                              </a>
                            )}
                          </div>

                          <div className="flex items-center gap-3 pt-3 border-t border-[#F0ECE4] text-xs">
                            <button
                              type="button"
                              onClick={() => handleEditBox(b)}
                              className="text-[#44403C] hover:text-[#141413] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              <span>Tahrirlash</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleBoxVisibility(b)}
                              className="text-[#44403C] hover:text-[#141413] inline-flex items-center gap-1 cursor-pointer"
                            >
                              {b.isVisible ? (
                                <>
                                  <EyeOff className="w-3 h-3" />
                                  <span>Yashirish</span>
                                </>
                              ) : (
                                <>
                                  <Eye className="w-3 h-3" />
                                  <span>Ko‘rsatish</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteBox(b.id)}
                              className="ml-auto text-[#78716C] hover:text-[#7A271A] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>O‘chirish</span>
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* ================= TAB 3: KONTAKT VA PROFIL ================= */}
            {activeTab === "profile" && (
              <form
                onSubmit={handleSaveProfile}
                className="bg-white border border-[#E5E0D8] p-6 sm:p-8 space-y-8"
              >
                {/* Avatar row */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5 pb-6 border-b border-[#E5E0D8]">
                  <div className="flex items-center gap-4">
                    <div className="w-16 h-16 rounded-full overflow-hidden border border-[#E5E0D8] bg-[#141413] text-[#F8F6F2] font-display text-lg flex items-center justify-center shrink-0">
                      {data.profile?.avatarUrl ? (
                        <img
                          src={data.profile.avatarUrl}
                          alt={profDisplayName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <span>{(profDisplayName || "W")[0]?.toUpperCase()}</span>
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-medium text-[#141413]">Profil surati</div>
                      <div className="text-xs text-[#78716C]">
                        Avtomatik kvadrat formatga moslanadi (PNG/JPG/WEBP)
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      ref={avatarInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleAvatarFileChange}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => avatarInputRef.current?.click()}
                      disabled={avatarBusy || !data.profile}
                      className="px-4 py-2 border border-[#141413] text-xs font-medium text-[#141413] hover:bg-[#141413] hover:text-[#F8F6F2] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {avatarBusy ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>Qurilmadan yuklash</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleSyncTelegramAvatar}
                      disabled={avatarBusy || !data.profile?.telegramLinked}
                      className="px-4 py-2 border border-[#D8D1C5] text-xs font-medium text-[#44403C] hover:border-[#141413] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Telegramdan olish</span>
                    </button>
                  </div>
                </div>

                {/* Personal info */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">
                      Ism va familiya
                    </label>
                    <input
                      type="text"
                      required
                      value={profDisplayName}
                      onChange={(e) => setProfDisplayName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">Lavozim</label>
                    <input
                      type="text"
                      value={profTitle}
                      onChange={(e) => setProfTitle(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">Bo‘lim</label>
                    <input
                      type="text"
                      value={profDepartment}
                      onChange={(e) => setProfDepartment(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">
                      Joriy yo‘nalish / status
                    </label>
                    <input
                      type="text"
                      value={profStatusNote}
                      onChange={(e) => setProfStatusNote(e.target.value)}
                      placeholder="Yangi hamkorliklar ochiq"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#44403C] mb-1">
                      Yangiliklar bo‘limi sarlavhasi
                    </label>
                    <input
                      type="text"
                      value={profJournalTitle}
                      onChange={(e) => setProfJournalTitle(e.target.value)}
                      placeholder="Yangiliklar va izohlar"
                      className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">
                    Asosiy iqtibos (sitata)
                  </label>
                  <input
                    type="text"
                    value={profQuote}
                    onChange={(e) => setProfQuote(e.target.value)}
                    placeholder="Sifatli xizmat — uzoq muddatli ishonch poydevori."
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#44403C] mb-1">
                    Qisqa tarjimai hol / bio
                  </label>
                  <textarea
                    rows={3}
                    value={profBio}
                    onChange={(e) => setProfBio(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none resize-none"
                  />
                </div>

                {/* Direct contacts & social */}
                <div className="space-y-4 pt-4 border-t border-[#E5E0D8]">
                  <h3 className="font-display text-lg font-medium text-[#141413]">
                    Kontaktlar va ijtimoiy tarmoqlar
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">Telefon</label>
                      <input
                        type="text"
                        value={profPhone}
                        onChange={(e) => setProfPhone(e.target.value)}
                        placeholder="+998 90 123 45 67"
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">Email</label>
                      <input
                        type="email"
                        value={profEmail}
                        onChange={(e) => setProfEmail(e.target.value)}
                        placeholder="name@wentric.uz"
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">Instagram</label>
                      <input
                        type="text"
                        value={profInstagram}
                        onChange={(e) => setProfInstagram(e.target.value)}
                        placeholder="@username yoki havola"
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">LinkedIn</label>
                      <input
                        type="text"
                        value={profLinkedin}
                        onChange={(e) => setProfLinkedin(e.target.value)}
                        placeholder="username yoki havola"
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">YouTube</label>
                      <input
                        type="text"
                        value={profYoutube}
                        onChange={(e) => setProfYoutube(e.target.value)}
                        placeholder="@kanal"
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">Veb-sayt</label>
                      <input
                        type="text"
                        value={profWebsite}
                        onChange={(e) => setProfWebsite(e.target.value)}
                        placeholder="https://wentric.uz"
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-[#E5E0D8]">
                  <label className="flex items-center gap-2.5 text-xs text-[#44403C] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profIsPublic}
                      onChange={(e) => setProfIsPublic(e.target.checked)}
                      className="accent-[#141413]"
                    />
                    <span>Profilim /group sahifasida hamma uchun ochiq ko‘rinsin</span>
                  </label>

                  <button
                    type="submit"
                    disabled={savingProfile || !data.profile}
                    className="px-6 py-3 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium inline-flex items-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {savingProfile && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Saqlash</span>
                  </button>
                </div>
              </form>
            )}

            {/* ================= TAB 4: YANGILIK VA IZOHLAR ================= */}
            {activeTab === "publish" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                <div className="lg:col-span-5 bg-white border border-[#E5E0D8] p-6 space-y-5">
                  <div className="flex items-center gap-1 p-1 bg-[#F3EFE8] border border-[#E5E0D8]">
                    <button
                      type="button"
                      onClick={() => setPubMode("announcement")}
                      className={`flex-1 py-1.5 text-xs font-medium cursor-pointer ${
                        pubMode === "announcement" ? "bg-white text-[#141413]" : "text-[#57534E]"
                      }`}
                    >
                      Yangilik / E’lon
                    </button>
                    <button
                      type="button"
                      onClick={() => setPubMode("journal")}
                      className={`flex-1 py-1.5 text-xs font-medium cursor-pointer ${
                        pubMode === "journal" ? "bg-white text-[#141413]" : "text-[#57534E]"
                      }`}
                    >
                      Shaxsiy izoh
                    </button>
                  </div>

                  {pubMode === "announcement" ? (
                    <form onSubmit={handlePublishAnnouncement} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">Turi</label>
                        <select
                          value={annKind}
                          onChange={(e) =>
                            setAnnKind(e.target.value as "news" | "announcement" | "note")
                          }
                          className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        >
                          <option value="news">Yangilik</option>
                          <option value="announcement">E’lon</option>
                          <option value="note">Izoh</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">Sarlavha</label>
                        <input
                          type="text"
                          required
                          value={annTitle}
                          onChange={(e) => setAnnTitle(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">
                          Qisqa izoh (ixtiyoriy)
                        </label>
                        <input
                          type="text"
                          value={annSummary}
                          onChange={(e) => setAnnSummary(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">Matn</label>
                        <textarea
                          rows={4}
                          required
                          value={annBody}
                          onChange={(e) => setAnnBody(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] resize-none"
                        />
                      </div>
                      {data.actor.role === "owner" && (
                        <label className="flex items-center gap-2 text-xs text-[#44403C] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={annPinned}
                            onChange={(e) => setAnnPinned(e.target.checked)}
                            className="accent-[#141413]"
                          />
                          <span>Yuqoriga qadab qo‘yish (Muhim)</span>
                        </label>
                      )}
                      <button
                        type="submit"
                        disabled={savingPub}
                        className="w-full py-3 bg-[#141413] text-[#F8F6F2] text-xs font-medium cursor-pointer"
                      >
                        {savingPub ? "Saqlanmoqda..." : "Saytga chiqarish"}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handlePublishJournal} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">Toifa</label>
                        <select
                          value={jCategory}
                          onChange={(e) => setJCategory(e.target.value)}
                          className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        >
                          <option value="update">Yangilanish</option>
                          <option value="win">Natija</option>
                          <option value="idea">Fikr</option>
                          <option value="decision">Qaror</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">Sarlavha</label>
                        <input
                          type="text"
                          required
                          value={jTitle}
                          onChange={(e) => setJTitle(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">Matn</label>
                        <textarea
                          rows={4}
                          required
                          value={jBody}
                          onChange={(e) => setJBody(e.target.value)}
                          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] resize-none"
                        />
                      </div>
                      <label className="flex items-center gap-2 text-xs text-[#44403C] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={jPublic}
                          onChange={(e) => setJPublic(e.target.checked)}
                          className="accent-[#141413]"
                        />
                        <span>Ommaviy /group sahifasida ko‘rinsin</span>
                      </label>
                      <button
                        type="submit"
                        disabled={savingPub}
                        className="w-full py-3 bg-[#141413] text-[#F8F6F2] text-xs font-medium cursor-pointer"
                      >
                        {savingPub ? "Saqlanmoqda..." : "Izohni saqlash"}
                      </button>
                    </form>
                  )}
                </div>

                <div className="lg:col-span-7 space-y-6">
                  <div className="bg-white border border-[#E5E0D8] p-6 space-y-4">
                    <h3 className="font-display text-lg font-medium text-[#141413]">
                      Yangilik va e’lonlar ({data.announcements.length})
                    </h3>
                    {data.announcements.length === 0 ? (
                      <p className="text-xs text-[#78716C]">Hali e’lonlar kiritilmagan.</p>
                    ) : (
                      <div className="divide-y divide-[#E5E0D8]">
                        {data.announcements.map((a) => (
                          <div key={a.id} className="py-3.5 flex items-start justify-between gap-4">
                            <div className="space-y-1">
                              <div className="text-xs text-[#7C6238]">
                                {a.kind} · <span className="font-mono-num">{a.publishedDate}</span>
                              </div>
                              <div className="text-sm font-medium text-[#141413]">{a.title}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteAnnouncement(a.id)}
                              className="text-xs text-[#78716C] hover:text-[#7A271A] cursor-pointer shrink-0"
                            >
                              O‘chirish
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="bg-white border border-[#E5E0D8] p-6 space-y-4">
                    <h3 className="font-display text-lg font-medium text-[#141413]">
                      Shaxsiy izohlar ({data.journalEntries.length})
                    </h3>
                    {data.journalEntries.length === 0 ? (
                      <p className="text-xs text-[#78716C]">Hali jurnal yozuvlari yo‘q.</p>
                    ) : (
                      <div className="divide-y divide-[#E5E0D8]">
                        {data.journalEntries.map((j) => (
                          <div key={j.id} className="py-3.5 flex items-start justify-between gap-4">
                            <div className="space-y-1">
                              <div className="text-xs text-[#78716C]">
                                <span className="font-mono-num">{j.entryDate}</span> ·{" "}
                                {j.isPublic ? "Ommaviy" : "Ichki"}
                              </div>
                              <div className="text-sm font-medium text-[#141413]">{j.title}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteJournal(j.id)}
                              className="text-xs text-[#78716C] hover:text-[#7A271A] cursor-pointer shrink-0"
                            >
                              O‘chirish
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ================= TAB 5: KOMPANIYA VA TARIFLAR ================= */}
            {activeTab === "company" && canManageCompanyOrTariffs && (
              <div className="space-y-8">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Tariffs form */}
                  <form
                    onSubmit={handleCreateTariff}
                    className="lg:col-span-5 bg-white border border-[#E5E0D8] p-6 space-y-4"
                  >
                    <h2 className="font-display text-xl font-medium text-[#141413]">
                      Yangi tarif qo‘shish
                    </h2>
                    <input
                      type="text"
                      required
                      value={tariffName}
                      onChange={(e) => setTariffName(e.target.value)}
                      placeholder="Tarif nomi (masalan: Business)"
                      className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <input
                        type="text"
                        required
                        value={tariffPrice}
                        onChange={(e) => setTariffPrice(e.target.value)}
                        placeholder="490 000 so‘m"
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={tariffBilling}
                        onChange={(e) => setTariffBilling(e.target.value)}
                        placeholder="oyiga"
                        className="w-full px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                    </div>
                    <input
                      type="text"
                      value={tariffSummary}
                      onChange={(e) => setTariffSummary(e.target.value)}
                      placeholder="Qisqa izoh"
                      className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                    />
                    <textarea
                      rows={4}
                      value={tariffFeaturesText}
                      onChange={(e) => setTariffFeaturesText(e.target.value)}
                      placeholder={"Afzalliklar (har bir qator — bitta band)"}
                      className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] resize-none"
                    />
                    <label className="flex items-center gap-2 text-xs text-[#44403C] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={tariffFeatured}
                        onChange={(e) => setTariffFeatured(e.target.checked)}
                        className="accent-[#141413]"
                      />
                      <span>Tavsiya etilgan (to‘q karta)</span>
                    </label>
                    <button
                      type="submit"
                      disabled={savingTariff}
                      className="w-full py-2.5 bg-[#141413] text-[#F8F6F2] text-xs font-medium cursor-pointer"
                    >
                      {savingTariff ? "Saqlanmoqda..." : "Tarif qo‘shish"}
                    </button>
                  </form>

                  {/* Tariffs list */}
                  <div className="lg:col-span-7 bg-white border border-[#E5E0D8] p-6 space-y-4">
                    <h3 className="font-display text-xl font-medium text-[#141413]">
                      Faol tariflar ({data.tariffs.length})
                    </h3>
                    {data.tariffs.length === 0 ? (
                      <p className="text-xs text-[#78716C]">Hali tariflar qo‘shilmagan.</p>
                    ) : (
                      <div className="divide-y divide-[#E5E0D8]">
                        {data.tariffs.map((t) => (
                          <div key={t.id} className="py-4 flex items-center justify-between gap-4">
                            <div>
                              <div className="text-sm font-medium text-[#141413]">
                                {t.name}{" "}
                                <span className="font-mono-num text-[#7C6238] ml-2">
                                  {t.priceLabel}
                                </span>
                              </div>
                              {t.summary && <div className="text-xs text-[#57534E]">{t.summary}</div>}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteTariff(t.id)}
                              className="text-xs text-[#78716C] hover:text-[#7A271A] cursor-pointer"
                            >
                              O‘chirish
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Owner company settings */}
                {data.actor.role === "owner" && (
                  <form
                    onSubmit={handleSaveCompany}
                    className="bg-white border border-[#E5E0D8] p-6 sm:p-8 space-y-6"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#E5E0D8] pb-4">
                      <div>
                        <h2 className="font-display text-xl font-medium text-[#141413]">
                          {data.company.companyName} — rasmiy aloqa va kompaniya ma’lumotlari
                        </h2>
                        <p className="text-xs text-[#57534E]">
                          To‘liq strategik rejalar va xodimlar boshqaruvi uchun to‘liq HQ paneliga ham
                          o‘tish mumkin.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenFullTeamPanel();
                        }}
                        className="px-4 py-2 border border-[#141413] text-xs font-medium text-[#141413] hover:bg-[#141413] hover:text-[#F8F6F2] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <span>To‘liq HQ panel (/team)</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">
                          Qisqa shior (Tagline)
                        </label>
                        <input
                          type="text"
                          value={compTagline}
                          onChange={(e) => setCompTagline(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[#44403C] mb-1">
                          Yuridik nom (MChJ)
                        </label>
                        <input
                          type="text"
                          value={compLegalEntity}
                          onChange={(e) => setCompLegalEntity(e.target.value)}
                          className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#44403C] mb-1">
                        Kompaniya tavsifi
                      </label>
                      <textarea
                        rows={3}
                        value={compDescription}
                        onChange={(e) => setCompDescription(e.target.value)}
                        className="w-full px-3.5 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5] resize-none"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                      <input
                        type="text"
                        value={compPhone}
                        onChange={(e) => setCompPhone(e.target.value)}
                        placeholder="Telefon"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="email"
                        value={compEmail}
                        onChange={(e) => setCompEmail(e.target.value)}
                        placeholder="Email"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={compAddress}
                        onChange={(e) => setCompAddress(e.target.value)}
                        placeholder="Manzil"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={compHours}
                        onChange={(e) => setCompHours(e.target.value)}
                        placeholder="Ish vaqti"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={compTelegram}
                        onChange={(e) => setCompTelegram(e.target.value)}
                        placeholder="Telegram kanal / username"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={compInstagram}
                        onChange={(e) => setCompInstagram(e.target.value)}
                        placeholder="Instagram"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={compLinkedin}
                        onChange={(e) => setCompLinkedin(e.target.value)}
                        placeholder="LinkedIn"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                      <input
                        type="text"
                        value={compYoutube}
                        onChange={(e) => setCompYoutube(e.target.value)}
                        placeholder="YouTube"
                        className="px-3 py-2 text-sm bg-[#FAFAF8] border border-[#D8D1C5]"
                      />
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingCompany}
                        className="px-6 py-2.5 bg-[#141413] text-[#F8F6F2] text-xs font-medium cursor-pointer"
                      >
                        {savingCompany ? "Saqlanmoqda..." : "Kompaniyani saqlash"}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
