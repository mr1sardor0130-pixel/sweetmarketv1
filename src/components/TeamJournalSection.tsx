import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  Edit3,
  Globe,
  Loader2,
  Lock,
  Plus,
  Search,
  Trash2,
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
  bio?: string | null;
  journalTitle?: string | null;
  statusNote?: string | null;
  telegramLinked?: boolean;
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

export default function TeamJournalSection({
  actor,
  dbConnected,
  initialMemberId = null,
  apiFetch,
  showToast,
}: TeamJournalSectionProps) {
  const [loading, setLoading] = useState(true);
  const [entries, setEntries] = useState<TeamJournalEntry[]>([]);
  const [profiles, setProfiles] = useState<TeamJournalMemberProfile[]>([]);
  const [selectedMemberId, setSelectedMemberId] = useState<number | null>(initialMemberId);
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [searchQ, setSearchQ] = useState("");
  const [error, setError] = useState<string | null>(null);

  const [entryModal, setEntryModal] = useState<{
    open: boolean;
    editing: TeamJournalEntry | null;
    title: string;
    body: string;
    entryDate: string;
    category: JournalCategory;
    visibility: JournalVisibility;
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
    saving: false,
    error: null,
  });

  const [profileModal, setProfileModal] = useState<{
    open: boolean;
    displayName: string;
    title: string;
    department: string;
    bio: string;
    journalTitle: string;
    statusNote: string;
    saving: boolean;
    error: string | null;
  }>({
    open: false,
    displayName: "",
    title: "",
    department: "",
    bio: "",
    journalTitle: "",
    statusNote: "",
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

  const openNewEntry = () => {
    setEntryModal({
      open: true,
      editing: null,
      title: "",
      body: "",
      entryDate: new Date().toISOString().slice(0, 10),
      category: "update",
      visibility: "team",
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
      bio: myProfile?.bio || "",
      journalTitle: myProfile?.journalTitle || "",
      statusNote: myProfile?.statusNote || "",
      saving: false,
      error: null,
    });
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
        }),
      });
      showToast("Profilingiz va jurnal ma’lumotlaringiz yangilandi.");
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
            <div className="w-14 h-14 rounded-full bg-slate-900 text-white flex items-center justify-center text-base font-semibold shrink-0">
              {headerProfile ? (
                getInitials(headerProfile.displayName)
              ) : actor ? (
                getInitials(actor.displayName)
              ) : (
                <User className="w-6 h-6" />
              )}
            </div>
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
                  : "Har bir jamoa a’zosi o‘zining qisqacha profili, holati va kundalik ish jurnalini yuritadi."}
              </p>
              {headerProfile?.statusNote && (
                <p className="mt-2 text-xs font-medium text-emerald-700">
                  Joriy holat: {headerProfile.statusNote}
                </p>
              )}
              {headerProfile?.bio ? (
                <p className="mt-1.5 text-xs text-slate-700 max-w-2xl leading-relaxed">
                  {headerProfile.bio}
                </p>
              ) : (
                headerProfile &&
                actor?.memberId === headerProfile.id && (
                  <p className="mt-1.5 text-xs text-slate-400">
                    Qisqacha bio va joriy holatingizni qo‘shing — jamoa siz nima ustida
                    ishlayotganingizni ko‘rib turadi.
                  </p>
                )
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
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
            Bu preview muhitida ma’lumotlar bazasi ulanmagan. Jurnallar va profil yozuvlari ishchi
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
                  className={`shrink-0 px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer min-w-[180px] max-w-[230px] ${
                    active
                      ? "bg-slate-900 border-slate-900 text-white"
                      : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
                  }`}
                >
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
              Birinchi qisqa yangilanish, qaror yoki g‘oyangizni yozib qoldiring.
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
            return (
              <article
                key={entry.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-slate-100 text-slate-800 text-xs font-semibold flex items-center justify-center shrink-0">
                      {getInitials(entry.authorName)}
                    </div>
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

                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${cat.badge}`}
                    >
                      {cat.label}
                    </span>
                    <span
                      title={entry.visibility === "private" ? "Shaxsiy yozuv" : "Jamoaga ochiq"}
                      className={`text-[10px] font-medium px-2 py-0.5 rounded-full border inline-flex items-center gap-1 ${
                        entry.visibility === "private"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-600 border-slate-200"
                      }`}
                    >
                      {entry.visibility === "private" ? (
                        <>
                          <Lock className="w-2.5 h-2.5" />
                          <span>Shaxsiy</span>
                        </>
                      ) : (
                        <>
                          <Globe className="w-2.5 h-2.5" />
                          <span>Jamoa</span>
                        </>
                      )}
                    </span>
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
                placeholder="Masalan: Bugungi strategiya uchrashuvi xulosasi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qisqacha matn / yozuv
              </label>
              <textarea
                rows={4}
                required
                maxLength={2000}
                value={entryModal.body}
                onChange={(e) => setEntryModal((p) => ({ ...p, body: e.target.value }))}
                placeholder="Nima qilindi, qanday qaror qabul qilindi yoki qanday reja bor..."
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
                  onChange={(e) =>
                    setEntryModal((p) => ({
                      ...p,
                      visibility: e.target.value as JournalVisibility,
                    }))
                  }
                  className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="team">Jamoaga ochiq</option>
                  <option value="private">Faqat o‘zimga (shaxsiy)</option>
                </select>
              </div>
            </div>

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

      {/* Self Profile Edit Modal */}
      {profileModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveMyProfile}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                Profil va jurnal ma’lumotlarim
              </h3>
              <button
                type="button"
                onClick={() => setProfileModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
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
                  placeholder="Masalan: Operatsiya kundaligi"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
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
                placeholder="Mas’uliyat sohangiz va maqsadlaringiz haqida 1–2 jumla..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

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
                disabled={profileModal.saving}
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
