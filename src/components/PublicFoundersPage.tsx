import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Clock,
  Copy,
  Globe,
  Instagram,
  Linkedin,
  Loader2,
  Mail,
  MapPin,
  Phone,
  Send,
  Youtube,
} from "lucide-react";
import heroArchitectureImg from "../assets/images/wentric_architecture_hero_1797715476923.jpg";
import GroupMemberDashboard from "./GroupMemberDashboard";
import { applyPageSeo, buildGroupJsonLd, clampSeoText } from "../lib/seoClient";

export interface PublicCompany {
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
  instagramUrl?: string | null;
  telegramUrl?: string | null;
  linkedinUrl?: string | null;
  youtubeUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  contactAddress?: string | null;
  workingHours?: string | null;
}

export interface PublicMember {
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
  telegramUsername?: string | null;
  entryCount?: number;
}

export interface PublicJournalEntry {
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

export interface PublicTariff {
  id: number;
  name: string;
  priceLabel: string;
  billingNote?: string | null;
  summary?: string | null;
  featuresJson: string[];
  isFeatured: boolean;
}

export interface PublicAnnouncement {
  id: number;
  kind: "news" | "announcement" | "note";
  title: string;
  summary?: string | null;
  body: string;
  publishedDate: string;
  isPinned: boolean;
  authorMemberId?: number | null;
  authorUsername: string;
  authorName: string;
  authorAvatarUrl?: string | null;
}

export interface PublicMemberBox {
  id: number;
  title: string;
  category: string;
  body: string;
  linkLabel?: string | null;
  linkUrl?: string | null;
  sortOrder: number;
}

interface PublicOverviewPayload {
  dbConnected: boolean;
  company: PublicCompany;
  members: PublicMember[];
  publicEntries: PublicJournalEntry[];
  tariffs: PublicTariff[];
  announcements: PublicAnnouncement[];
  stats: {
    memberCount: number;
    publicNotesCount: number;
    activeRestaurantsCount: number;
    activeProductsCount: number;
    tariffsCount: number;
    announcementsCount: number;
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
    "Wentric — zamonaviy raqamli xizmatlar, savdo platformalari va texnologik mahsulotlarni birlashtiruvchi bosh kompaniya. SweetMarket ushbu ekotizimning asosiy bo‘linmasi hisoblanadi.",
  legalEntity: null,
  logoUrl: "/assets/wentric-logo.jpg",
  subsidiaryName: "SweetMarket",
  subsidiaryDomain: "sweetmarket.uz",
  subsidiaryLogoUrl: "/assets/aistudio/sweetmarket_icon_trimmed.png",
  headquarters: "Toshkent, O‘zbekiston",
  foundedYear: "2026",
  instagramUrl: null,
  telegramUrl: null,
  linkedinUrl: null,
  youtubeUrl: null,
  contactEmail: null,
  contactPhone: null,
  contactAddress: null,
  workingHours: null,
};

const ROLE_LABELS: Record<string, string> = {
  owner: "Asoschi va Rahbar",
  strategist: "Strategiya",
  manager: "Boshqaruv",
  viewer: "Jamoa a’zosi",
};

const KIND_LABELS: Record<string, string> = {
  news: "Yangilik",
  announcement: "E’lon",
  note: "Izoh",
};

const JOURNAL_CATEGORY_LABELS: Record<string, string> = {
  update: "Yangilanish",
  decision: "Qaror",
  blocker: "Muhim",
  idea: "Fikr",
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
      className={`${cls} rounded-full overflow-hidden border border-[#E5E0D8] bg-[#141413] text-[#F8F6F2] font-display flex items-center justify-center shrink-0`}
    >
      {src && !failed ? (
        <img
          src={src}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}

function SocialLinksRow({
  instagramUrl,
  telegramUrl,
  linkedinUrl,
  youtubeUrl,
  websiteUrl,
  contactPhone,
  contactEmail,
  compact = false,
}: {
  instagramUrl?: string | null;
  telegramUrl?: string | null;
  linkedinUrl?: string | null;
  youtubeUrl?: string | null;
  websiteUrl?: string | null;
  contactPhone?: string | null;
  contactEmail?: string | null;
  compact?: boolean;
}) {
  const items = [
    instagramUrl
      ? { href: instagramUrl, label: "Instagram", icon: Instagram, external: true }
      : null,
    telegramUrl ? { href: telegramUrl, label: "Telegram", icon: Send, external: true } : null,
    linkedinUrl ? { href: linkedinUrl, label: "LinkedIn", icon: Linkedin, external: true } : null,
    youtubeUrl ? { href: youtubeUrl, label: "YouTube", icon: Youtube, external: true } : null,
    websiteUrl ? { href: websiteUrl, label: "Veb-sayt", icon: Globe, external: true } : null,
    contactPhone
      ? { href: `tel:${contactPhone.replace(/[^\d+]/g, "")}`, label: contactPhone, icon: Phone, external: false }
      : null,
    contactEmail
      ? { href: `mailto:${contactEmail}`, label: contactEmail, icon: Mail, external: false }
      : null,
  ].filter(Boolean) as Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    external: boolean;
  }>;

  if (items.length === 0) return null;

  if (compact) {
    return (
      <div className="flex items-center gap-2.5">
        {items.slice(0, 5).map((item) => {
          const Icon = item.icon;
          return (
            <a
              key={item.label}
              href={item.href}
              target={item.external ? "_blank" : undefined}
              rel={item.external ? "noopener noreferrer" : undefined}
              title={item.label}
              aria-label={item.label}
              className="w-8 h-8 rounded-full border border-[#E5E0D8] flex items-center justify-center text-[#57534E] hover:text-[#141413] hover:border-[#141413] transition-colors"
            >
              <Icon className="w-3.5 h-3.5" />
            </a>
          );
        })}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <a
            key={item.label}
            href={item.href}
            target={item.external ? "_blank" : undefined}
            rel={item.external ? "noopener noreferrer" : undefined}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-sm border border-[#D8D1C5] bg-white text-xs font-medium text-[#1C1917] hover:border-[#141413] hover:bg-[#141413] hover:text-[#F8F6F2] transition-colors whitespace-nowrap shrink-0"
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{item.label}</span>
          </a>
        );
      })}
    </div>
  );
}

function ContactInquiryForm({
  targetMemberUsername,
  heading,
  subtitle,
}: {
  targetMemberUsername?: string | null;
  heading: string;
  subtitle: string;
}) {
  const [fullName, setFullName] = useState("");
  const [contact, setContact] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!fullName.trim() || !contact.trim() || !message.trim()) {
      setFeedback({ type: "err", text: "Iltimos, ism, aloqa manzili va xabar matnini kiriting." });
      return;
    }
    setSending(true);
    try {
      const res = await fetch("/api/team/public/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          contact: contact.trim(),
          subject: subject.trim() || undefined,
          message: message.trim(),
          targetMemberUsername: targetMemberUsername || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Murojaatni yuborib bo‘lmadi." });
        setSending(false);
        return;
      }
      setFullName("");
      setContact("");
      setSubject("");
      setMessage("");
      setFeedback({
        type: "ok",
        text: "Murojaatingiz qabul qilindi. Tez orada siz bilan bog‘lanamiz.",
      });
    } catch {
      setFeedback({ type: "err", text: "Server bilan aloqa o‘rnatib bo‘lmadi." });
    } finally {
      setSending(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-white border border-[#E5E0D8] p-7 sm:p-9 space-y-5"
    >
      <div>
        <h3 className="font-display text-2xl font-medium tracking-tight text-[#141413]">
          {heading}
        </h3>
        <p className="text-sm text-[#57534E] mt-1.5 leading-relaxed">{subtitle}</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1.5">Ism va familiya</label>
          <input
            type="text"
            required
            maxLength={100}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Ismingiz"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none text-[#141413] placeholder:text-[#A8A29E]"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-[#44403C] mb-1.5">
            Telefon, Telegram yoki email
          </label>
          <input
            type="text"
            required
            maxLength={140}
            value={contact}
            onChange={(e) => setContact(e.target.value)}
            placeholder="+998 90 ... yoki @username"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none text-[#141413] placeholder:text-[#A8A29E]"
          />
        </div>
      </div>

      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1.5">Mavzu (ixtiyoriy)</label>
        <input
          type="text"
          maxLength={140}
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Hamkorlik, taklif yoki savol"
          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none text-[#141413] placeholder:text-[#A8A29E]"
        />
      </div>

      <div>
        <label className="block text-xs font-medium text-[#44403C] mb-1.5">Xabar matni</label>
        <textarea
          rows={4}
          required
          maxLength={2000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Murojaatingizni qisqacha bayon eting..."
          className="w-full px-3.5 py-2.5 text-sm bg-[#FAFAF8] border border-[#D8D1C5] focus:border-[#141413] focus:outline-none text-[#141413] placeholder:text-[#A8A29E] resize-none"
        />
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 text-xs border ${
            feedback.type === "ok"
              ? "bg-[#F4F7F4] border-[#C6D4C6] text-[#1E3A24]"
              : "bg-[#FBF3F2] border-[#E4C2BE] text-[#7A271A]"
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="pt-1">
        <button
          type="submit"
          disabled={sending}
          className="px-6 py-3 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium tracking-wide inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          {sending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          <span>{sending ? "Yuborilmoqda..." : "Murojaat yuborish"}</span>
        </button>
      </div>
    </form>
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
  const [tariffs, setTariffs] = useState<PublicTariff[]>([]);
  const [announcements, setAnnouncements] = useState<PublicAnnouncement[]>([]);
  const [activeMember, setActiveMember] = useState<PublicMember | null>(null);
  const [memberAnnouncements, setMemberAnnouncements] = useState<PublicAnnouncement[]>([]);
  const [memberBoxes, setMemberBoxes] = useState<PublicMemberBox[]>([]);
  const [stats, setStats] = useState({
    memberCount: 0,
    publicNotesCount: 0,
    activeRestaurantsCount: 0,
    activeProductsCount: 0,
    tariffsCount: 0,
    announcementsCount: 0,
  });
  const [newsFilter, setNewsFilter] = useState<"all" | "news" | "announcement" | "note">("all");
  const [error, setError] = useState<string | null>(null);
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [dashboardOpen, setDashboardOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setActiveMember(null);
    setMemberBoxes([]);

    const url = username
      ? `/api/team/public/members/${encodeURIComponent(username)}`
      : "/api/team/public/overview";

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
          setMemberAnnouncements(
            Array.isArray(data.memberAnnouncements) ? data.memberAnnouncements : []
          );
          setMemberBoxes(Array.isArray(data.boxes) ? data.boxes : []);
        } else {
          const payload = data as PublicOverviewPayload;
          setMembers(Array.isArray(payload.members) ? payload.members : []);
          setEntries(Array.isArray(payload.publicEntries) ? payload.publicEntries : []);
          setTariffs(Array.isArray(payload.tariffs) ? payload.tariffs : []);
          setAnnouncements(Array.isArray(payload.announcements) ? payload.announcements : []);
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
  }, [username, refreshTick]);

  useEffect(() => {
    const companyName = company.companyName || "Wentric";
    if (username && activeMember) {
      const pagePath = `/group/${encodeURIComponent(activeMember.username)}`;
      const title = clampSeoText(
        `${activeMember.displayName} – ${activeMember.title} | ${companyName}`,
        60
      );
      const description = clampSeoText(
        activeMember.bio ||
          `${activeMember.displayName} — ${companyName} jamoasi a'zosi (${activeMember.department}).`,
        160
      );
      applyPageSeo({
        title,
        description,
        canonicalPath: pagePath,
        keywords: `${companyName}, ${activeMember.displayName}, ${activeMember.title}, SweetMarket jamoa`,
        ogType: "profile",
        imageUrl: activeMember.avatarUrl,
        jsonLd: buildGroupJsonLd({
          companyName,
          description,
          member: activeMember,
        }),
      });
    } else if (username && error) {
      applyPageSeo({
        title: clampSeoText(`Jamoa a'zosi topilmadi | ${companyName}`, 60),
        description: clampSeoText(
          `${companyName} bosh kompaniyasi va ${company.subsidiaryName} jamoasi rasmiy sahifasi.`,
          160
        ),
        canonicalPath: "/group",
        robots: "noindex, follow",
        jsonLd: buildGroupJsonLd({ companyName }),
      });
    } else {
      const title = clampSeoText(`${companyName} — ${company.subsidiaryName} Jamoasi`, 60);
      const description = clampSeoText(
        company.description ||
          `${companyName} bosh kompaniyasi, ${company.subsidiaryName} yo'nalishi, jamoa, tariflar, yangiliklar va rasmiy aloqa sahifasi.`,
        160
      );
      applyPageSeo({
        title,
        description,
        canonicalPath: username ? `/group/${encodeURIComponent(username)}` : "/group",
        keywords: `${companyName}, ${company.subsidiaryName}, jamoa, tariflar, aloqa`,
        ogType: "website",
        jsonLd: buildGroupJsonLd({
          companyName,
          description,
          members: members.map((m) => ({
            username: m.username,
            displayName: m.displayName,
            title: m.title,
          })),
        }),
      });
    }
  }, [
    activeMember,
    company.companyName,
    company.description,
    company.subsidiaryName,
    error,
    members,
    username,
  ]);

  const copyShareUrl = (path: string) => {
    const full = `${window.location.origin}${path}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(full).catch(() => {});
    }
    setCopiedPath(path);
    setTimeout(() => setCopiedPath(null), 2200);
  };

  const scrollToSection = (id: string) => {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const combinedFeed = useMemo(() => {
    const aItems = announcements.map((a) => ({
      id: `a-${a.id}`,
      kind: a.kind,
      title: a.title,
      summary: a.summary || null,
      body: a.body,
      date: a.publishedDate,
      isPinned: a.isPinned,
      authorName: a.authorName,
      authorUsername: a.authorUsername,
      authorAvatarUrl: a.authorAvatarUrl || null,
    }));
    const jItems = entries.map((e) => ({
      id: `j-${e.id}`,
      kind: "note" as const,
      title: e.title,
      summary: JOURNAL_CATEGORY_LABELS[e.category] || null,
      body: e.body,
      date: e.entryDate,
      isPinned: false,
      authorName: e.authorName,
      authorUsername: e.authorUsername,
      authorAvatarUrl: e.authorAvatarUrl || null,
    }));
    const merged = [...aItems, ...jItems].sort((x, y) => {
      if (x.isPinned !== y.isPinned) return x.isPinned ? -1 : 1;
      return (y.date || "").localeCompare(x.date || "");
    });
    if (newsFilter === "all") return merged;
    return merged.filter((item) => item.kind === newsFilter);
  }, [announcements, entries, newsFilter]);

  const hasCompanyContacts = Boolean(
    company.instagramUrl ||
      company.telegramUrl ||
      company.linkedinUrl ||
      company.youtubeUrl ||
      company.contactEmail ||
      company.contactPhone ||
      company.contactAddress ||
      company.workingHours
  );

  return (
    <div className="min-h-screen bg-[#F8F6F2] text-[#141413] flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 bg-[#F8F6F2]/92 backdrop-blur-md border-b border-[#E5E0D8]">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text wordmark */}
          <button
            type="button"
            onClick={() => onNavigateGroup(null)}
            className="font-display text-xl font-semibold tracking-tight text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {company.companyName}
          </button>

          {/* Zone 2: 5 single-line text nav links */}
          {!username ? (
            <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#57534E]">
              <button
                type="button"
                onClick={() => scrollToSection("kompaniya")}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Kompaniya
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("jamoa")}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Jamoa
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("tariflar")}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Tariflar
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("yangiliklar")}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Yangiliklar
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("aloqa")}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Aloqa
              </button>
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#57534E]">
              <button
                type="button"
                onClick={() => onNavigateGroup(null)}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Barcha jamoa
              </button>
              <button
                type="button"
                onClick={onBackToMarket}
                className="hover:text-[#141413] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {company.subsidiaryName}
              </button>
            </nav>
          )}

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setDashboardOpen(true)}
              className="px-4 py-2 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              O‘z dashboardim
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full">
        {loading ? (
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-32 flex items-center justify-center gap-3 text-sm text-[#57534E]">
            <Loader2 className="w-5 h-5 animate-spin text-[#141413]" />
            <span>Yuklanmoqda...</span>
          </div>
        ) : username ? (
          /* ================= INDIVIDUAL EXECUTIVE / MEMBER PAGE ================= */
          error || !activeMember ? (
            <div className="max-w-lg mx-auto px-5 py-28 text-center space-y-5">
              <h1 className="font-display text-3xl font-medium text-[#141413]">
                Sahifa topilmadi
              </h1>
              <p className="text-sm text-[#57534E] leading-relaxed">
                {error || "Bu profil mavjud emas yoki egasi tomonidan yashirilgan."}
              </p>
              <a
                href="/group"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  onNavigateGroup(null);
                }}
                className="px-5 py-2.5 bg-[#141413] text-[#F8F6F2] text-xs font-medium inline-flex items-center gap-2 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{company.companyName} sahifasiga qaytish</span>
              </a>
            </div>
          ) : (
            <div className="max-w-5xl mx-auto px-5 sm:px-8 py-12 sm:py-16 space-y-16">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E0D8] pb-5">
                <a
                  href="/group"
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                    e.preventDefault();
                    onNavigateGroup(null);
                  }}
                  className="text-xs font-medium text-[#57534E] hover:text-[#141413] inline-flex items-center gap-2 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{company.companyName} jamoasi</span>
                </a>
                <button
                  type="button"
                  onClick={() => copyShareUrl(`/group/${activeMember.username}`)}
                  className="text-xs font-medium text-[#44403C] hover:text-[#141413] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedPath === `/group/${activeMember.username}` ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-[#1E3A24]" />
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

              {/* Member Hero */}
              <section className="grid grid-cols-1 md:grid-cols-12 gap-10 items-start">
                <div className="md:col-span-4 flex flex-col items-start gap-5">
                  <AvatarCircle
                    src={activeMember.avatarUrl}
                    name={activeMember.displayName}
                    size="xl"
                  />
                  <div className="space-y-1 text-xs text-[#57534E]">
                    <div className="font-medium text-[#7C6238]">
                      {ROLE_LABELS[activeMember.role] || activeMember.role}
                    </div>
                    <div>{activeMember.department}</div>
                    <div className="font-mono-num text-[#78716C] pt-1">
                      @{activeMember.username}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-8 space-y-6">
                  <div>
                    <h1 className="font-display text-4xl sm:text-5xl font-medium tracking-tight text-[#141413] text-balance leading-[1.08]">
                      {activeMember.displayName}
                    </h1>
                    <p className="text-lg text-[#57534E] mt-2">{activeMember.title}</p>
                  </div>

                  {activeMember.statusNote && (
                    <p className="text-xs text-[#7C6238]">
                      Joriy yo‘nalish · {activeMember.statusNote}
                    </p>
                  )}

                  {activeMember.bio && (
                    <p className="text-base text-[#292524] leading-[1.75] max-w-2xl">
                      {activeMember.bio}
                    </p>
                  )}

                  {activeMember.founderQuote && (
                    <blockquote className="py-6 border-y border-[#E5E0D8]">
                      <p className="font-display italic text-2xl sm:text-3xl text-[#1C1917] leading-snug text-balance">
                        “{activeMember.founderQuote}”
                      </p>
                    </blockquote>
                  )}

                  <div className="space-y-3">
                    <div className="text-xs font-medium text-[#78716C]">Bog‘lanish va tarmoqlar</div>
                    <SocialLinksRow
                      instagramUrl={activeMember.instagramUrl}
                      telegramUrl={
                        activeMember.telegramUsername
                          ? `https://t.me/${activeMember.telegramUsername.replace(/^@/, "")}`
                          : null
                      }
                      linkedinUrl={activeMember.linkedinUrl}
                      youtubeUrl={activeMember.youtubeUrl}
                      websiteUrl={activeMember.websiteUrl}
                      contactPhone={activeMember.contactPhone}
                      contactEmail={activeMember.contactEmail}
                    />
                    {!activeMember.instagramUrl &&
                      !activeMember.telegramUsername &&
                      !activeMember.linkedinUrl &&
                      !activeMember.youtubeUrl &&
                      !activeMember.websiteUrl &&
                      !activeMember.contactPhone &&
                      !activeMember.contactEmail && (
                        <p className="text-xs text-[#78716C]">
                          Aloqa tarmoqlari hali kiritilmagan.
                        </p>
                      )}
                  </div>
                </div>
              </section>

              {/* Member Custom Boxes (Sahifa qutilari) */}
              {memberBoxes.length > 0 && (
                <section className="space-y-6 border-t border-[#E5E0D8] pt-12">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#141413]">
                      Yo‘nalish va bo‘limlar
                    </h2>
                    <span className="text-xs font-mono-num text-[#78716C]">
                      {memberBoxes.length} ta quti
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    {memberBoxes.map((box) => {
                      const safeHref =
                        box.linkUrl && /^https?:\/\//i.test(box.linkUrl) ? box.linkUrl : null;
                      return (
                        <article
                          key={box.id}
                          className="bg-white border border-[#E5E0D8] p-7 flex flex-col justify-between gap-5"
                        >
                          <div className="space-y-2.5">
                            <div className="text-xs font-medium text-[#7C6238]">
                              {box.category}
                            </div>
                            <h3 className="font-display text-xl font-medium text-[#141413]">
                              {box.title}
                            </h3>
                            <p className="text-sm text-[#44403C] leading-[1.7] whitespace-pre-wrap">
                              {box.body}
                            </p>
                          </div>
                          {safeHref && (
                            <div className="pt-2">
                              <a
                                href={safeHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#141413] hover:text-[#7C6238] border-b border-[#D8D1C5] hover:border-[#7C6238] pb-0.5 transition-colors"
                              >
                                <span>{box.linkLabel || "Batafsil"}</span>
                                <ArrowUpRight className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          )}
                        </article>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Member Publications & Notes */}
              {(memberAnnouncements.length > 0 || entries.length > 0) && (
                <section className="space-y-6 border-t border-[#E5E0D8] pt-12">
                  <div className="flex items-baseline justify-between gap-4">
                    <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#141413]">
                      {activeMember.journalTitle || "Yangiliklar va izohlar"}
                    </h2>
                    <span className="text-xs font-mono-num text-[#78716C]">
                      {memberAnnouncements.length + entries.length} ta yozuv
                    </span>
                  </div>

                  <div className="divide-y divide-[#E5E0D8] border-y border-[#E5E0D8]">
                    {memberAnnouncements.map((item) => (
                      <article key={`ma-${item.id}`} className="py-7 space-y-2.5 max-w-3xl">
                        <div className="flex items-center gap-2 text-xs text-[#78716C]">
                          <span className="text-[#7C6238] font-medium">
                            {KIND_LABELS[item.kind] || item.kind}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{item.publishedDate}</span>
                        </div>
                        <h3 className="font-display text-xl font-medium text-[#141413]">
                          {item.title}
                        </h3>
                        <p className="text-sm text-[#44403C] leading-[1.75] whitespace-pre-wrap">
                          {item.body}
                        </p>
                      </article>
                    ))}
                    {entries.map((entry) => (
                      <article key={`me-${entry.id}`} className="py-7 space-y-2.5 max-w-3xl">
                        <div className="flex items-center gap-2 text-xs text-[#78716C]">
                          <span className="text-[#7C6238] font-medium">
                            {JOURNAL_CATEGORY_LABELS[entry.category] || "Izoh"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-num">{entry.entryDate}</span>
                        </div>
                        <h3 className="font-display text-xl font-medium text-[#141413]">
                          {entry.title}
                        </h3>
                        <p className="text-sm text-[#44403C] leading-[1.75] whitespace-pre-wrap">
                          {entry.body}
                        </p>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* Direct Contact Form to this Member */}
              <section className="max-w-2xl">
                <ContactInquiryForm
                  targetMemberUsername={activeMember.username}
                  heading={`${activeMember.displayName}ga murojaat`}
                  subtitle={`Xabaringiz ${activeMember.displayName}ning Telegrami va saytdagi dashboard qutichasiga yetib boradi.`}
                />
              </section>
            </div>
          )
        ) : (
          /* ================= MAIN /group CORPORATE HOUSE PAGE ================= */
          <div>
            {/* 1. HERO SECTION */}
            <section id="kompaniya" className="max-w-6xl mx-auto px-5 sm:px-8 pt-12 pb-16 sm:pt-20 sm:pb-24">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-stretch">
                <div className="lg:col-span-6 flex flex-col justify-between gap-10">
                  <div className="space-y-6">
                    <div className="flex items-center gap-3.5">
                      <div className="w-11 h-11 rounded-full overflow-hidden border border-[#E5E0D8] bg-white shrink-0">
                        <img
                          src={company.logoUrl}
                          alt={company.companyName}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="text-xs text-[#57534E]">
                        <span className="text-[#7C6238] font-medium">Bosh kompaniya</span>
                        <span className="mx-2 text-[#C7BFB3]">·</span>
                        <span className="font-mono-num">{company.domain}</span>
                      </div>
                    </div>

                    <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-medium tracking-tight text-[#141413] leading-[1.06] text-balance">
                      {company.companyName}
                    </h1>
                    <p className="font-display italic text-xl sm:text-2xl text-[#57534E] leading-snug max-w-lg text-balance">
                      {company.tagline}
                    </p>
                    <p className="text-[15px] text-[#44403C] leading-[1.75] max-w-lg">
                      {company.description}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-5 pt-2">
                    <button
                      type="button"
                      onClick={() => scrollToSection("aloqa")}
                      className="px-6 py-3 bg-[#141413] hover:bg-[#2A2926] text-[#F8F6F2] text-xs font-medium tracking-wide transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Bog‘lanish
                    </button>
                    <button
                      type="button"
                      onClick={onBackToMarket}
                      className="text-xs font-medium text-[#1C1917] hover:text-[#7C6238] inline-flex items-center gap-1.5 border-b border-[#C7BFB3] hover:border-[#7C6238] pb-0.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>{company.subsidiaryName} platformasi</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Right: Refined Architectural Hero Image */}
                <div className="lg:col-span-6 flex flex-col gap-2.5">
                  <div className="relative flex-1 min-h-[280px] lg:min-h-[420px] overflow-hidden border border-[#E5E0D8] bg-[#EBE6DF]">
                    {!heroImgFailed ? (
                      <img
                        src={heroArchitectureImg}
                        alt={`${company.companyName} qarorgohi`}
                        onError={() => setHeroImgFailed(true)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-[#EBE6DF] text-[#57534E] font-display text-2xl">
                        {company.companyName}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center justify-between text-xs text-[#78716C]">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      {company.headquarters}
                    </span>
                    <span className="font-mono-num">
                      {company.legalEntity ? `${company.legalEntity} · ` : ""}est. {company.foundedYear}
                    </span>
                  </div>
                </div>
              </div>

              {/* Institutional Utility & Facts Strip */}
              <div className="mt-14 pt-8 border-t border-b border-[#E5E0D8] pb-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
                <div>
                  <div className="font-display text-3xl font-medium text-[#141413] font-mono-num">
                    {company.foundedYear}
                  </div>
                  <div className="text-xs text-[#57534E] mt-1">Tashkil topgan yil</div>
                </div>
                <div>
                  <div className="font-display text-3xl font-medium text-[#141413] font-mono-num">
                    {stats.memberCount}
                  </div>
                  <div className="text-xs text-[#57534E] mt-1">Rahbariyat va jamoa</div>
                </div>
                <div>
                  <div className="font-display text-3xl font-medium text-[#141413] font-mono-num">
                    {stats.activeRestaurantsCount}
                  </div>
                  <div className="text-xs text-[#57534E] mt-1">Faol hamkorlar</div>
                </div>
                <div>
                  <div className="font-display text-3xl font-medium text-[#141413] font-mono-num">
                    {stats.activeProductsCount}
                  </div>
                  <div className="text-xs text-[#57534E] mt-1">Amaldagi mahsulotlar</div>
                </div>
              </div>

              {/* Holding → Subsidiary Quiet Row */}
              <div className="mt-10 grid grid-cols-1 md:grid-cols-12 gap-6 items-center bg-[#FFFFFF] border border-[#E5E0D8] p-7 sm:p-9">
                <div className="md:col-span-7 space-y-2">
                  <div className="text-xs text-[#7C6238] font-medium">Asosiy yo‘nalish</div>
                  <h2 className="font-display text-2xl sm:text-3xl font-medium text-[#141413]">
                    {company.subsidiaryName}
                  </h2>
                  <p className="text-sm text-[#57534E] leading-relaxed max-w-xl">
                    Qandolat ustalari, restoranlar va maxsus buyurtmalarni birlashtiruvchi raqamli
                    savdo platformasi — {company.companyName} ekotizimining asosiy loyihasi.
                  </p>
                </div>
                <div className="md:col-span-5 flex flex-col sm:flex-row md:flex-col lg:flex-row md:items-end lg:items-center justify-end gap-4">
                  <img
                    src="/assets/aistudio/sweetmarket_logo_trimmed.png"
                    alt={company.subsidiaryName}
                    className="h-10 w-auto object-contain"
                  />
                  <button
                    type="button"
                    onClick={onBackToMarket}
                    className="px-4 py-2 border border-[#141413] text-[#141413] hover:bg-[#141413] hover:text-[#F8F6F2] text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {company.subsidiaryDomain}
                  </button>
                </div>
              </div>
            </section>

            {/* 2. LEADERSHIP & TEAM */}
            <section id="jamoa" className="border-t border-[#E5E0D8] bg-white">
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24 space-y-12">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E0D8] pb-6">
                  <div>
                    <div className="text-xs text-[#7C6238] font-medium mb-2">01. Rahbariyat</div>
                    <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413]">
                      Asoschilar va jamoa
                    </h2>
                  </div>
                  <p className="text-sm text-[#57534E] max-w-sm">
                    Har bir a’zoning shaxsiy sahifasi, fikrlari va to‘g‘ridan-to‘g‘ri aloqa
                    tarmoqlari.
                  </p>
                </div>

                {members.length === 0 ? (
                  <div className="py-12 text-center space-y-2 border border-[#E5E0D8] bg-[#F8F6F2]">
                    <p className="text-sm font-medium text-[#292524]">
                      Hozircha ochiq jamoa profillari e’lon qilinmagan.
                    </p>
                    <p className="text-xs text-[#78716C] max-w-md mx-auto">
                      Jamoa panelida profil yaratilib, “Internetda ochiq profil” yoqilganda bu
                      yerda har bir a’zoning shaxsiy sahifasi ko‘rinadi.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-12">
                    {members.map((m) => (
                      <article
                        key={m.id}
                        className="flex flex-col justify-between gap-6 border-t border-[#E5E0D8] pt-7"
                      >
                        <div className="space-y-4">
                          <div className="flex items-center gap-4">
                            <AvatarCircle src={m.avatarUrl} name={m.displayName} size="lg" />
                            <div className="min-w-0">
                              <div className="text-xs text-[#7C6238] font-medium">
                                {ROLE_LABELS[m.role] || m.role}
                              </div>
                              <h3 className="font-display text-xl font-medium text-[#141413] truncate">
                                {m.displayName}
                              </h3>
                              <p className="text-xs text-[#57534E] truncate">
                                {m.title} · {m.department}
                              </p>
                            </div>
                          </div>

                          {m.founderQuote ? (
                            <p className="font-display italic text-[15px] text-[#292524] leading-relaxed">
                              “{m.founderQuote}”
                            </p>
                          ) : m.bio ? (
                            <p className="text-sm text-[#57534E] leading-relaxed line-clamp-3">
                              {m.bio}
                            </p>
                          ) : null}
                        </div>

                        <div className="space-y-4 pt-2">
                          <SocialLinksRow
                            instagramUrl={m.instagramUrl}
                            telegramUrl={
                              m.telegramUsername
                                ? `https://t.me/${m.telegramUsername.replace(/^@/, "")}`
                                : null
                            }
                            linkedinUrl={m.linkedinUrl}
                            youtubeUrl={m.youtubeUrl}
                            websiteUrl={m.websiteUrl}
                            contactPhone={m.contactPhone}
                            contactEmail={m.contactEmail}
                            compact
                          />
                          <div className="flex items-center justify-between pt-3 border-t border-[#F0ECE4]">
                            <span className="text-xs font-mono-num text-[#78716C]">
                              /group/{m.username}
                            </span>
                            <a
                              href={`/group/${encodeURIComponent(m.username)}`}
                              onClick={(e) => {
                                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                                e.preventDefault();
                                onNavigateGroup(m.username);
                              }}
                              className="text-xs font-medium text-[#141413] hover:text-[#7C6238] inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              <span>Sahifasi</span>
                              <ArrowUpRight className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 3. TARIFFS (Tariflar) */}
            <section id="tariflar" className="border-t border-[#E5E0D8] bg-[#F8F6F2]">
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24 space-y-12">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-[#E5E0D8] pb-6">
                  <div>
                    <div className="text-xs text-[#7C6238] font-medium mb-2">02. Hamkorlik</div>
                    <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413]">
                      Tariflar
                    </h2>
                  </div>
                  <p className="text-sm text-[#57534E] max-w-sm">
                    Biznesingiz hajmiga mos shaffof hamkorlik va xizmat ko‘rsatish shartlari.
                  </p>
                </div>

                {tariffs.length === 0 ? (
                  <div className="py-12 px-6 text-center space-y-2 border border-[#E5E0D8] bg-white">
                    <p className="text-sm font-medium text-[#292524]">
                      Tariflar ro‘yxati tez orada e’lon qilinadi.
                    </p>
                    <p className="text-xs text-[#78716C]">
                      Individual shartlar uchun quyidagi aloqa bo‘limi orqali murojaat qilishingiz
                      mumkin.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                    {tariffs.map((t) => (
                      <article
                        key={t.id}
                        className={`p-8 flex flex-col justify-between gap-8 border ${
                          t.isFeatured
                            ? "bg-[#141413] border-[#141413] text-[#F8F6F2]"
                            : "bg-white border-[#E5E0D8] text-[#141413]"
                        }`}
                      >
                        <div className="space-y-5">
                          <div className="space-y-1.5">
                            {t.isFeatured && (
                              <div className="text-xs font-medium text-[#C8A972]">Tavsiya etilgan</div>
                            )}
                            <h3 className="font-display text-2xl font-medium">{t.name}</h3>
                            {t.summary && (
                              <p
                                className={`text-sm leading-relaxed ${
                                  t.isFeatured ? "text-[#C7C2BA]" : "text-[#57534E]"
                                }`}
                              >
                                {t.summary}
                              </p>
                            )}
                          </div>

                          <div
                            className={`py-5 border-y ${
                              t.isFeatured ? "border-white/15" : "border-[#E5E0D8]"
                            }`}
                          >
                            <div className="font-display text-3xl font-medium font-mono-num">
                              {t.priceLabel}
                            </div>
                            {t.billingNote && (
                              <div
                                className={`text-xs mt-1 ${
                                  t.isFeatured ? "text-[#A8A29E]" : "text-[#78716C]"
                                }`}
                              >
                                {t.billingNote}
                              </div>
                            )}
                          </div>

                          {Array.isArray(t.featuresJson) && t.featuresJson.length > 0 && (
                            <ul className="space-y-2.5 text-sm">
                              {t.featuresJson.map((feat, idx) => (
                                <li
                                  key={idx}
                                  className={`flex items-start gap-2.5 ${
                                    t.isFeatured ? "text-[#E7E5E4]" : "text-[#44403C]"
                                  }`}
                                >
                                  <Check
                                    className={`w-4 h-4 shrink-0 mt-0.5 ${
                                      t.isFeatured ? "text-[#C8A972]" : "text-[#7C6238]"
                                    }`}
                                  />
                                  <span>{feat}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => scrollToSection("aloqa")}
                          className={`w-full py-3 text-xs font-medium tracking-wide transition-colors cursor-pointer ${
                            t.isFeatured
                              ? "bg-[#F8F6F2] text-[#141413] hover:bg-[#E7E2D8]"
                              : "bg-[#141413] text-[#F8F6F2] hover:bg-[#2A2926]"
                          }`}
                        >
                          Ulanish bo‘yicha bog‘lanish
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 4. NEWS, ANNOUNCEMENTS & NOTES */}
            <section id="yangiliklar" className="border-t border-[#E5E0D8] bg-white">
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24 space-y-10">
                <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#E5E0D8] pb-6">
                  <div>
                    <div className="text-xs text-[#7C6238] font-medium mb-2">03. Matbuot va fikr</div>
                    <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413]">
                      Yangiliklar, e’lonlar va izohlar
                    </h2>
                  </div>

                  {/* Interactive Filter Control */}
                  <div className="flex items-center gap-1 p-1 bg-[#F3EFE8] border border-[#E5E0D8] self-start md:self-auto">
                    {[
                      { id: "all", label: "Barchasi" },
                      { id: "news", label: "Yangiliklar" },
                      { id: "announcement", label: "E’lonlar" },
                      { id: "note", label: "Izohlar" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() =>
                          setNewsFilter(tab.id as "all" | "news" | "announcement" | "note")
                        }
                        className={`px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          newsFilter === tab.id
                            ? "bg-white text-[#141413]"
                            : "text-[#57534E] hover:text-[#141413]"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                {combinedFeed.length === 0 ? (
                  <div className="py-12 px-6 text-center text-sm text-[#78716C] border border-[#E5E0D8] bg-[#F8F6F2]">
                    Hozircha bu bo‘limda yozuvlar e’lon qilinmagan.
                  </div>
                ) : (
                  <div className="divide-y divide-[#E5E0D8]">
                    {combinedFeed.map((item) => (
                      <article
                        key={item.id}
                        className="py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
                      >
                        <div className="lg:col-span-3 space-y-1.5 text-xs text-[#78716C]">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-[#7C6238]">
                              {KIND_LABELS[item.kind] || item.kind}
                            </span>
                            {item.isPinned && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="text-[#141413] font-medium">Muhim</span>
                              </>
                            )}
                          </div>
                          <div className="font-mono-num">{item.date}</div>
                          {item.authorName && (
                            <button
                              type="button"
                              onClick={() =>
                                item.authorUsername && onNavigateGroup(item.authorUsername)
                              }
                              className="pt-1 text-[#44403C] hover:text-[#141413] hover:underline block cursor-pointer text-left"
                            >
                              {item.authorName}
                            </button>
                          )}
                        </div>
                        <div className="lg:col-span-9 space-y-2.5 max-w-3xl">
                          <h3 className="font-display text-2xl font-medium text-[#141413] leading-snug">
                            {item.title}
                          </h3>
                          {item.summary && (
                            <p className="text-sm font-medium text-[#57534E]">{item.summary}</p>
                          )}
                          <p className="text-[15px] text-[#44403C] leading-[1.75] whitespace-pre-wrap">
                            {item.body}
                          </p>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* 5. CONTACT US (Aloqa) */}
            <section id="aloqa" className="border-t border-[#E5E0D8] bg-[#F8F6F2]">
              <div className="max-w-6xl mx-auto px-5 sm:px-8 py-20 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
                <div className="lg:col-span-5 space-y-8">
                  <div className="space-y-3">
                    <div className="text-xs text-[#7C6238] font-medium">04. Aloqa</div>
                    <h2 className="font-display text-3xl sm:text-4xl font-medium tracking-tight text-[#141413]">
                      Biz bilan bog‘laning
                    </h2>
                    <p className="text-sm text-[#57534E] leading-relaxed max-w-sm">
                      Hamkorlik, sarmoya, OAV murojaatlari yoki general savollar uchun rasmiy
                      kanallarimiz orqali aloqaga chiqing.
                    </p>
                  </div>

                  <dl className="divide-y divide-[#E5E0D8] border-y border-[#E5E0D8] text-sm">
                    {company.contactPhone && (
                      <div className="py-3.5 flex items-center justify-between gap-4">
                        <dt className="text-xs text-[#78716C] inline-flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5" /> Telefon
                        </dt>
                        <dd>
                          <a
                            href={`tel:${company.contactPhone.replace(/[^\d+]/g, "")}`}
                            className="font-mono-num text-[#141413] hover:text-[#7C6238]"
                          >
                            {company.contactPhone}
                          </a>
                        </dd>
                      </div>
                    )}
                    {company.contactEmail && (
                      <div className="py-3.5 flex items-center justify-between gap-4">
                        <dt className="text-xs text-[#78716C] inline-flex items-center gap-2">
                          <Mail className="w-3.5 h-3.5" /> Email
                        </dt>
                        <dd>
                          <a
                            href={`mailto:${company.contactEmail}`}
                            className="text-[#141413] hover:text-[#7C6238]"
                          >
                            {company.contactEmail}
                          </a>
                        </dd>
                      </div>
                    )}
                    <div className="py-3.5 flex items-center justify-between gap-4">
                      <dt className="text-xs text-[#78716C] inline-flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5" /> Manzil
                      </dt>
                      <dd className="text-[#141413] text-right">
                        {company.contactAddress || company.headquarters}
                      </dd>
                    </div>
                    {company.workingHours && (
                      <div className="py-3.5 flex items-center justify-between gap-4">
                        <dt className="text-xs text-[#78716C] inline-flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5" /> Ish vaqti
                        </dt>
                        <dd className="text-[#141413] text-right">{company.workingHours}</dd>
                      </div>
                    )}
                  </dl>

                  {hasCompanyContacts && (
                    <div className="space-y-3">
                      <div className="text-xs font-medium text-[#78716C]">Ijtimoiy tarmoqlar</div>
                      <SocialLinksRow
                        instagramUrl={company.instagramUrl}
                        telegramUrl={company.telegramUrl}
                        linkedinUrl={company.linkedinUrl}
                        youtubeUrl={company.youtubeUrl}
                      />
                    </div>
                  )}

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => copyShareUrl("/group")}
                      className="text-xs font-medium text-[#57534E] hover:text-[#141413] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedPath === "/group" ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-[#1E3A24]" />
                          <span>Sahifa havolasi nusxalandi</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Rasmiy sahifa havolasini nusxalash</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <div className="lg:col-span-7">
                  <ContactInquiryForm
                    heading="Xabar yuborish"
                    subtitle="Murojaatingiz Telegram xabarnomasi va boshqaruv paneli qutichasiga darhol yetkaziladi."
                  />
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {/* Quiet Corporate Footer */}
      <footer className="border-t border-[#E5E0D8] bg-white">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#57534E]">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-display text-sm font-semibold text-[#141413]">
              {company.companyName}
            </span>
            {company.legalEntity && <span>· {company.legalEntity}</span>}
            <span>· © {company.foundedYear}</span>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <span className="font-mono-num">{company.domain}</span>
            <a
              href="/"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                onBackToMarket();
              }}
              className="hover:text-[#141413] font-mono-num cursor-pointer"
            >
              {company.subsidiaryDomain}
            </a>
          </div>
        </div>
      </footer>

      {dashboardOpen && (
        <GroupMemberDashboard
          onClose={() => setDashboardOpen(false)}
          onPublicDataChanged={() => setRefreshTick((n) => n + 1)}
          onNavigateMemberPage={(uname) => onNavigateGroup(uname)}
          onOpenFullTeamPanel={onOpenTeamPanel}
        />
      )}
    </div>
  );
}
