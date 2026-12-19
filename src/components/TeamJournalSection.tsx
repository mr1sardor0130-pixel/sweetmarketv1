import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Edit3,
  Globe,
  Loader2,
  Lock,
  Plus,
  Search,
  Send,
  Trash2,
  Upload,
  User,
  X,
} from "lucide-react";

type JournalCategory = "update" | "decision" | "blocker" | "idea" | "win";
type JournalVisibility = "team" | "private";

export interface TeamJournalMemberProfile {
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
  isPublicProfile?: boolean;
  telegramLinked?: boolean;
  telegramUsername?: string | null;
  entryCount?: number;
}

export interface TeamJournalEntry {
  id: number;
  memberId: number | null;
  authorUsername: string;
  authorName: string;
  authorDepartment: string;
  authorRole: string;
  title: string;
  body: string;
  entryDate: string;
  category: JournalCategory;
  visibility: JournalVisibility;
  isPublic?: boolean;
  createdAt: string;
  updatedAt: string;
}

interface TeamJournalSectionProps {
  actor: {
    memberId: number | null;
    username: string;
    displayName: string;
    role: "owner" | "strategist" | "manager" | "viewer";
  } | null;
  dbConnected: boolean;
  initialMemberId?: number | null;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  showToast: (text: string, type?: "success" | "error") => void;
  onOpenPublicGroup?: (username?: string | null) => void;
}

const CATEGORY_META: Record<JournalCategory, { label: string; badge: string }> = {
  update: { label: "Yangilanish", badge: "bg-slate-100 text-slate-700 border-slate-200" },
  decision: { label: "Qaror", badge: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  blocker: { label: "To‘siq", badge: "bg-rose-50 text-rose-700 border-rose-200" },
  idea: { label: "G‘oya", badge: "bg-amber-50 text-amber-800 border-amber-200" },
  win: { label: "Yutuq", badge: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Rahbar (Owner)",
  strategist: "Strateg",
  manager: "Menejer",
  viewer: "Kuzatuvchi",
};

function getInitials(name: string): string {
  return (name || "J")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function resizeAvatarToSquare(
  file: File
): Promise<{ dataBase64: string; contentType: string; originalName: string }> {
  return new Promise((resolve, reject) => {
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];
    if (!allowed.includes(file.type.toLowerCase())) {
      reject(new Error("Faqat PNG, JPG, WEBP yoki GIF format ruxsat etiladi (SVG emas)."));
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      reject(new Error("Fayl hajmi 10 MB dan oshmasligi kerak."));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Rasmni o‘qib bo‘lmadi."));
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawDataUrl) {
        reject(new Error("Rasm bo‘sh."));
        return;
      }
      const img = new Image();
      img.onerror = () => reject(new Error("Rasm fayli shikastlangan."));
      img.onload = () => {
        const size = 400;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({
            dataBase64: rawDataUrl,
            contentType: file.type.toLowerCase(),
            originalName: file.name || "avatar.png",
          });
          return;
        }
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2;
        const sy = (img.height - side) / 2;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const outUrl = canvas.toDataURL("image/jpeg", 0.88);
        resolve({
          dataBase64: outUrl,
          contentType: "image/jpeg",
          originalName: file.name.replace(/\.[^.]+$/, "") + ".jpg",
        });
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

function MemberAvatar({
  src,
  name,
  size = "md",
}: {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  const cls =
    size === "lg"
      ? "w-14 h-14 text-base bg-slate-900 text-white"
      : size === "sm"
      ? "w-9 h-9 text-xs bg-slate-100 text-slate-800"
      : "w-12 h-12 text-sm bg-slate-900 text-white";
  return (
    <div
      className={`${cls} rounded-full overflow-hidden border border-slate-200 flex items-center justify-center font-semibold shrink-0`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}

export default function TeamJournalSection({
  actor,
  dbConnected,
  initialMemberId = null,
  apiFetch,
  showToast,
  onOpenPublicGroup,
}: TeamJournalSectionProps) {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<TeamJournalEntry[]>([]);
  const [profiles, setProfiles] = useState<TeamJournalMemberProfile[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(initialMemberId);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQ, setSearchQ] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [copiedUser, setCopiedUser] = useState<string | null>(null);
  const avatarFileInputRef = useRef<HTMLInputElement | null>(null);

  const [entryModal, setEntryModal] = useState<{
    open: boolean;
    editing: TeamJournalEntry | null;
    title: string;
    body: string;
    entryDate: string;
    category: JournalCategory;
    visibility: JournalVisibility;
    isPublic: boolean;
    saving: boolean;
    error: string | null;
  }>({
    open: false,
    editing: null,
    title: "",
    body: "",
    entryDate: new Date().toISOString().slice(0, 10),
    category: "update",
    visibility: "team",
    isPublic: false,
    saving: false,
    error: null,
  });

  const [profileModal, setProfileModal] = useState<{
    open: boolean;
    displayName: string;
    title: string;
    department: string;
    avatarUrl: string | null;
    bio: string;
    journalTitle: string;
    statusNote: string;
    founderQuote: string;
    websiteUrl: string;
    instagramUrl: string;
    linkedinUrl: string;
    youtubeUrl: string;
    contactEmail: string;
    contactPhone: string;
    isPublicProfile: boolean;
    uploadingAvatar: boolean;
    syncingTgAvatar: boolean;
    saving: boolean;
    error: string | null;
  }>({
    open: false,
    displayName: "",
    title: "",
    department: "",
    avatarUrl: null,
    bio: "",
    journalTitle: "",
    statusNote: "",
    founderQuote: "",
    websiteUrl: "",
    instagramUrl: "",
    linkedinUrl: "",
    youtubeUrl: "",
    contactEmail: "",
    contactPhone: "",
    isPublicProfile: true,
    uploadingAvatar: false,
    syncingTgAvatar: false,
    saving: false,
    error: null,
  });

  const [deletingId, setDeletingId] = useState<number | null>(null);

  useEffect(() => {
    if (initialMemberId !== undefined) {
      setSelectedMemberId(initialMemberId);
    }
  }, [initialMemberId]);

  const loadJournals = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        entries: TeamJournalEntry[];
        memberProfiles: TeamJournalMemberProfile[];
      }>("/api/team/journals");
      setEntries(Array.isArray(res.entries) ? res.entries : []);
      setProfiles(Array.isArray(res.memberProfiles) ? res.memberProfiles : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Jurnallarni yuklab bo‘lmadi.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadJournals();
  }, [loadJournals]);

  const myProfile = useMemo(() => {
    if (!actor?.memberId) return null;
    return profiles.find((p) => p.id === actor.memberId) || null;
  }, [actor, profiles]);

  const selectedProfile = useMemo(() => {
    if (!selectedMemberId) return null;
    return profiles.find((p) => p.id === selectedMemberId) || null;
  }, [profiles, selectedMemberId]);

  const avatarByMember = useMemo(() => {
    const map = new Map<number, string | null>();
    for (const p of profiles) {
      map.set(p.id, p.avatarUrl || null);
    }
    return map;
  }, [profiles]);

  const filteredEntries = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return entries.filter((entry) => {
      if (selectedMemberId && entry.memberId !== selectedMemberId) return false;
      if (categoryFilter !== "all" && entry.category !== categoryFilter) return false;
      if (q) {
        const hay = `${entry.title} ${entry.body} ${entry.authorName} ${entry.authorDepartment}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, selectedMemberId, categoryFilter, searchQ]);

  const copyPublicLink = (username: string) => {
    const path = `/group/${username}`;
    const full = `${window.location.origin}${path}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(full).catch(() => {});
    }
    setCopiedUser(username);
    showToast(`Havola nusxalandi: ${path}`);
    setTimeout(() => setCopiedUser(null), 2000);
  };

  const openNewEntry = () => {
    setEntryModal({
      open: true,
      editing: null,
      title: "",
      body: "",
      entryDate: new Date().toISOString().slice(0, 10),
      category: "update",
      visibility: "team",
      isPublic: false,
      saving: false,
      error: null,
    });
  };

  const openEditEntry = (entry: TeamJournalEntry) => {
    setEntryModal({
      open: true,
      editing: entry,
      title: entry.title,
      body: entry.body,
      entryDate: entry.entryDate || new Date().toISOString().slice(0, 10),
      category: entry.category || "update",
      visibility: entry.visibility || "team",
      isPublic: Boolean(entry.isPublic),
      saving: false,
      error: null,
    });
  };

  const saveEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!entryModal.title.trim() || !entryModal.body.trim()) {
      setEntryModal((p) => ({ ...p, error: "Sarlavha va matnni kiriting." }));
      return;
    }
    setEntryModal((p) => ({ ...p, saving: true, error: null }));
    try {
      const payload = {
        title: entryModal.title.trim(),
        body: entryModal.body.trim(),
        entryDate: entryModal.entryDate,
        category: entryModal.category,
        visibility: entryModal.visibility,
        isPublic: entryModal.visibility === "team" ? entryModal.isPublic : false,
      };
      if (entryModal.editing) {
        await apiFetch(`/api/team/journals/${entryModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Jurnal yozuvi yangilandi.");
      } else {
        await apiFetch("/api/team/journals", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Yangi jurnal yozuvi saqlandi!");
      }
      setEntryModal((p) => ({ ...p, open: false, saving: false, error: null }));
      await loadJournals();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Saqlab bo‘lmadi.";
      setEntryModal((p) => ({ ...p, saving: false, error: msg }));
      showToast(msg, "error");
    }
  };

  const deleteEntry = async (id: number) => {
    setDeletingId(id);
    try {
      await apiFetch(`/api/team/journals/${id}`, { method: "DELETE" });
      showToast("Jurnal yozuvi o‘chirildi.");
      setEntries((prev) => prev.filter((item) => item.id !== id));
    } catch (err) {
      showToast(err instanceof Error ? err.message : "O‘chirib bo‘lmadi.", "error");
    } finally {
      setDeletingId(null);
    }
  };

  const openEditMyProfile = () => {
    setProfileModal({
      open: true,
      displayName: myProfile?.displayName || actor?.displayName || "",
      title: myProfile?.title || "",
      department: myProfile?.department || "",
      avatarUrl: myProfile?.avatarUrl || null,
      bio: myProfile?.bio || "",
      journalTitle: myProfile?.journalTitle || "",
      statusNote: myProfile?.statusNote || "",
      founderQuote: myProfile?.founderQuote || "",
      websiteUrl: myProfile?.websiteUrl || "",
      instagramUrl: myProfile?.instagramUrl || "",
      linkedinUrl: myProfile?.linkedinUrl || "",
      youtubeUrl: myProfile?.youtubeUrl || "",
      contactEmail: myProfile?.contactEmail || "",
      contactPhone: myProfile?.contactPhone || "",
      isPublicProfile: myProfile?.isPublicProfile !== false,
      uploadingAvatar: false,
      syncingTgAvatar: false,
      saving: false,
      error: null,
    });
  };

  const handleUploadAvatar = async (file: File | null | undefined) => {
    if (!file) return;
    setProfileModal((p) => ({ ...p, uploadingAvatar: true, error: null }));
    try {
      const prepared = await resizeAvatarToSquare(file);
      const res = await apiFetch<{ avatarUrl: string; member: TeamJournalMemberProfile }>(
        "/api/team/me/avatar",
        {
          method: "POST",
          body: JSON.stringify(prepared),
        }
      );
      setProfileModal((p) => ({ ...p, avatarUrl: res.avatarUrl, uploadingAvatar: false }));
      showToast("Profil rasmi yuklandi va saqlandi!");
      await loadJournals();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Rasmni yuklab bo‘lmadi.";
      setProfileModal((p) => ({ ...p, uploadingAvatar: false, error: msg }));
      showToast(msg, "error");
    } finally {
      if (avatarFileInputRef.current) avatarFileInputRef.current.value = "";
    }
  };

  const handleSyncTelegramAvatar = async () => {
    setProfileModal((p) => ({ ...p, syncingTgAvatar: true, error: null }));
    try {
      const res = await apiFetch<{ avatarUrl: string; member: TeamJournalMemberProfile }>(
        "/api/team/me/avatar/telegram",
        { method: "POST" }
      );
      setProfileModal((p) => ({ ...p, avatarUrl: res.avatarUrl, syncingTgAvatar: false }));
      showToast("Telegram profil rasmingiz muvaffaqiyatli sinxronlandi!");
      await loadJournals();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Telegram rasmini olib bo‘lmadi.";
      setProfileModal((p) => ({ ...p, syncingTgAvatar: false, error: msg }));
      showToast(msg, "error");
    }
  };

  const saveMyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileModal((p) => ({ ...p, saving: true, error: null }));
    try {
      await apiFetch("/api/team/me/profile", {
        method: "PATCH",
        body: JSON.stringify({
          displayName: profileModal.displayName.trim(),
          title: profileModal.title.trim(),
          department: profileModal.department.trim(),
          bio: profileModal.bio.trim(),
          journalTitle: profileModal.journalTitle.trim(),
          statusNote: profileModal.statusNote.trim(),
          founderQuote: profileModal.founderQuote.trim(),
          websiteUrl: profileModal.websiteUrl.trim(),
          instagramUrl: profileModal.instagramUrl.trim(),
          linkedinUrl: profileModal.linkedinUrl.trim(),
          youtubeUrl: profileModal.youtubeUrl.trim(),
          contactEmail: profileModal.contactEmail.trim(),
          contactPhone: profileModal.contactPhone.trim(),
          isPublicProfile: profileModal.isPublicProfile,
        }),
      });
      showToast("Profilingiz va ommaviy sahifangiz yangilandi.");
      setProfileModal((p) => ({ ...p, open: false, saving: false, error: null }));
      await loadJournals();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Profilni saqlab bo‘lmadi.";
      setProfileModal((p) => ({ ...p, saving: false, error: msg }));
      showToast(msg, "error");
    }
  };

  const canManageEntry = (entry: TeamJournalEntry): boolean => {
    if (!actor) return false;
    const isAuthor = actor.memberId
      ? entry.memberId === actor.memberId
      : entry.authorUsername === actor.username;
    return isAuthor || (actor.role === "owner" && entry.visibility === "team");
  };

  const headerProfile = selectedProfile || myProfile;

  return (
    <div className="space-y-6">
      {/* Header & Profile Overview */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6">
        <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-5">
          <div className="flex items-start gap-4 min-w-0">
            {headerProfile ? (
              <MemberAvatar
                src={headerProfile.avatarUrl}
                name={headerProfile.displayName}
                size="lg"
              />
            ) : actor ? (
              <MemberAvatar name={actor.displayName} size="lg" />
            ) : (
              <div className="w-14 h-14 rounded-full bg-slate-900 text-white flex items-center justify-center shrink-0">
                <User className="w-6 h-6" />
              </div>
            )}

            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-semibold text-slate-900 truncate">
                  {headerProfile
                    ? headerProfile.journalTitle || `${headerProfile.displayName} jurnali`
                    : `${actor?.displayName || "Jamoa"} — Jurnal & Profil`}
                </h2>
                {headerProfile && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    {ROLE_LABELS[headerProfile.role] || headerProfile.role}
                  </span>
                )}
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {headerProfile
                  ? `${headerProfile.displayName} · ${headerProfile.title} · ${headerProfile.department}`
                  : "Har bir jamoa a’zosi o‘z shaxsiy internet sahifasi (/group/login) va kundalik jurnalini yuritadi."}
              </p>

              {headerProfile?.founderQuote && (
                <p className="mt-2 text-xs font-medium text-slate-800 border-l-2 border-indigo-300 pl-2.5">
                  “{headerProfile.founderQuote}”
                </p>
              )}

              {headerProfile?.statusNote && (
                <p className="mt-1.5 text-xs font-medium text-emerald-700">
                  Joriy holat: {headerProfile.statusNote}
                </p>
              )}

              {headerProfile?.bio && (
                <p className="mt-1.5 text-xs text-slate-600 max-w-2xl leading-relaxed">
                  {headerProfile.bio}
                </p>
              )}

              {/* Shareable Internet Page Link */}
              {headerProfile && headerProfile.isPublicProfile !== false && (
                <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-mono text-slate-500">
                    /group/{headerProfile.username}
                  </span>
                  <button
                    type="button"
                    onClick={() => copyPublicLink(headerProfile.username)}
                    className="inline-flex items-center gap-1 text-indigo-700 hover:underline font-medium cursor-pointer"
                  >
                    {copiedUser === headerProfile.username ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Nusxalandi</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Havolani nusxalash</span>
                      </>
                    )}
                  </button>
                  {onOpenPublicGroup && (
                    <button
                      type="button"
                      onClick={() => onOpenPublicGroup(headerProfile.username)}
                      className="inline-flex items-center gap-1 text-slate-800 hover:underline font-medium cursor-pointer"
                    >
                      <span>Sahifani ochish</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenPublicGroup && (
              <button
                type="button"
                onClick={() => onOpenPublicGroup(null)}
                className="px-3.5 py-2 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-xs font-medium text-indigo-700 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Asoschilar (/group)</span>
              </button>
            )}
            {actor?.memberId && (
              <button
                type="button"
                onClick={openEditMyProfile}
                className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Profilimni tahrirlash</span>
              </button>
            )}
            <button
              type="button"
              onClick={openNewEntry}
              className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Yangi yozuv</span>
            </button>
          </div>
        </div>

        {!dbConnected && (
          <div className="mt-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
            Bu preview muhitida ma’lumotlar bazasi ulanmagan. Profillar, rasmlar va jurnallar ishchi
            saytda (`sweetmarket.uz`) PostgreSQL’ga saqlanadi.
          </div>
        )}
      </section>

      {/* Member Directory Strip */}
      {profiles.length > 0 && (
        <section className="space-y-2.5">
          <div className="text-xs font-semibold text-slate-700">Jamoa profillari va jurnallari</div>
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedMemberId(null)}
              className={`shrink-0 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer min-w-[140px] ${
                selectedMemberId === null
                  ? "bg-slate-900 border-slate-900 text-white"
                  : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
              }`}
            >
              <div className="text-xs font-semibold">Barcha jurnallar</div>
              <div
                className={`text-[11px] mt-0.5 tabular-nums ${
                  selectedMemberId === null ? "text-slate-300" : "text-slate-500"
                }`}
              >
                {entries.length} ta yozuv
              </div>
            </button>
            {profiles.map((p) => {
              const active = selectedMemberId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedMemberId(p.id)}
                  className={`shrink-0 px-3 py-2.5 rounded-xl border text-left transition cursor-pointer min-w-[190px] max-w-[240px] flex items-center gap-2.5 ${
                    active
                      ? "bg-slate-900 border-slate-900 text-white"
                      : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                  }`}
                >
                  <MemberAvatar src={p.avatarUrl} name={p.displayName} size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{p.displayName}</span>
                      <span
                        className={`text-[10px] font-mono tabular-nums shrink-0 ${
                          active ? "text-slate-300" : "text-slate-400"
                        }`}
                      >
                        {p.entryCount || 0}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] truncate mt-0.5 ${
                        active ? "text-slate-300" : "text-slate-500"
                      }`}
                    >
                      {p.statusNote || `${p.department} · ${p.title}`}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Filters */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "all", label: "Hammasi" },
            { id: "update", label: "Yangilanish" },
            { id: "decision", label: "Qaror" },
            { id: "blocker", label: "To‘siq" },
            { id: "idea", label: "G‘oya" },
            { id: "win", label: "Yutuq" },
          ].map((item) => {
            const active = categoryFilter === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategoryFilter(item.id)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium border cursor-pointer transition ${
                  active
                    ? "bg-slate-900 border-slate-900 text-white"
                    : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            placeholder="Jurnaldan qidirish..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
          />
        </div>
      </section>

      {/* Journal Feed */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Jurnallar yuklanmoqda...</span>
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-xs text-rose-700">
          {error}
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <div className="w-10 h-10 rounded-full bg-slate-100 text-slate-500 flex items-center justify-center mx-auto">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-semibold text-slate-900">Hali jurnal yozuvlari yo‘q</div>
            <p className="text-xs text-slate-500 mt-1">
              Birinchi yangilanish, qaror yoki ommaviy sharhingizni yozib qoldiring.
            </p>
          </div>
          <button
            type="button"
            onClick={openNewEntry}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Birinchi yozuvni qo‘shish</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          {filteredEntries.map((entry) => {
            const cat = CATEGORY_META[entry.category] || CATEGORY_META.update;
            const editable = canManageEntry(entry);
            const authorAvatar = entry.memberId ? avatarByMember.get(entry.memberId) : null;
            return (
              <article
                key={entry.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <MemberAvatar src={authorAvatar} name={entry.authorName} size="sm" />
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold text-slate-900 leading-snug">
                        {entry.title}
                      </h3>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-slate-500">
                        <span className="font-medium text-slate-700">{entry.authorName}</span>
                        <span>· {entry.authorDepartment}</span>
                        <span className="font-mono tabular-nums">· {entry.entryDate}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${cat.badge}`}
                    >
                      {cat.label}
                    </span>
                    {entry.visibility === "private" ? (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border bg-slate-900 text-white border-slate-900 inline-flex items-center gap-1">
                        <Lock className="w-2.5 h-2.5" />
                        <span>Shaxsiy</span>
                      </span>
                    ) : entry.isPublic ? (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full border bg-emerald-50 text-emerald-700 border-emerald-200 inline-flex items-center gap-1">
                        <Globe className="w-2.5 h-2.5" />
                        <span>Ommaviy</span>
                      </span>
                    ) : null}
                  </div>
                </div>

                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap pl-12">
                  {entry.body}
                </p>

                {editable && (
                  <div className="pl-12 pt-2 border-t border-slate-100 flex items-center gap-3 text-[11px]">
                    <button
                      type="button"
                      onClick={() => openEditEntry(entry)}
                      className="text-indigo-700 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Tahrirlash</span>
                    </button>
                    <button
                      type="button"
                      disabled={deletingId === entry.id}
                      onClick={() => void deleteEntry(entry.id)}
                      className="text-rose-700 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{deletingId === entry.id ? "O‘chirilmoqda..." : "O‘chirish"}</span>
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* New / Edit Journal Entry Modal */}
      {entryModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveEntry}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {entryModal.editing ? "Jurnal yozuvini tahrirlash" : "Yangi jurnal yozuvi"}
              </h3>
              <button
                type="button"
                onClick={() => setEntryModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sarlavha</label>
              <input
                type="text"
                required
                maxLength={140}
                value={entryModal.title}
                onChange={(e) => setEntryModal((p) => ({ ...p, title: e.target.value }))}
                placeholder="Masalan: SweetMarket yangi bosqichga o‘tdi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qisqacha matn / sharh
              </label>
              <textarea
                rows={4}
                required
                maxLength={2000}
                value={entryModal.body}
                onChange={(e) => setEntryModal((p) => ({ ...p, body: e.target.value }))}
                placeholder="Nima qilindi, qanday qaror qabul qilindi yoki qanday fikr bor..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
                <input
                  type="date"
                  value={entryModal.entryDate}
                  onChange={(e) => setEntryModal((p) => ({ ...p, entryDate: e.target.value }))}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Turkum</label>
                <select
                  value={entryModal.category}
                  onChange={(e) =>
                    setEntryModal((p) => ({ ...p, category: e.target.value as JournalCategory }))
                  }
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="update">Yangilanish</option>
                  <option value="decision">Qaror</option>
                  <option value="blocker">To‘siq</option>
                  <option value="idea">G‘oya</option>
                  <option value="win">Yutuq</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ko‘rinish</label>
                <select
                  value={entryModal.visibility}
                  onChange={(e) => {
                    const nextVis = e.target.value as JournalVisibility;
                    setEntryModal((p) => ({
                      ...p,
                      visibility: nextVis,
                      isPublic: nextVis === "private" ? false : p.isPublic,
                    }));
                  }}
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="team">Jamoaga ochiq</option>
                  <option value="private">Faqat o‘zimga (shaxsiy)</option>
                </select>
              </div>
            </div>

            {entryModal.visibility === "team" && (
              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/60 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={entryModal.isPublic}
                  onChange={(e) => setEntryModal((p) => ({ ...p, isPublic: e.target.checked }))}
                  className="mt-0.5 accent-emerald-700"
                />
                <span className="text-xs text-slate-800 leading-snug">
                  <strong className="font-semibold">Ommaviy sahifada (/group)</strong> va
                  shaxsiy sahifamda izoh sifatida ko‘rinsin
                </span>
              </label>
            )}

            {entryModal.error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {entryModal.error}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEntryModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={entryModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {entryModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Self Profile Edit Modal (with Upload & Telegram Avatar Sync!) */}
      {profileModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveMyProfile}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Profil va ommaviy sahifam
              </h3>
              <button
                type="button"
                onClick={() => setProfileModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Avatar Controls */}
            <div className="flex items-center gap-4 p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
              <MemberAvatar
                src={profileModal.avatarUrl}
                name={profileModal.displayName || actor?.displayName || "J"}
                size="lg"
              />
              <div className="min-w-0 flex-1 space-y-2">
                <div className="text-xs font-medium text-slate-900">Profil rasmi</div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={avatarFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadAvatar(e.target.files?.[0])}
                  />
                  <button
                    type="button"
                    disabled={profileModal.uploadingAvatar || profileModal.syncingTgAvatar}
                    onClick={() => avatarFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {profileModal.uploadingAvatar ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    <span>{profileModal.uploadingAvatar ? "Yuklanmoqda..." : "Rasm yuklash"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={profileModal.uploadingAvatar || profileModal.syncingTgAvatar}
                    onClick={() => void handleSyncTelegramAvatar()}
                    className="px-3 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {profileModal.syncingTgAvatar ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Send className="w-3 h-3" />
                    )}
                    <span>
                      {profileModal.syncingTgAvatar ? "Olinmoqda..." : "Telegramdan olish"}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ism / Nom</label>
                <input
                  type="text"
                  required
                  value={profileModal.displayName}
                  onChange={(e) => setProfileModal((p) => ({ ...p, displayName: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Lavozim</label>
                <input
                  type="text"
                  value={profileModal.title}
                  onChange={(e) => setProfileModal((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Masalan: Asoschi & CEO"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bo‘lim</label>
                <input
                  type="text"
                  value={profileModal.department}
                  onChange={(e) => setProfileModal((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jurnal nomi (ixtiyoriy)
                </label>
                <input
                  type="text"
                  value={profileModal.journalTitle}
                  onChange={(e) => setProfileModal((p) => ({ ...p, journalTitle: e.target.value }))}
                  placeholder="Masalan: Asoschi kundaligi"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Asoschi fikri / qisqa sharh (ixtiyoriy)
              </label>
              <input
                type="text"
                maxLength={260}
                value={profileModal.founderQuote}
                onChange={(e) => setProfileModal((p) => ({ ...p, founderQuote: e.target.value }))}
                placeholder="Masalan: SweetMarket — har bir bayramga quvonch ulashuvchi ekotizim."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Joriy holat (qisqa)
              </label>
              <input
                type="text"
                maxLength={120}
                value={profileModal.statusNote}
                onChange={(e) => setProfileModal((p) => ({ ...p, statusNote: e.target.value }))}
                placeholder="Masalan: Q4 marketing rejasini tayyorlayapman"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qisqacha ma’lumot (Bio)
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={profileModal.bio}
                onChange={(e) => setProfileModal((p) => ({ ...p, bio: e.target.value }))}
                placeholder="Tajribangiz va SweetMarket’dagi mas’uliyat sohangiz haqida 1–2 jumla..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                Ijtimoiy tarmoqlar va bog‘lanish
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Instagram</label>
                  <input
                    type="text"
                    value={profileModal.instagramUrl}
                    onChange={(e) => setProfileModal((p) => ({ ...p, instagramUrl: e.target.value }))}
                    placeholder="@username yoki URL"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefon</label>
                  <input
                    type="text"
                    value={profileModal.contactPhone}
                    onChange={(e) => setProfileModal((p) => ({ ...p, contactPhone: e.target.value }))}
                    placeholder="+998 90 123 45 67"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={profileModal.contactEmail}
                    onChange={(e) => setProfileModal((p) => ({ ...p, contactEmail: e.target.value }))}
                    placeholder="ism@wentric.uz"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">LinkedIn</label>
                  <input
                    type="text"
                    value={profileModal.linkedinUrl}
                    onChange={(e) => setProfileModal((p) => ({ ...p, linkedinUrl: e.target.value }))}
                    placeholder="https://linkedin.com/in/..."
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">YouTube</label>
                  <input
                    type="text"
                    value={profileModal.youtubeUrl}
                    onChange={(e) => setProfileModal((p) => ({ ...p, youtubeUrl: e.target.value }))}
                    placeholder="@kanal yoki URL"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Veb-sayt</label>
                  <input
                    type="text"
                    value={profileModal.websiteUrl}
                    onChange={(e) => setProfileModal((p) => ({ ...p, websiteUrl: e.target.value }))}
                    placeholder="https://wentric.uz"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={profileModal.isPublicProfile}
                onChange={(e) =>
                  setProfileModal((p) => ({ ...p, isPublicProfile: e.target.checked }))
                }
                className="mt-0.5 accent-slate-900"
              />
              <span className="text-xs text-slate-800 leading-snug">
                <strong className="font-semibold">Internetda ochiq profil</strong> — shaxsiy sahifam{" "}
                <span className="font-mono text-indigo-700">
                  /group/{myProfile?.username || actor?.username}
                </span>{" "}
                manzilida ko‘rinsin
              </span>
            </label>

            {profileModal.error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {profileModal.error}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setProfileModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={profileModal.saving || profileModal.uploadingAvatar || profileModal.syncingTgAvatar}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {profileModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
