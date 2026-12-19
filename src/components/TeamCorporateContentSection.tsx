import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  Edit3,
  Globe,
  Loader2,
  Mail,
  Megaphone,
  Pin,
  Plus,
  Tag,
  Trash2,
  X,
} from "lucide-react";

type ContentTab = "tariffs" | "announcements" | "inquiries";
type AnnouncementKind = "news" | "announcement" | "note";

interface TeamTariff {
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

interface TeamAnnouncement {
  id: number;
  kind: AnnouncementKind;
  title: string;
  summary?: string | null;
  body: string;
  publishedDate: string;
  isPinned: boolean;
  isPublished: boolean;
  authorName: string;
}

interface TeamInquiry {
  id: number;
  fullName: string;
  contact: string;
  subject?: string | null;
  message: string;
  targetMemberUsername?: string | null;
  status: "new" | "read" | "replied";
  createdAt: string;
}

interface TeamCorporateContentSectionProps {
  dbConnected: boolean;
  canWrite: boolean;
  apiFetch: <T>(path: string, init?: RequestInit) => Promise<T>;
  showToast: (text: string, type?: "success" | "error") => void;
  onOpenPublicGroup?: (username?: string | null) => void;
}

const KIND_LABELS: Record<AnnouncementKind, string> = {
  news: "Yangilik",
  announcement: "E’lon",
  note: "Izoh",
};

const INQUIRY_STATUS_LABELS: Record<string, string> = {
  new: "Yangi",
  read: "O‘qilgan",
  replied: "Javob berilgan",
};

export default function TeamCorporateContentSection({
  dbConnected,
  canWrite,
  apiFetch,
  showToast,
  onOpenPublicGroup,
}: TeamCorporateContentSectionProps) {
  const [tab, setTab] = useState<ContentTab>("tariffs");
  const [loading, setLoading] = useState(true);
  const [tariffs, setTariffs] = useState<TeamTariff[]>([]);
  const [announcements, setAnnouncements] = useState<TeamAnnouncement[]>([]);
  const [inquiries, setInquiries] = useState<TeamInquiry[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [tariffModal, setTariffModal] = useState<{
    open: boolean;
    editing: TeamTariff | null;
    name: string;
    priceLabel: string;
    billingNote: string;
    summary: string;
    featuresText: string;
    isFeatured: boolean;
    isActive: boolean;
    sortOrder: number;
    saving: boolean;
    error: string | null;
  }>({
    open: false,
    editing: null,
    name: "",
    priceLabel: "",
    billingNote: "",
    summary: "",
    featuresText: "",
    isFeatured: false,
    isActive: true,
    sortOrder: 0,
    saving: false,
    error: null,
  });

  const [newsModal, setNewsModal] = useState<{
    open: boolean;
    editing: TeamAnnouncement | null;
    kind: AnnouncementKind;
    title: string;
    summary: string;
    body: string;
    publishedDate: string;
    isPinned: boolean;
    isPublished: boolean;
    saving: boolean;
    error: string | null;
  }>({
    open: false,
    editing: null,
    kind: "news",
    title: "",
    summary: "",
    body: "",
    publishedDate: new Date().toISOString().slice(0, 10),
    isPinned: false,
    isPublished: true,
    saving: false,
    error: null,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tRes, aRes, iRes] = await Promise.all([
        apiFetch<{ tariffs: TeamTariff[] }>("/api/team/tariffs"),
        apiFetch<{ announcements: TeamAnnouncement[] }>("/api/team/announcements"),
        apiFetch<{ inquiries: TeamInquiry[] }>("/api/team/inquiries"),
      ]);
      setTariffs(Array.isArray(tRes.tariffs) ? tRes.tariffs : []);
      setAnnouncements(Array.isArray(aRes.announcements) ? aRes.announcements : []);
      setInquiries(Array.isArray(iRes.inquiries) ? iRes.inquiries : []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ma’lumotlarni yuklab bo‘lmadi.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openNewTariff = () => {
    setTariffModal({
      open: true,
      editing: null,
      name: "",
      priceLabel: "",
      billingNote: "Oyiga / hamkorlik",
      summary: "",
      featuresText: "",
      isFeatured: false,
      isActive: true,
      sortOrder: tariffs.length + 1,
      saving: false,
      error: null,
    });
  };

  const openEditTariff = (t: TeamTariff) => {
    setTariffModal({
      open: true,
      editing: t,
      name: t.name,
      priceLabel: t.priceLabel,
      billingNote: t.billingNote || "",
      summary: t.summary || "",
      featuresText: Array.isArray(t.featuresJson) ? t.featuresJson.join("\n") : "",
      isFeatured: Boolean(t.isFeatured),
      isActive: t.isActive !== false,
      sortOrder: t.sortOrder || 0,
      saving: false,
      error: null,
    });
  };

  const saveTariff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tariffModal.name.trim() || !tariffModal.priceLabel.trim()) {
      setTariffModal((p) => ({ ...p, error: "Tarif nomi va narxini kiriting." }));
      return;
    }
    setTariffModal((p) => ({ ...p, saving: true, error: null }));
    try {
      const payload = {
        name: tariffModal.name.trim(),
        priceLabel: tariffModal.priceLabel.trim(),
        billingNote: tariffModal.billingNote.trim() || null,
        summary: tariffModal.summary.trim() || null,
        features: tariffModal.featuresText
          .split("\n")
          .map((l) => l.trim())
          .filter(Boolean),
        isFeatured: tariffModal.isFeatured,
        isActive: tariffModal.isActive,
        sortOrder: Number(tariffModal.sortOrder) || 0,
      };
      if (tariffModal.editing) {
        await apiFetch(`/api/team/tariffs/${tariffModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Tarif yangilandi.");
      } else {
        await apiFetch("/api/team/tariffs", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Yangi tarif qo‘shildi.");
      }
      setTariffModal((p) => ({ ...p, open: false, saving: false, error: null }));
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tarifni saqlab bo‘lmadi.";
      setTariffModal((p) => ({ ...p, saving: false, error: msg }));
      showToast(msg, "error");
    }
  };

  const deleteTariff = async (id: number) => {
    try {
      await apiFetch(`/api/team/tariffs/${id}`, { method: "DELETE" });
      setTariffs((prev) => prev.filter((item) => item.id !== id));
      showToast("Tarif o‘chirildi.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "O‘chirib bo‘lmadi.", "error");
    }
  };

  const openNewAnnouncement = (kind: AnnouncementKind = "news") => {
    setNewsModal({
      open: true,
      editing: null,
      kind,
      title: "",
      summary: "",
      body: "",
      publishedDate: new Date().toISOString().slice(0, 10),
      isPinned: false,
      isPublished: true,
      saving: false,
      error: null,
    });
  };

  const openEditAnnouncement = (a: TeamAnnouncement) => {
    setNewsModal({
      open: true,
      editing: a,
      kind: a.kind,
      title: a.title,
      summary: a.summary || "",
      body: a.body,
      publishedDate: a.publishedDate || new Date().toISOString().slice(0, 10),
      isPinned: Boolean(a.isPinned),
      isPublished: a.isPublished !== false,
      saving: false,
      error: null,
    });
  };

  const saveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsModal.title.trim() || !newsModal.body.trim()) {
      setNewsModal((p) => ({ ...p, error: "Sarlavha va matnni kiriting." }));
      return;
    }
    setNewsModal((p) => ({ ...p, saving: true, error: null }));
    try {
      const payload = {
        kind: newsModal.kind,
        title: newsModal.title.trim(),
        summary: newsModal.summary.trim() || null,
        body: newsModal.body.trim(),
        publishedDate: newsModal.publishedDate,
        isPinned: newsModal.isPinned,
        isPublished: newsModal.isPublished,
      };
      if (newsModal.editing) {
        await apiFetch(`/api/team/announcements/${newsModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Yozuv yangilandi.");
      } else {
        await apiFetch("/api/team/announcements", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Yangi yozuv joylashtirildi.");
      }
      setNewsModal((p) => ({ ...p, open: false, saving: false, error: null }));
      await loadAll();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Saqlab bo‘lmadi.";
      setNewsModal((p) => ({ ...p, saving: false, error: msg }));
      showToast(msg, "error");
    }
  };

  const deleteAnnouncement = async (id: number) => {
    try {
      await apiFetch(`/api/team/announcements/${id}`, { method: "DELETE" });
      setAnnouncements((prev) => prev.filter((item) => item.id !== id));
      showToast("Yozuv o‘chirildi.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "O‘chirib bo‘lmadi.", "error");
    }
  };

  const updateInquiryStatus = async (id: number, status: "read" | "replied") => {
    try {
      const res = await apiFetch<{ inquiry: TeamInquiry }>(`/api/team/inquiries/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setInquiries((prev) => prev.map((item) => (item.id === id ? res.inquiry : item)));
      showToast("Murojaat holati yangilandi.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Yangilab bo‘lmadi.", "error");
    }
  };

  const deleteInquiry = async (id: number) => {
    try {
      await apiFetch(`/api/team/inquiries/${id}`, { method: "DELETE" });
      setInquiries((prev) => prev.filter((item) => item.id !== id));
      showToast("Murojaat o‘chirildi.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "O‘chirib bo‘lmadi.", "error");
    }
  };

  const newInquiriesCount = inquiries.filter((i) => i.status === "new").length;

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Tariflar, yangiliklar, e’lonlar va murojaatlar
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Bu yerda kiritilgan ma’lumotlar to‘g‘ridan-to‘g‘ri `/group` rasmiy sahifasida
              ko‘rinadi.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenPublicGroup && (
              <button
                type="button"
                onClick={() => onOpenPublicGroup(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>/group sahifasini ochish</span>
              </button>
            )}
            {canWrite && tab === "tariffs" && (
              <button
                type="button"
                onClick={openNewTariff}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangi tarif</span>
              </button>
            )}
            {canWrite && tab === "announcements" && (
              <button
                type="button"
                onClick={() => openNewAnnouncement("news")}
                className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangilik / e’lon qo‘shish</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-4">
          {[
            { id: "tariffs" as const, label: `Tariflar (${tariffs.length})`, icon: Tag },
            {
              id: "announcements" as const,
              label: `Yangilik va e’lonlar (${announcements.length})`,
              icon: Megaphone,
            },
            {
              id: "inquiries" as const,
              label: `Murojaatlar (${inquiries.length}${newInquiriesCount ? ` · ${newInquiriesCount} yangi` : ""})`,
              icon: Mail,
            },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3.5 py-2 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition whitespace-nowrap ${
                  active
                    ? "bg-slate-900 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200/70"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {!dbConnected && (
          <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
            Preview muhitida ma’lumotlar bazasi ulanmagan. Ishchi saytda (`sweetmarket.uz`)
            tariflar, e’lonlar va murojaatlar PostgreSQL’da saqlanadi.
          </div>
        )}
      </section>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Yuklanmoqda...</span>
        </div>
      ) : error ? (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-5 text-xs text-rose-700">
          {error}
        </div>
      ) : tab === "tariffs" ? (
        tariffs.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">Hozircha tariflar qo‘shilmagan</p>
            <p className="text-xs text-slate-500">
              Hamkorlik yoki xizmat paketlarini kiritsangiz, `/group` sahifasida tartibli ko‘rinadi.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={openNewTariff}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Birinchi tarifni qo‘shish</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tariffs.map((t) => (
              <article
                key={t.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-slate-900">{t.name}</h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      {t.isFeatured ? "Tavsiya" : t.isActive ? "Faol" : "Yashirin"}
                    </span>
                  </div>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900">
                    {t.priceLabel}
                  </div>
                  {t.billingNote && <p className="text-xs text-slate-500">{t.billingNote}</p>}
                  {t.summary && <p className="text-xs text-slate-600 leading-relaxed">{t.summary}</p>}
                  {t.featuresJson?.length > 0 && (
                    <ul className="pt-2 border-t border-slate-100 space-y-1 text-xs text-slate-700">
                      {t.featuresJson.map((f, idx) => (
                        <li key={idx} className="flex items-start gap-1.5">
                          <Check className="w-3.5 h-3.5 text-slate-500 shrink-0 mt-0.5" />
                          <span>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
                {canWrite && (
                  <div className="pt-3 border-t border-slate-100 flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => openEditTariff(t)}
                      className="text-slate-800 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Tahrirlash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteTariff(t.id)}
                      className="text-rose-700 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>O‘chirish</span>
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )
      ) : tab === "announcements" ? (
        announcements.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              Hozircha yangilik, e’lon yoki izoh qo‘shilmagan
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={() => openNewAnnouncement("news")}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Birinchi yozuvni qo‘shish</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {announcements.map((a) => (
              <article
                key={a.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900">
                      {KIND_LABELS[a.kind] || a.kind}
                    </span>
                    <span>·</span>
                    <span className="font-mono tabular-nums">{a.publishedDate}</span>
                    {a.isPinned && (
                      <>
                        <span>·</span>
                        <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                          <Pin className="w-3 h-3" />
                          Muhim
                        </span>
                      </>
                    )}
                    {!a.isPublished && (
                      <>
                        <span>·</span>
                        <span className="text-slate-400">Qoralama</span>
                      </>
                    )}
                  </div>
                  <span>{a.authorName}</span>
                </div>
                <h3 className="text-sm font-semibold text-slate-900">{a.title}</h3>
                {a.summary && <p className="text-xs font-medium text-slate-600">{a.summary}</p>}
                <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                  {a.body}
                </p>
                {canWrite && (
                  <div className="pt-2 border-t border-slate-100 flex items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => openEditAnnouncement(a)}
                      className="text-slate-800 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Tahrirlash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteAnnouncement(a.id)}
                      className="text-rose-700 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>O‘chirish</span>
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )
      ) : inquiries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">Hozircha yangi murojaatlar yo‘q</p>
          <p className="text-xs text-slate-500">
            `/group` yoki jamoa a’zolari sahifasidan yuborilgan xabarlar shu yerda ko‘rinadi.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {inquiries.map((inq) => (
            <article
              key={inq.id}
              className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-600">
                  <strong className="text-slate-900 font-semibold">{inq.fullName}</strong>
                  <span>·</span>
                  <span className="font-mono">{inq.contact}</span>
                  {inq.targetMemberUsername && (
                    <>
                      <span>·</span>
                      <span>→ @{inq.targetMemberUsername}</span>
                    </>
                  )}
                </div>
                <span className="text-slate-500 font-medium">
                  {INQUIRY_STATUS_LABELS[inq.status] || inq.status}
                </span>
              </div>
              {inq.subject && <div className="text-xs font-semibold text-slate-800">{inq.subject}</div>}
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-wrap">
                {inq.message}
              </p>
              {canWrite && (
                <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
                  {inq.status !== "read" && (
                    <button
                      type="button"
                      onClick={() => void updateInquiryStatus(inq.id, "read")}
                      className="text-slate-700 hover:underline font-medium cursor-pointer"
                    >
                      O‘qilgan deb belgilash
                    </button>
                  )}
                  {inq.status !== "replied" && (
                    <button
                      type="button"
                      onClick={() => void updateInquiryStatus(inq.id, "replied")}
                      className="text-emerald-700 hover:underline font-medium cursor-pointer"
                    >
                      Javob berildi
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void deleteInquiry(inq.id)}
                    className="text-rose-700 hover:underline font-medium cursor-pointer"
                  >
                    O‘chirish
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      {/* Tariff Modal */}
      {tariffModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveTariff}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {tariffModal.editing ? "Tarifni tahrirlash" : "Yangi tarif"}
              </h3>
              <button
                type="button"
                onClick={() => setTariffModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tarif nomi</label>
                <input
                  type="text"
                  required
                  value={tariffModal.name}
                  onChange={(e) => setTariffModal((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Masalan: Standart / Hamkor"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Narx / shart</label>
                <input
                  type="text"
                  required
                  value={tariffModal.priceLabel}
                  onChange={(e) => setTariffModal((p) => ({ ...p, priceLabel: e.target.value }))}
                  placeholder="Masalan: 5% yoki 490 000 so‘m"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Davr / izoh (ixtiyoriy)
                </label>
                <input
                  type="text"
                  value={tariffModal.billingNote}
                  onChange={(e) => setTariffModal((p) => ({ ...p, billingNote: e.target.value }))}
                  placeholder="Oyiga / bir martalik"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tartib raqami</label>
                <input
                  type="number"
                  value={tariffModal.sortOrder}
                  onChange={(e) =>
                    setTariffModal((p) => ({ ...p, sortOrder: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Qisqa tavsif</label>
              <textarea
                rows={2}
                value={tariffModal.summary}
                onChange={(e) => setTariffModal((p) => ({ ...p, summary: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Kiritilgan imkoniyatlar (har bir qatorda bitta)
              </label>
              <textarea
                rows={4}
                value={tariffModal.featuresText}
                onChange={(e) => setTariffModal((p) => ({ ...p, featuresText: e.target.value }))}
                placeholder={"Shaxsiy hamkor kabineti\nTezkor buyurtma qabul qilish\nAnalitika va hisobotlar"}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-800">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tariffModal.isFeatured}
                  onChange={(e) => setTariffModal((p) => ({ ...p, isFeatured: e.target.checked }))}
                  className="accent-slate-900"
                />
                <span>Tavsiya etilgan (ajralib tursin)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={tariffModal.isActive}
                  onChange={(e) => setTariffModal((p) => ({ ...p, isActive: e.target.checked }))}
                  className="accent-slate-900"
                />
                <span>Saytda ko‘rinsin</span>
              </label>
            </div>

            {tariffModal.error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {tariffModal.error}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTariffModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={tariffModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {tariffModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Announcement / News / Note Modal */}
      {newsModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveAnnouncement}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {newsModal.editing ? "Yozuvni tahrirlash" : "Yangilik, e’lon yoki izoh"}
              </h3>
              <button
                type="button"
                onClick={() => setNewsModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bo‘lim</label>
                <select
                  value={newsModal.kind}
                  onChange={(e) =>
                    setNewsModal((p) => ({ ...p, kind: e.target.value as AnnouncementKind }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="news">Yangilik</option>
                  <option value="announcement">E’lon</option>
                  <option value="note">Izoh / fikr</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Sana</label>
                <input
                  type="date"
                  value={newsModal.publishedDate}
                  onChange={(e) =>
                    setNewsModal((p) => ({ ...p, publishedDate: e.target.value }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sarlavha</label>
              <input
                type="text"
                required
                value={newsModal.title}
                onChange={(e) => setNewsModal((p) => ({ ...p, title: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Qisqa taglavha (ixtiyoriy)
              </label>
              <input
                type="text"
                value={newsModal.summary}
                onChange={(e) => setNewsModal((p) => ({ ...p, summary: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Asosiy matn</label>
              <textarea
                rows={5}
                required
                value={newsModal.body}
                onChange={(e) => setNewsModal((p) => ({ ...p, body: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-5 text-xs text-slate-800">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newsModal.isPinned}
                  onChange={(e) => setNewsModal((p) => ({ ...p, isPinned: e.target.checked }))}
                  className="accent-slate-900"
                />
                <span>Yuqoriga qadash (Muhim)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newsModal.isPublished}
                  onChange={(e) => setNewsModal((p) => ({ ...p, isPublished: e.target.checked }))}
                  className="accent-slate-900"
                />
                <span>Ommaviy chop etish</span>
              </label>
            </div>

            {newsModal.error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {newsModal.error}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNewsModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={newsModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {newsModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
