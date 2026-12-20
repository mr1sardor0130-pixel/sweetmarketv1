import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  Building2,
  CalendarRange,
  Check,
  CheckCircle2,
  CheckSquare,
  Columns3,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Globe,
  KeyRound,
  LayoutDashboard,
  Link2,
  List,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  Megaphone,
  Menu,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  Trash2,
  Unlink,
  Upload,
  Users,
  X,
} from "lucide-react";
import SmartLogoCropModal, { PreparedLogoResult } from "./SmartLogoCropModal";
import TeamJournalSection from "./TeamJournalSection";
import TeamCorporateContentSection from "./TeamCorporateContentSection";

type TeamRole = "owner" | "strategist" | "manager" | "viewer";
type TeamSection =
  | "overview"
  | "goals"
  | "tasks"
  | "roadmap"
  | "journal"
  | "corporate"
  | "system"
  | "company"
  | "team";
type GoalStatus = "planned" | "on_track" | "at_risk" | "completed" | "paused";
type TaskStatus = "todo" | "in_progress" | "review" | "done";
type PlanStatus = "planned" | "active" | "completed" | "on_hold";
type Priority = "low" | "medium" | "high" | "critical";
type TelegramLinkMode = "later" | "id" | "username";

interface CompanyProfile {
  id: number;
  companyName: string;
  tagline: string;
  domain: string;
  description: string;
  legalEntity: string | null;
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
  updatedBy?: string | null;
  updatedAt?: string | null;
}

const DEFAULT_COMPANY_PROFILE: CompanyProfile = {
  id: 1,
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
  instagramUrl: null,
  telegramUrl: null,
  linkedinUrl: null,
  youtubeUrl: null,
  contactEmail: null,
  contactPhone: null,
  contactAddress: null,
  workingHours: null,
};

type TeamOtpMethod = "telegram" | "totp" | "both";

interface TeamActor {
  kind: "admin" | "member";
  memberId: number | null;
  username: string;
  displayName: string;
  title: string;
  department: string;
  role: TeamRole;
  telegramId: string | null;
  telegramUsername: string | null;
  isMasterAdmin: boolean;
  otpEnabled?: boolean;
  otpMethod?: TeamOtpMethod;
  hasTotpConfigured?: boolean;
  hasTelegramLinked?: boolean;
}

interface TeamMember {
  id: number;
  username: string;
  displayName: string;
  title: string;
  department: string;
  role: TeamRole;
  telegramId: string | null;
  telegramUsername: string | null;
  pendingTelegramUsername: string | null;
  telegramLinked: boolean;
  hasPassword: boolean;
  hasPendingLinkCode: boolean;
  telegramLinkExpiresAt: string | null;
  otpEnabled?: boolean;
  otpMethod?: TeamOtpMethod;
  hasTotpConfigured?: boolean;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

interface TeamGoal {
  id: number;
  title: string;
  description: string | null;
  quarter: string;
  department: string;
  ownerMemberId: number | null;
  targetValue: number;
  currentValue: number;
  unit: string;
  status: GoalStatus;
  priority: Priority;
  dueDate: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface TeamTask {
  id: number;
  title: string;
  description: string | null;
  goalId: number | null;
  assigneeMemberId: number | null;
  department: string;
  status: TaskStatus;
  priority: Priority;
  dueDate: string | null;
  isMilestone: boolean;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface TeamPlan {
  id: number;
  title: string;
  summary: string | null;
  phase: string;
  department: string;
  ownerMemberId: number | null;
  goalId: number | null;
  startDate: string | null;
  endDate: string | null;
  status: PlanStatus;
  progressPercent: number;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

interface AuditLogRow {
  id: number;
  actor: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: string | null;
  createdAt: string;
}

interface OverviewData {
  actor: TeamActor;
  company: CompanyProfile;
  platform: {
    platformPaused: boolean;
    platformPauseMessage: string | null;
    tolovgoEnabled: boolean;
    tolovgoConfigured: boolean;
    telegramConfigured: boolean;
    botUsername: string | null;
    totalOrders: number;
    activeOrders: number;
    totalRevenue: number;
    activeProducts: number;
    draftProducts: number;
    totalCustomers: number;
    telegramCustomers: number;
    activePartners: number;
    totalPartners: number;
  };
  workspace: {
    totalGoals: number;
    activeGoals: number;
    atRiskGoals: number;
    goalProgressAvg: number;
    totalTasks: number;
    openTasks: number;
    doneTasks: number;
    overdueTasks: number;
    totalPlans: number;
    activePlans: number;
    totalMembers: number;
    linkedMembers: number;
  };
  goals: TeamGoal[];
  tasks: TeamTask[];
  plans: TeamPlan[];
  members: TeamMember[];
  recentLogs: AuditLogRow[];
}

interface SystemPreviewData {
  readOnly: boolean;
  siteOrigin: string;
  operations: {
    platformPaused: boolean;
    platformPauseMessage: string | null;
    platformPausedAt: string | null;
    androidApiEnabled: boolean;
    tolovgoEnabled: boolean;
    tolovgoConfigured: boolean;
    telegramConfigured: boolean;
    botUsername: string | null;
    commissionMode: string;
    commissionPercent: number;
    turnoverTaxPercent: number;
    supportPhone: string | null;
    workingHours: string | null;
  };
  catalog: {
    total: number;
    active: number;
    drafts: number;
    pendingPricing: number;
  };
  queues: {
    pendingOrders: number;
    preparingOrders: number;
    deliveringOrders: number;
    completedOrders: number;
    pendingAiCakes: number;
    pendingPartnerApps: number;
    openSupportChats: number;
    unreadChatMessages: number;
    activePromos: number;
  };
  partners: Array<{
    id: number;
    name: string;
    slug: string | null;
    isActive: boolean;
    isAcceptingOrders: boolean;
    brandStatus: string | null;
    rating: number | null;
  }>;
  auditLogs: AuditLogRow[];
}

interface TeamPanelProps {
  onExitTeam: () => void;
  onOpenAdmin?: () => void;
  onOpenMarketing?: () => void;
  onOpenGroup?: (username?: string | null) => void;
  initialStorefrontToken?: string | null;
}

const ROLE_LABELS: Record<TeamRole, string> = {
  owner: "Rahbar (Owner)",
  strategist: "Strategist",
  manager: "Menejer",
  viewer: "Kuzatuvchi (Faqat ko‘rish)",
};

const GOAL_STATUS_META: Record<GoalStatus, { label: string; textClass: string }> = {
  planned: { label: "Rejada", textClass: "text-slate-600" },
  on_track: { label: "Reja bo‘yicha", textClass: "text-emerald-700" },
  at_risk: { label: "Xavf ostida", textClass: "text-rose-700" },
  completed: { label: "Bajarildi", textClass: "text-emerald-700" },
  paused: { label: "To‘xtatilgan", textClass: "text-amber-700" },
};

const TASK_STATUS_META: Record<
  TaskStatus,
  { label: string; textClass: string; strokeColor: string; barBg: string }
> = {
  todo: {
    label: "Rejada",
    textClass: "text-slate-600",
    strokeColor: "#94A3B8",
    barBg: "bg-slate-400",
  },
  in_progress: {
    label: "Jarayonda",
    textClass: "text-amber-700",
    strokeColor: "#D97706",
    barBg: "bg-amber-600",
  },
  review: {
    label: "Tekshiruvda",
    textClass: "text-indigo-700",
    strokeColor: "#4338CA",
    barBg: "bg-indigo-700",
  },
  done: {
    label: "Bajarildi",
    textClass: "text-emerald-700",
    strokeColor: "#059669",
    barBg: "bg-emerald-600",
  },
};

const PLAN_STATUS_META: Record<PlanStatus, { label: string; textClass: string }> = {
  planned: { label: "Rejalashtirilgan", textClass: "text-slate-600" },
  active: { label: "Faol bosqich", textClass: "text-amber-700" },
  completed: { label: "Yakunlangan", textClass: "text-emerald-700" },
  on_hold: { label: "Tanaffusda", textClass: "text-rose-700" },
};

const PRIORITY_META: Record<Priority, { label: string; textClass: string }> = {
  low: { label: "Past", textClass: "text-slate-500" },
  medium: { label: "O‘rta", textClass: "text-slate-700" },
  high: { label: "Yuqori", textClass: "text-amber-700" },
  critical: { label: "Muhim", textClass: "text-rose-700" },
};

const DEPARTMENTS = [
  "Strategiya",
  "Boshqaruv",
  "Operatsiya",
  "Marketing",
  "Texnologiya",
  "Hamkorlik",
  "Moliya",
];

const NAV_ITEMS: Array<{
  id: TeamSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hint?: string;
}> = [
  { id: "overview", label: "Umumiy ko‘rinish", icon: LayoutDashboard },
  { id: "goals", label: "Strategiya va maqsadlar", icon: Target },
  { id: "tasks", label: "Vazifalar", icon: CheckSquare },
  { id: "roadmap", label: "Yo‘l xaritasi", icon: CalendarRange },
  { id: "journal", label: "Jurnal va profil", icon: BookOpen },
  { id: "corporate", label: "Tarif va e’lonlar", icon: Megaphone },
  { id: "system", label: "Tizim ko‘rinishi", icon: Eye, hint: "Preview" },
  { id: "company", label: "Kompaniya va brend", icon: Building2 },
  { id: "team", label: "Jamoa va Telegram", icon: Users },
];

const SECTION_META: Record<TeamSection, { title: string; subtitle: string }> = {
  overview: {
    title: "Umumiy ko‘rinish",
    subtitle: "Holding portfeli, SweetMarket ko‘rsatkichlari va jamoa strategiyasi",
  },
  goals: {
    title: "Strategiya va maqsadlar",
    subtitle: "Choraklik OKR maqsadlar, KPI qiymatlari va bajarilish dinamikasi",
  },
  tasks: {
    title: "Vazifalar boshqaruvi",
    subtitle: "Jamoa topshiriqlari, mas‘ullar va bajarilish bosqichlari",
  },
  roadmap: {
    title: "Yo‘l xaritasi va rejalar",
    subtitle: "Strategik tashabbuslar, muddatlar va asosiy bosqichlar",
  },
  journal: {
    title: "Jurnal va profil",
    subtitle: "Har bir jamoa a’zosining qisqacha profili, holati va kundalik ish jurnali",
  },
  corporate: {
    title: "Tarif, yangilik va aloqa",
    subtitle: "Rasmiy /group sahifasi uchun tariflar, yangiliklar, e’lonlar va murojaatlar",
  },
  system: {
    title: "Tizim ko‘rinishi",
    subtitle: "SweetMarket operatsion holati va tizim diagnostikasi (faqat ko‘rish rejimi)",
  },
  company: {
    title: "Kompaniya va brend",
    subtitle: "Bosh kompaniya profili, domen, tavsif, logotip va ixtiyoriy MChJ rekvizitlari",
  },
  team: {
    title: "Jamoa va Telegram",
    subtitle: "Login yaratish, rollar va Telegram hisoblarni biriktirish markazi",
  },
};

function formatNumber(n: number | null | undefined): string {
  return new Intl.NumberFormat("uz-UZ").format(Number(n || 0));
}

function formatMoney(n: number | null | undefined): string {
  return `${formatNumber(Math.round(Number(n || 0)))} so‘m`;
}

function formatDateTime(raw: string | null | undefined): string {
  if (!raw) return "—";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw).slice(0, 16);
  return d.toISOString().slice(0, 16).replace("T", " ");
}

function goalPercent(g: TeamGoal): number {
  const target = Number(g.targetValue || 0);
  if (target <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((Number(g.currentValue || 0) / target) * 100)));
}

function isTaskOverdue(t: TeamTask): boolean {
  if (t.status === "done" || !t.dueDate) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return t.dueDate < todayIso;
}

function CompanyLogoTile({
  src,
  alt,
  size = "md",
  shape = "circle",
  className = "",
}: {
  src?: string | null;
  alt: string;
  size?: "sm" | "md" | "lg" | "xl";
  shape?: "circle" | "rounded";
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);

  const isCircle = shape === "circle";

  const sizeClass = isCircle
    ? size === "sm"
      ? "w-8 h-8 rounded-full"
      : size === "lg"
      ? "w-12 h-12 rounded-full"
      : size === "xl"
      ? "w-16 h-16 rounded-full"
      : "w-10 h-10 rounded-full"
    : size === "sm"
    ? "w-8 h-8 rounded-lg p-1"
    : size === "lg"
    ? "w-12 h-12 rounded-xl p-1.5"
    : size === "xl"
    ? "w-16 h-16 rounded-2xl p-2"
    : "w-10 h-10 rounded-xl p-1";

  const initial = (alt || "W").trim().slice(0, 2).toUpperCase();

  return (
    <div
      className={`bg-white border border-slate-200 flex items-center justify-center shrink-0 overflow-hidden ${sizeClass} ${className}`}
    >
      {!failed && src ? (
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          className={`w-full h-full ${isCircle ? "object-cover" : "object-contain"}`}
        />
      ) : (
        <span className="font-semibold text-slate-900 text-xs tracking-tight">{initial}</span>
      )}
    </div>
  );
}

export default function TeamPanel({
  onExitTeam,
  onOpenAdmin,
  onOpenMarketing,
  onOpenGroup,
  initialStorefrontToken = null,
}: TeamPanelProps) {
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    dbConnected: boolean;
    authenticated: boolean;
    actor: TeamActor | null;
    memberCount: number;
    company: CompanyProfile;
    telegramConfigured: boolean;
    botUsername: string | null;
    envAdminConfigured: boolean;
    envPasscodeActive: boolean;
  }>({
    loading: true,
    dbConnected: true,
    authenticated: false,
    actor: null,
    memberCount: 0,
    company: DEFAULT_COMPANY_PROFILE,
    telegramConfigured: false,
    botUsername: null,
    envAdminConfigured: false,
    envPasscodeActive: false,
  });

  const [teamToken, setTeamToken] = useState<string | null>(initialStorefrontToken);
  const [activeSection, setActiveSection] = useState<TeamSection>("overview");
  const [journalMemberId, setJournalMemberId] = useState<number | null>(null);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  // Login screen state
  const [teamAuthMode, setTeamAuthMode] = useState<"login" | "recovery">("login");
  const [loginTab, setLoginTab] = useState<"password" | "telegram">("password");
  const [loginUsername, setLoginUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // 2-step Login OTP challenge state
  const [teamOtpChallenge, setTeamOtpChallenge] = useState<{
    challengeToken: string;
    otpMethod: TeamOtpMethod;
    totpAvailable: boolean;
    telegramSent: boolean;
    telegramError?: string | null;
    maskedRecipient?: string | null;
  } | null>(null);
  const [teamOtpCode, setTeamOtpCode] = useState("");
  const [teamOtpResending, setTeamOtpResending] = useState(false);

  // Password Recovery state
  const [recoveryUsername, setRecoveryUsername] = useState("");
  const [recoveryStep, setRecoveryStep] = useState<{
    username: string;
    telegramSent: boolean;
    totpAvailable: boolean;
    maskedRecipient?: string | null;
  } | null>(null);
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryNewPassword, setRecoveryNewPassword] = useState("");
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState("");
  const [recoveryBusy, setRecoveryBusy] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);

  // Post-login OTP connect offer & Member Self-Security state
  const [otpConnectPromptOpen, setOtpConnectPromptOpen] = useState(false);
  const [otpConnectPromptDismissed, setOtpConnectPromptDismissed] = useState(false);
  const [selfTotpSetup, setSelfTotpSetup] = useState<{
    secret: string;
    otpauthUrl: string;
    qrDataUrl: string | null;
    telegramSent?: boolean;
  } | null>(null);
  const [selfTotpCode, setSelfTotpCode] = useState("");
  const [selfSecurityBusy, setSelfSecurityBusy] = useState(false);
  const [selfOtpDisableModal, setSelfOtpDisableModal] = useState<{
    open: boolean;
    currentPassword: string;
    otpCode: string;
    busy: boolean;
    error: string | null;
  }>({
    open: false,
    currentPassword: "",
    otpCode: "",
    busy: false,
    error: null,
  });
  const [selfPwForm, setSelfPwForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
    busy: false,
    error: null as string | null,
  });

  // Telegram login polling state
  const [tgLoginState, setTgLoginState] = useState<{
    status: "idle" | "starting" | "pending" | "verified" | "denied" | "expired" | "error";
    deepLink: string | null;
    code: string | null;
    sessionToken: string | null;
    error: string | null;
  }>({
    status: "idle",
    deepLink: null,
    code: null,
    sessionToken: null,
    error: null,
  });
  const pollTimerRef = useRef<number | null>(null);

  // Workspace data
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [systemPreview, setSystemPreview] = useState<SystemPreviewData | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [systemLoading, setSystemLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  // Filters
  const [goalSearch, setGoalSearch] = useState("");
  const [goalQuarterFilter, setGoalQuarterFilter] = useState("all");
  const [goalStatusFilter, setGoalStatusFilter] = useState("all");

  const [taskView, setTaskView] = useState<"list" | "board">("board");
  const [taskSearch, setTaskSearch] = useState("");
  const [taskDeptFilter, setTaskDeptFilter] = useState("all");
  const [taskPriorityFilter, setTaskPriorityFilter] = useState("all");
  const [taskAssigneeFilter, setTaskAssigneeFilter] = useState("all");

  const [planStatusFilter, setPlanStatusFilter] = useState("all");
  const [planSearch, setPlanSearch] = useState("");

  const [companyModal, setCompanyModal] = useState<{
    open: boolean;
    companyName: string;
    tagline: string;
    domain: string;
    description: string;
    legalEntity: string;
    logoUrl: string;
    headquarters: string;
    foundedYear: string;
    instagramUrl: string;
    telegramUrl: string;
    linkedinUrl: string;
    youtubeUrl: string;
    contactEmail: string;
    contactPhone: string;
    contactAddress: string;
    workingHours: string;
    saving: boolean;
    uploadingLogo: boolean;
    error: string | null;
  }>({
    open: false,
    companyName: DEFAULT_COMPANY_PROFILE.companyName,
    tagline: DEFAULT_COMPANY_PROFILE.tagline,
    domain: DEFAULT_COMPANY_PROFILE.domain,
    description: DEFAULT_COMPANY_PROFILE.description,
    legalEntity: "",
    logoUrl: DEFAULT_COMPANY_PROFILE.logoUrl,
    headquarters: DEFAULT_COMPANY_PROFILE.headquarters,
    foundedYear: DEFAULT_COMPANY_PROFILE.foundedYear,
    instagramUrl: "",
    telegramUrl: "",
    linkedinUrl: "",
    youtubeUrl: "",
    contactEmail: "",
    contactPhone: "",
    contactAddress: "",
    workingHours: "",
    saving: false,
    uploadingLogo: false,
    error: null,
  });
  const logoFileInputRef = useRef<HTMLInputElement | null>(null);
  const directLogoUploadRef = useRef<HTMLInputElement | null>(null);
  const [directLogoUploading, setDirectLogoUploading] = useState(false);
  const [logoCropper, setLogoCropper] = useState<{
    open: boolean;
    sourceUrl: string | null;
    originalName: string;
    fromModal: boolean;
    saving: boolean;
    error: string | null;
  }>({
    open: false,
    sourceUrl: null,
    originalName: "wentric-logo.png",
    fromModal: false,
    saving: false,
    error: null,
  });

  // Goal / Task / Plan / Member Modals
  const [goalModal, setGoalModal] = useState<{
    open: boolean;
    editing: TeamGoal | null;
    title: string;
    description: string;
    quarter: string;
    department: string;
    ownerMemberId: string;
    targetValue: string;
    currentValue: string;
    unit: string;
    status: GoalStatus;
    priority: Priority;
    dueDate: string;
    saving: boolean;
  }>({
    open: false,
    editing: null,
    title: "",
    description: "",
    quarter: "2026 Q4",
    department: "Strategiya",
    ownerMemberId: "",
    targetValue: "100",
    currentValue: "0",
    unit: "%",
    status: "on_track",
    priority: "high",
    dueDate: "",
    saving: false,
  });

  const [taskModal, setTaskModal] = useState<{
    open: boolean;
    editing: TeamTask | null;
    title: string;
    description: string;
    goalId: string;
    assigneeMemberId: string;
    department: string;
    status: TaskStatus;
    priority: Priority;
    dueDate: string;
    isMilestone: boolean;
    saving: boolean;
  }>({
    open: false,
    editing: null,
    title: "",
    description: "",
    goalId: "",
    assigneeMemberId: "",
    department: "Operatsiya",
    status: "todo",
    priority: "medium",
    dueDate: "",
    isMilestone: false,
    saving: false,
  });

  const [planModal, setPlanModal] = useState<{
    open: boolean;
    editing: TeamPlan | null;
    title: string;
    summary: string;
    phase: string;
    department: string;
    ownerMemberId: string;
    goalId: string;
    startDate: string;
    endDate: string;
    status: PlanStatus;
    progressPercent: string;
    saving: boolean;
  }>({
    open: false,
    editing: null,
    title: "",
    summary: "",
    phase: "2026 Q4",
    department: "Strategiya",
    ownerMemberId: "",
    goalId: "",
    startDate: "",
    endDate: "",
    status: "planned",
    progressPercent: "0",
    saving: false,
  });

  const [memberModal, setMemberModal] = useState<{
    open: boolean;
    editing: TeamMember | null;
    username: string;
    displayName: string;
    title: string;
    department: string;
    role: TeamRole;
    password: string;
    linkMode: TelegramLinkMode;
    telegramId: string;
    telegramUsername: string;
    isActive: boolean;
    saving: boolean;
  }>({
    open: false,
    editing: null,
    username: "",
    displayName: "",
    title: "",
    department: "Boshqaruv",
    role: "manager",
    password: "",
    linkMode: "later",
    telegramId: "",
    telegramUsername: "",
    isActive: true,
    saving: false,
  });

  const [linkModal, setLinkModal] = useState<{
    open: boolean;
    memberName: string;
    username: string;
    deepLink: string | null;
    note: string | null;
  }>({
    open: false,
    memberName: "",
    username: "",
    deepLink: null,
    note: null,
  });

  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    title: string;
    message: string;
    confirmLabel: string;
    busy: boolean;
    onConfirm: (() => Promise<void>) | null;
  }>({
    open: false,
    title: "",
    message: "",
    confirmLabel: "Tasdiqlash",
    busy: false,
    onConfirm: null,
  });

  const [toast, setToast] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [copiedText, setCopiedText] = useState<string | null>(null);

  const showToast = useCallback((text: string, type: "success" | "error" = "success") => {
    setToast({ text, type });
    window.setTimeout(() => {
      setToast((prev) => (prev && prev.text === text ? null : prev));
    }, 4000);
  }, []);

  const authHeaders = useCallback(
    (extra?: Record<string, string>) => {
      const headers: Record<string, string> = { ...(extra || {}) };
      if (teamToken) {
        headers.Authorization = `Bearer ${teamToken}`;
      }
      return headers;
    },
    [teamToken]
  );

  const apiFetch = useCallback(
    async <T,>(url: string, init?: RequestInit): Promise<T> => {
      const isJsonBody = init?.body && typeof init.body === "string";
      const res = await fetch(url, {
        ...init,
        credentials: "include",
        headers: authHeaders({
          ...(isJsonBody ? { "Content-Type": "application/json" } : {}),
          ...((init?.headers as Record<string, string>) || {}),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || `So‘rovda xatolik (${res.status}).`);
      }
      return data as T;
    },
    [authHeaders]
  );

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const checkAuthStatus = useCallback(async () => {
    setAuthStatus((prev) => ({ ...prev, loading: true }));
    try {
      const res = await fetch("/api/team/auth/status", {
        credentials: "include",
        headers: authHeaders(),
      });
      const data = await res.json();
      setAuthStatus({
        loading: false,
        dbConnected: Boolean(data.dbConnected),
        authenticated: Boolean(data.authenticated),
        actor: data.actor || null,
        memberCount: Number(data.memberCount || 0),
        company: data.company ? { ...DEFAULT_COMPANY_PROFILE, ...data.company } : DEFAULT_COMPANY_PROFILE,
        telegramConfigured: Boolean(data.telegramConfigured),
        botUsername: data.botUsername || null,
        envAdminConfigured: Boolean(data.envAdminConfigured),
        envPasscodeActive: Boolean(data.envPasscodeActive),
      });
    } catch {
      setAuthStatus((prev) => ({
        ...prev,
        loading: false,
        authenticated: false,
        dbConnected: false,
      }));
    }
  }, [authHeaders]);

  useEffect(() => {
    void checkAuthStatus();
  }, [checkAuthStatus]);

  const loadOverview = useCallback(async () => {
    setDataLoading(true);
    setDataError(null);
    try {
      const data = await apiFetch<OverviewData>("/api/team/overview");
      setOverview(data);
      if (data.company) {
        setAuthStatus((prev) => ({
          ...prev,
          company: { ...DEFAULT_COMPANY_PROFILE, ...data.company },
        }));
      }
    } catch (err) {
      setDataError(err instanceof Error ? err.message : "Ma‘lumotlarni yuklab bo‘lmadi.");
    } finally {
      setDataLoading(false);
    }
  }, [apiFetch]);

  const loadSystemPreview = useCallback(async () => {
    setSystemLoading(true);
    try {
      const data = await apiFetch<SystemPreviewData>("/api/team/system-preview");
      setSystemPreview(data);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Tizim holatini yuklab bo‘lmadi.", "error");
    } finally {
      setSystemLoading(false);
    }
  }, [apiFetch, showToast]);

  useEffect(() => {
    if (authStatus.authenticated && authStatus.dbConnected) {
      void loadOverview();
    }
  }, [authStatus.authenticated, authStatus.dbConnected, loadOverview]);

  useEffect(() => {
    if (authStatus.authenticated && authStatus.dbConnected && activeSection === "system" && !systemPreview) {
      void loadSystemPreview();
    }
  }, [authStatus.authenticated, authStatus.dbConnected, activeSection, systemPreview, loadSystemPreview]);

  const company: CompanyProfile = overview?.company
    ? { ...DEFAULT_COMPANY_PROFILE, ...overview.company }
    : authStatus.company;

  const maybeShowOtpConnectOffer = useCallback((loggedActor: TeamActor | null | undefined) => {
    if (loggedActor && loggedActor.kind === "member" && loggedActor.otpEnabled === false) {
      setOtpConnectPromptOpen(true);
    }
  }, []);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginBusy(true);
    try {
      const data = await apiFetch<{
        token?: string;
        actor?: TeamActor;
        requiresOtp?: boolean;
        challengeToken?: string;
        otpMethod?: TeamOtpMethod;
        totpAvailable?: boolean;
        telegramSent?: boolean;
        telegramError?: string | null;
        maskedRecipient?: string | null;
      }>("/api/team/auth/login", {
        method: "POST",
        body: JSON.stringify({
          username: loginUsername.trim(),
          password: loginPassword,
        }),
      });
      if (data.requiresOtp && data.challengeToken) {
        setTeamOtpChallenge({
          challengeToken: data.challengeToken,
          otpMethod: data.otpMethod || "telegram",
          totpAvailable: Boolean(data.totpAvailable),
          telegramSent: Boolean(data.telegramSent),
          telegramError: data.telegramError || null,
          maskedRecipient: data.maskedRecipient || null,
        });
        setTeamOtpCode("");
        return;
      }
      if (data.token) setTeamToken(data.token);
      setLoginPassword("");
      setTeamOtpChallenge(null);
      if (data.actor) {
        setAuthStatus((prev) => ({
          ...prev,
          authenticated: true,
          actor: data.actor!,
        }));
        maybeShowOtpConnectOffer(data.actor);
        showToast(`Xush kelibsiz, ${data.actor.displayName}`);
      }
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "Kirish amalga oshmadi.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleVerifyTeamOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teamOtpChallenge) return;
    setLoginError(null);
    setLoginBusy(true);
    try {
      const data = await apiFetch<{ token?: string; actor: TeamActor }>("/api/team/auth/login/verify-otp", {
        method: "POST",
        body: JSON.stringify({
          challengeToken: teamOtpChallenge.challengeToken,
          code: teamOtpCode.trim(),
        }),
      });
      if (data.token) setTeamToken(data.token);
      setLoginPassword("");
      setTeamOtpCode("");
      setTeamOtpChallenge(null);
      setAuthStatus((prev) => ({
        ...prev,
        authenticated: true,
        actor: data.actor,
      }));
      maybeShowOtpConnectOffer(data.actor);
      showToast(`OTP tasdiqlandi! Xush kelibsiz, ${data.actor.displayName}`);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "OTP kodi noto‘g‘ri.");
    } finally {
      setLoginBusy(false);
    }
  };

  const handleResendTeamOtp = async () => {
    if (!teamOtpChallenge) return;
    setTeamOtpResending(true);
    setLoginError(null);
    try {
      const res = await apiFetch<{ sent: boolean; maskedRecipient: string | null }>(
        "/api/team/auth/login/resend-otp",
        {
          method: "POST",
          body: JSON.stringify({ challengeToken: teamOtpChallenge.challengeToken }),
        }
      );
      setTeamOtpChallenge((prev) =>
        prev
          ? {
              ...prev,
              telegramSent: res.sent,
              maskedRecipient: res.maskedRecipient || prev.maskedRecipient,
              telegramError: null,
            }
          : prev
      );
      showToast("Yangi OTP kodi Telegram botingizga yuborildi!");
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : "OTP kodini qayta yuborib bo‘lmadi.");
    } finally {
      setTeamOtpResending(false);
    }
  };

  const handleTeamRecoveryStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setRecoveryError(null);
    setRecoveryBusy(true);
    try {
      const res = await apiFetch<{
        username: string;
        telegramSent: boolean;
        totpAvailable: boolean;
        maskedRecipient?: string | null;
      }>("/api/team/auth/recovery/start", {
        method: "POST",
        body: JSON.stringify({ username: recoveryUsername.trim() }),
      });
      setRecoveryStep(res);
      showToast(
        res.telegramSent
          ? "6 xonali tiklash kodi Telegramingizga yuborildi."
          : "Authenticator ilovangizdagi 6 xonali kodni kiriting."
      );
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : "Tiklash so‘rovini yuborib bo‘lmadi.");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleTeamRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryStep) return;
    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setRecoveryError("Yangi parollar o‘zaro mos kelmadi.");
      return;
    }
    setRecoveryError(null);
    setRecoveryBusy(true);
    try {
      const res = await apiFetch<{ message: string }>("/api/team/auth/recovery/reset", {
        method: "POST",
        body: JSON.stringify({
          username: recoveryStep.username,
          code: recoveryCode.trim(),
          newPassword: recoveryNewPassword,
        }),
      });
      setLoginUsername(recoveryStep.username);
      setLoginPassword("");
      setTeamAuthMode("login");
      setLoginTab("password");
      setRecoveryStep(null);
      setRecoveryCode("");
      setRecoveryNewPassword("");
      setRecoveryConfirmPassword("");
      showToast(res.message || "Parol tiklandi! Endi yangi parol bilan kiring.");
    } catch (err) {
      setRecoveryError(err instanceof Error ? err.message : "Parolni tiklab bo‘lmadi.");
    } finally {
      setRecoveryBusy(false);
    }
  };

  const handleStartTelegramLogin = async () => {
    stopPolling();
    setLoginError(null);
    setTgLoginState({
      status: "starting",
      deepLink: null,
      code: null,
      sessionToken: null,
      error: null,
    });
    try {
      const data = await apiFetch<{
        sessionToken: string;
        code: string;
        deepLink: string;
        expiresInSeconds: number;
      }>("/api/team/auth/telegram/start", { method: "POST" });

      setTgLoginState({
        status: "pending",
        deepLink: data.deepLink,
        code: data.code,
        sessionToken: data.sessionToken,
        error: null,
      });

      pollTimerRef.current = window.setInterval(async () => {
        try {
          const poll = await fetch(`/api/team/auth/telegram/poll/${encodeURIComponent(data.sessionToken)}`, {
            credentials: "include",
          });
          const pData = await poll.json();
          if (pData.status === "verified") {
            stopPolling();
            if (pData.token) setTeamToken(pData.token);
            setTgLoginState((prev) => ({ ...prev, status: "verified" }));
            setAuthStatus((prev) => ({
              ...prev,
              authenticated: true,
              actor: pData.actor,
            }));
            maybeShowOtpConnectOffer(pData.actor);
            showToast(`Telegram orqali kirildi: ${pData.actor.displayName}`);
          } else if (pData.status === "denied") {
            stopPolling();
            setTgLoginState((prev) => ({
              ...prev,
              status: "denied",
              error: pData.error || `Bu Telegram hisobi ${company.companyName} jamoasiga biriktirilmagan.`,
            }));
          } else if (pData.status === "expired" || poll.status === 404) {
            stopPolling();
            setTgLoginState((prev) => ({
              ...prev,
              status: "expired",
              error: "Tasdiqlash havolasi muddati tugadi. Yangidan boshlang.",
            }));
          }
        } catch {
          // keep polling
        }
      }, 2000);
    } catch (err) {
      setTgLoginState({
        status: "error",
        deepLink: null,
        code: null,
        sessionToken: null,
        error: err instanceof Error ? err.message : "Telegram havolasini yaratib bo‘lmadi.",
      });
    }
  };

  const handleLogout = async () => {
    stopPolling();
    try {
      await fetch("/api/team/auth/logout", { method: "POST", credentials: "include" });
    } catch {
      // ignore
    }
    setTeamToken(null);
    setOverview(null);
    setSystemPreview(null);
    setTeamOtpChallenge(null);
    setOtpConnectPromptOpen(false);
    setOtpConnectPromptDismissed(false);
    setAuthStatus((prev) => ({
      ...prev,
      authenticated: false,
      actor: null,
    }));
  };

  // --- Member Self-Service OTP & Password Handlers ---
  const syncUpdatedSelfSecurity = async (res: { actor?: TeamActor }) => {
    if (res.actor) {
      setAuthStatus((prev) => ({ ...prev, actor: res.actor! }));
      setOverview((prev) => (prev ? { ...prev, actor: res.actor! } : prev));
      if (res.actor.otpEnabled) {
        setOtpConnectPromptOpen(false);
      }
    }
    await loadOverview();
  };

  const startTeamTotpSetup = async () => {
    setSelfSecurityBusy(true);
    try {
      const data = await apiFetch<{
        secret: string;
        otpauthUrl: string;
        qrDataUrl: string | null;
        telegramSent?: boolean;
      }>("/api/team/members/me/otp/totp/setup", { method: "POST" });
      setSelfTotpSetup(data);
      setSelfTotpCode("");
      showToast("Google Authenticator uchun QR va kalit yaratildi.");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "QR kodni yaratib bo‘lmadi.", "error");
    } finally {
      setSelfSecurityBusy(false);
    }
  };

  const verifyEnableTeamTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSelfSecurityBusy(true);
    try {
      const res = await apiFetch<{ actor: TeamActor }>("/api/team/members/me/otp/totp/verify-enable", {
        method: "POST",
        body: JSON.stringify({ code: selfTotpCode.trim() }),
      });
      setSelfTotpSetup(null);
      setSelfTotpCode("");
      await syncUpdatedSelfSecurity(res);
      showToast("Google Authenticator (2FA) muvaffaqiyatli ulandi!");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Kod noto‘g‘ri.", "error");
    } finally {
      setSelfSecurityBusy(false);
    }
  };

  const configureSelfTeamOtp = async (enabled: boolean, method?: TeamOtpMethod) => {
    setSelfSecurityBusy(true);
    try {
      const res = await apiFetch<{ actor: TeamActor }>("/api/team/members/me/otp/config", {
        method: "POST",
        body: JSON.stringify({ enabled, method }),
      });
      await syncUpdatedSelfSecurity(res);
      showToast(
        enabled
          ? `Kirish OTP himoyasi faollashtirildi (${method === "both" ? "Telegram + Authenticator" : method === "totp" ? "Authenticator" : "Telegram Bot"}).`
          : "Kirish OTP himoyasi o‘chirildi."
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : "OTP sozlamasini saqlab bo‘lmadi.", "error");
    } finally {
      setSelfSecurityBusy(false);
    }
  };

  const submitVerifiedDisableTeamOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSelfOtpDisableModal((p) => ({ ...p, busy: true, error: null }));
    try {
      const res = await apiFetch<{ actor: TeamActor }>("/api/team/members/me/otp/config", {
        method: "POST",
        body: JSON.stringify({
          enabled: false,
          currentPassword: selfOtpDisableModal.currentPassword,
          otpCode: selfOtpDisableModal.otpCode.trim(),
        }),
      });
      setSelfOtpDisableModal({
        open: false,
        currentPassword: "",
        otpCode: "",
        busy: false,
        error: null,
      });
      await syncUpdatedSelfSecurity(res);
      showToast("Kirish OTP himoyasi o‘chirildi.");
    } catch (err) {
      setSelfOtpDisableModal((p) => ({
        ...p,
        busy: false,
        error: err instanceof Error ? err.message : "Tasdiqlash amalga oshmadi.",
      }));
    }
  };

  const handleSelfPasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selfPwForm.newPassword !== selfPwForm.confirmPassword) {
      setSelfPwForm((p) => ({ ...p, error: "Yangi parollar o‘zaro mos kelmadi." }));
      return;
    }
    setSelfPwForm((p) => ({ ...p, busy: true, error: null }));
    try {
      const res = await apiFetch<{ message: string }>("/api/team/members/me/password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword: selfPwForm.currentPassword,
          newPassword: selfPwForm.newPassword,
        }),
      });
      setSelfPwForm({
        currentPassword: "",
        newPassword: "",
        confirmPassword: "",
        busy: false,
        error: null,
      });
      await loadOverview();
      showToast(res.message || "Parolingiz yangilandi!");
    } catch (err) {
      setSelfPwForm((p) => ({
        ...p,
        busy: false,
        error: err instanceof Error ? err.message : "Parolni yangilab bo‘lmadi.",
      }));
    }
  };

  const copyValue = async (val: string, label = "Havola nusxalandi") => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedText(val);
      showToast(label);
      window.setTimeout(() => setCopiedText((prev) => (prev === val ? null : prev)), 2000);
    } catch {
      showToast("Nusxalab bo‘lmadi — matnni qo‘lda belgilang.", "error");
    }
  };

  const actor = overview?.actor || authStatus.actor;
  const canWrite = Boolean(actor && actor.role !== "viewer");
  const isOwner = Boolean(actor && actor.role === "owner");

  const memberMap = useMemo(() => {
    const map = new Map<number, TeamMember>();
    for (const m of overview?.members || []) map.set(m.id, m);
    return map;
  }, [overview?.members]);

  const goalMap = useMemo(() => {
    const map = new Map<number, TeamGoal>();
    for (const g of overview?.goals || []) map.set(g.id, g);
    return map;
  }, [overview?.goals]);

  const quarterOptions = useMemo(() => {
    const set = new Set<string>(["2026 Q4", "2027 Q1", "2027 Q2"]);
    for (const g of overview?.goals || []) {
      if (g.quarter) set.add(g.quarter);
    }
    return Array.from(set);
  }, [overview?.goals]);

  const filteredGoals = useMemo(() => {
    const q = goalSearch.trim().toLowerCase();
    return (overview?.goals || []).filter((g) => {
      if (goalQuarterFilter !== "all" && g.quarter !== goalQuarterFilter) return false;
      if (goalStatusFilter !== "all" && g.status !== goalStatusFilter) return false;
      if (q && !`${g.title} ${g.description || ""} ${g.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [overview?.goals, goalSearch, goalQuarterFilter, goalStatusFilter]);

  const filteredTasks = useMemo(() => {
    const q = taskSearch.trim().toLowerCase();
    return (overview?.tasks || []).filter((t) => {
      if (taskDeptFilter !== "all" && t.department !== taskDeptFilter) return false;
      if (taskPriorityFilter !== "all" && t.priority !== taskPriorityFilter) return false;
      if (taskAssigneeFilter !== "all") {
        if (taskAssigneeFilter === "unassigned" && t.assigneeMemberId) return false;
        if (taskAssigneeFilter !== "unassigned" && String(t.assigneeMemberId || "") !== taskAssigneeFilter) {
          return false;
        }
      }
      if (q && !`${t.title} ${t.description || ""} ${t.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [overview?.tasks, taskSearch, taskDeptFilter, taskPriorityFilter, taskAssigneeFilter]);

  const filteredPlans = useMemo(() => {
    const q = planSearch.trim().toLowerCase();
    return (overview?.plans || []).filter((p) => {
      if (planStatusFilter !== "all" && p.status !== planStatusFilter) return false;
      if (q && !`${p.title} ${p.summary || ""} ${p.phase} ${p.department}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [overview?.plans, planStatusFilter, planSearch]);

  // Real-data analytics for overview charts (zero demo data)
  const taskDistribution = useMemo(() => {
    const tasks = overview?.tasks || [];
    const counts: Record<TaskStatus, number> = {
      todo: 0,
      in_progress: 0,
      review: 0,
      done: 0,
    };
    for (const t of tasks) {
      if (counts[t.status] !== undefined) counts[t.status] += 1;
    }
    const total = tasks.length;
    return (["todo", "in_progress", "review", "done"] as TaskStatus[]).map((status) => ({
      status,
      label: TASK_STATUS_META[status].label,
      textClass: TASK_STATUS_META[status].textClass,
      strokeColor: TASK_STATUS_META[status].strokeColor,
      barBg: TASK_STATUS_META[status].barBg,
      count: counts[status],
      pct: total > 0 ? Math.round((counts[status] / total) * 100) : 0,
    }));
  }, [overview?.tasks]);

  const departmentBreakdown = useMemo(() => {
    const map = new Map<string, { dept: string; goals: number; tasks: number; doneTasks: number }>();
    for (const g of overview?.goals || []) {
      const entry = map.get(g.department) || { dept: g.department, goals: 0, tasks: 0, doneTasks: 0 };
      entry.goals += 1;
      map.set(g.department, entry);
    }
    for (const t of overview?.tasks || []) {
      const entry = map.get(t.department) || { dept: t.department, goals: 0, tasks: 0, doneTasks: 0 };
      entry.tasks += 1;
      if (t.status === "done") entry.doneTasks += 1;
      map.set(t.department, entry);
    }
    return Array.from(map.values())
      .sort((a, b) => b.goals + b.tasks - (a.goals + a.tasks))
      .slice(0, 6);
  }, [overview?.goals, overview?.tasks]);

  // --- Company Profile edit & real logo upload ---
  const openEditCompany = () => {
    setCompanyModal({
      open: true,
      companyName: company.companyName || "Wentric",
      tagline: company.tagline || "",
      domain: company.domain || "",
      description: company.description || "",
      legalEntity: company.legalEntity || "",
      logoUrl: company.logoUrl || DEFAULT_COMPANY_PROFILE.logoUrl,
      headquarters: company.headquarters || "",
      foundedYear: company.foundedYear || "2026",
      instagramUrl: company.instagramUrl || "",
      telegramUrl: company.telegramUrl || "",
      linkedinUrl: company.linkedinUrl || "",
      youtubeUrl: company.youtubeUrl || "",
      contactEmail: company.contactEmail || "",
      contactPhone: company.contactPhone || "",
      contactAddress: company.contactAddress || "",
      workingHours: company.workingHours || "",
      saving: false,
      uploadingLogo: false,
      error: null,
    });
  };

  const uploadPreparedLogo = async (
    prepared: PreparedLogoResult,
    fromModal: boolean,
    closeCropper = false
  ) => {
    if (closeCropper) {
      setLogoCropper((p) => ({ ...p, saving: true, error: null }));
    }
    if (fromModal) {
      setCompanyModal((p) => ({ ...p, uploadingLogo: true, error: null }));
    } else {
      setDirectLogoUploading(true);
    }
    try {
      const res = await apiFetch<{ url: string; storage: "blob" | "database"; company: CompanyProfile }>(
        "/api/team/company/logo",
        {
          method: "POST",
          body: JSON.stringify(prepared),
        }
      );
      const nextCompany = { ...DEFAULT_COMPANY_PROFILE, ...res.company };
      setAuthStatus((prev) => ({ ...prev, company: nextCompany }));
      setOverview((prev) => (prev ? { ...prev, company: nextCompany } : prev));
      setCompanyModal((p) => ({
        ...p,
        logoUrl: res.url,
        uploadingLogo: false,
        error: null,
      }));
      if (closeCropper) {
        setLogoCropper({
          open: false,
          sourceUrl: null,
          originalName: "wentric-logo.png",
          fromModal: false,
          saving: false,
          error: null,
        });
      }
      showToast(
        res.storage === "blob"
          ? "Dumaloq logo Vercel Blob’ga yuklandi va saqlandi!"
          : "Dumaloq logo muvaffaqiyatli yuklandi va saqlandi!"
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Logoni yuklab bo‘lmadi.";
      if (closeCropper) {
        setLogoCropper((p) => ({ ...p, saving: false, error: msg }));
      }
      if (fromModal) {
        setCompanyModal((p) => ({ ...p, uploadingLogo: false, error: msg }));
      }
      showToast(msg, "error");
    } finally {
      if (!fromModal) setDirectLogoUploading(false);
    }
  };

  const handleUploadCompanyLogo = async (file: File | null | undefined, fromModal: boolean) => {
    if (!file) return;
    const allowed = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif"];
    if (!allowed.includes(file.type.toLowerCase())) {
      const msg = "Faqat PNG, JPG, WEBP yoki GIF formatdagi rasm yuklash mumkin (SVG emas).";
      if (fromModal) setCompanyModal((p) => ({ ...p, error: msg }));
      showToast(msg, "error");
      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
      if (directLogoUploadRef.current) directLogoUploadRef.current.value = "";
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      const msg = "Fayl hajmi 10 MB dan oshmasligi kerak.";
      if (fromModal) setCompanyModal((p) => ({ ...p, error: msg }));
      showToast(msg, "error");
      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
      if (directLogoUploadRef.current) directLogoUploadRef.current.value = "";
      return;
    }
    // Preserve animated GIFs without flattening them to static PNG
    if (file.type === "image/gif" && file.size <= 450 * 1024) {
      const reader = new FileReader();
      reader.onload = () => {
        const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
        if (rawDataUrl) {
          void uploadPreparedLogo(
            { dataBase64: rawDataUrl, contentType: "image/gif", originalName: file.name || "wentric-logo.gif" },
            fromModal,
            false
          );
        }
      };
      reader.readAsDataURL(file);
      if (logoFileInputRef.current) logoFileInputRef.current.value = "";
      if (directLogoUploadRef.current) directLogoUploadRef.current.value = "";
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => {
      const msg = "Rasmni o‘qib bo‘lmadi.";
      if (fromModal) setCompanyModal((p) => ({ ...p, error: msg }));
      showToast(msg, "error");
    };
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === "string" ? reader.result : "";
      if (!rawDataUrl) return;
      setLogoCropper({
        open: true,
        sourceUrl: rawDataUrl,
        originalName: file.name || "wentric-logo.png",
        fromModal,
        saving: false,
        error: null,
      });
    };
    reader.readAsDataURL(file);
    if (logoFileInputRef.current) logoFileInputRef.current.value = "";
    if (directLogoUploadRef.current) directLogoUploadRef.current.value = "";
  };

  const openCropperForCurrentLogo = (fromModal: boolean) => {
    const src = (fromModal ? companyModal.logoUrl : company.logoUrl) || DEFAULT_COMPANY_PROFILE.logoUrl;
    if (!src) return;
    setLogoCropper({
      open: true,
      sourceUrl: src,
      originalName: "wentric-logo.png",
      fromModal,
      saving: false,
      error: null,
    });
  };

  const saveCompanyProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompanyModal((p) => ({ ...p, saving: true, error: null }));
    try {
      const res = await apiFetch<{ company: CompanyProfile }>("/api/team/company", {
        method: "PATCH",
        body: JSON.stringify({
          companyName: companyModal.companyName.trim(),
          tagline: companyModal.tagline.trim(),
          domain: companyModal.domain.trim(),
          description: companyModal.description.trim(),
          legalEntity: companyModal.legalEntity.trim() || null,
          logoUrl: companyModal.logoUrl.trim() || DEFAULT_COMPANY_PROFILE.logoUrl,
          headquarters: companyModal.headquarters.trim(),
          foundedYear: companyModal.foundedYear.trim(),
          instagramUrl: companyModal.instagramUrl.trim() || null,
          telegramUrl: companyModal.telegramUrl.trim() || null,
          linkedinUrl: companyModal.linkedinUrl.trim() || null,
          youtubeUrl: companyModal.youtubeUrl.trim() || null,
          contactEmail: companyModal.contactEmail.trim() || null,
          contactPhone: companyModal.contactPhone.trim() || null,
          contactAddress: companyModal.contactAddress.trim() || null,
          workingHours: companyModal.workingHours.trim() || null,
        }),
      });
      setAuthStatus((prev) => ({
        ...prev,
        company: { ...DEFAULT_COMPANY_PROFILE, ...res.company },
      }));
      setOverview((prev) =>
        prev ? { ...prev, company: { ...DEFAULT_COMPANY_PROFILE, ...res.company } } : prev
      );
      setCompanyModal((p) => ({ ...p, open: false, saving: false, error: null }));
      showToast("Kompaniya profili muvaffaqiyatli yangilandi.");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Saqlab bo‘lmadi.";
      setCompanyModal((p) => ({ ...p, saving: false, error: msg }));
      showToast(msg, "error");
    }
  };

  // --- Goal CRUD ---
  const openCreateGoal = () => {
    setGoalModal({
      open: true,
      editing: null,
      title: "",
      description: "",
      quarter: "2026 Q4",
      department: "Strategiya",
      ownerMemberId: "",
      targetValue: "100",
      currentValue: "0",
      unit: "%",
      status: "on_track",
      priority: "high",
      dueDate: "",
      saving: false,
    });
  };

  const openEditGoal = (g: TeamGoal) => {
    setGoalModal({
      open: true,
      editing: g,
      title: g.title,
      description: g.description || "",
      quarter: g.quarter,
      department: g.department,
      ownerMemberId: g.ownerMemberId ? String(g.ownerMemberId) : "",
      targetValue: String(g.targetValue),
      currentValue: String(g.currentValue),
      unit: g.unit || "%",
      status: g.status,
      priority: g.priority,
      dueDate: g.dueDate || "",
      saving: false,
    });
  };

  const saveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalModal.title.trim()) {
      showToast("Maqsad sarlavhasini kiriting.", "error");
      return;
    }
    setGoalModal((p) => ({ ...p, saving: true }));
    try {
      const payload = {
        title: goalModal.title.trim(),
        description: goalModal.description.trim() || null,
        quarter: goalModal.quarter.trim() || "2026 Q4",
        department: goalModal.department.trim() || "Strategiya",
        ownerMemberId: goalModal.ownerMemberId ? Number(goalModal.ownerMemberId) : null,
        targetValue: Number(goalModal.targetValue) || 100,
        currentValue: Number(goalModal.currentValue) || 0,
        unit: goalModal.unit.trim() || "%",
        status: goalModal.status,
        priority: goalModal.priority,
        dueDate: goalModal.dueDate.trim() || null,
      };
      if (goalModal.editing) {
        await apiFetch(`/api/team/goals/${goalModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Maqsad yangilandi.");
      } else {
        await apiFetch("/api/team/goals", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Yangi maqsad qo‘shildi.");
      }
      setGoalModal((p) => ({ ...p, open: false, saving: false }));
      await loadOverview();
    } catch (err) {
      setGoalModal((p) => ({ ...p, saving: false }));
      showToast(err instanceof Error ? err.message : "Maqsadni saqlab bo‘lmadi.", "error");
    }
  };

  const quickUpdateGoalValue = async (g: TeamGoal, nextVal: number) => {
    const safeVal = Math.max(0, Math.round(nextVal * 100) / 100);
    const nextStatus: GoalStatus =
      safeVal >= Number(g.targetValue) && g.status !== "completed" ? "completed" : g.status;
    try {
      await apiFetch(`/api/team/goals/${g.id}`, {
        method: "PATCH",
        body: JSON.stringify({ currentValue: safeVal, status: nextStatus }),
      });
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Progressni yangilab bo‘lmadi.", "error");
    }
  };

  const confirmDeleteGoal = (g: TeamGoal) => {
    setConfirmState({
      open: true,
      title: "Maqsadni o‘chirish",
      message: `"${g.title}" strategik maqsadini o‘chirmoqchimisiz?`,
      confirmLabel: "O‘chirish",
      busy: false,
      onConfirm: async () => {
        await apiFetch(`/api/team/goals/${g.id}`, { method: "DELETE" });
        showToast("Maqsad o‘chirildi.");
        await loadOverview();
      },
    });
  };

  // --- Task CRUD ---
  const openCreateTask = (defaultStatus: TaskStatus = "todo") => {
    setTaskModal({
      open: true,
      editing: null,
      title: "",
      description: "",
      goalId: "",
      assigneeMemberId: "",
      department: "Operatsiya",
      status: defaultStatus,
      priority: "medium",
      dueDate: "",
      isMilestone: false,
      saving: false,
    });
  };

  const openEditTask = (t: TeamTask) => {
    setTaskModal({
      open: true,
      editing: t,
      title: t.title,
      description: t.description || "",
      goalId: t.goalId ? String(t.goalId) : "",
      assigneeMemberId: t.assigneeMemberId ? String(t.assigneeMemberId) : "",
      department: t.department,
      status: t.status,
      priority: t.priority,
      dueDate: t.dueDate || "",
      isMilestone: Boolean(t.isMilestone),
      saving: false,
    });
  };

  const saveTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskModal.title.trim()) {
      showToast("Vazifa nomini kiriting.", "error");
      return;
    }
    setTaskModal((p) => ({ ...p, saving: true }));
    try {
      const payload = {
        title: taskModal.title.trim(),
        description: taskModal.description.trim() || null,
        goalId: taskModal.goalId ? Number(taskModal.goalId) : null,
        assigneeMemberId: taskModal.assigneeMemberId ? Number(taskModal.assigneeMemberId) : null,
        department: taskModal.department.trim() || "Operatsiya",
        status: taskModal.status,
        priority: taskModal.priority,
        dueDate: taskModal.dueDate.trim() || null,
        isMilestone: taskModal.isMilestone,
      };
      if (taskModal.editing) {
        await apiFetch(`/api/team/tasks/${taskModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Vazifa yangilandi.");
      } else {
        await apiFetch("/api/team/tasks", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Yangi vazifa yaratildi.");
      }
      setTaskModal((p) => ({ ...p, open: false, saving: false }));
      await loadOverview();
    } catch (err) {
      setTaskModal((p) => ({ ...p, saving: false }));
      showToast(err instanceof Error ? err.message : "Vazifani saqlab bo‘lmadi.", "error");
    }
  };

  const quickUpdateTaskStatus = async (t: TeamTask, nextStatus: TaskStatus) => {
    if (t.status === nextStatus) return;
    try {
      await apiFetch(`/api/team/tasks/${t.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Holatni o‘zgartirib bo‘lmadi.", "error");
    }
  };

  const confirmDeleteTask = (t: TeamTask) => {
    setConfirmState({
      open: true,
      title: "Vazifani o‘chirish",
      message: `"${t.title}" vazifasini o‘chirmoqchimisiz?`,
      confirmLabel: "O‘chirish",
      busy: false,
      onConfirm: async () => {
        await apiFetch(`/api/team/tasks/${t.id}`, { method: "DELETE" });
        showToast("Vazifa o‘chirildi.");
        await loadOverview();
      },
    });
  };

  // --- Plan CRUD ---
  const openCreatePlan = () => {
    setPlanModal({
      open: true,
      editing: null,
      title: "",
      summary: "",
      phase: "2026 Q4",
      department: "Strategiya",
      ownerMemberId: "",
      goalId: "",
      startDate: "",
      endDate: "",
      status: "planned",
      progressPercent: "0",
      saving: false,
    });
  };

  const openEditPlan = (p: TeamPlan) => {
    setPlanModal({
      open: true,
      editing: p,
      title: p.title,
      summary: p.summary || "",
      phase: p.phase,
      department: p.department,
      ownerMemberId: p.ownerMemberId ? String(p.ownerMemberId) : "",
      goalId: p.goalId ? String(p.goalId) : "",
      startDate: p.startDate || "",
      endDate: p.endDate || "",
      status: p.status,
      progressPercent: String(p.progressPercent ?? 0),
      saving: false,
    });
  };

  const savePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!planModal.title.trim()) {
      showToast("Reja nomini kiriting.", "error");
      return;
    }
    setPlanModal((prev) => ({ ...prev, saving: true }));
    try {
      const payload = {
        title: planModal.title.trim(),
        summary: planModal.summary.trim() || null,
        phase: planModal.phase.trim() || "2026 Q4",
        department: planModal.department.trim() || "Strategiya",
        ownerMemberId: planModal.ownerMemberId ? Number(planModal.ownerMemberId) : null,
        goalId: planModal.goalId ? Number(planModal.goalId) : null,
        startDate: planModal.startDate.trim() || null,
        endDate: planModal.endDate.trim() || null,
        status: planModal.status,
        progressPercent: Math.max(0, Math.min(100, Number(planModal.progressPercent) || 0)),
      };
      if (planModal.editing) {
        await apiFetch(`/api/team/plans/${planModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast("Reja yangilandi.");
      } else {
        await apiFetch("/api/team/plans", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast("Yangi reja qo‘shildi.");
      }
      setPlanModal((prev) => ({ ...prev, open: false, saving: false }));
      await loadOverview();
    } catch (err) {
      setPlanModal((prev) => ({ ...prev, saving: false }));
      showToast(err instanceof Error ? err.message : "Rejani saqlab bo‘lmadi.", "error");
    }
  };

  const quickUpdatePlanProgress = async (p: TeamPlan, pct: number) => {
    const safePct = Math.max(0, Math.min(100, Math.round(pct)));
    try {
      await apiFetch(`/api/team/plans/${p.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          progressPercent: safePct,
          status: safePct === 100 ? "completed" : p.status,
        }),
      });
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Reja progressini yangilab bo‘lmadi.", "error");
    }
  };

  const confirmDeletePlan = (p: TeamPlan) => {
    setConfirmState({
      open: true,
      title: "Rejani o‘chirish",
      message: `"${p.title}" strategik rejasini o‘chirmoqchimisiz?`,
      confirmLabel: "O‘chirish",
      busy: false,
      onConfirm: async () => {
        await apiFetch(`/api/team/plans/${p.id}`, { method: "DELETE" });
        showToast("Reja o‘chirildi.");
        await loadOverview();
      },
    });
  };

  // --- Member CRUD & Telegram Linking ---
  const openCreateMember = () => {
    setMemberModal({
      open: true,
      editing: null,
      username: "",
      displayName: "",
      title: "",
      department: "Boshqaruv",
      role: "manager",
      password: "",
      linkMode: "later",
      telegramId: "",
      telegramUsername: "",
      isActive: true,
      saving: false,
    });
  };

  const openEditMember = (m: TeamMember) => {
    setMemberModal({
      open: true,
      editing: m,
      username: m.username,
      displayName: m.displayName,
      title: m.title,
      department: m.department,
      role: m.role,
      password: "",
      linkMode: m.telegramId ? "id" : m.pendingTelegramUsername ? "username" : "later",
      telegramId: m.telegramId || "",
      telegramUsername: m.telegramUsername || m.pendingTelegramUsername || "",
      isActive: m.isActive,
      saving: false,
    });
  };

  const saveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    setMemberModal((p) => ({ ...p, saving: true }));
    try {
      if (memberModal.editing) {
        const patch: Record<string, unknown> = {
          displayName: memberModal.displayName.trim(),
          title: memberModal.title.trim() || "Jamoa a'zosi",
          department: memberModal.department,
          role: memberModal.role,
          isActive: memberModal.isActive,
        };
        if (memberModal.password.trim()) patch.newPassword = memberModal.password.trim();
        if (memberModal.linkMode === "id" && memberModal.telegramId.trim()) {
          patch.telegramId = memberModal.telegramId.trim();
        } else if (memberModal.linkMode === "username" && memberModal.telegramUsername.trim()) {
          patch.telegramUsername = memberModal.telegramUsername.trim();
        }
        await apiFetch(`/api/team/members/${memberModal.editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        setMemberModal((p) => ({ ...p, open: false, saving: false }));
        showToast("Xodim ma‘lumotlari yangilandi.");
        await loadOverview();
      } else {
        const payload: Record<string, unknown> = {
          username: memberModal.username.trim(),
          displayName: memberModal.displayName.trim(),
          title: memberModal.title.trim() || "Jamoa a'zosi",
          department: memberModal.department,
          role: memberModal.role,
          password: memberModal.password.trim() || undefined,
        };
        if (memberModal.linkMode === "id" && memberModal.telegramId.trim()) {
          payload.telegramId = memberModal.telegramId.trim();
        } else if (memberModal.linkMode === "username" && memberModal.telegramUsername.trim()) {
          payload.telegramUsername = memberModal.telegramUsername.trim();
        }

        const res = await apiFetch<{
          member: TeamMember;
          telegramLinkUrl: string | null;
          autoResolvedFromUsername: boolean;
        }>("/api/team/members", {
          method: "POST",
          body: JSON.stringify(payload),
        });

        setMemberModal((p) => ({ ...p, open: false, saving: false }));
        await loadOverview();

        if (res.autoResolvedFromUsername) {
          showToast(`@${res.member.username} Telegram @username orqali darhol bog‘landi!`);
        } else if (res.telegramLinkUrl) {
          setLinkModal({
            open: true,
            memberName: res.member.displayName,
            username: res.member.username,
            deepLink: res.telegramLinkUrl,
            note: res.member.pendingTelegramUsername
              ? `@${res.member.pendingTelegramUsername} bazadan topilmadi. Xodim botga /start bosishi bilan avtomatik bog‘lanadi yoki quyidagi havola orqali darhol ulashi mumkin.`
              : "Login yaratildi. Quyidagi bir martalik havolani xodimga yuboring — Telegram botda Start bosishi bilan bog‘lanadi (24 soat amal qiladi).",
          });
        } else {
          showToast(`@${res.member.username} hisobi yaratildi.`);
        }
      }
    } catch (err) {
      setMemberModal((p) => ({ ...p, saving: false }));
      showToast(err instanceof Error ? err.message : "Xodimni saqlab bo‘lmadi.", "error");
    }
  };

  const generateTelegramLink = async (memberId: number | "me", memberName: string, username: string) => {
    try {
      const res = await apiFetch<{ telegramLinkUrl: string }>(`/api/team/members/${memberId}/telegram-link`, {
        method: "POST",
      });
      setLinkModal({
        open: true,
        memberName,
        username,
        deepLink: res.telegramLinkUrl,
        note: "Ushbu havola 24 soat amal qiladi va bir marta ishlatilgandan so‘ng avtomatik yopiladi.",
      });
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Telegram havolasini yaratib bo‘lmadi.", "error");
    }
  };

  const confirmUnlinkTelegram = (m: TeamMember) => {
    setConfirmState({
      open: true,
      title: "Telegramni uzish",
      message: `@${m.username} (${m.displayName}) hisobidan ulangan Telegram profilini uzmoqchimisiz?`,
      confirmLabel: "Uzish",
      busy: false,
      onConfirm: async () => {
        await apiFetch(`/api/team/members/${m.id}`, {
          method: "PATCH",
          body: JSON.stringify({ unlinkTelegram: true }),
        });
        showToast("Telegram hisobi uzildi.");
        await loadOverview();
      },
    });
  };

  const confirmDeleteMember = (m: TeamMember) => {
    setConfirmState({
      open: true,
      title: "Xodim loginini o‘chirish",
      message: `@${m.username} (${m.displayName}) hisobini butunlay o‘chirmoqchimisiz?`,
      confirmLabel: "O‘chirish",
      busy: false,
      onConfirm: async () => {
        await apiFetch(`/api/team/members/${m.id}`, { method: "DELETE" });
        showToast("Xodim hisobi o‘chirildi.");
        await loadOverview();
      },
    });
  };

  const toggleMemberActive = async (m: TeamMember) => {
    try {
      await apiFetch(`/api/team/members/${m.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !m.isActive }),
      });
      showToast(m.isActive ? "Hisob vaqtincha faolsizlantirildi." : "Hisob qayta faollashtirildi.");
      await loadOverview();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "O‘zgartirib bo‘lmadi.", "error");
    }
  };

  // ============================================================
  // RENDER: LOADING
  // ============================================================
  if (authStatus.loading) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-600">
          <CompanyLogoTile src={company.logoUrl} alt={company.companyName} size="sm" />
          <Loader2 className="w-4 h-4 animate-spin text-slate-900" />
          <span>{company.companyName} HQ yuklanmoqda...</span>
        </div>
      </div>
    );
  }

  // ============================================================
  // RENDER: AUTH / LOGIN SCREEN (Wentric Holding × SweetMarket)
  // ============================================================
  if (!authStatus.authenticated) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex flex-col lg:flex-row">
        {/* Left corporate holding panel */}
        <div className="relative lg:w-[46%] bg-[#0F172A] text-white p-8 lg:p-14 flex flex-col justify-between overflow-hidden">
          {/* Subtle Swiss architectural grid */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-[0.07]"
            style={{
              backgroundImage:
                "linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)",
              backgroundSize: "48px 48px",
            }}
          />

          <div className="relative z-10">
            {/* Wentric parent mark */}
            <div className="flex items-center gap-3.5">
              <CompanyLogoTile
                src={company.logoUrl}
                alt={company.companyName}
                size="lg"
                className="border-white/20"
              />
              <div className="min-w-0">
                <div className="text-lg font-semibold tracking-tight leading-tight">
                  {company.companyName}
                </div>
                <div className="text-xs text-slate-300 font-mono truncate">
                  {company.domain || "Group HQ"}
                  {company.legalEntity ? ` · ${company.legalEntity}` : ""}
                </div>
              </div>
            </div>

            <h1 className="mt-12 text-3xl lg:text-[40px] font-semibold tracking-tight leading-[1.12]">
              {company.tagline}
            </h1>
            <p className="mt-4 text-sm text-slate-300 leading-relaxed max-w-md">
              {company.description}
            </p>

            {/* Portfolio / subsidiary hierarchy card */}
            <div className="mt-10 rounded-xl border border-white/15 bg-white/[0.04] p-5 max-w-md space-y-4">
              <div className="text-[11px] font-medium text-slate-400 tracking-wide">
                Ekotizim portfeli
              </div>
              <div className="flex items-center gap-3.5">
                <CompanyLogoTile
                  src={company.subsidiaryLogoUrl}
                  alt={company.subsidiaryName}
                  size="md"
                  shape="rounded"
                  className="border-white/20"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-white truncate">
                    {company.subsidiaryName}
                  </div>
                  <div className="text-xs text-slate-300 font-mono truncate">
                    {company.subsidiaryDomain} · a {company.companyName} company
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-indigo-300 shrink-0" />
              </div>
              <div className="pt-3 border-t border-white/10 grid grid-cols-3 gap-3 text-xs">
                <div>
                  <div className="text-slate-400">OKR</div>
                  <div className="text-white font-medium mt-0.5">Maqsadlar</div>
                </div>
                <div>
                  <div className="text-slate-400">Ijro</div>
                  <div className="text-white font-medium mt-0.5">Vazifalar</div>
                </div>
                <div>
                  <div className="text-slate-400">Tizim</div>
                  <div className="text-white font-medium mt-0.5">Preview</div>
                </div>
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-12 pt-6 border-t border-white/10 flex items-center justify-between gap-4 text-xs text-slate-400">
            <span className="truncate">
              {company.companyName} · {company.headquarters} · {company.foundedYear}
            </span>
            <button
              type="button"
              onClick={onExitTeam}
              className="inline-flex items-center gap-1.5 text-slate-200 hover:text-white transition cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{company.subsidiaryName}</span>
            </button>
          </div>
        </div>

        {/* Right sign-in panel */}
        <div className="flex-1 flex items-center justify-center p-6 lg:p-14">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-7 lg:p-9">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold tracking-tight text-slate-900">
                  {teamAuthMode === "recovery"
                    ? "Parolni tiklash (OTP)"
                    : teamOtpChallenge
                    ? "2-bosqichli OTP tasdiqlash"
                    : "Boshqaruv paneliga kirish"}
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  {teamAuthMode === "recovery"
                    ? "Telegram bot yoki Google Authenticator orqali parolni xavfsiz yangilang"
                    : teamOtpChallenge
                    ? "Hisobingizni himoyalash uchun 6 xonali tasdiqlash kodini kiriting"
                    : "Jamoa logini, Master Admin kodi yoki Telegram orqali kiring"}
                </p>
              </div>
              <Lock className="w-4 h-4 text-slate-400 shrink-0 mt-1" />
            </div>

            {!authStatus.dbConnected && (
              <div className="mt-5 p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                Ma’lumotlar bazasi (PostgreSQL) ushbu muhitda ulanmagan. Ishchi serverda (`sweetmarket.uz`)
                barcha jamoa ma’lumotlari va Telegram tasdiqlash to‘liq ishlaydi.
              </div>
            )}

            {teamAuthMode === "recovery" ? (
              <div className="mt-6 space-y-4">
                {!recoveryStep ? (
                  <form onSubmit={handleTeamRecoveryStart} className="space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Jamoa loginingiz (username)
                      </label>
                      <input
                        type="text"
                        required
                        value={recoveryUsername}
                        onChange={(e) => setRecoveryUsername(e.target.value)}
                        placeholder="Masalan: sardor"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                      />
                    </div>
                    {recoveryError && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                        {recoveryError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={recoveryBusy}
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {recoveryBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                      <span>Tiklash kodini olish</span>
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleTeamRecoveryReset} className="space-y-3.5">
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                      {recoveryStep.telegramSent
                        ? `Telegram (${recoveryStep.maskedRecipient || "bot"}) orqali 6 xonali tiklash kodi yuborildi.`
                        : "Google Authenticator ilovangizdagi 6 xonali kodni kiriting."}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        6 xonali tasdiqlash kodi
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, ""))}
                        placeholder="000000"
                        className="w-full px-3.5 py-2.5 text-center tracking-[0.28em] font-mono text-base border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Yangi kuchli parol (kamida 8 belgi, harf + raqam)
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={recoveryNewPassword}
                        onChange={(e) => setRecoveryNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Parolni tasdiqlang
                      </label>
                      <input
                        type="password"
                        required
                        minLength={8}
                        value={recoveryConfirmPassword}
                        onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
                      />
                    </div>
                    {recoveryError && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                        {recoveryError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={recoveryBusy || recoveryCode.length !== 6}
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                    >
                      {recoveryBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                      <span>Parolni yangilash</span>
                    </button>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setTeamAuthMode("login");
                    setRecoveryStep(null);
                    setRecoveryError(null);
                  }}
                  className="w-full py-2 text-xs text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                >
                  ← Kirish oynasiga qaytish
                </button>
              </div>
            ) : teamOtpChallenge ? (
              <form onSubmit={handleVerifyTeamOtp} className="mt-6 space-y-4">
                <div className="p-3.5 rounded-lg bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 space-y-1">
                  <div className="font-semibold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-indigo-700" />
                    <span>
                      {teamOtpChallenge.otpMethod === "both"
                        ? "Telegram OTP yoki Google Authenticator"
                        : teamOtpChallenge.otpMethod === "totp"
                        ? "Google Authenticator (2FA)"
                        : "Telegram Bot OTP"}
                    </span>
                  </div>
                  <p className="text-indigo-800/90 leading-relaxed">
                    {teamOtpChallenge.telegramSent
                      ? `Tasdiqlash kodi Telegram (${teamOtpChallenge.maskedRecipient || "bot"}) ga yuborildi.`
                      : teamOtpChallenge.totpAvailable
                      ? "Authenticator ilovangizdagi 6 xonali kodni kiriting."
                      : teamOtpChallenge.telegramError || "6 xonali tasdiqlash kodini kiriting."}
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    6 xonali OTP kodi
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    autoFocus
                    required
                    value={teamOtpCode}
                    onChange={(e) => setTeamOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full px-3.5 py-3 text-center tracking-[0.35em] font-mono text-lg border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                  />
                </div>

                {loginError && (
                  <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                    {loginError}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loginBusy || teamOtpCode.length !== 6}
                  className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer"
                >
                  {loginBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>Tasdiqlash va Kirish</span>
                </button>

                <div className="flex items-center justify-between text-xs pt-1">
                  {(teamOtpChallenge.otpMethod === "telegram" || teamOtpChallenge.otpMethod === "both") && (
                    <button
                      type="button"
                      disabled={teamOtpResending}
                      onClick={handleResendTeamOtp}
                      className="text-indigo-700 hover:underline font-medium cursor-pointer disabled:opacity-60"
                    >
                      {teamOtpResending ? "Yuborilmoqda..." : "Kodni qayta yuborish"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setTeamOtpChallenge(null);
                      setTeamOtpCode("");
                      setLoginError(null);
                    }}
                    className="text-slate-600 hover:text-slate-900 cursor-pointer ml-auto"
                  >
                    ← Ortga
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="mt-6 grid grid-cols-2 p-1 rounded-lg bg-slate-100 border border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      stopPolling();
                      setLoginTab("password");
                      setLoginError(null);
                    }}
                    className={`py-2 text-xs font-medium rounded-md transition cursor-pointer whitespace-nowrap ${
                      loginTab === "password"
                        ? "bg-white text-slate-900 border border-slate-200"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Login va parol
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginTab("telegram");
                      setLoginError(null);
                    }}
                    className={`py-2 text-xs font-medium rounded-md transition cursor-pointer whitespace-nowrap ${
                      loginTab === "telegram"
                        ? "bg-white text-slate-900 border border-slate-200"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    Telegram orqali
                  </button>
                </div>

                {loginTab === "password" ? (
                  <form onSubmit={handlePasswordLogin} className="mt-6 space-y-4">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1.5">
                        Login yoki Admin Telegram ID
                      </label>
                      <input
                        type="text"
                        value={loginUsername}
                        onChange={(e) => setLoginUsername(e.target.value)}
                        placeholder="Masalan: sardor yoki 123456789"
                        autoComplete="username"
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                      />
                      <p className="text-[11px] text-slate-500 mt-1">
                        Master Admin kodi bilan kirishda login maydonini bo‘sh qoldirish mumkin.
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="block text-xs font-medium text-slate-700">
                          Parol yoki Admin kodi
                        </label>
                        <button
                          type="button"
                          onClick={() => {
                            setRecoveryUsername(loginUsername.trim());
                            setRecoveryError(null);
                            setRecoveryStep(null);
                            setTeamAuthMode("recovery");
                          }}
                          className="text-[11px] font-medium text-indigo-700 hover:underline cursor-pointer"
                        >
                          Parolni unutdingizmi? Tiklash (OTP)
                        </button>
                      </div>
                      <input
                        type="password"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        placeholder="••••••••"
                        autoComplete="current-password"
                        required
                        className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
                      />
                    </div>

                    {loginError && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                        {loginError}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={loginBusy}
                      className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
                    >
                      {loginBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
                      <span>Kirish</span>
                    </button>
                  </form>
                ) : (
                  <div className="mt-6 space-y-4">
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Telegram hisobingiz {company.companyName} jamoa loginiga biriktirilgan bo‘lsa (yoki Admin ID
                      bo‘lsa), bir bosishda bot orqali kirishingiz mumkin.
                    </p>

                    {!authStatus.telegramConfigured ? (
                      <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                        Telegram bot ushbu muhitda sozlanmagan. Iltimos, «Login va parol» bo‘limidan kiring.
                      </div>
                    ) : tgLoginState.status === "pending" && tgLoginState.deepLink ? (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-medium text-slate-900 flex items-center gap-2">
                            <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-700" />
                            Telegram tasdiqlash kutilmoqda...
                          </span>
                          <span className="font-mono text-slate-500">
                            {authStatus.botUsername ? `@${authStatus.botUsername}` : ""}
                          </span>
                        </div>
                        <a
                          href={tgLoginState.deepLink}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium flex items-center justify-center gap-2 transition whitespace-nowrap"
                        >
                          <Send className="w-4 h-4" />
                          <span>Telegram botda tasdiqlash</span>
                          <ExternalLink className="w-3.5 h-3.5 opacity-70" />
                        </a>
                        <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1">
                          <button
                            type="button"
                            onClick={() => copyValue(tgLoginState.deepLink!, "Bot havolasi nusxalandi")}
                            className="inline-flex items-center gap-1 hover:text-slate-900 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Havolani nusxalash</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              stopPolling();
                              setTgLoginState({
                                status: "idle",
                                deepLink: null,
                                code: null,
                                sessionToken: null,
                                error: null,
                              });
                            }}
                            className="hover:text-slate-900 cursor-pointer"
                          >
                            Bekor qilish
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={tgLoginState.status === "starting" || !authStatus.dbConnected}
                        onClick={handleStartTelegramLogin}
                        className="w-full py-2.5 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
                      >
                        {tgLoginState.status === "starting" ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <Send className="w-4 h-4" />
                        )}
                        <span>Telegram bot havolasini olish</span>
                      </button>
                    )}

                    {tgLoginState.error && (
                      <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                        {tgLoginState.error}
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="mt-6 pt-5 border-t border-slate-200 flex items-center justify-between text-xs text-slate-500">
              <span>
                {authStatus.dbConnected
                  ? `${formatNumber(authStatus.memberCount)} ta jamoa logini`
                  : "Baza ulanmagan"}
              </span>
              <button
                type="button"
                onClick={onExitTeam}
                className="text-slate-700 hover:text-slate-900 font-medium cursor-pointer whitespace-nowrap"
              >
                Do‘konga qaytish
              </button>
            </div>
          </div>
        </div>

        {toast && (
          <div
            className={`fixed bottom-5 right-5 z-50 px-4 py-3 rounded-lg border text-xs font-medium ${
              toast.type === "error"
                ? "bg-rose-50 border-rose-200 text-rose-800"
                : "bg-slate-900 border-slate-900 text-white"
            }`}
          >
            {toast.text}
          </div>
        )}
      </div>
    );
  }

  // ============================================================
  // RENDER: AUTHENTICATED EXECUTIVE HQ
  // ============================================================
  const myMemberRecord =
    actor?.kind === "member" && actor.memberId ? memberMap.get(actor.memberId) || null : null;

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full bg-white border-r border-slate-200">
      {/* Parent Company Brand */}
      <div className="px-4 h-16 border-b border-slate-200 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => setActiveSection("company")}
          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer group"
        >
          <CompanyLogoTile src={company.logoUrl} alt={company.companyName} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900 truncate group-hover:text-indigo-700 transition">
              {company.companyName}
            </div>
            <div className="text-[11px] font-mono text-slate-500 truncate">
              {company.domain || "Group HQ"}
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          className="lg:hidden p-1.5 rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          aria-label="Menyuni yopish"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Subsidiary indicator */}
      <div className="px-3 pt-3 pb-1 shrink-0">
        <div className="px-3 py-2.5 rounded-lg bg-[#F7F8FA] border border-slate-200 flex items-center gap-2.5">
          <CompanyLogoTile
            src={company.subsidiaryLogoUrl}
            alt={company.subsidiaryName}
            size="sm"
            shape="rounded"
          />
          <div className="min-w-0">
            <div className="text-[11px] text-slate-500 leading-tight">Asosiy bo‘linma</div>
            <div className="text-xs font-semibold text-slate-900 truncate">
              {company.subsidiaryName}
            </div>
          </div>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 overflow-y-auto p-3 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setActiveSection(item.id);
                setMobileNavOpen(false);
              }}
              className={`w-full px-3 py-2 rounded-lg text-sm flex items-center justify-between transition cursor-pointer whitespace-nowrap ${
                active
                  ? "bg-slate-900 text-white font-medium"
                  : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.hint && (
                <span className={`text-[10px] ${active ? "text-slate-300" : "text-slate-400"}`}>
                  {item.hint}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-slate-200 space-y-1.5 shrink-0">
        <div className="px-3 py-2.5 rounded-lg bg-[#F7F8FA] border border-slate-200">
          <div className="text-xs font-semibold text-slate-900 truncate">{actor?.displayName}</div>
          <div className="text-[11px] text-slate-500 truncate mt-0.5">
            {actor ? ROLE_LABELS[actor.role] : ""} · @{actor?.username}
          </div>
          {actor?.telegramId ? (
            <div className="text-[11px] text-emerald-700 mt-1 font-mono tabular-nums truncate">
              TG: {actor.telegramUsername ? `@${actor.telegramUsername}` : actor.telegramId}
            </div>
          ) : (
            <div className="text-[11px] text-slate-500 mt-1">Telegram bog‘lanmagan</div>
          )}
        </div>

        {onOpenAdmin && (
          <button
            type="button"
            onClick={onOpenAdmin}
            className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Admin CRM (/admin)</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            if (onOpenGroup) onOpenGroup(null);
            else window.location.assign("/group");
          }}
          className="w-full px-3 py-2 rounded-lg text-xs font-medium text-indigo-700 hover:bg-indigo-50 flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
        >
          <Globe className="w-3.5 h-3.5" />
          <span>Asoschilar (/group)</span>
        </button>
        {onOpenMarketing && (
          <button
            type="button"
            onClick={onOpenMarketing}
            className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Marketing Hub</span>
          </button>
        )}
        <button
          type="button"
          onClick={onExitTeam}
          className="w-full px-3 py-2 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{company.subsidiaryName} do‘koni</span>
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="w-full px-3 py-2 rounded-lg text-xs font-medium text-rose-700 hover:bg-rose-50 flex items-center gap-2 transition cursor-pointer whitespace-nowrap"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Chiqish</span>
        </button>
      </div>
    </div>
  );

  const renderPrimaryHeaderAction = () => {
    if (activeSection === "goals" && canWrite) {
      return (
        <button
          type="button"
          onClick={openCreateGoal}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Yangi maqsad</span>
        </button>
      );
    }
    if (activeSection === "tasks" && canWrite) {
      return (
        <button
          type="button"
          onClick={() => openCreateTask("todo")}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Yangi vazifa</span>
        </button>
      );
    }
    if (activeSection === "roadmap" && canWrite) {
      return (
        <button
          type="button"
          onClick={openCreatePlan}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Yangi reja</span>
        </button>
      );
    }
    if (activeSection === "company" && isOwner) {
      return (
        <button
          type="button"
          onClick={openEditCompany}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>Profilni tahrirlash</span>
        </button>
      );
    }
    if (activeSection === "team" && isOwner) {
      return (
        <button
          type="button"
          onClick={openCreateMember}
          className="px-3.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Yangi login yaratish</span>
        </button>
      );
    }
    if (activeSection === "system" && onOpenAdmin) {
      return (
        <button
          type="button"
          onClick={onOpenAdmin}
          className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
        >
          <span>Admin panelga o‘tish</span>
          <ArrowUpRight className="w-3.5 h-3.5" />
        </button>
      );
    }
    return null;
  };

  // ============================================================
  // SVG DONUT FOR TASK STATUS (100% real data)
  // ============================================================
  const renderTaskDonut = () => {
    const total = overview?.tasks.length || 0;
    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    let cumulative = 0;

    return (
      <div className="flex items-center gap-6">
        <div className="relative w-28 h-28 shrink-0">
          <svg viewBox="0 0 100 100" className="w-full h-full -rotate-90">
            <circle cx="50" cy="50" r={radius} fill="none" stroke="#F1F5F9" strokeWidth="10" />
            {total > 0 &&
              taskDistribution.map((seg) => {
                if (seg.count <= 0) return null;
                const dash = (seg.count / total) * circumference;
                const offset = -cumulative;
                cumulative += dash;
                return (
                  <circle
                    key={seg.status}
                    cx="50"
                    cy="50"
                    r={radius}
                    fill="none"
                    stroke={seg.strokeColor}
                    strokeWidth="10"
                    strokeDasharray={`${dash} ${circumference}`}
                    strokeDashoffset={offset}
                  />
                );
              })}
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-xl font-semibold text-slate-900 font-mono tabular-nums">
              {formatNumber(total)}
            </span>
            <span className="text-[10px] text-slate-500">vazifa</span>
          </div>
        </div>

        <div className="flex-1 space-y-2 min-w-0">
          {taskDistribution.map((seg) => (
            <div key={seg.status} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${seg.barBg}`} />
                <span className="text-slate-700 truncate">{seg.label}</span>
              </div>
              <span className="font-mono tabular-nums text-slate-900 shrink-0">
                {formatNumber(seg.count)}{" "}
                <span className="text-slate-400">({seg.pct}%)</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  };

  // ============================================================
  // SECTION: OVERVIEW
  // ============================================================
  const renderOverview = () => {
    if (!overview) return null;
    const { platform, workspace } = overview;
    const topGoals = overview.goals.filter((g) => g.status !== "completed").slice(0, 5);
    const upcomingTasks = overview.tasks.filter((t) => t.status !== "done").slice(0, 6);

    return (
      <div className="space-y-6">
        {/* Executive Wentric Holding Banner */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="p-6 lg:p-7 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6">
            <div className="flex items-start gap-4 min-w-0">
              <CompanyLogoTile src={company.logoUrl} alt={company.companyName} size="xl" />
              <div className="min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h2 className="text-xl lg:text-2xl font-semibold tracking-tight text-slate-900">
                    {company.companyName}
                  </h2>
                  {company.domain && (
                    <span className="text-xs font-mono text-indigo-700 font-medium">
                      {company.domain}
                    </span>
                  )}
                  {company.legalEntity && (
                    <span className="text-xs text-slate-500">· {company.legalEntity}</span>
                  )}
                </div>
                <p className="text-sm text-slate-700 mt-1">{company.tagline}</p>
                <p className="text-xs text-slate-500 mt-1.5 max-w-2xl leading-relaxed">
                  {company.description}
                </p>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                  <span>{company.headquarters}</span>
                  <span>· Tashkil etilgan: {company.foundedYear}</span>
                  {isOwner && (
                    <button
                      type="button"
                      onClick={openEditCompany}
                      className="text-indigo-700 hover:underline font-medium cursor-pointer"
                    >
                      · Profilni tahrirlash
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Parent → Subsidiary visual card */}
            <div className="xl:w-[340px] shrink-0 rounded-xl bg-[#F7F8FA] border border-slate-200 p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span className="font-medium text-slate-700">Guruh tuzilmasi</span>
                <button
                  type="button"
                  onClick={() => setActiveSection("company")}
                  className="text-indigo-700 hover:underline cursor-pointer"
                >
                  Batafsil
                </button>
              </div>
              <div className="flex items-center gap-3">
                <CompanyLogoTile src={company.logoUrl} alt={company.companyName} size="md" />
                <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
                <CompanyLogoTile
                  src={company.subsidiaryLogoUrl}
                  alt={company.subsidiaryName}
                  size="md"
                  shape="rounded"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {company.subsidiaryName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 truncate">
                    {company.subsidiaryDomain}
                  </div>
                  <div
                    className={`text-[11px] font-medium mt-0.5 ${
                      platform.platformPaused ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {platform.platformPaused ? "Vaqtincha to‘xtatilgan" : "Faol bo‘linma"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {platform.platformPaused && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-4 h-4 text-rose-700 mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-medium text-rose-900">
                  {company.subsidiaryName} faoliyati vaqtincha to‘xtatilgan (Preview)
                </div>
                <div className="text-xs text-rose-700 mt-0.5">
                  {platform.platformPauseMessage || "Holatni o‘zgartirish uchun Admin CRM paneliga o‘ting."}
                </div>
              </div>
            </div>
            {onOpenAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="text-xs font-medium text-rose-800 hover:underline whitespace-nowrap cursor-pointer"
              >
                Admin CRM
              </button>
            )}
          </div>
        )}

        {/* Read-only SweetMarket snapshot bar */}
        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src="/assets/aistudio/sweetmarket_logo_trimmed.png"
                alt={company.subsidiaryName}
                className="h-6 w-auto object-contain shrink-0"
              />
              <span className="text-xs text-slate-400 hidden sm:inline">·</span>
              <span className="text-xs text-slate-500 truncate hidden sm:inline">
                Real vaqt ko‘rsatkichlari · Faqat ko‘rish
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveSection("system")}
              className="text-xs font-medium text-indigo-700 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Tizim preview</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 divide-y md:divide-y-0 md:divide-x divide-slate-200">
            {[
              {
                label: "Jami buyurtmalar",
                value: formatNumber(platform.totalOrders),
                sub: `${formatNumber(platform.activeOrders)} ta faol`,
              },
              {
                label: "Umumiy tushum",
                value: formatMoney(platform.totalRevenue),
                sub: "Bekor qilingansiz",
              },
              {
                label: "Faol mahsulotlar",
                value: formatNumber(platform.activeProducts),
                sub: `${formatNumber(platform.draftProducts)} ta qoralama`,
              },
              {
                label: "Hamkorlar",
                value: formatNumber(platform.activePartners),
                sub: `${formatNumber(platform.totalPartners)} tadan faol`,
              },
              {
                label: "Mijozlar",
                value: formatNumber(platform.totalCustomers),
                sub: `${formatNumber(platform.telegramCustomers)} ta Telegram`,
              },
              {
                label: "Platforma holati",
                value: platform.platformPaused ? "To‘xtatilgan" : "Faol",
                sub: platform.tolovgoEnabled ? "TolovGo yoqilgan" : "TolovGo o‘chiq",
                valueClass: platform.platformPaused ? "text-rose-700" : "text-emerald-700",
              },
            ].map((item) => (
              <div key={item.label} className="p-4 lg:p-5">
                <div className="text-xs text-slate-500">{item.label}</div>
                <div
                  className={`mt-1.5 text-lg font-semibold tracking-tight font-mono tabular-nums ${
                    item.valueClass || "text-slate-900"
                  }`}
                >
                  {item.value}
                </div>
                <div className="mt-1 text-[11px] text-slate-500 tabular-nums">{item.sub}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Executive KPI summary cards */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[
            {
              label: "Faol maqsadlar",
              value: formatNumber(workspace.activeGoals),
              sub: `O‘rtacha bajarilish ${workspace.goalProgressAvg}%`,
              accent: workspace.atRiskGoals > 0 ? `${workspace.atRiskGoals} ta xavf ostida` : null,
              onClick: () => setActiveSection("goals"),
            },
            {
              label: "Ochiq vazifalar",
              value: formatNumber(workspace.openTasks),
              sub: `${formatNumber(workspace.doneTasks)} ta bajarilgan`,
              accent: workspace.overdueTasks > 0 ? `${workspace.overdueTasks} ta kechikkan` : null,
              onClick: () => setActiveSection("tasks"),
            },
            {
              label: "Faol rejalar",
              value: formatNumber(workspace.activePlans),
              sub: `Jami ${formatNumber(workspace.totalPlans)} ta bosqich`,
              accent: null,
              onClick: () => setActiveSection("roadmap"),
            },
            {
              label: "Jamoa va Telegram",
              value: `${formatNumber(workspace.linkedMembers)} / ${formatNumber(workspace.totalMembers)}`,
              sub: "Telegramga ulangan loginlar",
              accent: null,
              onClick: () => setActiveSection("team"),
            },
          ].map((k) => (
            <button
              key={k.label}
              type="button"
              onClick={k.onClick}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-2xl p-5 transition cursor-pointer"
            >
              <div className="text-xs font-medium text-slate-500">{k.label}</div>
              <div className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
                {k.value}
              </div>
              <div className="mt-1.5 text-xs text-slate-500 tabular-nums">
                {k.sub}
                {k.accent && <span className="text-rose-700 font-medium"> · {k.accent}</span>}
              </div>
            </button>
          ))}
        </section>

        {/* Real-data Executive Analytics Strip */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-2xl p-5 lg:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Vazifalar taqsimoti</h2>
                <p className="text-xs text-slate-500">Bosqichlar bo‘yicha real holat</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection("tasks")}
                className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
              >
                Doskani ochish
              </button>
            </div>
            {renderTaskDonut()}
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl p-5 lg:p-6">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Bo‘limlar bo‘yicha faollik</h2>
                <p className="text-xs text-slate-500">Biriktirilgan maqsadlar va vazifalar kesimida</p>
              </div>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {departmentBreakdown.length} bo‘lim
              </span>
            </div>
            {departmentBreakdown.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500">
                Hali bo‘limlar bo‘yicha maqsad yoki vazifa kiritilmagan.
              </div>
            ) : (
              <div className="space-y-3">
                {departmentBreakdown.map((d) => {
                  const total = d.goals + d.tasks;
                  const max = Math.max(
                    1,
                    ...departmentBreakdown.map((x) => x.goals + x.tasks)
                  );
                  const widthPct = Math.round((total / max) * 100);
                  return (
                    <div key={d.dept} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-800">{d.dept}</span>
                        <span className="font-mono tabular-nums text-slate-500">
                          {d.goals} maqsad · {d.tasks} vazifa ({d.doneTasks} tayyor)
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-slate-900 transition-all"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Balanced two-column executive digest */}
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <section className="xl:col-span-7 bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Strategik maqsadlar</h2>
              <button
                type="button"
                onClick={() => setActiveSection("goals")}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Barchasi ({formatNumber(overview.goals.length)})
              </button>
            </div>
            {topGoals.length === 0 ? (
              <div className="p-8 text-center">
                <p className="text-sm text-slate-600">Hozircha faol strategik maqsadlar kiritilmagan.</p>
                {canWrite && (
                  <button
                    type="button"
                    onClick={openCreateGoal}
                    className="mt-3 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Birinchi maqsadni yaratish</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {topGoals.map((g) => {
                  const pct = goalPercent(g);
                  const owner = g.ownerMemberId ? memberMap.get(g.ownerMemberId) : null;
                  const meta = GOAL_STATUS_META[g.status];
                  return (
                    <div key={g.id} className="p-4 lg:px-5 space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 truncate">{g.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            {g.quarter} · {g.department}
                            {owner ? ` · ${owner.displayName}` : ""}
                            {g.dueDate ? ` · ${g.dueDate}` : ""}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-semibold text-slate-900 font-mono tabular-nums">
                            {pct}%
                          </div>
                          <div className={`text-[11px] font-medium ${meta.textClass}`}>
                            {meta.label}
                          </div>
                        </div>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-indigo-700 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <div className="xl:col-span-5 space-y-6">
            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">Navbatdagi vazifalar</h2>
                <button
                  type="button"
                  onClick={() => setActiveSection("tasks")}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Barchasi ({formatNumber(overview.tasks.length)})
                </button>
              </div>
              {upcomingTasks.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Ochiq vazifalar yo‘q.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {upcomingTasks.map((t) => {
                    const overdue = isTaskOverdue(t);
                    const assignee = t.assigneeMemberId ? memberMap.get(t.assigneeMemberId) : null;
                    return (
                      <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="text-sm text-slate-900 truncate">{t.title}</div>
                          <div className="text-xs text-slate-500 mt-0.5 truncate tabular-nums">
                            {TASK_STATUS_META[t.status].label} · {t.department}
                            {assignee ? ` · ${assignee.displayName}` : ""}
                          </div>
                        </div>
                        <div
                          className={`text-xs font-mono tabular-nums shrink-0 ${
                            overdue ? "text-rose-700 font-medium" : "text-slate-500"
                          }`}
                        >
                          {t.dueDate || "—"}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900">So‘nggi tizim harakatlari</h2>
                <button
                  type="button"
                  onClick={() => setActiveSection("system")}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  Loglar
                </button>
              </div>
              {overview.recentLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">Hozircha yozuvlar yo‘q.</div>
              ) : (
                <div className="divide-y divide-slate-200">
                  {overview.recentLogs.slice(0, 6).map((log) => (
                    <div key={log.id} className="px-5 py-2.5 flex items-start justify-between gap-3 text-xs">
                      <div className="min-w-0">
                        <div className="text-slate-900 font-medium truncate">{log.action}</div>
                        <div className="text-slate-500 truncate mt-0.5">
                          {log.actor || "tizim"}
                          {log.details ? ` · ${log.details}` : ""}
                        </div>
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-slate-400 shrink-0">
                        {formatDateTime(log.createdAt).slice(5)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    );
  };

  // ============================================================
  // SECTION: COMPANY & BRAND (Wentric → SweetMarket)
  // ============================================================
  const renderCompany = () => {
    const platformPaused = Boolean(overview?.platform.platformPaused);

    return (
      <div className="space-y-6">
        {/* Holding Architecture Showcase */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 lg:p-8">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-6">
            <div className="flex items-start gap-5 min-w-0">
              <CompanyLogoTile src={company.logoUrl} alt={company.companyName} size="xl" />
              <div className="min-w-0">
                <div className="text-xs font-medium text-indigo-700">Bosh kompaniya (Holding)</div>
                <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">
                  {company.companyName}
                </h2>
                <p className="text-sm text-slate-600 mt-1">{company.tagline}</p>
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span className="inline-flex items-center gap-1.5 font-mono text-slate-900">
                    <Globe className="w-3.5 h-3.5 text-slate-400" />
                    {company.domain || "Domen kiritilmagan"}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400" />
                    {company.headquarters}
                  </span>
                  <span className="font-mono tabular-nums text-slate-500">
                    Tashkil topgan: {company.foundedYear}
                  </span>
                </div>
              </div>
            </div>

            {isOwner ? (
              <button
                type="button"
                onClick={openEditCompany}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Tahrirlash (domen, izoh, MChJ, logo)</span>
              </button>
            ) : (
              <div className="text-xs text-slate-500 border border-slate-200 rounded-lg px-3 py-2 bg-[#F7F8FA] shrink-0">
                Faqat Rahbar (Owner) tahrirlay oladi
              </div>
            )}
          </div>

          <p className="mt-6 pt-6 border-t border-slate-200 text-sm text-slate-700 leading-relaxed max-w-3xl">
            {company.description}
          </p>

          {/* Visual Ecosystem Tree */}
          <div className="mt-8 pt-6 border-t border-slate-200">
            <div className="text-xs font-semibold text-slate-900 mb-4">
              Korporativ ekotizim va bo‘linmalar tuzilmasi
            </div>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              <div className="md:col-span-5 p-5 rounded-xl bg-[#0F172A] text-white flex items-center gap-4">
                <CompanyLogoTile
                  src={company.logoUrl}
                  alt={company.companyName}
                  size="lg"
                  className="border-white/20"
                />
                <div className="min-w-0">
                  <div className="text-[11px] text-indigo-300">Bosh kompaniya</div>
                  <div className="text-base font-semibold truncate">{company.companyName}</div>
                  <div className="text-xs font-mono text-slate-300 truncate">
                    {company.domain || "—"}
                    {company.legalEntity ? ` · ${company.legalEntity}` : ""}
                  </div>
                </div>
              </div>

              <div className="md:col-span-2 flex items-center justify-center text-slate-400">
                <div className="hidden md:flex items-center w-full">
                  <div className="flex-1 h-px bg-slate-300" />
                  <ArrowRight className="w-4 h-4 text-slate-400 mx-1 shrink-0" />
                  <div className="flex-1 h-px bg-slate-300" />
                </div>
                <span className="md:hidden text-xs">↓ asosiy bo‘linma</span>
              </div>

              <div className="md:col-span-5 p-5 rounded-xl bg-[#F7F8FA] border border-slate-200 flex items-center gap-4">
                <CompanyLogoTile
                  src={company.subsidiaryLogoUrl}
                  alt={company.subsidiaryName}
                  size="lg"
                  shape="rounded"
                />
                <div className="min-w-0 flex-1">
                  <div className="text-[11px] text-slate-500">
                    {company.companyName} ekotizimi bo‘linmasi
                  </div>
                  <div className="text-base font-semibold text-slate-900 truncate">
                    {company.subsidiaryName}
                  </div>
                  <div className="text-xs font-mono text-slate-600 truncate">
                    {company.subsidiaryDomain}
                  </div>
                  <div
                    className={`text-[11px] font-medium mt-0.5 ${
                      platformPaused ? "text-rose-700" : "text-emerald-700"
                    }`}
                  >
                    {platformPaused ? "Vaqtincha to‘xtatilgan" : "Faol ishlamoqda"}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Corporate registry & brand details */}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Kompaniya rekvizitlari</h3>
              {isOwner && (
                <button
                  type="button"
                  onClick={openEditCompany}
                  className="text-xs font-medium text-indigo-700 hover:underline cursor-pointer"
                >
                  Tahrirlash
                </button>
              )}
            </div>
            <div className="divide-y divide-slate-200 text-xs">
              {[
                { label: "Kompaniya nomi", value: company.companyName },
                { label: "Domen", value: company.domain || "Kiritilmagan", mono: true },
                {
                  label: "Yuridik shaxs / MChJ (ixtiyoriy)",
                  value: company.legalEntity || "Hali kiritilmagan — keyinroq qo‘shish mumkin",
                  muted: !company.legalEntity,
                },
                { label: "Bosh ofis", value: company.headquarters },
                { label: "Tashkil topgan yil", value: company.foundedYear, mono: true },
                { label: "Oxirgi yangilanish", value: formatDateTime(company.updatedAt), mono: true },
              ].map((row) => (
                <div key={row.label} className="px-5 py-3.5 flex items-center justify-between gap-4">
                  <span className="text-slate-500">{row.label}</span>
                  <span
                    className={`text-right ${row.mono ? "font-mono tabular-nums" : ""} ${
                      row.muted ? "text-slate-400" : "text-slate-900 font-medium"
                    }`}
                  >
                    {row.value}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900">Rasmiy logotiplar</h3>
              {isOwner && (
                <>
                  <input
                    ref={directLogoUploadRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadCompanyLogo(e.target.files?.[0], false)}
                  />
                  <button
                    type="button"
                    disabled={directLogoUploading}
                    onClick={() => directLogoUploadRef.current?.click()}
                    className="text-xs font-medium text-indigo-700 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    {directLogoUploading ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Upload className="w-3.5 h-3.5" />
                    )}
                    <span>{directLogoUploading ? "Yuklanmoqda..." : "Logo yuklash"}</span>
                  </button>
                </>
              )}
            </div>
            <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 flex flex-col items-center text-center gap-3">
                <CompanyLogoTile src={company.logoUrl} alt={company.companyName} size="xl" />
                <div>
                  <div className="text-xs font-semibold text-slate-900">{company.companyName}</div>
                  <div className="text-[11px] font-mono text-slate-500">Bosh brend belgisi</div>
                </div>
                {isOwner && (
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <button
                      type="button"
                      disabled={directLogoUploading}
                      onClick={() => directLogoUploadRef.current?.click()}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-800 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Yangi rasm</span>
                    </button>
                    <button
                      type="button"
                      disabled={directLogoUploading}
                      onClick={() => openCropperForCurrentLogo(false)}
                      className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-[11px] font-medium text-indigo-700 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                    >
                      <Sparkles className="w-3 h-3" />
                      <span>Dumaloq sozlash</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 flex flex-col items-center text-center gap-3">
                <div className="h-16 px-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-center">
                  <img
                    src="/assets/aistudio/sweetmarket_logo_trimmed.png"
                    alt={company.subsidiaryName}
                    className="h-10 w-auto object-contain"
                  />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-900">{company.subsidiaryName}</div>
                  <div className="text-[11px] font-mono text-slate-500">
                    a {company.companyName} company
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  };

  // ============================================================
  // SECTION: GOALS (OKR)
  // ============================================================
  const renderGoals = () => {
    if (!overview) return null;
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col md:flex-row gap-3 md:items-center md:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={goalSearch}
              onChange={(e) => setGoalSearch(e.target.value)}
              placeholder="Maqsad yoki bo‘lim qidirish..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={goalQuarterFilter}
              onChange={(e) => setGoalQuarterFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Barcha choraklar</option>
              {quarterOptions.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
            <select
              value={goalStatusFilter}
              onChange={(e) => setGoalStatusFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Barcha holatlar</option>
              {Object.entries(GOAL_STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filteredGoals.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
            <Target className="w-6 h-6 text-slate-400 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">Maqsadlar topilmadi</h3>
            <p className="mt-1 text-xs text-slate-500">
              Choraklik strategik maqsad va KPI ko‘rsatkichlarini shu yerdan qo‘shing.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={openCreateGoal}
                className="mt-4 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangi maqsad qo‘shish</span>
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
            {filteredGoals.map((g) => {
              const pct = goalPercent(g);
              const owner = g.ownerMemberId ? memberMap.get(g.ownerMemberId) : null;
              const statusMeta = GOAL_STATUS_META[g.status];
              const priorityMeta = PRIORITY_META[g.priority];
              return (
                <div key={g.id} className="p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-base font-semibold text-slate-900">{g.title}</div>
                      {g.description && (
                        <p className="text-xs text-slate-600 mt-1 max-w-3xl leading-relaxed">
                          {g.description}
                        </p>
                      )}
                      <div className="mt-2 text-xs text-slate-500 tabular-nums">
                        {g.quarter} · {g.department}
                        {owner ? ` · Mas‘ul: ${owner.displayName}` : ""}
                        {g.dueDate ? ` · Muddat: ${g.dueDate}` : ""} ·{" "}
                        <span className={priorityMeta.textClass}>{priorityMeta.label} muhimlik</span> ·{" "}
                        <span className={`font-medium ${statusMeta.textClass}`}>{statusMeta.label}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        <div className="text-lg font-semibold text-slate-900 font-mono tabular-nums">
                          {pct}%
                        </div>
                        <div className="text-xs text-slate-500 font-mono tabular-nums">
                          {formatNumber(g.currentValue)} / {formatNumber(g.targetValue)} {g.unit}
                        </div>
                      </div>
                      {canWrite && (
                        <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
                          <button
                            type="button"
                            onClick={() => openEditGoal(g)}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            title="Tahrirlash"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmDeleteGoal(g)}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            title="O‘chirish"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-700 transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    {canWrite && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() =>
                            quickUpdateGoalValue(
                              g,
                              Number(g.currentValue) - Math.max(1, Math.round(Number(g.targetValue) * 0.05))
                            )
                          }
                          className="px-2 py-1 text-xs font-mono border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700 cursor-pointer"
                        >
                          −5%
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            quickUpdateGoalValue(
                              g,
                              Number(g.currentValue) + Math.max(1, Math.round(Number(g.targetValue) * 0.05))
                            )
                          }
                          className="px-2 py-1 text-xs font-mono border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700 cursor-pointer"
                        >
                          +5%
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ============================================================
  // SECTION: TASKS (LIST & KANBAN BOARD)
  // ============================================================
  const renderTasks = () => {
    if (!overview) return null;
    const statuses: TaskStatus[] = ["todo", "in_progress", "review", "done"];

    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col xl:flex-row gap-3 xl:items-center xl:justify-between">
          <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
            <div className="relative flex-1 max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={taskSearch}
                onChange={(e) => setTaskSearch(e.target.value)}
                placeholder="Vazifa qidirish..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
              />
            </div>
            <select
              value={taskDeptFilter}
              onChange={(e) => setTaskDeptFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Barcha bo‘limlar</option>
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            <select
              value={taskPriorityFilter}
              onChange={(e) => setTaskPriorityFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Barcha muhimliklar</option>
              {Object.entries(PRIORITY_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
            <select
              value={taskAssigneeFilter}
              onChange={(e) => setTaskAssigneeFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              <option value="all">Barcha mas‘ullar</option>
              <option value="unassigned">Biriktirilmagan</option>
              {overview.members.map((m) => (
                <option key={m.id} value={String(m.id)}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </div>

          <div className="inline-flex p-1 rounded-lg bg-slate-100 border border-slate-200 self-start">
            <button
              type="button"
              onClick={() => setTaskView("list")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                taskView === "list" ? "bg-white text-slate-900 border border-slate-200" : "text-slate-600"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Ro‘yxat</span>
            </button>
            <button
              type="button"
              onClick={() => setTaskView("board")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                taskView === "board" ? "bg-white text-slate-900 border border-slate-200" : "text-slate-600"
              }`}
            >
              <Columns3 className="w-3.5 h-3.5" />
              <span>Doska</span>
            </button>
          </div>
        </div>

        {taskView === "list" ? (
          filteredTasks.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
              <CheckSquare className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">Vazifalar topilmadi</h3>
              <p className="mt-1 text-xs text-slate-500">Yangi topshiriq yarating yoki filtrlarni tozalang.</p>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[780px]">
                <thead className="border-b border-slate-200 bg-[#F7F8FA] text-xs font-medium text-slate-600">
                  <tr>
                    <th className="py-3 px-4">Vazifa</th>
                    <th className="py-3 px-3">Bo‘lim</th>
                    <th className="py-3 px-3">Mas‘ul</th>
                    <th className="py-3 px-3">Muhimlik</th>
                    <th className="py-3 px-3">Holat</th>
                    <th className="py-3 px-3">Muddat</th>
                    {canWrite && <th className="py-3 px-4 text-right">Amallar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredTasks.map((t) => {
                    const assignee = t.assigneeMemberId ? memberMap.get(t.assigneeMemberId) : null;
                    const goal = t.goalId ? goalMap.get(t.goalId) : null;
                    const overdue = isTaskOverdue(t);
                    return (
                      <tr key={t.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4 max-w-sm">
                          <div className="font-medium text-slate-900">
                            {t.title}
                            {t.isMilestone && (
                              <span className="ml-2 text-[11px] font-medium text-indigo-700">
                                Asosiy bosqich
                              </span>
                            )}
                          </div>
                          {goal && (
                            <div className="text-xs text-slate-500 mt-0.5 truncate">Maqsad: {goal.title}</div>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-600 whitespace-nowrap">{t.department}</td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {assignee ? assignee.displayName : "—"}
                        </td>
                        <td
                          className={`py-3 px-3 text-xs font-medium whitespace-nowrap ${
                            PRIORITY_META[t.priority].textClass
                          }`}
                        >
                          {PRIORITY_META[t.priority].label}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {canWrite ? (
                            <select
                              value={t.status}
                              onChange={(e) => quickUpdateTaskStatus(t, e.target.value as TaskStatus)}
                              className={`text-xs font-medium bg-white border border-slate-200 rounded-md px-2 py-1 ${
                                TASK_STATUS_META[t.status].textClass
                              }`}
                            >
                              {statuses.map((s) => (
                                <option key={s} value={s} className="text-slate-900">
                                  {TASK_STATUS_META[s].label}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <span className={`text-xs font-medium ${TASK_STATUS_META[t.status].textClass}`}>
                              {TASK_STATUS_META[t.status].label}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-3 px-3 text-xs font-mono tabular-nums whitespace-nowrap ${
                            overdue ? "text-rose-700 font-medium" : "text-slate-500"
                          }`}
                        >
                          {t.dueDate || "—"}
                        </td>
                        {canWrite && (
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => openEditTask(t)}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmDeleteTask(t)}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 items-start">
            {statuses.map((st) => {
              const colTasks = filteredTasks.filter((t) => t.status === st);
              return (
                <div key={st} className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 bg-[#F7F8FA] flex items-center justify-between">
                    <span className={`text-xs font-semibold ${TASK_STATUS_META[st].textClass}`}>
                      {TASK_STATUS_META[st].label}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono tabular-nums text-slate-500">{colTasks.length}</span>
                      {canWrite && (
                        <button
                          type="button"
                          onClick={() => openCreateTask(st)}
                          className="p-1 rounded hover:bg-slate-200/70 text-slate-600 cursor-pointer"
                          title="Shu bosqichga vazifa qo‘shish"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="p-3 space-y-2.5 min-h-[140px]">
                    {colTasks.length === 0 ? (
                      <div className="py-8 text-center text-xs text-slate-400">Bo‘sh</div>
                    ) : (
                      colTasks.map((t) => {
                        const assignee = t.assigneeMemberId ? memberMap.get(t.assigneeMemberId) : null;
                        const overdue = isTaskOverdue(t);
                        return (
                          <div
                            key={t.id}
                            className="p-3.5 rounded-xl border border-slate-200 bg-white hover:border-slate-300 transition space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="text-sm font-medium text-slate-900 leading-snug">{t.title}</div>
                              {canWrite && (
                                <button
                                  type="button"
                                  onClick={() => openEditTask(t)}
                                  className="p-1 rounded text-slate-400 hover:text-slate-900 hover:bg-slate-100 shrink-0 cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {t.department} ·{" "}
                              <span className={PRIORITY_META[t.priority].textClass}>
                                {PRIORITY_META[t.priority].label}
                              </span>
                              {t.isMilestone && (
                                <span className="text-indigo-700 font-medium"> · Bosqich</span>
                              )}
                            </div>
                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                              <span className="text-slate-600 truncate">
                                {assignee ? assignee.displayName : "Biriktirilmagan"}
                              </span>
                              <span
                                className={`font-mono tabular-nums shrink-0 ${
                                  overdue ? "text-rose-700 font-medium" : "text-slate-400"
                                }`}
                              >
                                {t.dueDate || "—"}
                              </span>
                            </div>
                            {canWrite && (
                              <div className="pt-1 flex items-center justify-between gap-2">
                                <select
                                  value={t.status}
                                  onChange={(e) => quickUpdateTaskStatus(t, e.target.value as TaskStatus)}
                                  className="w-full text-[11px] font-medium text-slate-700 bg-[#F7F8FA] border border-slate-200 rounded-md px-2 py-1"
                                >
                                  {statuses.map((s) => (
                                    <option key={s} value={s}>
                                      Holat: {TASK_STATUS_META[s].label}
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  onClick={() => confirmDeleteTask(t)}
                                  className="p-1 rounded text-slate-400 hover:text-rose-700 hover:bg-rose-50 shrink-0 cursor-pointer"
                                  title="O‘chirish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ============================================================
  // SECTION: ROADMAP / PLANS
  // ============================================================
  const renderRoadmap = () => {
    if (!overview) return null;
    return (
      <div className="space-y-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={planSearch}
              onChange={(e) => setPlanSearch(e.target.value)}
              placeholder="Reja yoki bosqich qidirish..."
              className="w-full pl-9 pr-3 py-2 text-sm bg-[#F7F8FA] border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600/20 focus:border-indigo-600"
            />
          </div>
          <select
            value={planStatusFilter}
            onChange={(e) => setPlanStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
          >
            <option value="all">Barcha holatlar</option>
            {Object.entries(PLAN_STATUS_META).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
        </div>

        {filteredPlans.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
            <CalendarRange className="w-6 h-6 text-slate-400 mx-auto" />
            <h3 className="mt-3 text-sm font-semibold text-slate-900">Yo‘l xaritasi bo‘sh</h3>
            <p className="mt-1 text-xs text-slate-500">
              Yangi mahsulot, hamkorlik yoki kengayish rejalarini muddatlari bilan qo‘shing.
            </p>
            {canWrite && (
              <button
                type="button"
                onClick={openCreatePlan}
                className="mt-4 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Birinchi rejani yaratish</span>
              </button>
            )}
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-200 overflow-hidden">
            {filteredPlans.map((p) => {
              const owner = p.ownerMemberId ? memberMap.get(p.ownerMemberId) : null;
              const goal = p.goalId ? goalMap.get(p.goalId) : null;
              const meta = PLAN_STATUS_META[p.status];
              return (
                <div key={p.id} className="p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-mono text-indigo-700 font-medium tabular-nums">
                        {p.phase}
                        {p.startDate || p.endDate ? ` · ${p.startDate || "—"} → ${p.endDate || "—"}` : ""}
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900">{p.title}</h3>
                      {p.summary && (
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed max-w-3xl">
                          {p.summary}
                        </p>
                      )}
                      <div className="mt-2 text-xs text-slate-500">
                        {p.department}
                        {owner ? ` · Mas‘ul: ${owner.displayName}` : ""}
                        {goal ? ` · Maqsad: ${goal.title}` : ""} ·{" "}
                        <span className={`font-medium ${meta.textClass}`}>{meta.label}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <span className="text-lg font-semibold font-mono tabular-nums text-slate-900">
                        {p.progressPercent}%
                      </span>
                      {canWrite && (
                        <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
                          <button
                            type="button"
                            onClick={() => openEditPlan(p)}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => confirmDeletePlan(p)}
                            className="p-1.5 rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-indigo-700 transition-all"
                        style={{ width: `${p.progressPercent}%` }}
                      />
                    </div>
                    {canWrite && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => quickUpdatePlanProgress(p, p.progressPercent - 10)}
                          className="px-2 py-1 text-xs font-mono border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700 cursor-pointer"
                        >
                          −10%
                        </button>
                        <button
                          type="button"
                          onClick={() => quickUpdatePlanProgress(p, p.progressPercent + 10)}
                          className="px-2 py-1 text-xs font-mono border border-slate-200 rounded-md hover:bg-slate-50 text-slate-700 cursor-pointer"
                        >
                          +10%
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  // ============================================================
  // SECTION: SYSTEM PREVIEW (STRICTLY READ-ONLY)
  // ============================================================
  const renderSystemPreview = () => {
    if (systemLoading && !systemPreview) {
      return (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 flex items-center justify-center gap-2 text-sm text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Tizim holati yuklanmoqda...</span>
        </div>
      );
    }
    if (!systemPreview) {
      return (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center">
          <p className="text-sm text-slate-600">Tizim ma’lumotlarini yuklab bo‘lmadi.</p>
          <button
            type="button"
            onClick={loadSystemPreview}
            className="mt-3 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium cursor-pointer"
          >
            Qayta urinish
          </button>
        </div>
      );
    }

    const { operations, catalog, queues, partners, auditLogs } = systemPreview;

    return (
      <div className="space-y-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Eye className="w-4 h-4 text-slate-600 mt-0.5 shrink-0" />
            <div>
              <div className="text-sm font-medium text-slate-900">Faqat ko‘rish rejimi (Preview)</div>
              <div className="text-xs text-slate-500">
                Bu sahifada {company.subsidiaryName} sozlamalari, to‘lovlar yoki do‘kon faoliyatini o‘zgartirish mumkin emas.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={loadSystemPreview}
            className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-medium text-slate-700 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${systemLoading ? "animate-spin" : ""}`} />
            <span>Yangilash</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Platforma konfiguratsiyasi</h2>
            </div>
            <div className="divide-y divide-slate-200 text-sm">
              {[
                {
                  label: "Do‘kon holati",
                  value: operations.platformPaused ? "Vaqtincha to‘xtatilgan" : "Faol ishlamoqda",
                  cls: operations.platformPaused ? "text-rose-700 font-medium" : "text-emerald-700 font-medium",
                },
                {
                  label: "TolovGo to‘lov tizimi",
                  value: `${operations.tolovgoEnabled ? "Yoqilgan" : "O‘chirilgan"} · ${
                    operations.tolovgoConfigured ? "Kalitlar sozlangan" : "Sozlanmagan"
                  }`,
                  cls: operations.tolovgoEnabled && operations.tolovgoConfigured ? "text-emerald-700" : "text-amber-700",
                },
                {
                  label: "Telegram bot",
                  value: operations.telegramConfigured
                    ? `@${operations.botUsername || "bot"} · Ulangan`
                    : "Sozlanmagan",
                  cls: operations.telegramConfigured ? "text-emerald-700" : "text-amber-700",
                },
                {
                  label: "Android API",
                  value: operations.androidApiEnabled ? "Faol" : "O‘chirilgan",
                  cls: operations.androidApiEnabled ? "text-emerald-700" : "text-slate-600",
                },
                {
                  label: "Platforma komissiyasi",
                  value: `${operations.commissionPercent}% (${operations.commissionMode})`,
                  cls: "font-mono tabular-nums text-slate-900",
                },
                {
                  label: "Aylanma solig‘i",
                  value: `${operations.turnoverTaxPercent}%`,
                  cls: "font-mono tabular-nums text-slate-900",
                },
                {
                  label: "Aloqa telefoni",
                  value: operations.supportPhone || "—",
                  cls: "font-mono text-slate-700",
                },
                {
                  label: "Ish vaqti",
                  value: operations.workingHours || "—",
                  cls: "text-slate-700",
                },
              ].map((row) => (
                <div key={row.label} className="px-5 py-3 flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-500">{row.label}</span>
                  <span className={`text-xs text-right ${row.cls}`}>{row.value}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Katalog va operatsion navbatlar</h2>
            </div>
            <div className="divide-y divide-slate-200 text-sm">
              {[
                { label: "Jami mahsulotlar", value: `${formatNumber(catalog.total)} (Faol: ${formatNumber(catalog.active)})` },
                { label: "Qoralama mahsulotlar", value: formatNumber(catalog.drafts) },
                { label: "Narxlash kutilmoqda", value: formatNumber(catalog.pendingPricing) },
                { label: "Kutilayotgan buyurtmalar", value: formatNumber(queues.pendingOrders) },
                { label: "Tayyorlanayotgan buyurtmalar", value: formatNumber(queues.preparingOrders) },
                { label: "Yetkazilayotgan buyurtmalar", value: formatNumber(queues.deliveringOrders) },
                { label: "Yakunlangan buyurtmalar", value: formatNumber(queues.completedOrders) },
                { label: "AI tort arizalari (kutilmoqda)", value: formatNumber(queues.pendingAiCakes) },
                { label: "Hamkorlik arizalari", value: formatNumber(queues.pendingPartnerApps) },
                {
                  label: "Ochiq mijoz chatlari",
                  value: `${formatNumber(queues.openSupportChats)} (O‘qilmagan: ${formatNumber(queues.unreadChatMessages)})`,
                },
                { label: "Faol promokodlar", value: formatNumber(queues.activePromos) },
              ].map((row) => (
                <div key={row.label} className="px-5 py-2.5 flex items-center justify-between gap-4">
                  <span className="text-xs text-slate-500">{row.label}</span>
                  <span className="text-xs font-mono tabular-nums font-medium text-slate-900">{row.value}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Hamkor restoran va qandolatxonalar</h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">{formatNumber(partners.length)} ta</span>
          </div>
          {partners.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">Hamkorlar ro‘yxati bo‘sh.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[600px]">
                <thead className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="py-2.5 px-5">Hamkor nomi</th>
                    <th className="py-2.5 px-3">Slug</th>
                    <th className="py-2.5 px-3">Holat</th>
                    <th className="py-2.5 px-3">Buyurtma qabul qilish</th>
                    <th className="py-2.5 px-5 text-right">Reyting</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {partners.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2.5 px-5 font-medium text-slate-900">{r.name}</td>
                      <td className="py-2.5 px-3 text-xs font-mono text-slate-500">{r.slug || "—"}</td>
                      <td className={`py-2.5 px-3 text-xs font-medium ${r.isActive ? "text-emerald-700" : "text-slate-500"}`}>
                        {r.isActive ? "Faol" : "O‘chirilgan"}
                      </td>
                      <td className="py-2.5 px-3 text-xs text-slate-600">
                        {r.isAcceptingOrders ? "Qabul qilmoqda" : "To‘xtatilgan"}
                      </td>
                      <td className="py-2.5 px-5 text-right text-xs font-mono tabular-nums text-slate-700">
                        {r.rating ? Number(r.rating).toFixed(1) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">So‘nggi tizim harakatlari (Audit log)</h2>
          </div>
          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">Hozircha audit yozuvlari yo‘q.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[680px]">
                <thead className="bg-[#F7F8FA] border-b border-slate-200 font-medium text-slate-600">
                  <tr>
                    <th className="py-2.5 px-5">Vaqt</th>
                    <th className="py-2.5 px-3">Kim tomonidan</th>
                    <th className="py-2.5 px-3">Amal</th>
                    <th className="py-2.5 px-3">Obyekt</th>
                    <th className="py-2.5 px-5">Tafsilot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="py-2.5 px-5 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-3 text-slate-800 whitespace-nowrap">{log.actor || "tizim"}</td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 whitespace-nowrap">{log.action}</td>
                      <td className="py-2.5 px-3 font-mono text-slate-500 whitespace-nowrap">
                        {log.entityType || "—"}
                        {log.entityId ? `#${log.entityId}` : ""}
                      </td>
                      <td className="py-2.5 px-5 text-slate-600 max-w-md truncate">{log.details || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  };

  // ============================================================
  // SECTION: TEAM & TELEGRAM LINKING
  // ============================================================
  const renderTeam = () => {
    if (!overview) return null;
    const activeOtpMethod: TeamOtpMethod = actor?.otpMethod || "telegram";
    const memberOtpEnabled = Boolean(actor?.otpEnabled);
    const hasTotpReady = Boolean(actor?.hasTotpConfigured);
    const hasTgReady = Boolean(actor?.telegramId);

    return (
      <div className="space-y-6">
        {actor?.kind === "member" && !actor.telegramId && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-900">Telegram hisobingizni bog‘lang</div>
              <p className="text-xs text-slate-600 mt-1">
                Keyingi safar parolsiz bir bosishda kirish va Telegram OTP olish uchun shaxsiy havola yarating.
              </p>
            </div>
            <button
              type="button"
              onClick={() => generateTelegramLink("me", actor.displayName, actor.username)}
              className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-2 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <Link2 className="w-3.5 h-3.5" />
              <span>Telegramimni bog‘lash</span>
            </button>
          </div>
        )}

        {/* Member Self-Service 2FA OTP & Strong Password Security Card */}
        {actor?.kind === "member" && (
          <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center">
                  <ShieldCheck className={`w-4 h-4 ${memberOtpEnabled ? "text-emerald-600" : "text-amber-600"}`} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Shaxsiy Xavfsizlik: Kirish OTP (2FA) va Parol
                  </h2>
                  <p className="text-xs text-slate-500">
                    @{actor.username} hisobi uchun kirishda tasdiqlash kodi va parol boshqaruvi
                  </p>
                </div>
              </div>
              <span
                className={`text-xs font-medium px-2.5 py-1 rounded-md border ${
                  memberOtpEnabled
                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                    : "bg-amber-50 text-amber-800 border-amber-200"
                }`}
              >
                {memberOtpEnabled
                  ? `OTP Yoqilgan (${activeOtpMethod === "both" ? "Telegram + 2FA" : activeOtpMethod === "totp" ? "Authenticator" : "Telegram"})`
                  : "OTP O‘chiq (Ulash tavsiya etiladi)"}
              </span>
            </div>

            <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Left: OTP Methods & Authenticator QR */}
              <div className="space-y-4">
                <div>
                  <div className="text-xs font-semibold text-slate-900 mb-2">
                    Kirishda OTP tekshiruvi
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <button
                      type="button"
                      disabled={selfSecurityBusy || !hasTgReady}
                      onClick={() => configureSelfTeamOtp(true, "telegram")}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition cursor-pointer disabled:opacity-50 ${
                        memberOtpEnabled && activeOtpMethod === "telegram"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5" />
                        <span>Telegram OTP</span>
                      </div>
                      <div className="text-[10px] opacity-75 mt-0.5">
                        {hasTgReady ? "Botga kod" : "Avval TG ulang"}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={selfSecurityBusy || !hasTotpReady}
                      onClick={() => configureSelfTeamOtp(true, "totp")}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition cursor-pointer disabled:opacity-50 ${
                        memberOtpEnabled && activeOtpMethod === "totp"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>Authenticator</span>
                      </div>
                      <div className="text-[10px] opacity-75 mt-0.5">
                        {hasTotpReady ? "Ilova kodi" : "Avval QR ulang"}
                      </div>
                    </button>

                    <button
                      type="button"
                      disabled={selfSecurityBusy || !hasTgReady || !hasTotpReady}
                      onClick={() => configureSelfTeamOtp(true, "both")}
                      className={`px-3 py-2 rounded-lg border text-xs font-medium text-left transition cursor-pointer disabled:opacity-50 ${
                        memberOtpEnabled && activeOtpMethod === "both"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>Ikkalasi ham</span>
                      </div>
                      <div className="text-[10px] opacity-75 mt-0.5">Maksimal himoya</div>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={selfSecurityBusy}
                    onClick={startTeamTotpSetup}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>{hasTotpReady ? "Authenticator QR ni yangilash" : "Google Authenticator (QR) Ulash"}</span>
                  </button>

                  {memberOtpEnabled && (
                    <button
                      type="button"
                      disabled={selfSecurityBusy}
                      onClick={() =>
                        setSelfOtpDisableModal({
                          open: true,
                          currentPassword: "",
                          otpCode: "",
                          busy: false,
                          error: null,
                        })
                      }
                      className="px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-medium cursor-pointer"
                    >
                      OTP ni o‘chirish
                    </button>
                  )}
                </div>

                {selfTotpSetup && (
                  <form
                    onSubmit={verifyEnableTeamTotp}
                    className="p-4 rounded-xl bg-[#F7F8FA] border border-slate-200 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        Google Authenticator QR Skaner
                      </span>
                      <button
                        type="button"
                        onClick={() => setSelfTotpSetup(null)}
                        className="text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
                      >
                        Yopish
                      </button>
                    </div>
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      {selfTotpSetup.qrDataUrl ? (
                        <img
                          src={selfTotpSetup.qrDataUrl}
                          alt="2FA QR Code"
                          className="w-36 h-36 rounded-lg border border-slate-200 bg-white p-1.5 shrink-0"
                        />
                      ) : (
                        <div className="w-36 h-36 rounded-lg border border-dashed border-slate-300 bg-white flex flex-col items-center justify-center p-2 text-center text-[11px] text-slate-500 shrink-0">
                          <QrCode className="w-6 h-6 mb-1 text-slate-400" />
                          <span>O‘ngdagi maxfiy kalitni qo‘lda kiriting</span>
                        </div>
                      )}
                      <div className="flex-1 space-y-2 min-w-0 w-full">
                        <div className="text-[11px] text-slate-600">
                          Ilovada QR kodni skanerlang yoki maxfiy kalitni kiriting:
                        </div>
                        <div className="flex items-center gap-1.5">
                          <code className="flex-1 px-2.5 py-1.5 rounded bg-white border border-slate-200 font-mono text-[11px] text-slate-800 break-all">
                            {selfTotpSetup.secret}
                          </code>
                          <button
                            type="button"
                            onClick={() => copyValue(selfTotpSetup.secret, "2FA kalit nusxalandi")}
                            className="p-2 rounded bg-white border border-slate-200 hover:bg-slate-50 cursor-pointer"
                            title="Kalitni nusxalash"
                          >
                            <Copy className="w-3.5 h-3.5 text-slate-600" />
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            required
                            value={selfTotpCode}
                            onChange={(e) => setSelfTotpCode(e.target.value.replace(/\D/g, ""))}
                            placeholder="6 xonali kod"
                            className="flex-1 px-3 py-1.5 text-xs font-mono border border-slate-300 rounded-lg bg-white"
                          />
                          <button
                            type="submit"
                            disabled={selfSecurityBusy || selfTotpCode.length !== 6}
                            className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                          >
                            Tasdiqlash
                          </button>
                        </div>
                      </div>
                    </div>
                  </form>
                )}
              </div>

              {/* Right: Strong Password Change Form */}
              <form onSubmit={handleSelfPasswordChange} className="space-y-3 border-t lg:border-t-0 lg:border-l border-slate-200 pt-4 lg:pt-0 lg:pl-6">
                <div className="text-xs font-semibold text-slate-900">
                  Parolni yangilash (kamida 8 belgi, harf + raqam)
                </div>
                {myMemberRecord?.hasPassword !== false && (
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Amaldagi parol</label>
                    <input
                      type="password"
                      value={selfPwForm.currentPassword}
                      onChange={(e) => setSelfPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                      placeholder="••••••••"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Yangi parol</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={selfPwForm.newPassword}
                      onChange={(e) => setSelfPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                      placeholder="Kamida 8 ta belgi"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-600 mb-1">Tasdiqlash</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={selfPwForm.confirmPassword}
                      onChange={(e) => setSelfPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                      placeholder="Qayta kiriting"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
                {selfPwForm.error && (
                  <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                    {selfPwForm.error}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={selfPwForm.busy}
                  className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {selfPwForm.busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Parolni saqlash</span>
                </button>
              </form>
            </div>
          </section>
        )}

        <section className="bg-white border border-slate-200 rounded-2xl grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-200">
          <div className="p-4 lg:p-5">
            <div className="text-xs font-semibold text-slate-900">1. Login yaratib keyin bog‘lash</div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Login va parol yarating, tizim bergan bir martalik bot havolasini xodimga yuboring (24 soat).
            </p>
          </div>
          <div className="p-4 lg:p-5">
            <div className="text-xs font-semibold text-slate-900">2. Telegram ID / Admin ID</div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Xodimning raqamli Telegram ID sini kiritib darhol va aniq bog‘lang.
            </p>
          </div>
          <div className="p-4 lg:p-5">
            <div className="text-xs font-semibold text-slate-900">3. Telegram @username</div>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed">
              Mavjud foydalanuvchi bo‘lsa darhol ulanadi, aks holda botga /start bosishi bilan avtomatik bog‘lanadi.
            </p>
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">{company.companyName} jamoasi</h2>
              <p className="text-xs text-slate-500 tabular-nums">
                Jami {formatNumber(overview.members.length)} ta login ·{" "}
                {formatNumber(overview.members.filter((m) => m.telegramLinked).length)} tasi Telegramga ulangan
              </p>
            </div>
            {myMemberRecord && myMemberRecord.telegramLinked && (
              <span className="text-xs text-emerald-700 font-medium">Sizning Telegramingiz ulangan</span>
            )}
          </div>

          {overview.members.length === 0 ? (
            <div className="p-12 text-center">
              <Users className="w-6 h-6 text-slate-400 mx-auto" />
              <h3 className="mt-3 text-sm font-semibold text-slate-900">Hozircha jamoa loginlari yo‘q</h3>
              <p className="mt-1 text-xs text-slate-500">
                Yangi login yarating va kerakli usulda Telegram bilan bog‘lang.
              </p>
              {isOwner && (
                <button
                  type="button"
                  onClick={openCreateMember}
                  className="mt-4 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Birinchi loginni yaratish</span>
                </button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm min-w-[820px]">
                <thead className="bg-[#F7F8FA] border-b border-slate-200 text-xs font-medium text-slate-600">
                  <tr>
                    <th className="py-3 px-5">Xodim / Login</th>
                    <th className="py-3 px-3">Lavozim va bo‘lim</th>
                    <th className="py-3 px-3">Rol</th>
                    <th className="py-3 px-3">Telegram holati</th>
                    <th className="py-3 px-3">Oxirgi kirish</th>
                    {isOwner && <th className="py-3 px-5 text-right">Amallar</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {overview.members.map((m) => (
                    <tr key={m.id} className={m.isActive ? "" : "opacity-60"}>
                      <td className="py-3.5 px-5">
                        <div className="font-medium text-slate-900">
                          {m.displayName}
                          {!m.isActive && (
                            <span className="ml-2 text-[11px] text-rose-700 font-medium">Noaktiv</span>
                          )}
                        </div>
                        <div className="text-xs font-mono text-slate-500">@{m.username}</div>
                      </td>
                      <td className="py-3.5 px-3 text-xs text-slate-600">
                        <div>{m.title}</div>
                        <div className="text-slate-400">{m.department}</div>
                      </td>
                      <td className="py-3.5 px-3 text-xs font-medium text-slate-800 whitespace-nowrap">
                        {ROLE_LABELS[m.role]}
                      </td>
                      <td className="py-3.5 px-3 text-xs">
                        {m.telegramLinked ? (
                          <div>
                            <div className="text-emerald-700 font-medium">Ulangan</div>
                            <div className="font-mono text-[11px] text-slate-500 tabular-nums">
                              {m.telegramUsername ? `@${m.telegramUsername} · ` : ""}
                              {m.telegramId}
                            </div>
                          </div>
                        ) : m.pendingTelegramUsername ? (
                          <div>
                            <div className="text-amber-700 font-medium">Kutilmoqda</div>
                            <div className="font-mono text-[11px] text-slate-500">
                              @{m.pendingTelegramUsername} (/start kutilmoqda)
                            </div>
                          </div>
                        ) : (
                          <div className="text-slate-500">
                            Bog‘lanmagan
                            {m.hasPendingLinkCode ? " · Havola faol" : ""}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                        {formatDateTime(m.lastLoginAt)}
                      </td>
                      {isOwner && (
                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setJournalMemberId(m.id);
                                setActiveSection("journal");
                              }}
                              className="px-2 py-1 rounded-md border border-slate-200 text-xs font-medium text-indigo-700 hover:bg-indigo-50 inline-flex items-center gap-1 cursor-pointer"
                              title="A'zo jurnali va profilini ochish"
                            >
                              <BookOpen className="w-3.5 h-3.5" />
                              <span>Jurnal</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => generateTelegramLink(m.id, m.displayName, m.username)}
                              className="px-2 py-1 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                              title="Bot ulash havolasini yaratish"
                            >
                              <Link2 className="w-3.5 h-3.5" />
                              <span>Havola</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditMember(m)}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                              title="Tahrirlash"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            {m.telegramLinked && (
                              <button
                                type="button"
                                onClick={() => confirmUnlinkTelegram(m)}
                                className="p-1.5 rounded-md text-slate-500 hover:bg-amber-50 hover:text-amber-700 cursor-pointer"
                                title="Telegramni uzish"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => toggleMemberActive(m)}
                              className="px-2 py-1 rounded-md text-xs text-slate-600 hover:bg-slate-100 cursor-pointer"
                            >
                              {m.isActive ? "To‘xtatish" : "Yoqish"}
                            </button>
                            <button
                              type="button"
                              onClick={() => confirmDeleteMember(m)}
                              className="p-1.5 rounded-md text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                              title="O‘chirish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F7F8FA] text-slate-900 flex">
      {/* Desktop sidebar */}
      <aside className="hidden lg:block w-[256px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/40" onClick={() => setMobileNavOpen(false)} />
          <div className="relative w-[268px] max-w-[82vw] h-full z-10">{renderSidebarContent()}</div>
        </div>
      )}

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top bar */}
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Menyuni ochish"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <div className="text-sm lg:text-base font-semibold text-slate-900 truncate flex items-center gap-2">
                <span className="text-slate-400 font-normal hidden sm:inline">
                  {company.companyName} /
                </span>
                <span>{SECTION_META[activeSection].title}</span>
              </div>
              <div className="text-[11px] text-slate-500 truncate hidden md:block">
                {SECTION_META[activeSection].subtitle}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {actor?.role === "viewer" && (
              <span className="text-xs text-slate-500 hidden sm:inline whitespace-nowrap">
                Faqat ko‘rish rejimi
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                void loadOverview();
                if (activeSection === "system") void loadSystemPreview();
              }}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 cursor-pointer"
              title="Ma‘lumotlarni yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${dataLoading ? "animate-spin" : ""}`} />
            </button>
            {renderPrimaryHeaderAction()}
          </div>
        </header>

        {/* Scrollable body */}
        <main className="flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto">
          {actor?.kind === "member" && actor.otpEnabled === false && (
            <div className="mb-5 p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-2.5 text-xs text-amber-900">
                <ShieldAlert className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold">Kirish OTP himoyasi ulanmagan!</span> Hisobingizni himoyalash uchun
                  Telegram Bot OTP yoki Google Authenticator (2FA) ni ulang.
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {actor.telegramId && (
                  <button
                    type="button"
                    disabled={selfSecurityBusy}
                    onClick={() => configureSelfTeamOtp(true, "telegram")}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium cursor-pointer whitespace-nowrap"
                  >
                    Telegram OTP ni yoqish
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setActiveSection("team");
                    if (!actor.hasTotpConfigured) {
                      void startTeamTotpSetup();
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-100/60 text-amber-900 text-xs font-medium cursor-pointer whitespace-nowrap"
                >
                  2FA Sozlash
                </button>
              </div>
            </div>
          )}

          {dataError && (
            <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-center justify-between gap-3">
              <span>{dataError}</span>
              <button
                type="button"
                onClick={loadOverview}
                className="font-medium underline cursor-pointer whitespace-nowrap"
              >
                Qayta urinish
              </button>
            </div>
          )}

          {dataLoading && !overview ? (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-28 rounded-2xl bg-white border border-slate-200 animate-pulse" />
              ))}
            </div>
          ) : (
            <>
              {activeSection === "overview" && renderOverview()}
              {activeSection === "goals" && renderGoals()}
              {activeSection === "tasks" && renderTasks()}
              {activeSection === "roadmap" && renderRoadmap()}
              {activeSection === "journal" && (
                <TeamJournalSection
                  actor={
                    authStatus.actor
                      ? {
                          memberId: authStatus.actor.memberId,
                          username: authStatus.actor.username,
                          displayName: authStatus.actor.displayName,
                          role: authStatus.actor.role,
                        }
                      : null
                  }
                  dbConnected={authStatus.dbConnected}
                  initialMemberId={journalMemberId}
                  apiFetch={apiFetch}
                  showToast={showToast}
                  onOpenPublicGroup={(uname) => {
                    if (onOpenGroup) onOpenGroup(uname);
                    else window.location.assign(uname ? `/group/${uname}` : "/group");
                  }}
                />
              )}
              {activeSection === "corporate" && (
                <TeamCorporateContentSection
                  dbConnected={authStatus.dbConnected}
                  canWrite={canWrite}
                  apiFetch={apiFetch}
                  showToast={showToast}
                  onOpenPublicGroup={(uname) => {
                    if (onOpenGroup) onOpenGroup(uname);
                    else window.location.assign(uname ? `/group/${uname}` : "/group");
                  }}
                />
              )}
              {activeSection === "system" && renderSystemPreview()}
              {activeSection === "company" && renderCompany()}
              {activeSection === "team" && renderTeam()}
            </>
          )}
        </main>
      </div>

      {/* Company Profile Modal */}
      {companyModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveCompanyProfile}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">Kompaniya profilini tahrirlash</h3>
              <button
                type="button"
                onClick={() => setCompanyModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3.5 p-3.5 rounded-xl bg-[#F7F8FA] border border-slate-200">
              <CompanyLogoTile src={companyModal.logoUrl} alt={companyModal.companyName} size="lg" />
              <div className="min-w-0 flex-1 space-y-2">
                <div>
                  <div className="text-xs font-medium text-slate-900">Kompaniya logotipi</div>
                  <div className="text-[11px] text-slate-500">
                    PNG, JPG, WebP yoki GIF fayl yuklang (avto-siqiladi, 512px)
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={logoFileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => void handleUploadCompanyLogo(e.target.files?.[0], true)}
                  />
                  <button
                    type="button"
                    disabled={companyModal.uploadingLogo}
                    onClick={() => logoFileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {companyModal.uploadingLogo ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Upload className="w-3 h-3" />
                    )}
                    <span>{companyModal.uploadingLogo ? "Yuklanmoqda..." : "Qurilmadan yuklash"}</span>
                  </button>
                  <button
                    type="button"
                    disabled={companyModal.uploadingLogo}
                    onClick={() => openCropperForCurrentLogo(true)}
                    className="px-2.5 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-[11px] font-medium text-indigo-700 hover:bg-indigo-100 inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                  >
                    <Sparkles className="w-3 h-3" />
                    <span>Dumaloq / Sozlash</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCompanyModal((p) => ({
                        ...p,
                        logoUrl: DEFAULT_COMPANY_PROFILE.logoUrl,
                        error: null,
                      }))
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>Standart</span>
                  </button>
                </div>
              </div>
            </div>

            {!authStatus.dbConnected && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
                Ma’lumotlar bazasi bu preview muhitida ulanmagan. O‘zgarishlarni saqlash va logo yuklash
                ishchi saytda (`sweetmarket.uz`) ishlaydi.
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Kompaniya nomi</label>
                <input
                  type="text"
                  required
                  value={companyModal.companyName}
                  onChange={(e) => setCompanyModal((p) => ({ ...p, companyName: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Domen</label>
                <input
                  type="text"
                  value={companyModal.domain}
                  onChange={(e) => setCompanyModal((p) => ({ ...p, domain: e.target.value }))}
                  placeholder="wentric.uz"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Qisqa shior (Tagline)</label>
              <input
                type="text"
                value={companyModal.tagline}
                onChange={(e) => setCompanyModal((p) => ({ ...p, tagline: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tavsif / Izoh</label>
              <textarea
                rows={3}
                value={companyModal.description}
                onChange={(e) => setCompanyModal((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Yuridik shaxs / MChJ nomi (ixtiyoriy)
              </label>
              <input
                type="text"
                value={companyModal.legalEntity}
                onChange={(e) => setCompanyModal((p) => ({ ...p, legalEntity: e.target.value }))}
                placeholder="Masalan: «Wentric Group» MChJ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bosh ofis</label>
                <input
                  type="text"
                  value={companyModal.headquarters}
                  onChange={(e) => setCompanyModal((p) => ({ ...p, headquarters: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tashkil topgan yil</label>
                <input
                  type="text"
                  maxLength={4}
                  value={companyModal.foundedYear}
                  onChange={(e) => setCompanyModal((p) => ({ ...p, foundedYear: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 space-y-3">
              <div className="text-xs font-semibold text-slate-900">
                Ijtimoiy tarmoqlar va rasmiy aloqa (/group)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Instagram</label>
                  <input
                    type="text"
                    value={companyModal.instagramUrl}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, instagramUrl: e.target.value }))}
                    placeholder="@wentric.uz yoki URL"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telegram</label>
                  <input
                    type="text"
                    value={companyModal.telegramUrl}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, telegramUrl: e.target.value }))}
                    placeholder="@wentric yoki URL"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Telefon</label>
                  <input
                    type="text"
                    value={companyModal.contactPhone}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, contactPhone: e.target.value }))}
                    placeholder="+998 71 000 00 00"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
                  <input
                    type="email"
                    value={companyModal.contactEmail}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, contactEmail: e.target.value }))}
                    placeholder="info@wentric.uz"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">LinkedIn</label>
                  <input
                    type="text"
                    value={companyModal.linkedinUrl}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, linkedinUrl: e.target.value }))}
                    placeholder="https://linkedin.com/company/..."
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">YouTube</label>
                  <input
                    type="text"
                    value={companyModal.youtubeUrl}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, youtubeUrl: e.target.value }))}
                    placeholder="@wentric yoki URL"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ofis manzili</label>
                  <input
                    type="text"
                    value={companyModal.contactAddress}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, contactAddress: e.target.value }))}
                    placeholder="Toshkent sh., ..."
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Ish vaqti</label>
                  <input
                    type="text"
                    value={companyModal.workingHours}
                    onChange={(e) => setCompanyModal((p) => ({ ...p, workingHours: e.target.value }))}
                    placeholder="Du–Sha, 09:00–18:00"
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Yoki logo URL manzilini kiriting (ixtiyoriy)
              </label>
              <input
                type="text"
                value={companyModal.logoUrl.startsWith("data:") ? "" : companyModal.logoUrl}
                onChange={(e) => setCompanyModal((p) => ({ ...p, logoUrl: e.target.value }))}
                placeholder={
                  companyModal.logoUrl.startsWith("data:")
                    ? "Yuklangan rasm biriktirilgan"
                    : "/assets/wentric-logo.jpg yoki https://..."
                }
                className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
              />
            </div>

            {companyModal.error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {companyModal.error}
              </div>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompanyModal((p) => ({ ...p, open: false, error: null }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={companyModal.saving || companyModal.uploadingLogo}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {companyModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Goal Modal */}
      {goalModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveGoal}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {goalModal.editing ? "Maqsadni tahrirlash" : "Yangi strategik maqsad"}
              </h3>
              <button
                type="button"
                onClick={() => setGoalModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Sarlavha</label>
              <input
                type="text"
                required
                value={goalModal.title}
                onChange={(e) => setGoalModal((p) => ({ ...p, title: e.target.value }))}
                placeholder="Masalan: Oylik faol hamkorlar sonini 30 taga yetkazish"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Izoh / mezon</label>
              <textarea
                rows={2}
                value={goalModal.description}
                onChange={(e) => setGoalModal((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Chorak</label>
                <input
                  type="text"
                  value={goalModal.quarter}
                  onChange={(e) => setGoalModal((p) => ({ ...p, quarter: e.target.value }))}
                  placeholder="2026 Q4"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bo‘lim</label>
                <select
                  value={goalModal.department}
                  onChange={(e) => setGoalModal((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Joriy</label>
                <input
                  type="number"
                  step="any"
                  value={goalModal.currentValue}
                  onChange={(e) => setGoalModal((p) => ({ ...p, currentValue: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Maqsad</label>
                <input
                  type="number"
                  step="any"
                  value={goalModal.targetValue}
                  onChange={(e) => setGoalModal((p) => ({ ...p, targetValue: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Birlik</label>
                <input
                  type="text"
                  value={goalModal.unit}
                  onChange={(e) => setGoalModal((p) => ({ ...p, unit: e.target.value }))}
                  placeholder="%, ta, so'm"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Holat</label>
                <select
                  value={goalModal.status}
                  onChange={(e) => setGoalModal((p) => ({ ...p, status: e.target.value as GoalStatus }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(GOAL_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Muhimlik</label>
                <select
                  value={goalModal.priority}
                  onChange={(e) => setGoalModal((p) => ({ ...p, priority: e.target.value as Priority }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(PRIORITY_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mas‘ul</label>
                <select
                  value={goalModal.ownerMemberId}
                  onChange={(e) => setGoalModal((p) => ({ ...p, ownerMemberId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Biriktirilmagan</option>
                  {(overview?.members || []).map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.displayName} (@{m.username})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Muddat</label>
                <input
                  type="date"
                  value={goalModal.dueDate}
                  onChange={(e) => setGoalModal((p) => ({ ...p, dueDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setGoalModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={goalModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {goalModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Task Modal */}
      {taskModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveTask}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {taskModal.editing ? "Vazifani tahrirlash" : "Yangi vazifa"}
              </h3>
              <button
                type="button"
                onClick={() => setTaskModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Vazifa nomi</label>
              <input
                type="text"
                required
                value={taskModal.title}
                onChange={(e) => setTaskModal((p) => ({ ...p, title: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tavsif</label>
              <textarea
                rows={2}
                value={taskModal.description}
                onChange={(e) => setTaskModal((p) => ({ ...p, description: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bo‘lim</label>
                <select
                  value={taskModal.department}
                  onChange={(e) => setTaskModal((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Holat</label>
                <select
                  value={taskModal.status}
                  onChange={(e) => setTaskModal((p) => ({ ...p, status: e.target.value as TaskStatus }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(TASK_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Muhimlik</label>
                <select
                  value={taskModal.priority}
                  onChange={(e) => setTaskModal((p) => ({ ...p, priority: e.target.value as Priority }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(PRIORITY_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Muddat</label>
                <input
                  type="date"
                  value={taskModal.dueDate}
                  onChange={(e) => setTaskModal((p) => ({ ...p, dueDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bog‘langan maqsad</label>
                <select
                  value={taskModal.goalId}
                  onChange={(e) => setTaskModal((p) => ({ ...p, goalId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Yo‘q</option>
                  {(overview?.goals || []).map((g) => (
                    <option key={g.id} value={String(g.id)}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mas‘ul xodim</label>
                <select
                  value={taskModal.assigneeMemberId}
                  onChange={(e) => setTaskModal((p) => ({ ...p, assigneeMemberId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Biriktirilmagan</option>
                  {(overview?.members || []).map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.displayName} (@{m.username})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={taskModal.isMilestone}
                onChange={(e) => setTaskModal((p) => ({ ...p, isMilestone: e.target.checked }))}
                className="rounded border-slate-300"
              />
              <span>Muhim bosqich (Milestone) sifatida belgilash</span>
            </label>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setTaskModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={taskModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {taskModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Plan Modal */}
      {planModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={savePlan}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {planModal.editing ? "Rejani tahrirlash" : "Yangi strategik reja"}
              </h3>
              <button
                type="button"
                onClick={() => setPlanModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Reja nomi</label>
              <input
                type="text"
                required
                value={planModal.title}
                onChange={(e) => setPlanModal((p) => ({ ...p, title: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Qisqa tavsif</label>
              <textarea
                rows={2}
                value={planModal.summary}
                onChange={(e) => setPlanModal((p) => ({ ...p, summary: e.target.value }))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bosqich / Davr</label>
                <input
                  type="text"
                  value={planModal.phase}
                  onChange={(e) => setPlanModal((p) => ({ ...p, phase: e.target.value }))}
                  placeholder="2026 Q4"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bo‘lim</label>
                <select
                  value={planModal.department}
                  onChange={(e) => setPlanModal((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Boshlanish</label>
                <input
                  type="date"
                  value={planModal.startDate}
                  onChange={(e) => setPlanModal((p) => ({ ...p, startDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tugash</label>
                <input
                  type="date"
                  value={planModal.endDate}
                  onChange={(e) => setPlanModal((p) => ({ ...p, endDate: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Holat</label>
                <select
                  value={planModal.status}
                  onChange={(e) => setPlanModal((p) => ({ ...p, status: e.target.value as PlanStatus }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(PLAN_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bajarilish (%)</label>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={planModal.progressPercent}
                  onChange={(e) => setPlanModal((p) => ({ ...p, progressPercent: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bog‘langan maqsad</label>
                <select
                  value={planModal.goalId}
                  onChange={(e) => setPlanModal((p) => ({ ...p, goalId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Yo‘q</option>
                  {(overview?.goals || []).map((g) => (
                    <option key={g.id} value={String(g.id)}>
                      {g.title}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mas‘ul</label>
                <select
                  value={planModal.ownerMemberId}
                  onChange={(e) => setPlanModal((p) => ({ ...p, ownerMemberId: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Biriktirilmagan</option>
                  {(overview?.members || []).map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPlanModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={planModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {planModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Saqlash</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Member Create / Edit Modal */}
      {memberModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <form
            onSubmit={saveMember}
            className="w-full max-w-lg bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">
                {memberModal.editing
                  ? `Tahrirlash: @${memberModal.editing.username}`
                  : "Yangi jamoa logini yaratish"}
              </h3>
              <button
                type="button"
                onClick={() => setMemberModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">To‘liq ism</label>
                <input
                  type="text"
                  required
                  value={memberModal.displayName}
                  onChange={(e) => setMemberModal((p) => ({ ...p, displayName: e.target.value }))}
                  placeholder="Sardor Tuyg‘unov"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Login (username)</label>
                <input
                  type="text"
                  required
                  disabled={Boolean(memberModal.editing)}
                  value={memberModal.username}
                  onChange={(e) => setMemberModal((p) => ({ ...p, username: e.target.value }))}
                  placeholder="sardor"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg disabled:bg-slate-100 disabled:text-slate-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Lavozim</label>
                <input
                  type="text"
                  value={memberModal.title}
                  onChange={(e) => setMemberModal((p) => ({ ...p, title: e.target.value }))}
                  placeholder="Masalan: Strategiya rahbari"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Bo‘lim</label>
                <select
                  value={memberModal.department}
                  onChange={(e) => setMemberModal((p) => ({ ...p, department: e.target.value }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Huquq (Rol)</label>
                <select
                  value={memberModal.role}
                  onChange={(e) => setMemberModal((p) => ({ ...p, role: e.target.value as TeamRole }))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(ROLE_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {memberModal.editing ? "Yangi parol (ixtiyoriy, kamida 8)" : "Parol (kamida 8 belgi, harf + raqam)"}
                </label>
                <input
                  type="password"
                  value={memberModal.password}
                  onChange={(e) => setMemberModal((p) => ({ ...p, password: e.target.value }))}
                  placeholder={memberModal.editing ? "O‘zgartirmaslik uchun bo‘sh" : "Kamida 8 ta belgi"}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200 space-y-3">
              <label className="block text-xs font-semibold text-slate-900">Telegram bog‘lash usuli</label>
              <div className="grid grid-cols-3 p-1 rounded-lg bg-slate-100 border border-slate-200 text-xs">
                {[
                  { id: "later" as TelegramLinkMode, label: "Keyinroq bot" },
                  { id: "id" as TelegramLinkMode, label: "Telegram ID" },
                  { id: "username" as TelegramLinkMode, label: "@username" },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMemberModal((p) => ({ ...p, linkMode: opt.id }))}
                    className={`py-1.5 rounded-md font-medium transition cursor-pointer whitespace-nowrap ${
                      memberModal.linkMode === opt.id
                        ? "bg-white text-slate-900 border border-slate-200"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {memberModal.linkMode === "later" && (
                <p className="text-xs text-slate-500 leading-relaxed">
                  Login saqlangandan so‘ng avtomatik ravishda 24 soatlik bir martalik Telegram bot havolasi
                  yaratiladi.
                </p>
              )}

              {memberModal.linkMode === "id" && (
                <div>
                  <input
                    type="text"
                    value={memberModal.telegramId}
                    onChange={(e) => setMemberModal((p) => ({ ...p, telegramId: e.target.value }))}
                    placeholder="Masalan: 123456789"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Xodimning raqamli Telegram ID yoki Admin ID sini kiriting.
                  </p>
                </div>
              )}

              {memberModal.linkMode === "username" && (
                <div>
                  <input
                    type="text"
                    value={memberModal.telegramUsername}
                    onChange={(e) => setMemberModal((p) => ({ ...p, telegramUsername: e.target.value }))}
                    placeholder="Masalan: @sardor_uz"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                  />
                  <p className="text-[11px] text-slate-500 mt-1">
                    Foydalanuvchi bazada bo‘lsa darhol ulanadi, aks holda botga /start bosganda avtomatik bog‘lanadi.
                  </p>
                </div>
              )}
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setMemberModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={memberModal.saving}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {memberModal.saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{memberModal.editing ? "Yangilash" : "Yaratish"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Generated Telegram Link Modal */}
      {linkModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Telegram bog‘lash havolasi</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {linkModal.memberName} · <span className="font-mono">@{linkModal.username}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {linkModal.note && <p className="text-xs text-slate-600 leading-relaxed">{linkModal.note}</p>}

            {linkModal.deepLink && (
              <div className="space-y-2.5">
                <div className="p-3 rounded-lg bg-[#F7F8FA] border border-slate-200 font-mono text-xs text-slate-800 break-all">
                  {linkModal.deepLink}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => copyValue(linkModal.deepLink!, "Telegram havolasi nusxalandi")}
                    className="flex-1 py-2 px-3 rounded-lg bg-slate-900 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedText === linkModal.deepLink ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedText === linkModal.deepLink ? "Nusxalandi" : "Nusxalash"}</span>
                  </button>
                  <a
                    href={linkModal.deepLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2 px-3 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Ochish</span>
                  </a>
                </div>
              </div>
            )}

            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={() => setLinkModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Yopish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmState.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h3 className="text-base font-semibold text-slate-900">{confirmState.title}</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{confirmState.message}</p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={confirmState.busy}
                onClick={() => setConfirmState((p) => ({ ...p, open: false, onConfirm: null }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={confirmState.busy}
                onClick={async () => {
                  if (!confirmState.onConfirm) return;
                  setConfirmState((p) => ({ ...p, busy: true }));
                  try {
                    await confirmState.onConfirm();
                    setConfirmState({
                      open: false,
                      title: "",
                      message: "",
                      confirmLabel: "Tasdiqlash",
                      busy: false,
                      onConfirm: null,
                    });
                  } catch (err) {
                    setConfirmState((p) => ({ ...p, busy: false }));
                    showToast(err instanceof Error ? err.message : "Amalni bajarib bo‘lmadi.", "error");
                  }
                }}
                className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {confirmState.busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{confirmState.confirmLabel}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smart Round Logo Cropper */}
      <SmartLogoCropModal
        open={logoCropper.open}
        sourceUrl={logoCropper.sourceUrl}
        originalName={logoCropper.originalName}
        saving={logoCropper.saving}
        error={logoCropper.error}
        onClose={() =>
          setLogoCropper({
            open: false,
            sourceUrl: null,
            originalName: "wentric-logo.png",
            fromModal: false,
            saving: false,
            error: null,
          })
        }
        onConfirm={(prepared) =>
          uploadPreparedLogo(prepared, logoCropper.fromModal, true)
        }
      />

      {/* Post-Login OTP Connection Offer Modal */}
      {otpConnectPromptOpen && !otpConnectPromptDismissed && actor?.kind === "member" && actor.otpEnabled === false && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5 text-amber-600" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    OTP himoyasini ulashni tavsiya qilamiz
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    @{actor.username} hisobi hozir faqat parol bilan himoyalangan
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOtpConnectPromptOpen(false);
                  setOtpConnectPromptDismissed(true);
                }}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Har safar kirganda Telegram Bot yoki Google Authenticator orqali 6 xonali tasdiqlash kodi
              so‘ralishi hisobingizni begona kirishlardan to‘liq himoya qiladi va parolni tiklash imkonini beradi.
            </p>

            <div className="space-y-2.5 pt-1">
              {actor.telegramId ? (
                <button
                  type="button"
                  disabled={selfSecurityBusy}
                  onClick={() => configureSelfTeamOtp(true, "telegram")}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Telegram Bot OTP ni Hoziroq Yoqish</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOtpConnectPromptOpen(false);
                    setOtpConnectPromptDismissed(true);
                    void generateTelegramLink("me", actor.displayName, actor.username);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Telegram hisobini ulash (Bot havolasi)</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  setOtpConnectPromptOpen(false);
                  setOtpConnectPromptDismissed(true);
                  setActiveSection("team");
                  void startTeamTotpSetup();
                }}
                className="w-full py-2.5 px-4 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Google Authenticator (QR) Ulash</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOtpConnectPromptOpen(false);
                  setOtpConnectPromptDismissed(true);
                }}
                className="w-full py-2 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Keyinroq eslatish
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Verified OTP Disable Modal */}
      {selfOtpDisableModal.open && (
        <div className="fixed inset-0 z-[70] bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={submitVerifiedDisableTeamOtp}
            className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-slate-900">OTP himoyasini o‘chirish</h3>
              <button
                type="button"
                onClick={() => setSelfOtpDisableModal((p) => ({ ...p, open: false }))}
                className="p-1.5 rounded-md text-slate-400 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Xavfsizlikni tasdiqlash uchun amaldagi parolingizni yoki Google Authenticator 6 xonali kodini kiriting.
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Amaldagi parol</label>
              <input
                type="password"
                value={selfOtpDisableModal.currentPassword}
                onChange={(e) => setSelfOtpDisableModal((p) => ({ ...p, currentPassword: e.target.value }))}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>
            {actor?.hasTotpConfigured && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Yoki 6 xonali Authenticator kodi
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={selfOtpDisableModal.otpCode}
                  onChange={(e) =>
                    setSelfOtpDisableModal((p) => ({ ...p, otpCode: e.target.value.replace(/\D/g, "") }))
                  }
                  placeholder="000000"
                  className="w-full px-3 py-2 text-xs font-mono border border-slate-300 rounded-lg"
                />
              </div>
            )}
            {selfOtpDisableModal.error && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {selfOtpDisableModal.error}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setSelfOtpDisableModal((p) => ({ ...p, open: false }))}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={selfOtpDisableModal.busy}
                className="px-4 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-medium cursor-pointer disabled:opacity-60"
              >
                {selfOtpDisableModal.busy ? "Tekshirilmoqda..." : "O‘chirishni tasdiqlash"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[80] px-4 py-3 rounded-lg border text-xs font-medium flex items-center gap-2 ${
            toast.type === "error"
              ? "bg-rose-50 border-rose-200 text-rose-800"
              : "bg-slate-900 border-slate-900 text-white"
          }`}
        >
          {toast.type === "success" && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
}
