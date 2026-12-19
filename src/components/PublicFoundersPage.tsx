import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  Copy,
  Globe,
  Loader2,
  MapPin,
  Quote,
  Send,
  Store,
} from "lucide-react";

interface PublicCompany {
  companyName: string;
  tagline: string;
  domain: string;
  description: string;
  legalEntity?: string | null;
  logoUrl: string;
  subsidiaryName: string;
  subsidiaryDomain: string;
  subsidiaryLogoUrl: string;
  headquarters: string;
  foundedYear: string;
}

interface PublicMember {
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
  telegramUsername?: string | null;
  entryCount?: number;
}

interface PublicJournalEntry {
  id: number;
  memberId: number | null;
  authorUsername: string;
  authorName: string;
  authorDepartment: string;
  authorRole: string;
  authorAvatarUrl?: string | null;
  title: string;
  body: string;
  entryDate: string;
  category: string;
}

interface PublicPortfolioPayload {
  dbConnected: boolean;
  company: PublicCompany;
  members: PublicMember[];
  publicEntries: PublicJournalEntry[];
  stats: {
    memberCount: number;
    publicNotesCount: number;
    activeRestaurantsCount: number;
    activeProductsCount: number;
  };
}

interface PublicFoundersPageProps {
  username?: string | null;
  onNavigateGroup: (nextUsername?: string | null) => void;
  onBackToMarket: () => void;
  onOpenTeamPanel: () => void;
}

const DEFAULT_COMPANY: PublicCompany = {
  companyName: "Wentric",
  tagline: "Raqamli tijorat va texnologik ekotizim bosh kompaniyasi",
  domain: "wentric.uz",
  description:
    "Wentric — zamonaviy raqamli xizmatlar, marketplace va texnologik mahsulotlarni birlashtiruvchi bosh kompaniya. SweetMarket ushbu ekotizimning asosiy bo'linmasi hisoblanadi.",
  legalEntity: null,
  logoUrl: "/assets/wentric-logo.jpg",
  subsidiaryName: "SweetMarket",
  subsidiaryDomain: "sweetmarket.uz",
  subsidiaryLogoUrl: "/assets/aistudio/sweetmarket_icon_trimmed.png",
  headquarters: "Toshkent, O'zbekiston",
  foundedYear: "2026",
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Asoschi / Rahbar",
  strategist: "Strateg",
  manager: "Menejer",
  viewer: "Jamoa a’zosi",
};

const CATEGORY_LABELS: Record<string, string> = {
  update: "Yangilanish",
  decision: "Qaror",
  blocker: "E’tibor",
  idea: "G‘oya",
  win: "Natija",
};

function getInitials(name: string): string {
  return (name || "W")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

function AvatarCircle({
  src,
  name,
  size = "lg",
}: {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cls =
    size === "sm"
      ? "w-9 h-9 text-xs"
      : size === "md"
      ? "w-12 h-12 text-sm"
      : size === "xl"
      ? "w-28 h-28 sm:w-32 sm:h-32 text-3xl"
      : "w-16 h-16 text-lg";

  return (
    <div
      className={`${cls} rounded-full overflow-hidden border border-slate-200 bg-slate-900 text-white font-semibold flex items-center justify-center shrink-0`}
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

export default function PublicFoundersPage({
  username = null,
  onNavigateGroup,
  onBackToMarket,
  onOpenTeamPanel,
}: PublicFoundersPageProps) {
  const [loading, setLoading] = useState(true);
  const [company, setCompany] = useState<PublicCompany>(DEFAULT_COMPANY);
  const [members, setMembers] = useState<PublicMember[]>([]);
  const [entries, setEntries] = useState<PublicJournalEntry[]>([]);
  const [activeMember, setActiveMember] = useState<PublicMember | null>(null);
  const [stats, setStats] = useState({
    memberCount: 0,
    publicNotesCount: 0,
    activeRestaurantsCount: 0,
    activeProductsCount: 0,
  });
  const [error, setError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveMember(null);

    const url = username
      ? `/api/team/public/members/${encodeURIComponent(username)}`
      : "/api/team/public/portfolio";

    fetch(url)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (data.company) setCompany({ ...DEFAULT_COMPANY, ...data.company });
        if (!res.ok) {
          setError(data.error || "Sahifani yuklab bo‘lmadi.");
          setLoading(false);
          return;
        }
        if (username) {
          setActiveMember(data.member || null);
          setEntries(Array.isArray(data.publicEntries) ? data.publicEntries : []);
        } else {
          const payload = data as PublicPortfolioPayload;
          setMembers(Array.isArray(payload.members) ? payload.members : []);
          setEntries(Array.isArray(payload.publicEntries) ? payload.publicEntries : []);
          if (payload.stats) setStats(payload.stats);
        }
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError("Server bilan aloqa o‘rnatib bo‘lmadi.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [username]);

  useEffect(() => {
    if (username && activeMember) {
      document.title = `${activeMember.displayName} — ${company.companyName} × ${company.subsidiaryName}`;
    } else {
      document.title = `${company.companyName} × ${company.subsidiaryName} — Asoschilar va Portfolio`;
    }
  }, [activeMember, company.companyName, company.subsidiaryName, username]);

  const copyShareUrl = (path: string) => {
    const full = `${window.location.origin}${path}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(full).catch(() => {});
    }
    setCopiedPath(path);
    setTimeout(() => setCopiedPath(null), 2200);
  };

  return (
    <div className="min-h-screen bg-[#FAFAF9] text-slate-900 flex flex-col">
      {/* Editorial Top Bar */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => onNavigateGroup(null)}
              className="flex items-center gap-2.5 cursor-pointer min-w-0 text-left"
            >
              <div className="w-9 h-9 rounded-full overflow-hidden border border-slate-200 bg-white shrink-0">
                <img
                  src={company.logoUrl}
                  alt={company.companyName}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold tracking-tight text-slate-900 truncate">
                  {company.companyName}
                </div>
                <div className="text-[11px] font-mono text-slate-500 truncate">
                  {company.subsidiaryName} portfolio
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onBackToMarket}
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Store className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{company.subsidiaryName}</span>
            </button>
            <button
              type="button"
              onClick={onOpenTeamPanel}
              className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer"
            >
              Jamoa paneli
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-5 sm:px-8 py-10 sm:py-14 space-y-14">
        {loading ? (
          <div className="py-24 flex items-center justify-center gap-2.5 text-sm text-slate-500">
            <Loader2 className="w-5 h-5 animate-spin text-slate-900" />
            <span>Sahifa yuklanmoqda...</span>
          </div>
        ) : username ? (
          /* ================= INDIVIDUAL FOUNDER / MEMBER PAGE ================= */
          error || !activeMember ? (
            <div className="max-w-lg mx-auto bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-4">
              <h1 className="text-xl font-semibold text-slate-900">Profil topilmadi</h1>
              <p className="text-sm text-slate-500">
                {error || "Bu sahifa mavjud emas yoki egasi tomonidan yashirilgan."}
              </p>
              <button
                type="button"
                onClick={() => onNavigateGroup(null)}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Barcha asoschilarga qaytish</span>
              </button>
            </div>
          ) : (
            <div className="max-w-4xl mx-auto space-y-10">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onNavigateGroup(null)}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{company.companyName} × {company.subsidiaryName} jamoasi</span>
                </button>
                <button
                  type="button"
                  onClick={() => copyShareUrl(`/group/${activeMember.username}`)}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedPath === `/group/${activeMember.username}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Havola nusxalandi</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Havolani nusxalash</span>
                    </>
                  )}
                </button>
              </div>

              {/* Hero Profile Card */}
              <section className="bg-white border border-slate-200 rounded-3xl p-7 sm:p-10 space-y-7">
                <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                  <AvatarCircle
                    src={activeMember.avatarUrl}
                    name={activeMember.displayName}
                    size="xl"
                  />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-indigo-700">
                      <span>{ROLE_LABELS[activeMember.role] || activeMember.role}</span>
                      <span className="text-slate-300">·</span>
                      <span className="text-slate-600">{activeMember.department}</span>
                    </div>
                    <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-slate-900">
                      {activeMember.displayName}
                    </h1>
                    <p className="text-base text-slate-600">{activeMember.title}</p>
                    {activeMember.statusNote && (
                      <p className="text-xs font-medium text-emerald-700 pt-1">
                        Joriy yo‘nalish: {activeMember.statusNote}
                      </p>
                    )}

                    <div className="pt-2 flex flex-wrap items-center gap-2.5">
                      {activeMember.telegramUsername && (
                        <a
                          href={`https://t.me/${activeMember.telegramUsername.replace(/^@/, "")}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>@{activeMember.telegramUsername.replace(/^@/, "")}</span>
                        </a>
                      )}
                      {activeMember.websiteUrl && (
                        <a
                          href={activeMember.websiteUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
                        >
                          <Globe className="w-3.5 h-3.5" />
                          <span>Veb-sahifa</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                {activeMember.founderQuote && (
                  <blockquote className="pt-6 border-t border-slate-200 flex items-start gap-3">
                    <Quote className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
                    <p className="text-lg sm:text-xl font-medium text-slate-900 leading-relaxed">
                      “{activeMember.founderQuote}”
                    </p>
                  </blockquote>
                )}

                {activeMember.bio && (
                  <p className="text-sm text-slate-700 leading-relaxed max-w-2xl">
                    {activeMember.bio}
                  </p>
                )}

                <div className="pt-5 border-t border-slate-100 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                  <span className="font-medium text-slate-800">
                    {company.companyName} · {company.subsidiaryName}
                  </span>
                  <span className="font-mono">@{activeMember.username}</span>
                  <span>/group/{activeMember.username}</span>
                </div>
              </section>

              {/* Member Public Journal & Commentary */}
              <section className="space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {activeMember.journalTitle || "Ochiq sharhlar va jurnal"}
                  </h2>
                  <span className="text-xs font-mono text-slate-500 tabular-nums">
                    {entries.length} ta yozuv
                  </span>
                </div>

                {entries.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
                    Hozircha ommaviy sharh yoki jurnal yozuvi chop etilmagan.
                  </div>
                ) : (
                  <div className="space-y-4">
                    {entries.map((entry) => (
                      <article
                        key={entry.id}
                        className="bg-white border border-slate-200 rounded-2xl p-6 space-y-2.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-medium text-indigo-700">
                            {CATEGORY_LABELS[entry.category] || entry.category}
                          </span>
                          <span className="font-mono tabular-nums">{entry.entryDate}</span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">{entry.title}</h3>
                        <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                          {entry.body}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )
        ) : (
          /* ================= MAIN /group PORTFOLIO & FOUNDERS PAGE ================= */
          <>
            {/* Flagship Holding Hero */}
            <section className="bg-white border border-slate-200 rounded-3xl overflow-hidden">
              <div className="p-8 sm:p-12 lg:p-14 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full overflow-hidden border border-slate-200 bg-white shrink-0">
                      <img
                        src={company.logoUrl}
                        alt={company.companyName}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div>
                      <div className="text-xs font-medium text-indigo-700">
                        Bosh kompaniya · Portfolio
                      </div>
                      <div className="text-sm font-mono text-slate-600">
                        {company.domain}
                        {company.legalEntity ? ` · ${company.legalEntity}` : ""}
                      </div>
                    </div>
                  </div>

                  <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight text-slate-900 leading-[1.08]">
                    {company.companyName} & {company.subsidiaryName}
                  </h1>
                  <p className="text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
                    {company.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={onBackToMarket}
                      className="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Store className="w-4 h-4" />
                      <span>{company.subsidiaryName} do‘koniga o‘tish</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => copyShareUrl("/group")}
                      className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-xs sm:text-sm font-medium inline-flex items-center gap-2 cursor-pointer"
                    >
                      {copiedPath === "/group" ? (
                        <>
                          <Check className="w-4 h-4 text-emerald-600" />
                          <span>Havola nusxalandi</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Portfolio havolasi</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Flagship Subsidiary Card */}
                <div className="lg:col-span-5">
                  <div className="rounded-2xl bg-[#0F172A] text-white p-6 sm:p-8 space-y-6">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-indigo-300">Asosiy bo‘linma</span>
                      <span className="text-xs font-mono text-slate-400">
                        est. {company.foundedYear}
                      </span>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="h-14 px-3 rounded-xl bg-white flex items-center justify-center shrink-0">
                        <img
                          src="/assets/aistudio/sweetmarket_logo_trimmed.png"
                          alt={company.subsidiaryName}
                          className="h-9 w-auto object-contain"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="text-lg font-semibold truncate">
                          {company.subsidiaryName}
                        </div>
                        <div className="text-xs font-mono text-slate-300 truncate">
                          a {company.companyName} company
                        </div>
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 leading-relaxed">
                      Shirinliklar, qandolat mahsulotlari va maxsus buyurtmalarni birlashtiruvchi
                      zamonaviy marketplace ekotizimi.
                    </p>
                    <div className="pt-4 border-t border-white/10 flex items-center justify-between text-xs text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-slate-400" />
                        {company.headquarters}
                      </span>
                      <span className="font-mono text-indigo-300">{company.subsidiaryDomain}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Real Stats Strip */}
              <div className="border-t border-slate-200 grid grid-cols-2 md:grid-cols-4 divide-y md:divide-y-0 md:divide-x divide-slate-200 bg-[#F8FAFC]">
                {[
                  { label: "Asoschilar va jamoa", value: stats.memberCount },
                  { label: "Ochiq sharh va yozuvlar", value: stats.publicNotesCount },
                  { label: "Hamkor restoranlar", value: stats.activeRestaurantsCount },
                  { label: "Faol mahsulotlar", value: stats.activeProductsCount },
                ].map((item) => (
                  <div key={item.label} className="p-5 sm:p-6">
                    <div className="text-2xl sm:text-3xl font-semibold tabular-nums text-slate-900">
                      {item.value}
                    </div>
                    <div className="text-xs text-slate-500 mt-1">{item.label}</div>
                  </div>
                ))}
              </div>
            </section>

            {/* Founders & Team Cards */}
            <section className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                    Asoschilar va jamoa
                  </h2>
                  <p className="text-sm text-slate-500 mt-1">
                    Har bir a’zoning shaxsiy internet sahifasi, profili va fikrlari
                  </p>
                </div>
                <span className="text-xs font-mono text-slate-500 tabular-nums">
                  {members.length} ta ochiq profil
                </span>
              </div>

              {members.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
                  <p className="text-sm font-medium text-slate-800">
                    Hozircha ommaviy asoschilar profili qo‘shilmagan.
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    Jamoa panelida (`/team`) a’zo qo‘shilib, profilda “Internetda ochiq profil”
                    yoqilgach, bu yerda har birining alohida sahifasi ko‘rinadi.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {members.map((m) => (
                    <article
                      key={m.id}
                      className="bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-6 flex flex-col justify-between gap-5 transition"
                    >
                      <div className="space-y-4">
                        <div className="flex items-center gap-4">
                          <AvatarCircle src={m.avatarUrl} name={m.displayName} size="lg" />
                          <div className="min-w-0">
                            <div className="text-[11px] font-medium text-indigo-700">
                              {ROLE_LABELS[m.role] || m.role}
                            </div>
                            <h3 className="text-base font-semibold text-slate-900 truncate">
                              {m.displayName}
                            </h3>
                            <p className="text-xs text-slate-500 truncate">
                              {m.title} · {m.department}
                            </p>
                          </div>
                        </div>

                        {m.founderQuote ? (
                          <p className="text-sm text-slate-800 leading-relaxed border-l-2 border-indigo-200 pl-3">
                            “{m.founderQuote}”
                          </p>
                        ) : m.bio ? (
                          <p className="text-xs text-slate-600 leading-relaxed line-clamp-3">
                            {m.bio}
                          </p>
                        ) : null}
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-xs text-slate-500 min-w-0">
                          {m.telegramUsername && (
                            <a
                              href={`https://t.me/${m.telegramUsername.replace(/^@/, "")}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="hover:text-slate-900 font-mono truncate"
                            >
                              @{m.telegramUsername.replace(/^@/, "")}
                            </a>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigateGroup(m.username)}
                          className="text-xs font-medium text-slate-900 hover:text-indigo-700 inline-flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <span>Sahifani ochish</span>
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Public Founder Notes & Commentary */}
            <section className="space-y-6">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
                  Asoschilar sharhlari va ochiq jurnal
                </h2>
                <p className="text-sm text-slate-500 mt-1">
                  Ekotizim rivoji, yangiliklar va jamoa mulohazalari
                </p>
              </div>

              {entries.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
                  <BookOpen className="w-5 h-5 text-slate-400 mx-auto" />
                  <p className="text-sm text-slate-500">
                    Hozircha ommaviy jurnal yozuvlari e’lon qilinmagan.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {entries.map((entry) => (
                    <article
                      key={entry.id}
                      className="bg-white border border-slate-200 rounded-2xl p-6 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="font-medium text-indigo-700">
                            {CATEGORY_LABELS[entry.category] || entry.category}
                          </span>
                          <span className="font-mono tabular-nums">{entry.entryDate}</span>
                        </div>
                        <h3 className="text-base font-semibold text-slate-900">{entry.title}</h3>
                        <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-wrap line-clamp-4">
                          {entry.body}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => onNavigateGroup(entry.authorUsername)}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
                        >
                          <AvatarCircle
                            src={entry.authorAvatarUrl}
                            name={entry.authorName}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-slate-900 group-hover:text-indigo-700 truncate">
                              {entry.authorName}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {entry.authorDepartment}
                            </div>
                          </div>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Clean Corporate Footer */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-slate-900">{company.companyName}</span>
            <span>·</span>
            <span>{company.subsidiaryName} — a {company.companyName} company</span>
          </div>
          <div className="flex items-center gap-4 font-mono">
            <span>{company.domain}</span>
            <span>{company.subsidiaryDomain}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
