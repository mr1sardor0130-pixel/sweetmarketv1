import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GIFT_RECIPIENT_OPTIONS, PRODUCT_GENDER_OPTIONS } from "../lib/cakeRules";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Banknote,
  BarChart3,
  Bot,
  Building2,
  Check,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  Crown,
  Database,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileCheck2,
  FileText,
  Filter,
  Fingerprint,
  FolderOpen,
  Globe,
  HardDrive,
  ImagePlus,
  KeyRound,
  Laptop,
  LayoutDashboard,
  Link2,
  Loader2,
  Lock,
  LogOut,
  Mail,
  MapPin,
  Megaphone,
  Menu,
  MessageSquare,
  Package,
  Play,
  Plus,
  Power,
  Presentation,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldAlert,
  ShieldBan,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Store,
  Tag,
  Trash2,
  Truck,
  Unlock,
  UserCheck,
  Users,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import { startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { AdminBatchImporterPanel, AdminQuickAddBar } from "./AdminProductSpeedTools";
import AdminPresentationStudio from "./AdminPresentationStudio";
import { AdminMailWorkspace } from "./AdminMailWorkspace";
import { AdminConnectedAppsHub } from "./AdminConnectedAppsHub";
import { AdminDecoyWorkspace } from "./AdminDecoyWorkspace";
import {
  MARKUP_TYPE_OPTIONS,
  ProductMarkupType,
  computeCustomerPrice,
  normalizeMarkupType,
} from "../lib/pricing";
import {
  buildEskizDnsRecords,
  DEFAULT_CABINET_DOMAIN,
  DEFAULT_SELLER_DOMAIN,
  validateCustomDomainInput,
  validateSellerPortalDomainInput,
} from "../lib/customDomain";
import { RealInteractiveMap } from "./RealInteractiveMap";
import { downloadOfficialReceiptPdf } from "../lib/receiptPdf";
import {
  SecurityIncidentClientPayload,
  triggerSecurityLockdown,
} from "../lib/securityLockdownClient";
import { toSafeHref } from "../lib/safeUrl";
import {
  downloadProfessionalCsv,
  formatDeliverySpeedUz,
  formatOrderStatusUz,
  formatPaymentStatusUz,
  formatQuoteStatusUz,
  formatUserRoleUz,
} from "../lib/csvExport";

type AdminSection =
  | "overview"
  | "orders"
  | "products"
  | "customers"
  | "restaurants"
  | "payouts"
  | "monitoring"
  | "presentation"
  | "ai_cakes"
  | "chats"
  | "mail"
  | "marketing"
  | "media"
  | "api_system"
  | "connected_apps"
  | "security_alerts"
  | "settings";

interface AdminPanelProps {
  onExitAdmin: () => void;
  onOpenMarketing?: () => void;
  onOpenTeam?: () => void;
  initialToken?: string | null;
  initialStorefrontToken?: string | null;
}

const ORDER_STATUS_META: Record<
  string,
  { label: string; colorClass: string }
> = {
  pending: { label: "Kutilmoqda", colorClass: "text-amber-700 bg-amber-50 border-amber-200" },
  preparing: { label: "Tayyorlanmoqda", colorClass: "text-blue-700 bg-blue-50 border-blue-200" },
  delivering: { label: "Yetkazilmoqda", colorClass: "text-indigo-700 bg-indigo-50 border-indigo-200" },
  completed: { label: "Yetkazildi", colorClass: "text-emerald-700 bg-emerald-50 border-emerald-200" },
  cancelled: { label: "Bekor qilingan", colorClass: "text-rose-700 bg-rose-50 border-rose-200" },
};

const SECTION_TITLES: Record<AdminSection, string> = {
  overview: "Boshqaruv Markazi CRM",
  orders: "Buyurtmalar CRM",
  products: "Mahsulotlar va Kategoriyalar",
  customers: "Mijozlar CRM & Rollar",
  restaurants: "Hamkor Restoranlar & Arizalar",
  payouts: "Hamkor Hisob-Kitoblari (Payouts)",
  monitoring: "Oborot Monitoringi, Sof Foyda & Soliqlar",
  presentation: "Loyiha Taqdimoti",
  ai_cakes: "AI Tort Arizalari & Narxlash",
  chats: "Mijozlar Chati (Telegram Live Support)",
  mail: "Mail Workspace (Resend API)",
  marketing: "Promokodlar, Bonuslar va Bannerlar",
  media: "Vercel Blob Media",
  api_system: "Android & API Tizimi (Kalitlar, Himoya & DOCX)",
  connected_apps: "Ulangan Ilovalar & Mega Boshqaruv",
  security_alerts: "Xavfsizlik Patentlari va Hujumlar",
  settings: "Tariflar, Xavfsizlik & Diagnostika",
};

export default function AdminPanel({
  onExitAdmin,
  onOpenMarketing,
  onOpenTeam,
  initialToken = null,
  initialStorefrontToken = null,
}: AdminPanelProps) {
  const [adminToken, setAdminToken] = useState<string | null>(initialToken);
  const [adminRole, setAdminRole] = useState<string>("admin");
  const [isMasterAdmin, setIsMasterAdmin] = useState<boolean>(false);
  const [cookieAuthenticated, setCookieAuthenticated] = useState<boolean>(false);
  const adminTokenRef = useRef<string | null>(initialToken);
  const authEpochRef = useRef<number>(0);
  const authCheckSeqRef = useRef<number>(0);
  const authRefreshInFlightRef = useRef<boolean>(false);
  const [authStatus, setAuthStatus] = useState<{
    loading: boolean;
    needsSetup: boolean;
    envAdminIdConfigured: boolean;
    envPasscodeActive: boolean;
    totpEnabled: boolean;
    loginOtpEnabled: boolean;
    loginOtpMethod: "totp" | "telegram" | "both";
    telegramOtpAvailable: boolean;
    callerVerifiedAsAdmin: boolean;
    callerIsMasterAdmin: boolean;
    dbConnected: boolean;
    panicLocked: boolean;
    passkeyCount: number;
    sessionVersion: number;
    stepUpRequired: boolean;
    loginAlertEnabled: boolean;
    bindSessionToDevice: boolean;
    bindSessionToIp: "off" | "subnet" | "strict";
    decoyActive: boolean;
    decoyMode: "off" | "duress_only" | "always_decoy";
    decoyPuzzleConfigured: boolean;
    decoyPuzzleLength: number;
    decoyHasPin: boolean;
  }>({
    loading: true,
    needsSetup: false,
    envAdminIdConfigured: false,
    envPasscodeActive: false,
    totpEnabled: false,
    loginOtpEnabled: false,
    loginOtpMethod: "totp",
    telegramOtpAvailable: false,
    callerVerifiedAsAdmin: false,
    callerIsMasterAdmin: false,
    dbConnected: true,
    panicLocked: false,
    passkeyCount: 0,
    sessionVersion: 1,
    stepUpRequired: true,
    loginAlertEnabled: true,
    bindSessionToDevice: true,
    bindSessionToIp: "subnet",
    decoyActive: false,
    decoyMode: "off",
    decoyPuzzleConfigured: false,
    decoyPuzzleLength: 4,
    decoyHasPin: false,
  });
  const [adminIdInput, setAdminIdInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [confirmPasswordInput, setConfirmPasswordInput] = useState("");
  const [totpCodeInput, setTotpCodeInput] = useState("");
  const [totpChallengeRequired, setTotpChallengeRequired] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [adminOtpChallenge, setAdminOtpChallenge] = useState<{
    challengeToken: string;
    otpMethod: "totp" | "telegram" | "both";
    totpAvailable: boolean;
    telegramSent: boolean;
    maskedRecipient: string | null;
  } | null>(null);
  const [otpChallengeCode, setOtpChallengeCode] = useState("");
  const [isResendingAdminOtp, setIsResendingAdminOtp] = useState(false);
  const [adminAuthMode, setAdminAuthMode] = useState<"login" | "recovery">("login");
  const [recoveryStep, setRecoveryStep] = useState<"start" | "reset">("start");
  const [recoveryToken, setRecoveryToken] = useState("");
  const [recoveryCode, setRecoveryCode] = useState("");
  const [recoveryNewPassword, setRecoveryNewPassword] = useState("");
  const [recoveryConfirmPassword, setRecoveryConfirmPassword] = useState("");
  const [recoveryMeta, setRecoveryMeta] = useState<{
    telegramSent: boolean;
    maskedRecipient: string | null;
    hasTotp: boolean;
  } | null>(null);
  const [recoveryMessage, setRecoveryMessage] = useState<string | null>(null);

  const isMailStandalonePath =
    typeof window !== "undefined" && window.location.pathname.startsWith("/admin/mail");
  const [section, setSection] = useState<AdminSection>(isMailStandalonePath ? "mail" : "overview");
  const [mailFullscreen, setMailFullscreen] = useState<boolean>(isMailStandalonePath);

  useEffect(() => {
    const onPopState = () => {
      const isMailUrl = window.location.pathname.startsWith("/admin/mail");
      setMailFullscreen(isMailUrl);
      if (isMailUrl) setSection("mail");
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const toggleMailFullscreen = useCallback((nextFullscreen: boolean) => {
    setMailFullscreen(nextFullscreen);
    if (nextFullscreen) {
      setSection("mail");
    }
    if (typeof window !== "undefined") {
      const targetPath = nextFullscreen ? "/admin/mail" : "/admin";
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, "", targetPath);
      }
    }
  }, []);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Real Neon Data State
  const [dashboard, setDashboard] = useState<any>(null);
  const [orders, setOrders] = useState<any[]>([]);
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [restaurants, setRestaurants] = useState<any[]>([]);
  const [aiCakes, setAiCakes] = useState<any[]>([]);
  const [promos, setPromos] = useState<any[]>([]);
  const [banners, setBanners] = useState<any[]>([]);
  const [mediaFiles, setMediaFiles] = useState<any[]>([]);
  const [settings, setSettings] = useState<any>(null);
  const [slotsInputText, setSlotsInputText] = useState<string | null>(null);

  // AI Cake Quote & Partner Restaurant forms
  const [aiCakeStatusFilter, setAiCakeStatusFilter] = useState<string>("all");
  const [quoteTargetCake, setQuoteTargetCake] = useState<any | null>(null);
  const [quotePriceInput, setQuotePriceInput] = useState<string>("");
  const [quotePrepInput, setQuotePrepInput] = useState<string>("2–3 soat");
  const [quoteNoteInput, setQuoteNoteInput] = useState<string>("");
  const [quoteRestaurantInput, setQuoteRestaurantInput] = useState<string>("");

  const [editingRestaurantId, setEditingRestaurantId] = useState<number | null>(null);
  const [restaurantFilter, setRestaurantFilter] = useState<
    "all" | "pending_brand" | "verified" | "applications"
  >("all");
  const [brandRejectNotes, setBrandRejectNotes] = useState<Record<number, string>>({});
  const [partnerApplications, setPartnerApplications] = useState<any[]>([]);
  const [appNotes, setAppNotes] = useState<Record<number, string>>({});
  const [approvingAppId, setApprovingAppId] = useState<number | null>(null);
  const [approvedAppResult, setApprovedAppResult] = useState<any | null>(null);

  const [payoutSummaries, setPayoutSummaries] = useState<any[]>([]);
  const [payoutRecords, setPayoutRecords] = useState<any[]>([]);
  const [payoutModalTarget, setPayoutModalTarget] = useState<any | null>(null);
  const [payoutAmountInput, setPayoutAmountInput] = useState("");
  const [payoutMethodInput, setPayoutMethodInput] = useState("Bank o'tkazmasi");
  const [payoutPeriodInput, setPayoutPeriodInput] = useState(
    () => new Date().toLocaleDateString("uz-UZ", { month: "long", year: "numeric" })
  );
  const [payoutNoteInput, setPayoutNoteInput] = useState("");
  const [isSubmittingPayout, setIsSubmittingPayout] = useState(false);

  const [diagnostics, setDiagnostics] = useState<any | null>(null);
  const [isRunningReminders, setIsRunningReminders] = useState(false);
  const [downloadingReceiptId, setDownloadingReceiptId] = useState<number | null>(null);

  const [monitoringData, setMonitoringData] = useState<any | null>(null);
  const [monitoringPeriod, setMonitoringPeriod] = useState<
    "today" | "7d" | "30d" | "month" | "all" | "custom"
  >("30d");
  const [monitoringStatusMode, setMonitoringStatusMode] = useState<"active" | "paid">("active");
  const [monitoringFrom, setMonitoringFrom] = useState("");
  const [monitoringTo, setMonitoringTo] = useState("");
  const [monitoringLoading, setMonitoringLoading] = useState(false);
  const [showMonitoringConfig, setShowMonitoringConfig] = useState(false);
  const [newTaxDraft, setNewTaxDraft] = useState<{
    name: string;
    type: "percent" | "fixed";
    rate: string;
    base: "gross_turnover" | "platform_commission";
  }>({
    name: "",
    type: "percent",
    rate: "1",
    base: "platform_commission",
  });

  const [telegramUsers, setTelegramUsers] = useState<any[]>([]);
  const [tgLinkModalRest, setTgLinkModalRest] = useState<any | null>(null);
  const [tgModalUserId, setTgModalUserId] = useState<string>("");
  const [tgModalManualId, setTgModalManualId] = useState<string>("");
  const [tgModalUsername, setTgModalUsername] = useState<string>("");
  const [tgModalSearch, setTgModalSearch] = useState<string>("");
  const [tgModalNotify, setTgModalNotify] = useState<boolean>(true);
  const [isSavingTgLink, setIsSavingTgLink] = useState<boolean>(false);
  const [isResettingLegacyBonus, setIsResettingLegacyBonus] = useState<boolean>(false);
  const [dnsConfig, setDnsConfig] = useState<{ cnameTarget: string; aTargetIp: string }>({
    cnameTarget: "cname.vercel-dns.com",
    aTargetIp: "76.76.21.21",
  });
  const [domainModalRest, setDomainModalRest] = useState<any | null>(null);
  const [domainModalVerification, setDomainModalVerification] = useState<any | null>(null);
  const [isVerifyingDomainId, setIsVerifyingDomainId] = useState<number | null>(null);
  const [isSavingSellerDomain, setIsSavingSellerDomain] = useState<boolean>(false);
  const [isVerifyingSellerDomain, setIsVerifyingSellerDomain] = useState<boolean>(false);
  const [sellerDomainVerification, setSellerDomainVerification] = useState<any | null>(null);
  const [isSavingCabinetDomain, setIsSavingCabinetDomain] = useState<boolean>(false);
  const [isVerifyingCabinetDomain, setIsVerifyingCabinetDomain] = useState<boolean>(false);
  const [cabinetDomainVerification, setCabinetDomainVerification] = useState<any | null>(null);

  // Security Patents & Intrusion Incidents CRM state
  const [securityIncidentsList, setSecurityIncidentsList] = useState<SecurityIncidentClientPayload[]>([]);
  const [securityStats, setSecurityStats] = useState<{
    unreadCount: number;
    activeBlockedCount: number;
    total24hCount: number;
  }>({ unreadCount: 0, activeBlockedCount: 0, total24hCount: 0 });
  const [securityFilter, setSecurityFilter] = useState<"all" | "blocked" | "unread" | "unblocked">("all");
  const [securitySearch, setSecuritySearch] = useState("");
  const [selectedSecurityIncident, setSelectedSecurityIncident] =
    useState<SecurityIncidentClientPayload | null>(null);
  const prevUnreadSecurityRef = useRef<number>(0);

  const [lastCreatedCredentials, setLastCreatedCredentials] = useState<{
    name: string;
    url: string;
    login: string;
    password?: string;
  } | null>(null);
  const [restForm, setRestForm] = useState({
    name: "",
    slug: "",
    partnerCategory: "Restoran",
    description: "",
    address: "",
    pickupAddressNote: "",
    latitude: null as number | null,
    longitude: null as number | null,
    phone: "",
    specialtiesText: "",
    ownerTelegramId: "",
    partnerTelegramUsername: "",
    ownerUserId: "",
    notifyTelegramOnLink: true,
    loginUsername: "",
    loginPassword: "",
    legalName: "",
    stirInn: "",
    mfo: "",
    bankAccount: "",
    ownerName: "",
    ownerPhone: "",
    vatRate: "0",
    isVerified: false,
    acceptsCustomAiCakes: false,
    prepCapacity: "12",
    rating: "4.9",
    customDomain: "",
    customDomainTargetMode: "storefront" as "storefront" | "cabinet",
    isActive: true,
  });

  // Filters & Selection
  const [orderSearch, setOrderSearch] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("all");
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [orderEditStatus, setOrderEditStatus] = useState("pending");
  const [orderEditPaymentStatus, setOrderEditPaymentStatus] = useState("pending");
  const [orderEditCourier, setOrderEditCourier] = useState("");
  const [orderEditNote, setOrderEditNote] = useState("");

  const [productSearch, setProductSearch] = useState("");
  const [productCategoryFilter, setProductCategoryFilter] = useState("Barchasi");
  const [productStatusFilter, setProductStatusFilter] = useState<"all" | "active" | "draft" | "pending_review">("all");
  const [confirmDeleteProductId, setConfirmDeleteProductId] = useState<number | null>(null);
  const [showInlineProductEditor, setShowInlineProductEditor] = useState(false);
  const [showBatchImporterPanel, setShowBatchImporterPanel] = useState(false);
  const [isAiProductBusy, setIsAiProductBusy] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const productEditorRef = useRef<HTMLFormElement | null>(null);
  const productGalleryFileRef = useRef<HTMLInputElement | null>(null);
  const [prodForm, setProdForm] = useState({
    name: "",
    category: "Tortlar",
    restaurantId: "",
    partnerPrice: "185000",
    markupType: "none" as ProductMarkupType,
    markupValue: "0",
    pricingStatus: "approved" as "approved" | "pending_review",
    weight: "1.5 kg",
    prepTime: "45 daqiqa",
    seller: "SweetMarket Lab",
    stock: "25",
    rating: "4.9",
    imageUrl: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
    galleryImages: [] as string[],
    galleryUrlInput: "",
    description: "",
    tagsText: "Halol, Yangi pishirilgan",
    targetGender: "unisex",
    targetRecipients: ["all"] as string[],
    isSpecialOffer: false,
    isDraft: false,
    isActive: true,
  });

  const [newCategoryName, setNewCategoryName] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerAuthFilter, setCustomerAuthFilter] = useState<
    "all" | "both" | "wentric" | "telegram" | "staff" | "guest"
  >("all");
  const [selectedCustomer, setSelectedCustomer] = useState<any | null>(null);
  const [custBonusInput, setCustBonusInput] = useState("0");
  const [custRoleInput, setCustRoleInput] = useState("customer");
  const [custBlockedInput, setCustBlockedInput] = useState(false);
  const [custNotesInput, setCustNotesInput] = useState("");

  const [promoForm, setPromoForm] = useState({
    code: "",
    title: "",
    discountType: "bonus_coins",
    value: "25000",
    minOrderAmount: "0",
    maxUses: "200",
  });
  const [bannerForm, setBannerForm] = useState({
    title: "",
    subtitle: "",
    discountLabel: "20% Chegirma",
    ctaText: "Ko'rish",
    promoCode: "",
    imageUrl: "/src/assets/images/product_chocolates_1796101392911.jpg",
  });

  const [mediaFilter, setMediaFilter] = useState("all");
  const [isUploadingBlob, setIsUploadingBlob] = useState(false);
  const [telegramBroadcastText, setTelegramBroadcastText] = useState("");
  const [isSendingBroadcast, setIsSendingBroadcast] = useState(false);
  const [isSettingUpWebhook, setIsSettingUpWebhook] = useState(false);

  const [selectedCustomerOrders, setSelectedCustomerOrders] = useState<any[]>([]);
  const [loadingCustomerOrders, setLoadingCustomerOrders] = useState(false);
  const [totpSetupData, setTotpSetupData] = useState<{
    secret: string;
    otpauthUrl: string;
    qrDataUrl: string | null;
    qrFallback?: boolean;
    telegramSent?: boolean;
    telegramError?: string | null;
    maskedRecipient?: string | null;
    hasActiveTotp?: boolean;
  } | null>(null);
  const [totpEnableCode, setTotpEnableCode] = useState("");
  const [isSettingUpTotp, setIsSettingUpTotp] = useState(false);
  const [isVerifyingTotp, setIsVerifyingTotp] = useState(false);
  const [totpFeedback, setTotpFeedback] = useState<{
    type: "success" | "error" | "info";
    text: string;
  } | null>(null);
  const [otpConnectPromptDismissed, setOtpConnectPromptDismissed] = useState(false);
  const [isTogglingLoginOtp, setIsTogglingLoginOtp] = useState(false);
  const [otpDisableModalOpen, setOtpDisableModalOpen] = useState(false);
  const [otpDisableMode, setOtpDisableMode] = useState<"totp_only" | "all">("all");
  const [otpDisablePassword, setOtpDisablePassword] = useState("");
  const [otpDisableCode, setOtpDisableCode] = useState("");
  const [isDisablingOtp, setIsDisablingOtp] = useState(false);
  const [adminPwCurrent, setAdminPwCurrent] = useState("");
  const [adminPwNew, setAdminPwNew] = useState("");
  const [adminPwConfirm, setAdminPwConfirm] = useState("");
  const [isChangingAdminPw, setIsChangingAdminPw] = useState(false);

  // 5-Layer Master Admin Shield (Passkey, Step-Up 2FA, Panic, Session Binding, Audit Mirror)
  const [isPasskeyLoggingIn, setIsPasskeyLoggingIn] = useState(false);
  const [stepUpRequest, setStepUpRequest] = useState<{
    methods: { totp: boolean; telegram: boolean; passkey: boolean };
    message: string;
    resolve: (token: string) => void;
    reject: (err: Error) => void;
  } | null>(null);
  const [stepUpOtpCode, setStepUpOtpCode] = useState("");
  const [stepUpBusy, setStepUpBusy] = useState(false);
  const [stepUpSendingTg, setStepUpSendingTg] = useState(false);
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [stepUpInfo, setStepUpInfo] = useState<string | null>(null);

  const [securityPolicyData, setSecurityPolicyData] = useState<any | null>(null);
  const [currentClientInfo, setCurrentClientInfo] = useState<{
    ip: string;
    ipPrefix: string;
    uaLabel: string;
    deviceFingerprint: string;
  } | null>(null);
  const [policyDraft, setPolicyDraft] = useState({
    loginAlertEnabled: true,
    stepUpRequired: true,
    bindSessionToDevice: true,
    bindSessionToIp: "subnet" as "off" | "subnet" | "strict",
    allowedAdminIps: "",
    immutableAuditChatId: "",
  });
  const [passkeyLabelInput, setPasskeyLabelInput] = useState("");
  const [isRegisteringPasskey, setIsRegisteringPasskey] = useState(false);
  const [deletingPasskeyId, setDeletingPasskeyId] = useState<number | null>(null);
  const [isSavingSecurityPolicy, setIsSavingSecurityPolicy] = useState(false);
  const [isTestingAuditChannel, setIsTestingAuditChannel] = useState(false);
  const [isRevokingSessions, setIsRevokingSessions] = useState(false);
  const [isTriggeringPanic, setIsTriggeringPanic] = useState(false);
  const [revokingDeviceFp, setRevokingDeviceFp] = useState<string | null>(null);

  // Honeypot / Decoy Admin Panel & Secret Puzzle Configuration
  const [previewDecoyMode, setPreviewDecoyMode] = useState(false);
  const [decoyDraftMode, setDecoyDraftMode] = useState<"off" | "duress_only" | "always_decoy">("off");
  const [decoyPatternDraft, setDecoyPatternDraft] = useState<number[]>([]);
  const [decoyPinDraft, setDecoyPinDraft] = useState("");
  const [decoyClearPin, setDecoyClearPin] = useState(false);
  const [decoyPasswordDraft, setDecoyPasswordDraft] = useState("");
  const [decoyAlertDraft, setDecoyAlertDraft] = useState(true);
  const [isSavingDecoyPolicy, setIsSavingDecoyPolicy] = useState(false);

  // Platform Pause / Kill-Switch (OTP-protected) State
  const DEFAULT_PAUSE_MSG =
    "Platformada texnik tanaffus (YaTT ga o'tish ishlari olib borilmoqda). Tez orada qaytamiz!";
  const [platformModalOpen, setPlatformModalOpen] = useState(false);
  const [platformTargetPaused, setPlatformTargetPaused] = useState(true);
  const [platformPauseDraftMessage, setPlatformPauseDraftMessage] = useState(DEFAULT_PAUSE_MSG);
  const [platformDisableTolovgo, setPlatformDisableTolovgo] = useState(true);
  const [platformOtpCode, setPlatformOtpCode] = useState("");
  const [platformOtpError, setPlatformOtpError] = useState<string | null>(null);
  const [platformOtpInfo, setPlatformOtpInfo] = useState<string | null>(null);
  const [isSendingPlatformOtp, setIsSendingPlatformOtp] = useState(false);
  const [isSubmittingPlatformStatus, setIsSubmittingPlatformStatus] = useState(false);

  // Live Support Chat CRM State
  const [chatThreads, setChatThreads] = useState<any[]>([]);
  const [chatUnreadTotal, setChatUnreadTotal] = useState<number>(0);
  const [mailUnreadCount, setMailUnreadCount] = useState<number>(0);
  const [chatStatusFilter, setChatStatusFilter] = useState<"all" | "open" | "closed">("all");
  const [chatSearch, setChatSearch] = useState("");
  const [selectedChatThread, setSelectedChatThread] = useState<any | null>(null);
  const [chatMessages, setChatMessages] = useState<any[]>([]);
  const [loadingChatMessages, setLoadingChatMessages] = useState(false);
  const [chatReplyInput, setChatReplyInput] = useState("");
  const [chatReplyPhotoUrl, setChatReplyPhotoUrl] = useState<string | null>(null);
  const [isSendingChatReply, setIsSendingChatReply] = useState(false);

  // Android & Native API System State
  const [apiKeysList, setApiKeysList] = useState<any[]>([]);
  const [apiSecurityConfig, setApiSecurityConfig] = useState({
    androidApiEnabled: true,
    androidMinVersionCode: 1,
    androidMaintenanceMessage: "Ilovada texnik yangilanish ishlari olib borilmoqda. Tez orada qaytamiz.",
  });
  const [isSavingApiSecurity, setIsSavingApiSecurity] = useState(false);
  const [isDownloadingDocx, setIsDownloadingDocx] = useState(false);
  const [apiKeySearch, setApiKeySearch] = useState("");
  const [apiKeyStatusFilter, setApiKeyStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [revealedKeyIds, setRevealedKeyIds] = useState<Record<number, boolean>>({});
  const [showApiKeyModal, setShowApiKeyModal] = useState(false);
  const [editingApiKey, setEditingApiKey] = useState<any | null>(null);
  const [isSavingApiKey, setIsSavingApiKey] = useState(false);
  const [apiKeyForm, setApiKeyForm] = useState({
    name: "",
    bundleId: "uz.sweetmarket.app",
    sha256Cert: "",
    rateLimitPerMinute: "180",
    minAppVersionCode: "1",
    allowedIps: "",
    enforceBundleId: false,
    requireSignature: false,
    allowedScopes: ["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"] as string[],
  });
  const [apiTestKey, setApiTestKey] = useState("");
  const [apiTestCategory, setApiTestCategory] = useState("");
  const [apiTestSearch, setApiTestSearch] = useState("");
  const [apiTestMinPrice, setApiTestMinPrice] = useState("");
  const [apiTestMaxPrice, setApiTestMaxPrice] = useState("");
  const [apiTestSort, setApiTestSort] = useState("newest");
  const [apiTestLoading, setApiTestLoading] = useState(false);
  const [apiTestResult, setApiTestResult] = useState<{ status: number; body: any } | null>(null);

  // Store Control MCP + OAuth 2.0 State
  const [storeMcpClients, setStoreMcpClients] = useState<any[]>([]);
  const [storeMcpTokens, setStoreMcpTokens] = useState<any[]>([]);
  const [storeMcpLoading, setStoreMcpLoading] = useState(false);
  const [storeMcpClientName, setStoreMcpClientName] = useState("ChatGPT Store Control");
  const [storeMcpRedirectUri, setStoreMcpRedirectUri] = useState(
    "https://chatgpt.com/connector_platform_oauth_redirect"
  );
  const [storeMcpWithSecret, setStoreMcpWithSecret] = useState(true);
  const [creatingStoreMcpClient, setCreatingStoreMcpClient] = useState(false);
  const [freshStoreMcpCredentials, setFreshStoreMcpCredentials] = useState<{
    clientId: string;
    clientSecret: string | null;
    clientName: string;
  } | null>(null);

  // TolovGo Gateway & Webhook Security Admin Inputs
  const [tolovgoApiKeyInput, setTolovgoApiKeyInput] = useState("");
  const [tolovgoSecretKeyInput, setTolovgoSecretKeyInput] = useState("");
  const [isSavingTolovgo, setIsSavingTolovgo] = useState(false);

  const productFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const mediaFileRef = useRef<HTMLInputElement | null>(null);
  const chatFileRef = useRef<HTMLInputElement | null>(null);

  const isAuthenticated = Boolean(adminToken || cookieAuthenticated);

  const safeOAuthReturnUrl = (() => {
    if (typeof window === "undefined") return null;
    const raw = new URLSearchParams(window.location.search).get("oauth_return");
    if (!raw) return null;
    if (!raw.startsWith("/oauth/authorize?")) return null;
    if (raw.startsWith("//") || raw.includes("\\") || /[\r\n]/.test(raw)) return null;
    return raw;
  })();

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    adminTokenRef.current = adminToken;
  }, [adminToken]);

  useEffect(() => {
    if (isAuthenticated && safeOAuthReturnUrl && typeof window !== "undefined") {
      window.location.replace(safeOAuthReturnUrl);
    }
  }, [isAuthenticated, safeOAuthReturnUrl]);

  const refreshAuthStatus = async (opts?: { skipSessionCheck?: boolean }) => {
    const reqEpoch = authEpochRef.current;
    const reqSeq = ++authCheckSeqRef.current;
    authRefreshInFlightRef.current = true;
    try {
      const statusHeaders: Record<string, string> = {
        "X-Requested-With": "XMLHttpRequest",
      };
      if (initialStorefrontToken) {
        statusHeaders.Authorization = `Bearer ${initialStorefrontToken}`;
      }
      // Check /auth/session using ONLY the real admin credential (adminTokenRef or HttpOnly sw_admin_session cookie),
      // never initialStorefrontToken, so session state always matches apiFetch() and cannot bounce true -> 401 -> true.
      const sessionHeaders: Record<string, string> = {
        "X-Requested-With": "XMLHttpRequest",
      };
      if (adminTokenRef.current) {
        sessionHeaders.Authorization = `Bearer ${adminTokenRef.current}`;
      }

      const [statusRes, sessionRes] = await Promise.all([
        fetch("/api/admin/auth/status", {
          headers: statusHeaders,
          credentials: "include",
          cache: "no-store",
        }),
        opts?.skipSessionCheck
          ? Promise.resolve(null)
          : fetch("/api/admin/auth/session", {
              headers: sessionHeaders,
              credentials: "include",
              cache: "no-store",
            }).catch(() => null),
      ]);

      // Ignore stale responses if login/logout/another refresh superseded this request
      if (reqEpoch !== authEpochRef.current || reqSeq !== authCheckSeqRef.current) {
        return;
      }

      if (statusRes.ok) {
        const data = await statusRes.json().catch(() => ({}));
        if (reqEpoch !== authEpochRef.current || reqSeq !== authCheckSeqRef.current) {
          return;
        }
        setAuthStatus({
          loading: false,
          needsSetup: Boolean(data.needsSetup),
          envAdminIdConfigured: Boolean(data.envAdminIdConfigured),
          envPasscodeActive: Boolean(data.envPasscodeActive),
          totpEnabled: Boolean(data.totpEnabled),
          loginOtpEnabled: Boolean(data.loginOtpEnabled),
          loginOtpMethod:
            data.loginOtpMethod === "telegram" || data.loginOtpMethod === "both"
              ? data.loginOtpMethod
              : "totp",
          telegramOtpAvailable: Boolean(data.telegramOtpAvailable),
          callerVerifiedAsAdmin: Boolean(data.callerVerifiedAsAdmin),
          callerIsMasterAdmin: Boolean(data.callerIsMasterAdmin),
          dbConnected: Boolean(data.dbConnected),
          panicLocked: Boolean(data.panicLocked),
          passkeyCount: Number(data.passkeyCount || 0),
          sessionVersion: Number(data.sessionVersion || 1),
          stepUpRequired: data.stepUpRequired !== false,
          loginAlertEnabled: data.loginAlertEnabled !== false,
          bindSessionToDevice: data.bindSessionToDevice !== false,
          bindSessionToIp:
            data.bindSessionToIp === "off" || data.bindSessionToIp === "strict"
              ? data.bindSessionToIp
              : "subnet",
          decoyActive: Boolean(data.decoyActive),
          decoyMode:
            data.decoyMode === "duress_only" || data.decoyMode === "always_decoy"
              ? data.decoyMode
              : "off",
          decoyPuzzleConfigured: Boolean(data.decoyPuzzleConfigured),
          decoyPuzzleLength: Number(data.decoyPuzzleLength || 4),
          decoyHasPin: Boolean(data.decoyHasPin),
        });
      } else {
        setAuthStatus((prev) => ({ ...prev, loading: false }));
      }

      if (sessionRes) {
        if (sessionRes.ok) {
          const sessData = await sessionRes.json().catch(() => ({}));
          if (reqEpoch !== authEpochRef.current || reqSeq !== authCheckSeqRef.current) {
            return;
          }
          if (sessData.authenticated) {
            setCookieAuthenticated(true);
            setAdminRole(sessData.role || "admin");
            setIsMasterAdmin(Boolean(sessData.isMasterAdmin));
          } else if (!adminTokenRef.current) {
            setCookieAuthenticated(false);
          }
        } else if ((sessionRes.status === 401 || sessionRes.status === 423) && !adminTokenRef.current) {
          setCookieAuthenticated(false);
        }
      }
    } catch {
      if (reqEpoch === authEpochRef.current && reqSeq === authCheckSeqRef.current) {
        setAuthStatus((prev) => ({ ...prev, loading: false }));
      }
    } finally {
      if (reqSeq === authCheckSeqRef.current) {
        authRefreshInFlightRef.current = false;
      }
    }
  };

  const promptAdminStepUp = (
    methods?: { totp?: boolean; telegram?: boolean; passkey?: boolean },
    message?: string
  ): Promise<string> => {
    return new Promise((resolve, reject) => {
      setStepUpOtpCode("");
      setStepUpError(null);
      setStepUpInfo(null);
      setStepUpRequest({
        methods: {
          totp: Boolean(methods?.totp),
          telegram: Boolean(methods?.telegram),
          passkey: Boolean(methods?.passkey),
        },
        message:
          message ||
          "Ushbu muhim xavfsizlik amalini bajarish uchun qo'shimcha tasdiqlash (Step-Up 2FA) talab qilinadi.",
        resolve,
        reject,
      });
    });
  };

  const apiFetch = async (url: string, options: RequestInit = {}, internalRetriedStepUp = false): Promise<any> => {
    const reqEpoch = authEpochRef.current;
    const headers: Record<string, string> = {
      "X-Requested-With": "XMLHttpRequest",
      ...(options.headers as Record<string, string>),
    };
    const activeToken = adminTokenRef.current;
    if (activeToken) {
      headers.Authorization = `Bearer ${activeToken}`;
    }
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(url, {
      ...options,
      headers,
      credentials: "include",
      cache: "no-store",
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401 || res.status === 423) {
      // Ignore stale 401/423 from requests issued before the latest login/logout transition
      if (reqEpoch === authEpochRef.current) {
        authEpochRef.current += 1;
        adminTokenRef.current = null;
        setAdminToken(null);
        setCookieAuthenticated(false);
        if (!authRefreshInFlightRef.current) {
          void refreshAuthStatus({ skipSessionCheck: true });
        }
      }
      throw new Error(data.error || "Admin sessiyasi tugagan yoki bloklangan. Qayta kiring.");
    }
    if (res.status === 428 && data?.stepUpRequired && !internalRetriedStepUp) {
      const stepUpToken = await promptAdminStepUp(data.methods, data.error);
      return apiFetch(
        url,
        {
          ...options,
          headers: {
            ...(options.headers as Record<string, string>),
            "X-Admin-Stepup": stepUpToken,
          },
        },
        true
      );
    }
    if (!res.ok) {
      throw new Error(data.error || "So'rovda xatolik yuz berdi.");
    }
    return data;
  };

  useEffect(() => {
    void refreshAuthStatus();
  }, []);

  useEffect(() => {
    if (!initialStorefrontToken) return;
    void refreshAuthStatus({ skipSessionCheck: true });
  }, [initialStorefrontToken]);

  const loadAllAdminData = async (targetSection = section) => {
    if (!isAuthenticated) return;
    setLoading(true);
    try {
      if (targetSection === "overview") {
        const data = await apiFetch("/api/admin/dashboard");
        setDashboard(data);
        setSettings(data.settings);
      } else if (targetSection === "orders") {
        const [data, rData] = await Promise.all([
          apiFetch("/api/admin/orders"),
          restaurants.length === 0
            ? apiFetch("/api/admin/restaurants").catch(() => ({ restaurants: [] }))
            : Promise.resolve(null),
        ]);
        setOrders(data.orders || []);
        if (rData?.restaurants) setRestaurants(rData.restaurants);
      } else if (targetSection === "products") {
        const data = await apiFetch("/api/admin/products");
        setProducts(data.products || []);
        setCategories(data.categories || []);
        if (Array.isArray(data.restaurants)) {
          setRestaurants(data.restaurants);
        } else {
          const rData = await apiFetch("/api/admin/restaurants").catch(() => ({ restaurants: [] }));
          if (Array.isArray(rData?.restaurants)) setRestaurants(rData.restaurants);
        }
      } else if (targetSection === "customers") {
        const data = await apiFetch("/api/admin/customers");
        setCustomers(data.customers || []);
      } else if (targetSection === "restaurants") {
        const [rData, aData] = await Promise.all([
          apiFetch("/api/admin/restaurants"),
          apiFetch("/api/admin/partner-applications").catch(() => ({ applications: [] })),
        ]);
        setRestaurants(rData.restaurants || []);
        setTelegramUsers(rData.telegramUsers || []);
        if (rData.dnsConfig) {
          setDnsConfig({
            cnameTarget: rData.dnsConfig.cnameTarget || "cname.vercel-dns.com",
            aTargetIp: rData.dnsConfig.aTargetIp || "76.76.21.21",
          });
        }
        setPartnerApplications(aData.applications || []);
      } else if (targetSection === "payouts") {
        const pData = await apiFetch("/api/admin/payouts");
        setPayoutSummaries(pData.summaries || []);
        setPayoutRecords(pData.payouts || []);
      } else if (targetSection === "monitoring") {
        const params = new URLSearchParams({
          period: monitoringPeriod,
          statusMode: monitoringStatusMode,
        });
        if (monitoringPeriod === "custom") {
          if (monitoringFrom) params.set("from", monitoringFrom);
          if (monitoringTo) params.set("to", monitoringTo);
        }
        const [mData, sData] = await Promise.all([
          apiFetch(`/api/admin/monitoring?${params.toString()}`),
          apiFetch("/api/admin/settings"),
        ]);
        setMonitoringData(mData);
        if (sData?.settings) setSettings(sData.settings);
      } else if (targetSection === "ai_cakes") {
        const data = await apiFetch("/api/admin/ai-cakes");
        setAiCakes(data.aiCakes || []);
        setRestaurants(data.restaurants || []);
      } else if (targetSection === "chats") {
        const data = await apiFetch("/api/admin/chats");
        setChatThreads(data.threads || []);
        setChatUnreadTotal(Number(data.totalUnread || 0));
      } else if (targetSection === "marketing") {
        const [pData, bData] = await Promise.all([
          apiFetch("/api/admin/promos"),
          apiFetch("/api/admin/banners"),
        ]);
        setPromos(pData.promos || []);
        setBanners(bData.banners || []);
      } else if (targetSection === "media") {
        const data = await apiFetch("/api/admin/media");
        setMediaFiles(data.files || []);
      } else if (targetSection === "api_system") {
        const [data, oauthData] = await Promise.all([
          apiFetch("/api/admin/api-keys"),
          apiFetch("/api/admin/mail/oauth/clients").catch(() => ({ clients: [], tokens: [] })),
        ]);
        const keys = data.apiKeys || [];
        setApiKeysList(keys);
        setStoreMcpClients(oauthData?.clients || []);
        setStoreMcpTokens(oauthData?.tokens || []);
        if (data.securityConfig) {
          setApiSecurityConfig({
            androidApiEnabled: Boolean(data.securityConfig.androidApiEnabled ?? true),
            androidMinVersionCode: Number(data.securityConfig.androidMinVersionCode ?? 1),
            androidMaintenanceMessage:
              data.securityConfig.androidMaintenanceMessage ||
              "Ilovada texnik yangilanish ishlari olib borilmoqda. Tez orada qaytamiz.",
          });
        }
        if (!apiTestKey && keys[0]?.key) {
          setApiTestKey(keys[0].key);
        }
      } else if (targetSection === "security_alerts") {
        const sAlerts = await apiFetch("/api/admin/security-alerts");
        setSecurityIncidentsList(sAlerts.incidents || []);
        setSecurityStats({
          unreadCount: Number(sAlerts.unreadCount || 0),
          activeBlockedCount: Number(sAlerts.activeBlockedCount || 0),
          total24hCount: Number(sAlerts.total24hCount || 0),
        });
        prevUnreadSecurityRef.current = Number(sAlerts.unreadCount || 0);
      } else if (targetSection === "settings") {
        const [dData, sData, diagData, secPolicyRes] = await Promise.all([
          apiFetch("/api/admin/dashboard"),
          apiFetch("/api/admin/settings"),
          apiFetch("/api/admin/diagnostics").catch(() => ({ diagnostics: null })),
          apiFetch("/api/admin/security-policy").catch(() => null),
        ]);
        setDashboard(dData);
        setSettings(sData.settings);
        if (sData.dnsConfig) {
          setDnsConfig({
            cnameTarget: sData.dnsConfig.cnameTarget || "cname.vercel-dns.com",
            aTargetIp: sData.dnsConfig.aTargetIp || "76.76.21.21",
          });
        }
        setDiagnostics(diagData.diagnostics || null);
        if (secPolicyRes?.policy) {
          setSecurityPolicyData(secPolicyRes.policy);
          setCurrentClientInfo(secPolicyRes.currentClient || null);
          setPolicyDraft({
            loginAlertEnabled: secPolicyRes.policy.loginAlertEnabled !== false,
            stepUpRequired: secPolicyRes.policy.stepUpRequired !== false,
            bindSessionToDevice: secPolicyRes.policy.bindSessionToDevice !== false,
            bindSessionToIp:
              secPolicyRes.policy.bindSessionToIp === "off" ||
              secPolicyRes.policy.bindSessionToIp === "strict"
                ? secPolicyRes.policy.bindSessionToIp
                : "subnet",
            allowedAdminIps: secPolicyRes.policy.allowedAdminIps || "",
            immutableAuditChatId: secPolicyRes.policy.immutableAuditChatId || "",
          });
          setDecoyDraftMode(
            secPolicyRes.policy.decoyMode === "duress_only" ||
              secPolicyRes.policy.decoyMode === "always_decoy"
              ? secPolicyRes.policy.decoyMode
              : "off"
          );
          setDecoyAlertDraft(secPolicyRes.policy.decoyAlertEnabled !== false);
        }
      }
    } catch (err: any) {
      showToast(err.message || "Ma'lumotlarni yuklab bo'lmadi");
    } finally {
      setLoading(false);
    }
  };

  const refreshMonitoring = async (
    nextPeriod = monitoringPeriod,
    nextStatus = monitoringStatusMode,
    nextFrom = monitoringFrom,
    nextTo = monitoringTo
  ) => {
    setMonitoringLoading(true);
    try {
      const params = new URLSearchParams({
        period: nextPeriod,
        statusMode: nextStatus,
      });
      if (nextPeriod === "custom") {
        if (nextFrom) params.set("from", nextFrom);
        if (nextTo) params.set("to", nextTo);
      }
      const mData = await apiFetch(`/api/admin/monitoring?${params.toString()}`);
      setMonitoringData(mData);
    } catch (err: any) {
      showToast(err.message || "Monitoringni yangilab bo'lmadi");
    } finally {
      setMonitoringLoading(false);
    }
  };

  const handleDownloadAdminReceipt = async (orderId: number) => {
    setDownloadingReceiptId(orderId);
    try {
      const res = await apiFetch(`/api/admin/orders/${orderId}/receipt`);
      if (res.receipt) {
        await downloadOfficialReceiptPdf(res.receipt);
        showToast("Rasmiy QR-kodli PDF chek yuklab olindi!");
      }
    } catch (err: any) {
      showToast(err.message || "PDF chekni yuklab bo'lmadi");
    } finally {
      setDownloadingReceiptId(null);
    }
  };

  const openChatThread = async (thread: any, silent = false) => {
    setSelectedChatThread(thread);
    if (!silent) setLoadingChatMessages(true);
    try {
      const data = await apiFetch(`/api/admin/chats/${thread.id}`);
      setSelectedChatThread(data.thread || thread);
      setChatMessages(data.messages || []);
      setChatThreads((prev) =>
        prev.map((t) => (t.id === thread.id ? { ...t, unreadAdminCount: 0 } : t))
      );
    } catch (err: any) {
      if (!silent) showToast(err.message || "Suhbatni yuklab bo'lmadi");
    } finally {
      if (!silent) setLoadingChatMessages(false);
    }
  };

  useEffect(() => {
    if (isAuthenticated) {
      loadAllAdminData(section);
    }
  }, [isAuthenticated, section]);

  // Background poll for incoming Security Patents / Intrusion alerts across all Admin tabs
  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;

    const fetchAlerts = async () => {
      try {
        const data = await apiFetch("/api/admin/security-alerts");
        if (cancelled) return;
        const nextUnread = Number(data.unreadCount || 0);
        if (nextUnread > prevUnreadSecurityRef.current && prevUnreadSecurityRef.current >= 0) {
          const newest = (data.incidents || []).find((i: SecurityIncidentClientPayload) => !i.isReadByAdmin);
          if (newest) {
            showToast(
              `🚨 Yangi Xavfsizlik Patenti (${newest.incidentCode}): ${newest.ipAddress} (${newest.city}) bloklandi!`
            );
          }
        }
        prevUnreadSecurityRef.current = nextUnread;
        setSecurityIncidentsList(data.incidents || []);
        setSecurityStats({
          unreadCount: nextUnread,
          activeBlockedCount: Number(data.activeBlockedCount || 0),
          total24hCount: Number(data.total24hCount || 0),
        });
      } catch {
        // Silent background poll ignore
      }
    };

    const startDelay = setTimeout(() => {
      if (!cancelled) void fetchAlerts();
    }, 800);
    const timer = setInterval(fetchAlerts, 10000);
    return () => {
      cancelled = true;
      clearTimeout(startDelay);
      clearInterval(timer);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (!isAuthenticated || section !== "chats") return;
    const timer = setInterval(async () => {
      try {
        const data = await apiFetch("/api/admin/chats");
        setChatThreads(data.threads || []);
        setChatUnreadTotal(Number(data.totalUnread || 0));
        if (selectedChatThread?.id) {
          const detail = await apiFetch(`/api/admin/chats/${selectedChatThread.id}`);
          setSelectedChatThread(detail.thread || selectedChatThread);
          setChatMessages(detail.messages || []);
        }
      } catch {
        // Silent poll ignore
      }
    }, 6000);
    return () => clearInterval(timer);
  }, [isAuthenticated, section, selectedChatThread?.id]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (authStatus.needsSetup) {
      if (passwordInput.length < 8 || !/[A-Za-z]/.test(passwordInput) || !/\d/.test(passwordInput)) {
        setAuthError("Parol kamida 8 ta belgidan iborat bo'lishi hamda harf va raqam qatnashishi shart.");
        return;
      }
      if (passwordInput !== confirmPasswordInput) {
        setAuthError("Parollar mos kelmadi.");
        return;
      }
    }
    setIsAuthenticating(true);
    try {
      const endpoint = authStatus.needsSetup ? "/api/admin/auth/setup" : "/api/admin/auth/login";
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (initialStorefrontToken) {
        headers.Authorization = `Bearer ${initialStorefrontToken}`;
      }
      const res = await fetch(endpoint, {
        method: "POST",
        headers,
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({
          password: passwordInput,
          passcode: passwordInput,
          adminTelegramId: adminIdInput.trim() || undefined,
          totpCode: totpCodeInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        if (data.totpRequired) {
          setTotpChallengeRequired(true);
        }
        if (data.needsAdminId) {
          setAuthStatus((prev) => ({ ...prev, callerVerifiedAsAdmin: false }));
        }
        setAuthError(data.error || "Kirish rad etildi.");
        return;
      }
      if (data.decoyMode) {
        setAuthStatus((prev) => ({
          ...prev,
          decoyActive: true,
        }));
        setPasswordInput("");
        setConfirmPasswordInput("");
        setTotpCodeInput("");
        setAuthError(null);
        return;
      }
      if (data.requiresOtp && data.challengeToken) {
        setAdminOtpChallenge({
          challengeToken: data.challengeToken,
          otpMethod:
            data.otpMethod === "telegram" || data.otpMethod === "both" ? data.otpMethod : "totp",
          totpAvailable: Boolean(data.totpAvailable),
          telegramSent: Boolean(data.telegramSent),
          maskedRecipient: data.maskedRecipient || null,
        });
        setOtpChallengeCode("");
        setAuthError(null);
        return;
      }
      authEpochRef.current += 1;
      adminTokenRef.current = data.token || null;
      setAdminToken(data.token);
      setCookieAuthenticated(true);
      setAdminRole(data.role || "admin");
      setIsMasterAdmin(Boolean(data.isMasterAdmin));
      setPasswordInput("");
      setConfirmPasswordInput("");
      setTotpCodeInput("");
      setAdminOtpChallenge(null);
      setOtpConnectPromptDismissed(false);
      showToast("Admin CRM tizimiga muvaffaqiyatli kirdingiz!");
    } catch {
      setAuthError("Server bilan aloqa o'rnatib bo'lmadi.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleAdminVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminOtpChallenge) return;
    const cleanCode = otpChallengeCode.replace(/\D/g, "").slice(0, 6);
    if (cleanCode.length !== 6) {
      setAuthError("6 xonali tasdiqlash kodini kiriting.");
      return;
    }
    setAuthError(null);
    setIsAuthenticating(true);
    try {
      const res = await fetch("/api/admin/auth/login/verify-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({
          challengeToken: adminOtpChallenge.challengeToken,
          code: cleanCode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setAuthError(data.error || "OTP kodi tasdiqlanmadi.");
        return;
      }
      authEpochRef.current += 1;
      adminTokenRef.current = data.token || null;
      setAdminToken(data.token);
      setCookieAuthenticated(true);
      setAdminRole(data.role || "admin");
      setIsMasterAdmin(Boolean(data.isMasterAdmin));
      setPasswordInput("");
      setTotpCodeInput("");
      setOtpChallengeCode("");
      setAdminOtpChallenge(null);
      setOtpConnectPromptDismissed(false);
      showToast("2FA OTP tasdiqlandi, xush kelibsiz!");
    } catch {
      setAuthError("Server bilan aloqa o'rnatib bo'lmadi.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleAdminResendOtp = async () => {
    if (!adminOtpChallenge) return;
    setIsResendingAdminOtp(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/auth/login/resend-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({ challengeToken: adminOtpChallenge.challengeToken }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setAuthError(data.error || "OTP qayta yuborib bo'lmadi.");
        return;
      }
      setAdminOtpChallenge((prev) =>
        prev
          ? {
              ...prev,
              telegramSent: true,
              maskedRecipient: data.maskedRecipient || prev.maskedRecipient,
            }
          : prev
      );
      showToast(`Yangi OTP kod Telegramga (${data.maskedRecipient || "Admin"}) yuborildi!`);
    } catch {
      setAuthError("Telegram OTP qayta yuborishda xatolik.");
    } finally {
      setIsResendingAdminOtp(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setAuthError(null);
    setIsPasskeyLoggingIn(true);
    try {
      const optRes = await fetch("/api/admin/auth/passkey/login/options", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        cache: "no-store",
      });
      const optData = await optRes.json().catch(() => ({}));
      if (!optRes.ok) {
        if (optData.securityLockdown && optData.incident) {
          triggerSecurityLockdown(optData.incident);
          return;
        }
        setAuthError(optData.error || "Passkey login so'rovini boshlab bo'lmadi.");
        return;
      }

      let assertion: any;
      try {
        assertion = await startAuthentication({ optionsJSON: optData.options });
      } catch (err: any) {
        const msg = String(err?.name || err?.message || "");
        if (msg.includes("NotAllowedError")) {
          setAuthError("Passkey tasdiqlash bekor qilindi yoki brauzer ichki oynasida bloklandi. Panelni alohida Chrome/Safari oynasida ochib urining.");
        } else {
          setAuthError(err?.message || "Biometrik Passkey tekshiruvi amalga oshmadi.");
        }
        return;
      }

      const verifyRes = await fetch("/api/admin/auth/passkey/login/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify({ response: assertion }),
      });
      const data = await verifyRes.json().catch(() => ({}));
      if (!verifyRes.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setAuthError(data.error || "Passkey tasdiqlanmadi.");
        return;
      }

      authEpochRef.current += 1;
      adminTokenRef.current = data.token || null;
      setAdminToken(data.token);
      setCookieAuthenticated(true);
      setAdminRole(data.role || "admin");
      setIsMasterAdmin(Boolean(data.isMasterAdmin));
      setPasswordInput("");
      setConfirmPasswordInput("");
      setTotpCodeInput("");
      setAdminOtpChallenge(null);
      showToast(`Passkey (${data.passkeyLabel || "Biometriya"}) bilan kirdingiz!`);
    } catch {
      setAuthError("Passkey orqali kirishda tarmoq xatoligi yuz berdi.");
    } finally {
      setIsPasskeyLoggingIn(false);
    }
  };

  const handleStepUpVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stepUpRequest) return;
    const cleanCode = stepUpOtpCode.replace(/\D/g, "").slice(0, 6);
    if (cleanCode.length !== 6) {
      setStepUpError("6 xonali tasdiqlash kodini kiriting.");
      return;
    }
    setStepUpBusy(true);
    setStepUpError(null);
    try {
      const data = await apiFetch("/api/admin/auth/step-up/verify", {
        method: "POST",
        body: JSON.stringify({ otpCode: cleanCode }),
      });
      const resolver = stepUpRequest.resolve;
      setStepUpRequest(null);
      setStepUpOtpCode("");
      resolver(data.stepUpToken);
    } catch (err: any) {
      setStepUpError(err?.message || "Step-Up kodi noto'g'ri.");
    } finally {
      setStepUpBusy(false);
    }
  };

  const handleStepUpSendTelegramOtp = async () => {
    setStepUpSendingTg(true);
    setStepUpError(null);
    setStepUpInfo(null);
    try {
      const data = await apiFetch("/api/admin/auth/action-otp/send", {
        method: "POST",
        body: JSON.stringify({ purpose: "step_up" }),
      });
      setStepUpInfo(
        `6 xonali Step-Up kod Telegramga (${data.maskedRecipient || "Master Admin"}) yuborildi.`
      );
    } catch (err: any) {
      setStepUpError(err?.message || "Telegramga Step-Up kod yuborib bo'lmadi.");
    } finally {
      setStepUpSendingTg(false);
    }
  };

  const handleStepUpPasskey = async () => {
    if (!stepUpRequest) return;
    setStepUpBusy(true);
    setStepUpError(null);
    try {
      const optData = await apiFetch("/api/admin/auth/passkey/step-up/options", {
        method: "POST",
      });
      const assertion = await startAuthentication({ optionsJSON: optData.options });
      const verifyData = await apiFetch("/api/admin/auth/passkey/step-up/verify", {
        method: "POST",
        body: JSON.stringify({ response: assertion }),
      });
      const resolver = stepUpRequest.resolve;
      setStepUpRequest(null);
      resolver(verifyData.stepUpToken);
    } catch (err: any) {
      const msg = String(err?.name || err?.message || "");
      if (msg.includes("NotAllowedError")) {
        setStepUpError("Passkey tasdiqlash bekor qilindi yoki brauzer ichki oynasida bloklandi.");
      } else {
        setStepUpError(err?.message || "Passkey Step-Up tasdiqlanmadi.");
      }
    } finally {
      setStepUpBusy(false);
    }
  };

  const refreshSecurityPolicy = async () => {
    try {
      const secPolicyRes = await apiFetch("/api/admin/security-policy");
      if (secPolicyRes?.policy) {
        setSecurityPolicyData(secPolicyRes.policy);
        setCurrentClientInfo(secPolicyRes.currentClient || null);
        setPolicyDraft({
          loginAlertEnabled: secPolicyRes.policy.loginAlertEnabled !== false,
          stepUpRequired: secPolicyRes.policy.stepUpRequired !== false,
          bindSessionToDevice: secPolicyRes.policy.bindSessionToDevice !== false,
          bindSessionToIp:
            secPolicyRes.policy.bindSessionToIp === "off" ||
            secPolicyRes.policy.bindSessionToIp === "strict"
              ? secPolicyRes.policy.bindSessionToIp
              : "subnet",
          allowedAdminIps: secPolicyRes.policy.allowedAdminIps || "",
          immutableAuditChatId: secPolicyRes.policy.immutableAuditChatId || "",
        });
        setDecoyDraftMode(
          secPolicyRes.policy.decoyMode === "duress_only" ||
            secPolicyRes.policy.decoyMode === "always_decoy"
            ? secPolicyRes.policy.decoyMode
            : "off"
        );
        setDecoyAlertDraft(secPolicyRes.policy.decoyAlertEnabled !== false);
      }
    } catch {
      // ignore silent refresh errors
    }
  };

  const handleRegisterPasskey = async () => {
    setIsRegisteringPasskey(true);
    try {
      const optData = await apiFetch("/api/admin/auth/passkey/register/options", {
        method: "POST",
      });
      let attestation: any;
      try {
        attestation = await startRegistration({ optionsJSON: optData.options });
      } catch (err: any) {
        const msg = String(err?.name || err?.message || "");
        if (msg.includes("NotAllowedError") || msg.includes("SecurityError")) {
          showToast(
            "Passkey oynasi bekor qilindi yoki iframe ichida cheklangan — to'g'ridan-to'g'ri saytda ochib urining."
          );
        } else {
          showToast(err?.message || "Qurilma Passkey yaratib bermadi.");
        }
        return;
      }
      const saveData = await apiFetch("/api/admin/auth/passkey/register/verify", {
        method: "POST",
        body: JSON.stringify({
          label: passkeyLabelInput.trim() || "Master Admin Passkey",
          response: attestation,
        }),
      });
      setPasskeyLabelInput("");
      setSecurityPolicyData((prev: any) =>
        prev
          ? {
              ...prev,
              passkeys: saveData.passkeys || [],
              passkeyCount: (saveData.passkeys || []).length,
            }
          : prev
      );
      void refreshAuthStatus({ skipSessionCheck: true });
      showToast("Yangi biometrik Passkey muvaffaqiyatli ulandi!");
    } catch (err: any) {
      showToast(err?.message || "Passkey qo'shib bo'lmadi.");
    } finally {
      setIsRegisteringPasskey(false);
    }
  };

  const handleAdminRecoveryStart = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setRecoveryMessage(null);
    setIsAuthenticating(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (initialStorefrontToken) {
        headers.Authorization = `Bearer ${initialStorefrontToken}`;
      }
      const res = await fetch("/api/admin/auth/recovery/start", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          adminTelegramId: adminIdInput.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        if (data.needsAdminId) {
          setAuthStatus((prev) => ({ ...prev, callerVerifiedAsAdmin: false }));
        }
        setAuthError(data.error || "Tiklash so'rovi amalga oshmadi.");
        return;
      }
      setRecoveryToken(data.recoveryToken);
      setRecoveryMeta({
        telegramSent: Boolean(data.telegramSent),
        maskedRecipient: data.maskedRecipient || null,
        hasTotp: Boolean(data.hasTotp),
      });
      setRecoveryStep("reset");
      setRecoveryCode("");
      setRecoveryNewPassword("");
      setRecoveryConfirmPassword("");
      setRecoveryMessage(
        data.telegramSent
          ? `6 xonali tiklash kodi Telegramingizga (${data.maskedRecipient || "Admin"}) yuborildi.`
          : "Google Authenticator ilovangizdagi 6 xonali kodni kiriting."
      );
    } catch {
      setAuthError("Server bilan aloqa o'rnatib bo'lmadi.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleAdminRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    const cleanCode = recoveryCode.replace(/\D/g, "").slice(0, 6);
    if (cleanCode.length !== 6) {
      setAuthError("6 xonali tasdiqlash kodini kiriting.");
      return;
    }
    if (
      recoveryNewPassword.length < 8 ||
      !/[A-Za-z]/.test(recoveryNewPassword) ||
      !/\d/.test(recoveryNewPassword)
    ) {
      setAuthError("Yangi parol kamida 8 ta belgidan iborat bo'lishi hamda harf va raqam qatnashishi shart.");
      return;
    }
    if (recoveryNewPassword !== recoveryConfirmPassword) {
      setAuthError("Yangi parollar mos kelmadi.");
      return;
    }
    setIsAuthenticating(true);
    try {
      const res = await fetch("/api/admin/auth/recovery/reset", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({
          recoveryToken,
          code: cleanCode,
          newPassword: recoveryNewPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setAuthError(data.error || "Parolni yangilab bo'lmadi.");
        return;
      }
      setAdminAuthMode("login");
      setRecoveryStep("start");
      setRecoveryToken("");
      setRecoveryCode("");
      setRecoveryNewPassword("");
      setRecoveryConfirmPassword("");
      setRecoveryMessage(data.message || "Admin paroli muvaffaqiyatli yangilandi!");
      setPasswordInput("");
      showToast("Admin paroli yangilandi! Endi kiring.");
    } catch {
      setAuthError("Server bilan aloqa o'rnatib bo'lmadi.");
    } finally {
      setIsAuthenticating(false);
    }
  };

  const handleToggleAdminLoginOtp = async (method: "telegram" | "totp" | "both") => {
    setIsTogglingLoginOtp(true);
    setTotpFeedback(null);
    try {
      const res = await apiFetch("/api/admin/auth/login-otp/config", {
        method: "POST",
        body: JSON.stringify({ enabled: true, method }),
      });
      setDashboard((prev: any) =>
        prev
          ? {
              ...prev,
              security: {
                ...prev.security,
                loginOtpEnabled: Boolean(res.loginOtpEnabled),
                loginOtpMethod: res.loginOtpMethod || method,
                totpEnabled: Boolean(res.totpEnabled ?? prev.security?.totpEnabled),
              },
            }
          : prev
      );
      setOtpConnectPromptDismissed(true);
      const label =
        method === "both"
          ? "Telegram Bot OTP + Google Authenticator"
          : method === "telegram"
          ? "Telegram Bot Login OTP"
          : "Google Authenticator 2FA";
      const msg = `${label} muvaffaqiyatli faollashtirildi!`;
      setTotpFeedback({ type: "success", text: msg });
      showToast(msg);
      loadAllAdminData(section);
    } catch (err: any) {
      const msg = err?.message || "OTP himoyasini yoqib bo'lmadi.";
      setTotpFeedback({ type: "error", text: msg });
      showToast(msg);
    } finally {
      setIsTogglingLoginOtp(false);
    }
  };

  const handleAdminLogout = async () => {
    authEpochRef.current += 1;
    adminTokenRef.current = null;
    setAuthStatus((prev) => ({ ...prev, loading: true, decoyActive: false }));
    await fetch("/api/admin/auth/logout", {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      credentials: "include",
      cache: "no-store",
    }).catch(() => {});
    setAdminToken(null);
    setCookieAuthenticated(false);
    setIsMasterAdmin(false);
    setAdminOtpChallenge(null);
    setOtpConnectPromptDismissed(false);
    await refreshAuthStatus({ skipSessionCheck: true });
  };

  const uploadBlobFile = async (
    file: File,
    purpose: "product" | "banner" | "chat" | "general"
  ): Promise<string | null> => {
    if (!file.type.startsWith("image/")) {
      showToast("Faqat rasm fayli tanlang");
      return null;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast("Rasm hajmi 5 MB dan oshmasligi kerak");
      return null;
    }
    setIsUploadingBlob(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
        reader.readAsDataURL(file);
      });

      const data = await apiFetch("/api/blob/upload", {
        method: "POST",
        body: JSON.stringify({
          dataBase64,
          contentType: file.type,
          originalName: file.name,
          purpose,
        }),
      });
      showToast("Rasm Vercel Blob bazasiga yuklandi!");
      if (section === "media") loadAllAdminData("media");
      return data.url;
    } catch (err: any) {
      showToast(err.message || "Blob yuklashda xatolik");
      return null;
    } finally {
      setIsUploadingBlob(false);
    }
  };

  const ensureRestaurantsLoaded = async (): Promise<any[]> => {
    if (restaurants.length > 0) return restaurants;
    try {
      const rData = await apiFetch("/api/admin/restaurants");
      const list = Array.isArray(rData?.restaurants) ? rData.restaurants : [];
      if (list.length > 0) setRestaurants(list);
      return list;
    } catch {
      return restaurants;
    }
  };

  const openNewProductForm = async () => {
    const restList = await ensureRestaurantsLoaded();
    const defaultRest = restList.find((r) => r.isActive) || restList[0] || null;
    setEditingProduct(null);
    setProdForm({
      name: "",
      category: categories[0]?.name || "Tortlar",
      restaurantId: defaultRest ? String(defaultRest.id) : "",
      partnerPrice: "185000",
      markupType: "none",
      markupValue: "0",
      pricingStatus: "approved",
      weight: "1.5 kg",
      prepTime: "45 daqiqa",
      seller: defaultRest?.name || "",
      stock: "20",
      rating: "4.9",
      imageUrl: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      galleryImages: [],
      galleryUrlInput: "",
      description: "",
      tagsText: "Halol, Yangi pishirilgan",
      targetGender: "unisex",
      targetRecipients: ["all"],
      isSpecialOffer: false,
      isDraft: false,
      isActive: true,
    });
    setShowInlineProductEditor(true);
    window.setTimeout(() => {
      productEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const openEditProductForm = async (prod: any) => {
    const restList = await ensureRestaurantsLoaded();
    setEditingProduct(prod);
    const matchedRest =
      restList.find((r) => r.id === prod.restaurantId) ||
      restList.find((r) => String(r.name || "").toLowerCase() === String(prod.seller || "").toLowerCase()) ||
      null;
    const basePartnerPrice = Number(prod.partnerPrice ?? prod.price ?? 150000);
    setProdForm({
      name: prod.name || "",
      category: prod.category || "Tortlar",
      restaurantId: prod.restaurantId ? String(prod.restaurantId) : matchedRest ? String(matchedRest.id) : "",
      partnerPrice: String(basePartnerPrice),
      markupType: normalizeMarkupType(prod.markupType),
      markupValue: String(prod.markupValue ?? 0),
      pricingStatus: prod.pricingStatus === "pending_review" ? "pending_review" : "approved",
      weight: prod.weight || "1.0 kg",
      prepTime: prod.prepTime || "40 daqiqa",
      seller: matchedRest?.name || prod.seller || "",
      stock: String(prod.stock ?? 20),
      rating: String(prod.rating || "4.9"),
      imageUrl: prod.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
      galleryUrlInput: "",
      description: prod.description || "",
      tagsText: Array.isArray(prod.tags) ? prod.tags.join(", ") : "",
      targetGender: prod.targetGender || "unisex",
      targetRecipients:
        Array.isArray(prod.targetRecipients) && prod.targetRecipients.length > 0
          ? prod.targetRecipients
          : ["all"],
      isSpecialOffer: Boolean(prod.isSpecialOffer),
      isDraft: Boolean(prod.isDraft),
      isActive: prod.isActive !== false,
    });
    setShowInlineProductEditor(true);
    window.setTimeout(() => {
      productEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const duplicateProduct = async (prod: any) => {
    const restList = await ensureRestaurantsLoaded();
    setEditingProduct(null);
    const matchedRest =
      restList.find((r) => r.id === prod.restaurantId) ||
      restList.find((r) => String(r.name || "").toLowerCase() === String(prod.seller || "").toLowerCase()) ||
      null;
    const basePartnerPrice = Number(prod.partnerPrice ?? prod.price ?? 150000);
    setProdForm({
      name: `${prod.name || "Mahsulot"} (nusxa)`,
      category: prod.category || "Tortlar",
      restaurantId: prod.restaurantId ? String(prod.restaurantId) : matchedRest ? String(matchedRest.id) : "",
      partnerPrice: String(basePartnerPrice),
      markupType: normalizeMarkupType(prod.markupType),
      markupValue: String(prod.markupValue ?? 0),
      pricingStatus: "approved",
      weight: prod.weight || "1.0 kg",
      prepTime: prod.prepTime || "45 daqiqa",
      seller: matchedRest?.name || prod.seller || "",
      stock: String(prod.stock ?? 20),
      rating: String(prod.rating || "4.9"),
      imageUrl: prod.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      galleryImages: Array.isArray(prod.galleryImages) ? prod.galleryImages : [],
      galleryUrlInput: "",
      description: prod.description || "",
      tagsText: Array.isArray(prod.tags) ? prod.tags.join(", ") : "",
      targetGender: prod.targetGender || "unisex",
      targetRecipients:
        Array.isArray(prod.targetRecipients) && prod.targetRecipients.length > 0
          ? prod.targetRecipients
          : ["all"],
      isSpecialOffer: Boolean(prod.isSpecialOffer),
      isDraft: false,
      isActive: true,
    });
    setShowInlineProductEditor(true);
    showToast("Mahsulot nusxalandi — kerakli maydonlarni o'zgartirib saqlang!");
    window.setTimeout(() => {
      productEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const handleAiFillEditorFromPhoto = async () => {
    setIsAiProductBusy(true);
    try {
      const res = await apiFetch("/api/admin/products/ai-analyze", {
        method: "POST",
        body: JSON.stringify({
          imageUrl: prodForm.imageUrl,
          caption: [prodForm.name, prodForm.weight, prodForm.description].filter(Boolean).join(" "),
        }),
      });
      const a = res?.analysis;
      if (a) {
        setProdForm((p) => ({
          ...p,
          name: a.name || p.name,
          category: a.category || p.category,
          weight: a.weight || p.weight,
          prepTime: a.prepTime || p.prepTime,
          description: a.description || p.description,
          tagsText: Array.isArray(a.tags) && a.tags.length > 0 ? a.tags.join(", ") : p.tagsText,
          targetGender: a.targetGender || p.targetGender,
          targetRecipients:
            Array.isArray(a.targetRecipients) && a.targetRecipients.length > 0
              ? a.targetRecipients
              : p.targetRecipients,
          partnerPrice: a.partnerPrice ? String(a.partnerPrice) : p.partnerPrice,
        }));
        showToast("AI mahsulot kartochkasini to'ldirdi!");
      }
    } catch (err: any) {
      showToast(err?.message || "AI tahlilida xato");
    } finally {
      setIsAiProductBusy(false);
    }
  };

  const handleAiPolishEditorPhoto = async () => {
    if (!prodForm.imageUrl) {
      showToast("Avval asosiy rasmni yuklang");
      return;
    }
    setIsAiProductBusy(true);
    try {
      const res = await apiFetch("/api/admin/products/ai-polish-photo", {
        method: "POST",
        body: JSON.stringify({
          imageUrl: prodForm.imageUrl,
          productNameHint: prodForm.name,
        }),
      });
      if (res?.imageUrl) {
        setProdForm((p) => ({ ...p, imageUrl: res.imageUrl }));
        showToast(`AI Studio fon yaratildi (${res.providerUsed})!`);
      }
    } catch (err: any) {
      showToast(err?.message || "AI fonni yaxshilab bo'lmadi");
    } finally {
      setIsAiProductBusy(false);
    }
  };

  const saveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prodForm.restaurantId) {
      showToast("Iltimos, mahsulotni biror restoran, pishiriqchi yoki sexga bog'lang!");
      return;
    }
    try {
      const priced = computeCustomerPrice({
        partnerPrice: Number(prodForm.partnerPrice || 0),
        markupType: prodForm.markupType,
        markupValue: Number(prodForm.markupValue || 0),
      });
      const payload = {
        name: prodForm.name,
        category: prodForm.category,
        restaurantId: Number(prodForm.restaurantId),
        partnerPrice: priced.partnerPrice,
        markupType: priced.markupType,
        markupValue: priced.markupValue,
        pricingStatus: "approved",
        price: priced.finalPrice,
        weight: prodForm.weight,
        prepTime: prodForm.prepTime,
        seller: prodForm.seller,
        stock: Number(prodForm.stock),
        rating: prodForm.rating,
        imageUrl: prodForm.imageUrl,
        galleryImages: prodForm.galleryImages,
        description: prodForm.description,
        tags: prodForm.tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        targetGender: prodForm.targetGender,
        targetRecipients: prodForm.targetRecipients,
        isSpecialOffer: prodForm.isSpecialOffer,
        isDraft: prodForm.isDraft,
        isActive: prodForm.isDraft ? false : prodForm.isActive,
      };
      if (editingProduct) {
        await apiFetch(`/api/admin/products/${editingProduct.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });
        showToast(prodForm.isDraft ? "Mahsulot qoralama sifatida saqlandi!" : "Mahsulot yangilandi!");
      } else {
        await apiFetch("/api/admin/products", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        showToast(prodForm.isDraft ? "Mahsulot qoralamaga saqlandi!" : "Yangi mahsulot qo'shildi!");
      }
      setShowInlineProductEditor(false);
      setEditingProduct(null);
      loadAllAdminData("products");
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const deleteProduct = async (id: number) => {
    try {
      await apiFetch(`/api/admin/products/${id}`, { method: "DELETE" });
      setConfirmDeleteProductId(null);
      setShowInlineProductEditor(false);
      setEditingProduct(null);
      showToast("Mahsulot butunlay o'chirildi");
      loadAllAdminData("products");
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const filteredOrders = useMemo(() => {
    return orders.filter((o) => {
      const matchesStatus = orderStatusFilter === "all" || o.status === orderStatusFilter;
      const q = orderSearch.toLowerCase().trim();
      const matchesQuery =
        !q ||
        String(o.orderNumber || "").toLowerCase().includes(q) ||
        String(o.customerName || "").toLowerCase().includes(q) ||
        String(o.phone || "").toLowerCase().includes(q) ||
        String(o.deliveryAddress || "").toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [orders, orderStatusFilter, orderSearch]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCat =
        productCategoryFilter === "Barchasi" || p.category === productCategoryFilter;
      const matchesStatus =
        productStatusFilter === "all"
          ? true
          : productStatusFilter === "draft"
          ? Boolean(p.isDraft)
          : productStatusFilter === "pending_review"
          ? p.pricingStatus === "pending_review"
          : Boolean(p.isActive) && !p.isDraft;
      const q = productSearch.toLowerCase().trim();
      const matchesQuery =
        !q ||
        String(p.name || "").toLowerCase().includes(q) ||
        String(p.seller || "").toLowerCase().includes(q);
      return matchesCat && matchesStatus && matchesQuery;
    });
  }, [products, productCategoryFilter, productStatusFilter, productSearch]);

  const getCustomerAuthType = (
    c: any
  ): "both" | "wentric" | "telegram" | "staff" | "guest" => {
    if (
      c?.authType === "both" ||
      c?.authType === "wentric" ||
      c?.authType === "telegram" ||
      c?.authType === "staff" ||
      c?.authType === "guest"
    ) {
      return c.authType;
    }
    const hasWentric = Boolean(c?.wentricId);
    const hasTelegram = Boolean(c?.telegramId);
    const hasStaff = Boolean(c?.staffUsername);
    if (hasWentric && hasTelegram) return "both";
    if (hasWentric) return "wentric";
    if (hasTelegram) return "telegram";
    if (hasStaff) return "staff";
    return "guest";
  };

  const formatCustomerAuthLabel = (authType: string) => {
    if (authType === "both") return "Wentric + Telegram";
    if (authType === "wentric") return "Wentric ID";
    if (authType === "telegram") return "Telegram";
    if (authType === "staff") return "Xodim (Login/Parol)";
    return "Mehmon / Veb";
  };

  const formatWentricCodeCompact = (raw?: string | null) => {
    const digits = String(raw || "").replace(/\D/g, "");
    if (digits.length === 9) {
      return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`;
    }
    return digits || null;
  };

  const customerAuthSummary = useMemo(() => {
    const counts = { total: customers.length, both: 0, wentric: 0, telegram: 0, staff: 0, guest: 0 };
    for (const c of customers) {
      counts[getCustomerAuthType(c)] += 1;
    }
    return counts;
  }, [customers]);

  const filteredCustomers = useMemo(() => {
    const q = customerSearch.toLowerCase().trim();
    return customers.filter((c) => {
      const authType = getCustomerAuthType(c);
      if (customerAuthFilter !== "all" && authType !== customerAuthFilter) return false;
      if (!q) return true;
      return (
        String(c.firstName || "").toLowerCase().includes(q) ||
        String(c.lastName || "").toLowerCase().includes(q) ||
        String(c.email || "").toLowerCase().includes(q) ||
        String(c.wentricCode || "").toLowerCase().includes(q) ||
        String(c.wentricId || "").toLowerCase().includes(q) ||
        String(c.telegramUsername || "").toLowerCase().includes(q) ||
        String(c.telegramId || "").toLowerCase().includes(q) ||
        String(c.phone || "").toLowerCase().includes(q) ||
        String(c.address || "").toLowerCase().includes(q)
      );
    });
  }, [customers, customerSearch, customerAuthFilter]);

  if (previewDecoyMode || (!isAuthenticated && authStatus.decoyActive)) {
    return (
      <AdminDecoyWorkspace
        isPreview={previewDecoyMode}
        onUnlockedRealGate={async () => {
          if (previewDecoyMode) {
            setPreviewDecoyMode(false);
            showToast("Jumboq muvaffaqiyatli tasdiqlandi! Haqiqiy panelga qaytdingiz.");
            return;
          }
          await refreshAuthStatus({ skipSessionCheck: true });
        }}
        onExitDecoy={async () => {
          if (previewDecoyMode) {
            setPreviewDecoyMode(false);
            return;
          }
          await fetch("/api/admin/decoy/exit", {
            method: "POST",
            credentials: "include",
            keepalive: true,
            headers: { "X-Requested-With": "XMLHttpRequest" },
          }).catch(() => {});
          onExitAdmin();
        }}
      />
    );
  }

  if (!isAuthenticated && authStatus.loading) {
    return (
      <div className="min-h-screen w-full bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <Loader2 className="w-6 h-6 animate-spin text-[#5B2E10]" />
          <span className="text-xs font-semibold">SweetMarket CRM yuklanmoqda...</span>
        </div>
      </div>
    );
  }

  // Auth Gate Screen (Admin Telegram ID + Env Passcode / Password + optional TOTP 2FA)
  if (!isAuthenticated) {
    return (
      <div className="min-h-screen w-full bg-[#F8FAFC] text-slate-900 flex flex-col justify-between p-6">
        <div className="max-w-7xl w-full mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/sweetmarket_logo_trimmed.png"
              alt="SweetMarket"
              referrerPolicy="no-referrer"
              className="h-9 w-auto object-contain"
            />
            <span className="text-sm font-semibold text-slate-500 border-l border-slate-200 pl-3">
              Web Brauzer CRM Konsoli
            </span>
          </div>
          <button
            type="button"
            onClick={async () => {
              if (authStatus.decoyMode === "always_decoy") {
                await fetch("/api/admin/decoy/exit", {
                  method: "POST",
                  credentials: "include",
                  keepalive: true,
                  headers: { "X-Requested-With": "XMLHttpRequest" },
                }).catch(() => {});
              }
              onExitAdmin();
            }}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition cursor-pointer inline-flex items-center gap-2 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Do'konga qaytish</span>
          </button>
        </div>

        <div className="max-w-md w-full mx-auto bg-white border border-slate-200 rounded-2xl p-8 shadow-sm my-auto space-y-5">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#5B2E10] text-amber-200 flex items-center justify-center shrink-0">
              {adminOtpChallenge ? (
                <KeyRound className="w-5 h-5" />
              ) : adminAuthMode === "recovery" ? (
                <Unlock className="w-5 h-5" />
              ) : (
                <Shield className="w-5 h-5" />
              )}
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900">
                {adminOtpChallenge
                  ? "2-Bosqichli OTP Tasdiqlash"
                  : adminAuthMode === "recovery"
                  ? "Admin Parolini Tiklash"
                  : authStatus.needsSetup
                  ? "Master Admin Parolini O'rnatish"
                  : "Admin Panel CRM ga Kirish"}
              </h1>
              <p className="text-xs text-slate-500">
                {adminOtpChallenge
                  ? "Kirishni yakunlash uchun bir martalik 6 xonali OTP kodini kiriting."
                  : adminAuthMode === "recovery"
                  ? "Master Admin Telegram boti yoki 2FA Authenticator orqali parolni yangilang."
                  : authStatus.needsSetup
                  ? "Birinchi ishga tushirish: xavfsiz administrator parolini yarating."
                  : "Passcode va tasdiqlangan Admin ID orqali CRM tizimini oching."}
              </p>
            </div>
          </div>

          {safeOAuthReturnUrl && (
            <div className="px-3.5 py-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
              <strong>SweetMail OAuth ulanishi:</strong> ChatGPT yoki tashqi ilovaga pochta ruxsatini tasdiqlash uchun avval Admin CRM hisobingizga kiring.
            </div>
          )}

          {authStatus.panicLocked && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 space-y-1">
              <div className="font-bold flex items-center gap-1.5 text-rose-800">
                <ShieldBan className="w-4 h-4 shrink-0" />
                <span>FAVQULODDA PANIC BLOKLASH FAOL!</span>
              </div>
              <p className="text-[11px] leading-relaxed">
                Admin panelga kirish va AI integratsiya tokenlari favqulodda to&apos;xtatilgan. Tiklash
                uchun Master Admin Telegram botingizga <code>/unpanic</code> buyrug&apos;ini yuboring.
              </p>
            </div>
          )}

          {!authStatus.loading && (
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {authStatus.envAdminIdConfigured && (
                <span
                  className={`px-2.5 py-1 rounded-md font-semibold border ${
                    authStatus.callerVerifiedAsAdmin
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : "bg-amber-50 text-amber-800 border-amber-200"
                  }`}
                >
                  {authStatus.callerVerifiedAsAdmin
                    ? "Telegram Admin ID Tasdiqlandi"
                    : "Admin ID Himoyasi Faol"}
                </span>
              )}
              {authStatus.envPasscodeActive && (
                <span className="px-2.5 py-1 rounded-md font-semibold bg-slate-100 text-slate-700 border border-slate-200">
                  Server Maxfiy Kodi Faol
                </span>
              )}
              {(authStatus.loginOtpEnabled || authStatus.totpEnabled || totpChallengeRequired) && (
                <span className="px-2.5 py-1 rounded-md font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200">
                  {authStatus.loginOtpMethod === "telegram"
                    ? "Telegram Login OTP Faol"
                    : authStatus.loginOtpMethod === "both"
                    ? "Telegram + 2FA OTP Faol"
                    : "2FA OTP Yoqilgan"}
                </span>
              )}
              {authStatus.passkeyCount > 0 && (
                <span className="px-2.5 py-1 rounded-md font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Passkey Kalit ({authStatus.passkeyCount} ta)
                </span>
              )}
            </div>
          )}

          {authStatus.loading ? (
            <div className="py-8 text-center text-xs text-slate-500">Tekshirilmoqda...</div>
          ) : adminOtpChallenge ? (
            <form onSubmit={handleAdminVerifyOtp} className="space-y-4">
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-xl text-xs text-indigo-950 space-y-1">
                <p className="font-bold">
                  {adminOtpChallenge.telegramSent
                    ? `Telegram botga (${adminOtpChallenge.maskedRecipient || "Admin"}) 6 xonali kod yuborildi`
                    : "Google Authenticator ilovangizdagi 6 xonali kodni kiriting"}
                </p>
                {adminOtpChallenge.otpMethod === "both" && adminOtpChallenge.totpAvailable && (
                  <p className="text-[11px] text-indigo-700">
                    Telegram kodi yoki Authenticator ilovasidagi joriy kod ikkalasi ham qabul qilinadi.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  6 xonali Tasdiqlash Kodi (OTP)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  required
                  value={otpChallengeCode}
                  onChange={(e) => setOtpChallengeCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-3 py-2.5 text-base text-center bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17] focus:bg-white font-mono tracking-[0.35em]"
                />
              </div>

              {authError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-700">
                  {authError}
                </div>
              )}

              <div className="flex flex-col gap-2">
                <button
                  type="submit"
                  disabled={isAuthenticating || otpChallengeCode.length !== 6}
                  className="w-full py-2.5 px-4 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-sm font-semibold rounded-lg transition cursor-pointer disabled:opacity-60"
                >
                  {isAuthenticating ? "Tekshirilmoqda..." : "Tasdiqlash va Kirish"}
                </button>
                <div className="flex items-center justify-between gap-2">
                  {(adminOtpChallenge.otpMethod === "telegram" || adminOtpChallenge.otpMethod === "both") && (
                    <button
                      type="button"
                      disabled={isResendingAdminOtp}
                      onClick={handleAdminResendOtp}
                      className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer disabled:opacity-60"
                    >
                      {isResendingAdminOtp ? "Yuborilmoqda..." : "Kodni Telegramga qayta yuborish"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setAdminOtpChallenge(null);
                      setOtpChallengeCode("");
                      setAuthError(null);
                    }}
                    className="text-xs font-semibold text-slate-500 hover:text-slate-800 ml-auto cursor-pointer"
                  >
                    Orqaga
                  </button>
                </div>
              </div>
            </form>
          ) : adminAuthMode === "recovery" && !authStatus.needsSetup && !authStatus.envPasscodeActive ? (
            recoveryStep === "start" ? (
              <form onSubmit={handleAdminRecoveryStart} className="space-y-4">
                {authStatus.envAdminIdConfigured && !authStatus.callerVerifiedAsAdmin && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Master Admin Telegram ID
                    </label>
                    <div className="relative">
                      <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        required
                        value={adminIdInput}
                        onChange={(e) => setAdminIdInput(e.target.value)}
                        placeholder="Masalan: 123456789"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17] focus:bg-white font-mono"
                      />
                    </div>
                  </div>
                )}

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                  Parolni tiklash uchun tasdiqlash kodi Master Admin Telegram botingizga yuboriladi (yoki
                  ulangani bo&apos;lsa Authenticator 2FA kodi orqali tasdiqlanadi).
                </div>

                {authError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-700">
                    {authError}
                  </div>
                )}

                <div className="space-y-2">
                  <button
                    type="submit"
                    disabled={isAuthenticating}
                    className="w-full py-2.5 px-4 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-sm font-semibold rounded-lg transition cursor-pointer disabled:opacity-60"
                  >
                    {isAuthenticating ? "Yuborilmoqda..." : "Tiklash Kodini Yuborish"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminAuthMode("login");
                      setAuthError(null);
                      setRecoveryMessage(null);
                    }}
                    className="w-full py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    Kirish oynasiga qaytish
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleAdminRecoveryReset} className="space-y-3.5">
                {recoveryMessage && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800">
                    {recoveryMessage}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    {recoveryMeta?.telegramSent
                      ? `Telegram OTP kodi (${recoveryMeta.maskedRecipient || "Admin"})`
                      : "Google Authenticator 2FA kodi"}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={recoveryCode}
                    onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-3 py-2 text-sm text-center bg-slate-50 border border-slate-200 rounded-lg font-mono tracking-widest"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Yangi Admin Paroli (kamida 8 belgi, harf + raqam)
                  </label>
                  <input
                    type="password"
                    required
                    value={recoveryNewPassword}
                    onChange={(e) => setRecoveryNewPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Yangi Parolni Tasdiqlang
                  </label>
                  <input
                    type="password"
                    required
                    value={recoveryConfirmPassword}
                    onChange={(e) => setRecoveryConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                {authError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-700">
                    {authError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={isAuthenticating}
                  className="w-full py-2.5 px-4 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-sm font-semibold rounded-lg transition cursor-pointer disabled:opacity-60"
                >
                  {isAuthenticating ? "Saqlanmoqda..." : "Parolni Yangilash"}
                </button>
                <div className="flex items-center justify-between text-xs pt-1">
                  <button
                    type="button"
                    onClick={() => setRecoveryStep("start")}
                    className="text-sky-700 font-semibold hover:underline cursor-pointer"
                  >
                    Qayta kod olish
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAdminAuthMode("login");
                      setRecoveryStep("start");
                      setAuthError(null);
                    }}
                    className="text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                </div>
              </form>
            )
          ) : (
            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {recoveryMessage && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800">
                  {recoveryMessage}
                </div>
              )}
              {authStatus.envAdminIdConfigured && !authStatus.callerVerifiedAsAdmin && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Admin Telegram ID
                  </label>
                  <div className="relative">
                    <UserCheck className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={adminIdInput}
                      onChange={(e) => setAdminIdInput(e.target.value)}
                      placeholder="Masalan: 123456789"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17] focus:bg-white font-mono"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {authStatus.needsSetup
                    ? "Yangi Admin Paroli (kamida 8 belgi, harf + raqam)"
                    : authStatus.envPasscodeActive
                    ? "Admin Maxfiy Kodi (Passcode)"
                    : "Admin Paroli"}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17] focus:bg-white"
                  />
                </div>
              </div>

              {authStatus.needsSetup && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Parolni Tasdiqlang
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="password"
                      required
                      value={confirmPasswordInput}
                      onChange={(e) => setConfirmPasswordInput(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17] focus:bg-white"
                    />
                  </div>
                </div>
              )}

              {!authStatus.needsSetup &&
                (totpChallengeRequired ||
                  (authStatus.totpEnabled && authStatus.loginOtpMethod === "totp")) && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Authenticator 2FA Kodi (6 xonali OTP)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        required
                        value={totpCodeInput}
                        onChange={(e) => setTotpCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                        placeholder="123456"
                        className="w-full pl-9 pr-3 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17] focus:bg-white font-mono tracking-widest"
                      />
                    </div>
                  </div>
                )}

              {authError && (
                <div className="p-3 bg-rose-50 border border-rose-200 rounded-lg text-xs font-medium text-rose-700">
                  {authError}
                </div>
              )}

              <button
                type="submit"
                disabled={isAuthenticating || isPasskeyLoggingIn || authStatus.panicLocked}
                className="w-full py-2.5 px-4 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-sm font-semibold rounded-lg transition cursor-pointer disabled:opacity-60"
              >
                {isAuthenticating
                  ? "Tekshirilmoqda..."
                  : authStatus.needsSetup
                  ? "Parolni Saqlash va Kirish"
                  : authStatus.loginOtpEnabled
                  ? "Davom etish (OTP tasdiqlash)"
                  : "CRM Panelni Ochish"}
              </button>

              {!authStatus.needsSetup && authStatus.passkeyCount > 0 && (
                <button
                  type="button"
                  disabled={isPasskeyLoggingIn || isAuthenticating || authStatus.panicLocked}
                  onClick={handlePasskeyLogin}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-lg transition cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {isPasskeyLoggingIn ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Fingerprint className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>
                    {isPasskeyLoggingIn
                      ? "Biometriya tekshirilmoqda..."
                      : "Passkey / FaceID / Barmoq izi bilan kirish"}
                  </span>
                </button>
              )}

              {!authStatus.needsSetup && !authStatus.envPasscodeActive && (
                <div className="text-center pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAdminAuthMode("recovery");
                      setRecoveryStep("start");
                      setAuthError(null);
                      setRecoveryMessage(null);
                    }}
                    className="text-xs font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                  >
                    Parolni unutdingizmi? Tiklash (OTP)
                  </button>
                </div>
              )}
            </form>
          )}
        </div>

        <div className="text-center text-xs text-slate-400">
          SweetMarket Gigant CRM Tizimi · Neon PostgreSQL, HttpOnly Cookie & 2FA OTP
        </div>
      </div>
    );
  }

  // Chart calculations for Overview
  const series = dashboard?.revenueSeries || [];
  const maxRevenue = Math.max(1, ...series.map((d: any) => Number(d.revenue || 0)));

  if (section === "mail" && mailFullscreen) {
    return (
      <div className="min-h-screen w-full bg-[#F1F5F9] text-slate-900 p-3 sm:p-5">
        {toast && (
          <div className="fixed top-5 right-5 z-50 bg-slate-900 border border-slate-700 text-white px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{toast}</span>
          </div>
        )}
        <AdminMailWorkspace
          apiFetch={apiFetch}
          onUnreadCountChange={setMailUnreadCount}
          isFullscreen={true}
          onToggleFullscreen={() => toggleMailFullscreen(false)}
        />
      </div>
    );
  }

  return (
    <div className="h-screen w-full overflow-hidden bg-[#F8FAFC] text-slate-900 flex">
      {/* Toast Notification */}
      {toast && (() => {
        const isErrorToast =
          /bo'lmadi|xato|noto'g'ri|topilmadi|ulanmagan|tugagan|blok|ruxsat|mumkin emas|failed|error/i.test(
            toast
          );
        return (
          <div
            className={`fixed top-5 right-5 z-50 text-white px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2 border ${
              isErrorToast
                ? "bg-rose-700 border-rose-500"
                : "bg-slate-900 border-slate-700"
            }`}
          >
            {isErrorToast ? (
              <AlertTriangle className="w-4 h-4 text-rose-200 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            )}
            <span>{toast}</span>
          </div>
        );
      })()}

      {/* Hidden File Inputs for Blob Upload */}
      <input
        ref={productFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadBlobFile(f, "product");
            if (url) setProdForm((p) => ({ ...p, imageUrl: url }));
          }
          e.target.value = "";
        }}
      />
      <input
        ref={productGalleryFileRef}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={async (e) => {
          const files = Array.from(e.target.files || []).slice(0, 8);
          for (const f of files) {
            const url = await uploadBlobFile(f, "product");
            if (url) {
              setProdForm((p) => ({
                ...p,
                galleryImages: p.galleryImages.includes(url) || p.galleryImages.length >= 8
                  ? p.galleryImages
                  : [...p.galleryImages, url],
              }));
            }
          }
          e.target.value = "";
        }}
      />
      <input
        ref={bannerFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadBlobFile(f, "banner");
            if (url) setBannerForm((b) => ({ ...b, imageUrl: url }));
          }
          e.target.value = "";
        }}
      />
      <input
        ref={mediaFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            await uploadBlobFile(f, "general");
          }
          e.target.value = "";
        }}
      />
      <input
        ref={chatFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadBlobFile(f, "chat");
            if (url) setChatReplyPhotoUrl(url);
          }
          e.target.value = "";
        }}
      />

      {/* Mobile Sidebar Backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Workspace Sidebar (260px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-white border-r border-slate-200 flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="h-16 px-5 border-b border-slate-200 flex items-center justify-between">
            <img
              src="/assets/aistudio/sweetmarket_logo_trimmed.png"
              alt="SweetMarket"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain"
            />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label="Yopish"
              className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {[
              { id: "overview", label: "Boshqaruv Markazi", icon: LayoutDashboard, badge: 0 },
              { id: "orders", label: "Buyurtmalar", icon: ShoppingBag, badge: 0 },
              { id: "products", label: "Mahsulotlar", icon: Package, badge: 0 },
              { id: "customers", label: "Mijozlar CRM", icon: Users, badge: 0 },
              {
                id: "restaurants",
                label: "Hamkor Restoranlar",
                icon: Store,
                badge:
                  (restaurants.filter((r) => r.brandStatus === "pending").length +
                    partnerApplications.filter((a) => a.status === "pending").length) ||
                  Number(dashboard?.kpis?.pendingBrandCount || 0) +
                    Number(dashboard?.kpis?.pendingApplicationsCount || 0),
              },
              { id: "payouts", label: "Hisob-kitoblar", icon: Banknote, badge: 0 },
              { id: "monitoring", label: "Monitoring & Foyda", icon: BarChart3, badge: 0 },
              { id: "presentation", label: "Loyiha Taqdimoti", icon: Presentation, badge: 0 },
              { id: "ai_cakes", label: "AI Tort Arizalari", icon: Sparkles, badge: 0 },
              {
                id: "chats",
                label: "Mijozlar Chati",
                icon: MessageSquare,
                badge: chatUnreadTotal || Number(dashboard?.kpis?.unreadChatCount || 0),
              },
              {
                id: "mail",
                label: "Mail Workspace",
                icon: Mail,
                badge: mailUnreadCount,
              },
              { id: "marketing", label: "Marketing & Promolar", icon: Tag, badge: 0 },
              { id: "media", label: "Blob Media Kutubxona", icon: FolderOpen, badge: 0 },
              { id: "api_system", label: "Android & API Tizimi", icon: Smartphone, badge: 0 },
              { id: "connected_apps", label: "Ulangan Ilovalar", icon: Bot, badge: 0 },
              {
                id: "security_alerts",
                label: "Xavfsizlik & Patentlar",
                icon: ShieldAlert,
                badge:
                  securityStats.unreadCount ||
                  Number(dashboard?.kpis?.unreadSecurityAlertsCount || 0),
              },
              { id: "settings", label: "Tariflar va Sozlamalar", icon: Settings, badge: 0 },
            ].map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    if (item.id !== "mail" && mailFullscreen) {
                      toggleMailFullscreen(false);
                    }
                    setSection(item.id as AdminSection);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[#5B2E10] text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                        active ? "bg-amber-300 text-[#5B2E10]" : "bg-rose-600 text-white"
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-slate-200 space-y-2">
          <div className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-700 flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-600" />
              <span>{isMasterAdmin ? "Master Admin" : adminRole === "manager" ? "Menejer" : "Admin"}</span>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 font-bold text-[10px]">
              Faol
            </span>
          </div>
          {onOpenMarketing && (
            <button
              type="button"
              onClick={onOpenMarketing}
              className="w-full px-3 py-2 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-[#5B2E10] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>Marketing Hub (/marketing)</span>
            </button>
          )}
          {onOpenTeam && (
            <button
              type="button"
              onClick={onOpenTeam}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <img
                src="/assets/wentric-logo.jpg"
                alt="Wentric"
                className="w-4 h-4 rounded-sm bg-white object-contain p-[1px]"
              />
              <span>Wentric Group HQ (/team)</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExitAdmin}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>
              {(securityPolicyData?.decoyMode || authStatus.decoyMode) === "always_decoy"
                ? "Do'konga O'tish (Sessiya Saqlanadi)"
                : "Mijozlar Do'koniga O'tish"}
            </span>
          </button>
          <button
            type="button"
            onClick={handleAdminLogout}
            className="w-full px-3 py-2 rounded-lg text-rose-600 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>
              {(securityPolicyData?.decoyMode || authStatus.decoyMode) === "always_decoy"
                ? "Qulflash va Chiqish"
                : "Admin Chiqish"}
            </span>
          </button>
        </div>
      </aside>

      {/* Main Workspace Area */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Top Bar Contract: Breadcrumb — Primary Actions */}
        <header className="h-16 shrink-0 bg-white border-b border-slate-200 px-5 sm:px-8 flex items-center justify-between gap-6">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menyu"
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 font-medium hidden sm:inline">SweetMarket CRM</span>
              <span className="text-slate-300 hidden sm:inline">/</span>
              <h1 className="font-bold text-slate-900 truncate">{SECTION_TITLES[section]}</h1>
              {isMasterAdmin && (
                <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-[#5B2E10] text-[10px] font-bold">
                  <Crown className="w-3 h-3" /> Master
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => loadAllAdminData(section)}
              className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Yangilash</span>
            </button>
            {section === "products" && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await ensureRestaurantsLoaded();
                    setShowBatchImporterPanel((v) => !v);
                  }}
                  className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap border ${
                    showBatchImporterPanel
                      ? "bg-amber-100 text-[#5B2E10] border-amber-300"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#5B2E10]" />
                  <span>Ommaviy Import</span>
                </button>
                <button
                  type="button"
                  onClick={openNewProductForm}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yangi Mahsulot</span>
                </button>
              </div>
            )}
            {section === "api_system" && (
              <button
                type="button"
                onClick={() => {
                  setEditingApiKey(null);
                  setApiKeyForm({
                    name: "",
                    bundleId: "uz.sweetmarket.app",
                    sha256Cert: "",
                    rateLimitPerMinute: "180",
                    minAppVersionCode: "1",
                    allowedIps: "",
                    enforceBundleId: false,
                    requireSignature: false,
                    allowedScopes: ["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"],
                  });
                  setShowApiKeyModal(true);
                }}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yangi API Kalit</span>
              </button>
            )}
          </div>
        </header>

        {/* Scrollable Viewport */}
        <main className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-6">
          {/* Live Security Patent Notification Banner whenever unread alerts exist */}
          {securityStats.unreadCount > 0 && section !== "security_alerts" && (
            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-rose-950">
                    Yangi Xavfsizlik Patenti: {securityStats.unreadCount} ta ruxsatsiz kirish urinishi bloklandi!
                  </div>
                  {(() => {
                    const latest = securityIncidentsList.find((i) => !i.isReadByAdmin);
                    if (!latest) return null;
                    return (
                      <p className="text-rose-800">
                        <span className="font-mono font-semibold">{latest.incidentCode}</span> · IP:{" "}
                        <span className="font-mono font-semibold">{latest.ipAddress}</span> ·{" "}
                        {latest.country}, {latest.city} · {latest.targetEndpoint}
                      </p>
                    );
                  })()}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSection("security_alerts")}
                  className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Patentni ko&apos;rish
                </button>
              </div>
            </div>
          )}

          {/* Active Platform Paused Alert Banner */}
          {Boolean(settings?.platformPaused ?? dashboard?.settings?.platformPaused) && (
            <div className="mb-4 bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-amber-600 text-white flex items-center justify-center shrink-0">
                  <Power className="w-5 h-5" />
                </div>
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-amber-950">
                    Platforma faoliyati vaqtincha TO&apos;XTATILGAN
                  </div>
                  <p className="text-amber-900">
                    {settings?.platformPauseMessage ||
                      dashboard?.settings?.platformPauseMessage ||
                      DEFAULT_PAUSE_MSG}
                  </p>
                  {settings?.tolovgoEnabled === false && (
                    <p className="text-[11px] font-semibold text-amber-800">
                      TolovGo onlayn to&apos;lovlari ham o&apos;chirilgan.
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPlatformTargetPaused(false);
                  setPlatformPauseDraftMessage(
                    settings?.platformPauseMessage ||
                      dashboard?.settings?.platformPauseMessage ||
                      DEFAULT_PAUSE_MSG
                  );
                  setPlatformOtpCode("");
                  setPlatformOtpError(null);
                  setPlatformOtpInfo(null);
                  setPlatformModalOpen(true);
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                Qayta yoqish (OTP)
              </button>
            </div>
          )}

          {/* Persistent OTP Connection Reminder Banner when neither Login OTP nor TOTP is enabled */}
          {dashboard?.security &&
            !dashboard.security.loginOtpEnabled &&
            !dashboard.security.totpEnabled &&
            isMasterAdmin && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="text-xs space-y-0.5">
                    <div className="font-bold text-indigo-950">
                      Kirish OTP Himoyasi Ulanmagan — Hisobingizni 2FA bilan himoyalang!
                    </div>
                    <p className="text-indigo-800">
                      Har safar Admin CRM ga kirishda Telegram Bot OTP yoki Google Authenticator (QR) kodini
                      so&apos;rash tavsiya etiladi.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {dashboard.security.telegramOtpAvailable && (
                    <button
                      type="button"
                      disabled={isTogglingLoginOtp}
                      onClick={() => handleToggleAdminLoginOtp("telegram")}
                      className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Telegram OTP Yoqish</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSection("settings")}
                    className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <QrCode className="w-3.5 h-3.5" />
                    <span>Authenticator Ulash</span>
                  </button>
                </div>
              </div>
            )}

          {/* 1. OVERVIEW SECTION */}
          {section === "overview" && (
            <>
              {/* Top KPI Grid (6 CRM Metrics) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
                {[
                  {
                    label: "Jami Daromad",
                    val: `${Number(dashboard?.kpis?.totalRevenue || 0).toLocaleString()} so'm`,
                    sub: `${dashboard?.kpis?.completedOrdersCount || 0} ta yetkazilgan`,
                  },
                  {
                    label: "Jami Buyurtmalar",
                    val: String(dashboard?.kpis?.totalOrdersCount || 0),
                    sub: `${dashboard?.kpis?.activeOrdersCount || 0} ta faol jarayonda`,
                  },
                  {
                    label: "O'rtacha Chek",
                    val: `${Number(dashboard?.kpis?.avgOrderValue || 0).toLocaleString()} so'm`,
                    sub: "Serverda tasdiqlangan",
                  },
                  {
                    label: "Mijozlar Bazasi",
                    val: String(dashboard?.kpis?.totalCustomers || 0),
                    sub: `${dashboard?.kpis?.telegramCustomers || 0} ta Telegram ulangan`,
                  },
                  {
                    label: "Promo & Bonus",
                    val: `${Number((dashboard?.kpis?.totalPromoDiscount || 0) + (dashboard?.kpis?.totalBonusUsed || 0)).toLocaleString()} so'm`,
                    sub: `${dashboard?.kpis?.activePromosCount || 0} ta faol kod · ${dashboard?.kpis?.promoRedemptionsCount || 0} ishlatish`,
                  },
                  {
                    label: "AI Tortlar & Media",
                    val: `${dashboard?.kpis?.aiCakesCount || 0} / ${dashboard?.kpis?.mediaCount || 0}`,
                    sub: `${Math.round((dashboard?.kpis?.totalMediaBytes || 0) / 1024)} KB Blob`,
                  },
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="bg-white border border-slate-200 rounded-xl p-4"
                  >
                    <p className="text-xs font-medium text-slate-500">{kpi.label}</p>
                    <p className="text-lg font-bold text-slate-900 mt-1.5 tabular-nums truncate">
                      {kpi.val}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums truncate">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              {/* Security & Quick Actions Strip */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-800 inline-flex items-center gap-1.5 mr-1">
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                    <span>Himoya Holati:</span>
                  </span>
                  <span className={`px-2 py-0.5 rounded border font-semibold ${dashboard?.security?.envAdminIdConfigured ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-50 text-slate-600 border-slate-200"}`}>
                    Admin ID: {dashboard?.security?.envAdminIdConfigured ? "Serverda Faol" : "Belgilanmagan"}
                  </span>
                  <span className={`px-2 py-0.5 rounded border font-semibold ${dashboard?.security?.envPasscodeActive ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-50 text-slate-600 border-slate-200"}`}>
                    Passcode: {dashboard?.security?.envPasscodeActive ? "Server Kodi" : "DB Parol"}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border font-semibold ${
                      dashboard?.security?.loginOtpEnabled || dashboard?.security?.totpEnabled
                        ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                        : "bg-amber-50 text-amber-700 border-amber-200"
                    }`}
                  >
                    Kirish OTP:{" "}
                    {dashboard?.security?.loginOtpEnabled || dashboard?.security?.totpEnabled
                      ? dashboard?.security?.loginOtpMethod === "both"
                        ? "Telegram + Authenticator"
                        : dashboard?.security?.loginOtpMethod === "telegram"
                        ? "Telegram OTP Faol"
                        : "Authenticator 2FA"
                      : "O'chiq (Ulash tavsiya etiladi)"}
                  </span>
                  <span className="px-2 py-0.5 rounded border font-semibold bg-emerald-50 text-emerald-700 border-emerald-200">
                    Server Narx & Promo Nazorati
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSection("orders")}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                  >
                    Buyurtmalar
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection("marketing")}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                  >
                    Promokodlar
                  </button>
                  <button
                    type="button"
                    onClick={() => setSection("settings")}
                    className="px-3 py-1.5 rounded-lg bg-[#5B2E10] text-white font-semibold cursor-pointer"
                  >
                    2FA & Xavfsizlik
                  </button>
                </div>
              </div>

              {/* Revenue Trend & Status Pipeline */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900">
                        So'nggi 14 Kunlik Savdo Dinamikasi
                      </h2>
                      <p className="text-xs text-slate-500">
                        Neon PostgreSQL buyurtmalari bo'yicha real daromad grafigi
                      </p>
                    </div>
                    <BarChart3 className="w-4 h-4 text-slate-400" />
                  </div>

                  <div className="h-52 flex items-end gap-2 pt-4 border-t border-slate-100">
                    {series.length === 0 ? (
                      <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                        Ma'lumotlar yuklanmoqda...
                      </div>
                    ) : (
                      series.map((pt: any) => {
                        const pct = Math.max(4, Math.round((pt.revenue / maxRevenue) * 100));
                        return (
                          <div
                            key={pt.date}
                            className="flex-1 h-full flex flex-col items-center justify-end gap-1.5 group"
                            title={`${pt.label}: ${Number(pt.revenue).toLocaleString()} so'm (${pt.orders} ta)`}
                          >
                            <span className="text-[10px] font-mono text-slate-500 opacity-0 group-hover:opacity-100 transition tabular-nums">
                              {pt.orders}
                            </span>
                            <div
                              style={{ height: `${pct}%` }}
                              className="w-full max-w-[32px] bg-[#6F3A17] hover:bg-[#5B2E10] rounded-t-md transition-all"
                            />
                            <span className="text-[10px] text-slate-400 truncate max-w-full tabular-nums">
                              {pt.label.split(" ")[0]}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Order Status Pipeline */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <h2 className="text-sm font-bold text-slate-900">Buyurtma Holatlari</h2>
                  <div className="space-y-3">
                    {Object.entries(ORDER_STATUS_META).map(([key, meta]) => {
                      const count = Number(dashboard?.statusCounts?.[key] || 0);
                      const total = Math.max(1, Number(dashboard?.kpis?.totalOrdersCount || 1));
                      const pct = Math.round((count / total) * 100);
                      return (
                        <div key={key} className="space-y-1">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium text-slate-700">{meta.label}</span>
                            <span className="font-mono text-slate-600 tabular-nums">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                            <div
                              style={{ width: `${pct}%` }}
                              className="h-full bg-[#6F3A17] rounded-full"
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Recent Orders & Audit Trail */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
                <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">So'nggi Buyurtmalar</h2>
                    <button
                      type="button"
                      onClick={() => setSection("orders")}
                      className="text-xs font-semibold text-[#6F3A17] hover:underline cursor-pointer"
                    >
                      Barchasini ko'rish
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                        <tr>
                          <th className="px-4 py-2.5">Raqam</th>
                          <th className="px-4 py-2.5">Manzil</th>
                          <th className="px-4 py-2.5">Holat</th>
                          <th className="px-4 py-2.5 text-right">Summa</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {(dashboard?.recentOrders || []).length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                              Hozircha buyurtmalar yo'q
                            </td>
                          </tr>
                        ) : (
                          (dashboard?.recentOrders || []).map((ord: any) => {
                            const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                            return (
                              <tr
                                key={ord.id}
                                onClick={() => {
                                  setSection("orders");
                                }}
                                className="hover:bg-slate-50 cursor-pointer"
                              >
                                <td className="px-4 py-2.5 font-mono font-semibold text-slate-900 tabular-nums">
                                  {ord.orderNumber}
                                </td>
                                <td className="px-4 py-2.5 text-slate-600 max-w-[240px] truncate">
                                  {ord.deliveryAddress}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${st.colorClass}`}>
                                    {st.label}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums">
                                  {Number(ord.totalAmount).toLocaleString()} so'm
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Real Audit Log */}
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-sm font-bold text-slate-900">Tizim Harakatlari Jurnali</h2>
                    <button
                      type="button"
                      onClick={() => {
                        const logs = dashboard?.auditLogs || [];
                        downloadProfessionalCsv({
                          filename: `sweetmarket-audit-jurnali-${new Date().toISOString().slice(0, 10)}.csv`,
                          title: "SWEETMARKET — TIZIM HARAKATLARI VA XAVFSIZLIK JURNALI",
                          organization: "SweetMarket Admin CRM",
                          filterSummary: "Oxirgi tizim hodisalari",
                          columns: [
                            { header: "Sana va vaqt", type: "date", value: (l: any) => l.createdAt },
                            { header: "Ijrochi", type: "text", value: (l: any) => l.actor || "Tizim" },
                            { header: "Harakat (Action)", type: "code", value: (l: any) => l.action },
                            { header: "Bo'lim", type: "text", value: (l: any) => l.entityType || "-" },
                            { header: "Ob'ekt ID", type: "code", value: (l: any) => l.entityId || "-" },
                            { header: "Tafsilotlar", type: "text", value: (l: any) => l.details || "-" },
                          ],
                          rows: logs,
                        });
                        showToast("Tizim jurnali CSV fayliga eksport qilindi");
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>CSV</span>
                    </button>
                  </div>
                  <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                    {(dashboard?.auditLogs || []).length === 0 ? (
                      <p className="text-xs text-slate-400 py-4 text-center">Yozuvlar yo'q</p>
                    ) : (
                      (dashboard?.auditLogs || []).map((log: any) => (
                        <div
                          key={log.id}
                          className="pb-2.5 border-b border-slate-100 last:border-b-0 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-800">{log.action}</span>
                            <span className="text-[11px] text-slate-400 tabular-nums">
                              {new Date(log.createdAt).toLocaleTimeString("uz-UZ", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                          <p className="text-slate-500 mt-0.5 truncate">
                            {log.actor} · {log.details || log.entityType}
                          </p>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 2. ORDERS CRM SECTION */}
          {section === "orders" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => setOrderSearch(e.target.value)}
                    placeholder="Buyurtma raqami, mijoz, telefon..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                    {[
                      { id: "all", label: "Barchasi" },
                      { id: "pending", label: "Kutilmoqda" },
                      { id: "preparing", label: "Tayyorlanmoqda" },
                      { id: "delivering", label: "Yetkazilmoqda" },
                      { id: "completed", label: "Yetkazildi" },
                      { id: "cancelled", label: "Bekor qilingan" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setOrderStatusFilter(tab.id)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap cursor-pointer ${
                          orderStatusFilter === tab.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const restMap = new Map(restaurants.map((r) => [r.id, r.name]));
                      const statusLabels: Record<string, string> = {
                        all: "Barchasi",
                        pending: "Kutilmoqda",
                        preparing: "Tayyorlanmoqda",
                        delivering: "Yetkazilmoqda",
                        completed: "Yetkazildi",
                        cancelled: "Bekor qilingan",
                      };
                      downloadProfessionalCsv({
                        filename: `sweetmarket-buyurtmalar-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: "SWEETMARKET — BUYURTMALAR REESTRI (CRM)",
                        organization: "SweetMarket Admin CRM",
                        filterSummary: `Holat: ${statusLabels[orderStatusFilter] || orderStatusFilter}${
                          orderSearch.trim() ? ` | Qidiruv: "${orderSearch.trim()}"` : ""
                        }`,
                        columns: [
                          { header: "Buyurtma №", type: "code", value: (o) => o.orderNumber },
                          { header: "Sana va vaqt", type: "date", value: (o) => o.createdAt },
                          { header: "Mijoz", type: "text", value: (o) => o.customerName },
                          { header: "Telefon", type: "phone", value: (o) => o.phone },
                          {
                            header: "Telegram",
                            type: "text",
                            value: (o) => (o.customerTelegram ? `@${o.customerTelegram}` : "-"),
                          },
                          {
                            header: "Hamkor do'kon",
                            type: "text",
                            value: (o) => (o.restaurantId ? restMap.get(o.restaurantId) || `#${o.restaurantId}` : "-"),
                          },
                          {
                            header: "Tarkibi",
                            type: "text",
                            value: (o) =>
                              Array.isArray(o.itemsJson)
                                ? o.itemsJson.map((i: any) => `${i.name} ×${i.quantity}`).join("; ")
                                : "-",
                          },
                          {
                            header: "Yetkazish usuli",
                            type: "text",
                            value: (o) => formatDeliverySpeedUz(o.deliverySpeed),
                          },
                          {
                            header: "Belgilangan vaqt",
                            type: "text",
                            value: (o) => o.scheduledDeliveryAt || "-",
                          },
                          { header: "Yetkazish manzili", type: "text", value: (o) => o.deliveryAddress },
                          { header: "Kuryer", type: "text", value: (o) => o.courierName || "-" },
                          {
                            header: "Mahsulot summasi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.subtotalAmount || 0),
                          },
                          {
                            header: "Yetkazish haqi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.deliveryFee || 0),
                          },
                          {
                            header: "Xizmat haqi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.serviceFee || 0),
                          },
                          { header: "Promokod", type: "code", value: (o) => o.promoCode || "-" },
                          {
                            header: "Promokod chegirma (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.promoDiscount || 0),
                          },
                          {
                            header: "Bonus ishlatildi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.bonusUsed || 0),
                          },
                          {
                            header: "Jami to'lov (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.totalAmount || 0),
                          },
                          { header: "To'lov usuli", type: "text", value: (o) => o.paymentMethod },
                          {
                            header: "To'lov holati",
                            type: "text",
                            value: (o) => formatPaymentStatusUz(o.paymentStatus),
                          },
                          {
                            header: "Buyurtma holati",
                            type: "text",
                            value: (o) => formatOrderStatusUz(o.status),
                          },
                        ],
                        rows: filteredOrders,
                      });
                      showToast("Buyurtmalar professional CSV fayliga eksport qilindi");
                    }}
                    className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Eksport</span>
                  </button>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Buyurtma</th>
                        <th className="px-4 py-3">Mijoz</th>
                        <th className="px-4 py-3">Tarkibi</th>
                        <th className="px-4 py-3">To'lov</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Summa</th>
                        <th className="px-4 py-3 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                            Mos buyurtmalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => {
                          const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                          return (
                            <tr key={ord.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3">
                                <div className="font-mono font-bold text-slate-900 tabular-nums">
                                  {ord.orderNumber}
                                </div>
                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  {new Date(ord.createdAt).toLocaleString("uz-UZ")}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-800">{ord.customerName}</div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                  {ord.phone || ord.deliveryAddress}
                                </div>
                              </td>
                              <td className="px-4 py-3 max-w-[240px]">
                                <div className="truncate text-slate-700">
                                  {Array.isArray(ord.itemsJson)
                                    ? ord.itemsJson.map((i: any) => `${i.name} ×${i.quantity}`).join(", ")
                                    : "-"}
                                </div>
                                {ord.deliverySpeed === "pickup" && (
                                  <div className="text-[10.5px] font-semibold text-emerald-700 mt-0.5">
                                    O&apos;zim olib ketaman
                                    {Number(ord.pickupBonusAwarded || 0) > 0
                                      ? ` (+${Number(ord.pickupBonusAwarded).toLocaleString()} sovg'a)`
                                      : ""}
                                  </div>
                                )}
                                {ord.scheduledDeliveryAt && (
                                  <div className="text-[10.5px] font-semibold text-amber-800 mt-0.5 tabular-nums">
                                    Vaqt: {ord.scheduledDeliveryAt}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span className="text-slate-700 font-medium">{ord.paymentMethod}</span>
                                <span className="text-slate-400"> · {ord.paymentStatus}</span>
                              </td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${st.colorClass}`}>
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-slate-900 tabular-nums">
                                {Number(ord.totalAmount).toLocaleString()} so'm
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap space-x-1.5">
                                <button
                                  type="button"
                                  disabled={downloadingReceiptId === ord.id}
                                  onClick={() => handleDownloadAdminReceipt(ord.id)}
                                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                                >
                                  <FileText className="w-3 h-3" />
                                  <span>{downloadingReceiptId === ord.id ? "..." : "Chek"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedOrder(ord);
                                    setOrderEditStatus(ord.status);
                                    setOrderEditPaymentStatus(ord.paymentStatus || "pending");
                                    setOrderEditCourier(ord.courierName || "");
                                    setOrderEditNote(ord.adminNote || "");
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                                >
                                  Boshqarish
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. PRODUCTS & CATEGORIES SECTION */}
          {section === "products" && (
            <div className="space-y-6">
              {/* Categories Inline Manager */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-slate-700 mr-1">Kategoriyalar:</span>
                  {categories.map((cat) => (
                    <div
                      key={cat.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                    >
                      <span>{cat.name}</span>
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/admin/categories/${cat.id}`, { method: "DELETE" });
                          showToast("Kategoriya o'chirildi");
                          loadAllAdminData("products");
                        }}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                        aria-label="O'chirish"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCategoryName.trim()) return;
                    await apiFetch("/api/admin/categories", {
                      method: "POST",
                      body: JSON.stringify({ name: newCategoryName.trim() }),
                    });
                    setNewCategoryName("");
                    showToast("Kategoriya qo'shildi");
                    loadAllAdminData("products");
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Yangi kategoriya..."
                    className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 text-xs font-semibold bg-slate-900 text-white rounded-lg cursor-pointer"
                  >
                    Qo'shish
                  </button>
                </form>
              </div>

              {/* 1-Line Quick Add Bar & Batch Importer */}
              {showBatchImporterPanel && (
                <AdminBatchImporterPanel
                  restaurants={restaurants}
                  categories={categories}
                  apiFetch={apiFetch}
                  uploadBlobFile={uploadBlobFile}
                  onProductsCreated={() => void loadAllAdminData("products")}
                  showToast={showToast}
                  onClose={() => setShowBatchImporterPanel(false)}
                />
              )}

              <AdminQuickAddBar
                restaurants={restaurants}
                categories={categories}
                apiFetch={apiFetch}
                uploadBlobFile={uploadBlobFile}
                onProductsCreated={() => void loadAllAdminData("products")}
                showToast={showToast}
              />

              {/* Inline Product Create/Edit Editor (No Popups) */}
              {showInlineProductEditor && (() => {
                const livePricing = computeCustomerPrice({
                  partnerPrice: Number(prodForm.partnerPrice || 0),
                  markupType: prodForm.markupType,
                  markupValue: Number(prodForm.markupValue || 0),
                });
                return (
                  <form
                    ref={productEditorRef}
                    onSubmit={saveProduct}
                    className="bg-white border-2 border-[#5B2E10]/25 rounded-2xl p-5 sm:p-6 space-y-5 shadow-sm text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {editingProduct ? `Mahsulotni Tahrirlash: ${editingProduct.name}` : "Yangi Mahsulot Qo'shish"}
                        </h3>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Hamkor tanlang, tannarx + ustama rejimini belgilang va asosiy hamda qo&apos;shimcha rasmlarni joylang.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowInlineProductEditor(false);
                          setEditingProduct(null);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Yopish</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">
                          Qaysi Restoran / Pishiriqchi / Sexga tegishli? *
                        </label>
                        <select
                          required
                          value={prodForm.restaurantId}
                          onChange={(e) => {
                            const nextId = e.target.value;
                            const chosenRest = restaurants.find((r) => String(r.id) === nextId);
                            setProdForm((p) => ({
                              ...p,
                              restaurantId: nextId,
                              seller: chosenRest?.name || p.seller,
                            }));
                          }}
                          className="w-full px-3 py-2 bg-amber-50/50 border border-[#5B2E10]/30 rounded-lg font-semibold text-slate-900"
                        >
                          <option value="">
                            {restaurants.length === 0
                              ? "-- Hamkorlar topilmadi (avval Hamkor qo'shing) --"
                              : "-- Hamkorni tanlang --"}
                          </option>
                          {restaurants.map((r) => (
                            <option key={r.id} value={String(r.id)}>
                              {r.name} ({r.partnerCategory || "Restoran"}){r.isActive === false ? " [Nofaol]" : ""}
                            </option>
                          ))}
                        </select>
                        {restaurants.length === 0 && (
                          <button
                            type="button"
                            onClick={() => void ensureRestaurantsLoaded()}
                            className="mt-1 text-[11px] font-semibold text-[#5B2E10] underline cursor-pointer"
                          >
                            Hamkorlar ro&apos;yxatini qayta yuklash
                          </button>
                        )}
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Mahsulot nomi *</label>
                        <input
                          required
                          value={prodForm.name}
                          onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
                          placeholder="Masalan: Asal torti Premium"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Kategoriya</label>
                        <select
                          value={prodForm.category}
                          onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          {(categories.length
                            ? categories.map((c) => c.name)
                            : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"]
                          ).map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* 3-Mode Pricing Panel */}
                    <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-[#5B2E10] text-xs">
                          Narx Siyosati: Hamkor Tannarxi + SweetMarket Ustama
                        </span>
                        <span className="text-[11px] font-semibold text-slate-600">
                          Mijoz narxi: <strong className="text-[#5B2E10] text-sm">{livePricing.finalPrice.toLocaleString()} so&apos;m</strong>
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        {MARKUP_TYPE_OPTIONS.map((opt) => {
                          const active = prodForm.markupType === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setProdForm((p) => ({
                                  ...p,
                                  markupType: opt.id,
                                  markupValue: opt.id === "none" ? "0" : p.markupValue,
                                }))
                              }
                              className={`text-left p-2.5 rounded-xl border transition cursor-pointer ${
                                active
                                  ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                                  : "bg-white text-slate-800 border-slate-200 hover:border-[#5B2E10]/40"
                              }`}
                            >
                              <div className="font-bold text-xs">{opt.shortLabel}</div>
                              <div className={`text-[10.5px] mt-0.5 ${active ? "text-amber-100" : "text-slate-500"}`}>
                                {opt.label}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Hamkor Tannarxi (so&apos;m) *
                          </label>
                          <input
                            required
                            type="number"
                            min={1000}
                            value={prodForm.partnerPrice}
                            onChange={(e) => setProdForm((p) => ({ ...p, partnerPrice: e.target.value }))}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono font-bold tabular-nums"
                          />
                        </div>
                        {prodForm.markupType !== "none" ? (
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              {prodForm.markupType === "percent" ? "SweetMarket ustamasi (%)" : "SweetMarket ustamasi (so'm)"}
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={prodForm.markupType === "percent" ? 500 : 50000000}
                              value={prodForm.markupValue}
                              onChange={(e) => setProdForm((p) => ({ ...p, markupValue: e.target.value }))}
                              className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono font-bold tabular-nums"
                            />
                          </div>
                        ) : (
                          <div className="p-2.5 rounded-lg bg-white border border-amber-200 text-[11px] text-[#5B2E10]">
                            Tannarxda sotish: mahsulot narxiga 0 ustama qo&apos;shiladi (xizmat haqi va yetkazish tariflari alohida saqlanadi).
                          </div>
                        )}
                        <div className="p-2.5 rounded-lg bg-white border border-slate-200 space-y-0.5 text-[11px]">
                          <div className="flex justify-between text-slate-500">
                            <span>Tannarx:</span>
                            <span className="font-mono">{livePricing.partnerPrice.toLocaleString()} so&apos;m</span>
                          </div>
                          <div className="flex justify-between text-emerald-700 font-semibold">
                            <span>SweetMarket ustama:</span>
                            <span className="font-mono">+{livePricing.markupAmount.toLocaleString()} so&apos;m</span>
                          </div>
                          <div className="flex justify-between text-slate-900 font-bold border-t border-slate-100 pt-1">
                            <span>Katalog narxi:</span>
                            <span className="font-mono">{livePricing.finalPrice.toLocaleString()} so&apos;m</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Og&apos;irligi / Hajmi</label>
                        <input
                          value={prodForm.weight}
                          onChange={(e) => setProdForm((p) => ({ ...p, weight: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Tayyorlash vaqti</label>
                        <input
                          value={prodForm.prepTime}
                          onChange={(e) => setProdForm((p) => ({ ...p, prepTime: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Ombor (dona)</label>
                        <input
                          type="number"
                          value={prodForm.stock}
                          onChange={(e) => setProdForm((p) => ({ ...p, stock: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Teglar (vergul bilan)</label>
                        <input
                          value={prodForm.tagsText}
                          onChange={(e) => setProdForm((p) => ({ ...p, tagsText: e.target.value }))}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>

                    {/* Primary Cover Image + Additional Gallery Photos */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 p-4 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="space-y-2">
                        <label className="block font-bold text-slate-800">Asosiy Fon Rasmi (Cover)</label>
                        <div className="flex items-center gap-3">
                          <img
                            src={prodForm.imageUrl}
                            alt="Asosiy rasm"
                            referrerPolicy="no-referrer"
                            className="w-16 h-16 rounded-xl object-cover border border-slate-200 shrink-0 bg-white"
                          />
                          <div className="flex-1 space-y-2">
                            <div className="flex items-center gap-2">
                              <input
                                value={prodForm.imageUrl}
                                onChange={(e) => setProdForm((p) => ({ ...p, imageUrl: e.target.value }))}
                                className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg"
                              />
                              <button
                                type="button"
                                disabled={isUploadingBlob}
                                onClick={() => productFileRef.current?.click()}
                                className="px-3 py-2 bg-[#5B2E10] text-white font-semibold rounded-lg flex items-center gap-1 cursor-pointer shrink-0"
                              >
                                <ImagePlus className="w-3.5 h-3.5" />
                                <span>{isUploadingBlob ? "..." : "Yuklash"}</span>
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={isAiProductBusy}
                                onClick={() => void handleAiFillEditorFromPhoto()}
                                className="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[#5B2E10] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isAiProductBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3.5 h-3.5" />
                                )}
                                <span>AI Rasmdan To&apos;ldirish</span>
                              </button>
                              <button
                                type="button"
                                disabled={isAiProductBusy}
                                onClick={() => void handleAiPolishEditorPhoto()}
                                className="px-2.5 py-1.5 bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              >
                                {isAiProductBusy ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Wand2 className="w-3.5 h-3.5 text-amber-700" />
                                )}
                                <span>AI Studio Fon</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="font-bold text-slate-800">
                            Qo&apos;shimcha Rasmlar Galereyasi ({prodForm.galleryImages.length}/8)
                          </label>
                          <button
                            type="button"
                            disabled={isUploadingBlob || prodForm.galleryImages.length >= 8}
                            onClick={() => productGalleryFileRef.current?.click()}
                            className="px-2.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer"
                          >
                            <ImagePlus className="w-3.5 h-3.5" />
                            <span>+ Fayldan qo&apos;shish</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-2">
                          <input
                            type="url"
                            value={prodForm.galleryUrlInput}
                            onChange={(e) => setProdForm((p) => ({ ...p, galleryUrlInput: e.target.value }))}
                            placeholder="Qo'shimcha rasm https:// URL..."
                            className="flex-1 px-3 py-1.5 bg-white border border-slate-200 rounded-lg"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const u = prodForm.galleryUrlInput.trim();
                              if (!u) return;
                              if (prodForm.galleryImages.length >= 8) {
                                showToast("Maksimal 8 ta qo'shimcha rasm qo'shish mumkin.");
                                return;
                              }
                              setProdForm((p) => ({
                                ...p,
                                galleryImages: p.galleryImages.includes(u) ? p.galleryImages : [...p.galleryImages, u],
                                galleryUrlInput: "",
                              }));
                            }}
                            className="px-3 py-1.5 bg-slate-800 text-white font-semibold rounded-lg cursor-pointer"
                          >
                            Qo&apos;shish
                          </button>
                        </div>

                        {prodForm.galleryImages.length > 0 && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {prodForm.galleryImages.map((img, idx) => (
                              <div key={`${img}-${idx}`} className="relative group">
                                <img
                                  src={img}
                                  alt={`Galereya ${idx + 1}`}
                                  referrerPolicy="no-referrer"
                                  className="w-12 h-12 rounded-lg object-cover border border-slate-200"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    setProdForm((p) => ({
                                      ...p,
                                      galleryImages: p.galleryImages.filter((_, i) => i !== idx),
                                    }))
                                  }
                                  className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow cursor-pointer"
                                  aria-label="Rasmni olib tashlash"
                                >
                                  <X className="w-3 h-3" />
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Tavsif</label>
                      <textarea
                        rows={2}
                        value={prodForm.description}
                        onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Kimlar uchun (Jins)</label>
                        <select
                          value={prodForm.targetGender}
                          onChange={(e) => setProdForm((p) => ({ ...p, targetGender: e.target.value }))}
                          className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg"
                        >
                          {PRODUCT_GENDER_OPTIONS.map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.label}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">Sovg&apos;a oluvchi</label>
                        <div className="flex flex-wrap gap-1.5">
                          {GIFT_RECIPIENT_OPTIONS.map((rec) => {
                            const active = prodForm.targetRecipients.includes(rec.id);
                            return (
                              <button
                                key={rec.id}
                                type="button"
                                onClick={() =>
                                  setProdForm((p) => {
                                    if (rec.id === "all") return { ...p, targetRecipients: ["all"] };
                                    const next = active
                                      ? p.targetRecipients.filter((x) => x !== rec.id)
                                      : [...p.targetRecipients.filter((x) => x !== "all"), rec.id];
                                    return { ...p, targetRecipients: next.length ? next : ["all"] };
                                  })
                                }
                                className={`px-2 py-1 rounded-md text-[11px] font-semibold border cursor-pointer ${
                                  active
                                    ? "bg-slate-900 text-white border-slate-900"
                                    : "bg-white text-slate-700 border-slate-200"
                                }`}
                              >
                                {rec.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-5">
                        <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-amber-800 bg-amber-50 px-3 py-1.5 rounded-lg border border-amber-200">
                          <input
                            type="checkbox"
                            checked={prodForm.isDraft}
                            onChange={(e) =>
                              setProdForm((p) => ({
                                ...p,
                                isDraft: e.target.checked,
                                isActive: e.target.checked ? false : p.isActive,
                              }))
                            }
                          />
                          <span>Qoralama (Draft) sifatida saqlash</span>
                        </label>
                        {!prodForm.isDraft && (
                          <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-emerald-800">
                            <input
                              type="checkbox"
                              checked={prodForm.isActive}
                              onChange={(e) => setProdForm((p) => ({ ...p, isActive: e.target.checked }))}
                            />
                            <span>Katalogda faol (Tasdiqlash)</span>
                          </label>
                        )}
                        <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                          <input
                            type="checkbox"
                            checked={prodForm.isSpecialOffer}
                            onChange={(e) =>
                              setProdForm((p) => ({ ...p, isSpecialOffer: e.target.checked }))
                            }
                          />
                          <span>Maxsus taklif</span>
                        </label>
                      </div>

                      <div className="flex items-center gap-2">
                        {editingProduct && (
                          <button
                            type="button"
                            onClick={() => deleteProduct(editingProduct.id)}
                            className="px-3.5 py-2 font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>O&apos;chirish</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setShowInlineProductEditor(false);
                            setEditingProduct(null);
                          }}
                          className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                        >
                          Bekor qilish
                        </button>
                        <button
                          type="submit"
                          className="px-5 py-2 font-semibold text-white bg-[#5B2E10] hover:bg-[#432009] rounded-lg cursor-pointer"
                        >
                          {prodForm.isDraft ? "Qoralamani Saqlash" : "Saqlash & Tasdiqlash"}
                        </button>
                      </div>
                    </div>
                  </form>
                );
              })()}

              {/* Filter Bar */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="relative flex-1 min-w-[220px] max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Mahsulot yoki sotuvchi qidirish..."
                    className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-amber-50/70 border border-amber-200 rounded-lg text-xs">
                    {[
                      { id: "all", label: `Barchasi (${products.length})` },
                      {
                        id: "pending_review",
                        label: `Narx tasdig'i (${products.filter((p) => p.pricingStatus === "pending_review").length})`,
                      },
                      {
                        id: "draft",
                        label: `Qoralama (${products.filter((p) => p.isDraft).length})`,
                      },
                      {
                        id: "active",
                        label: `Sotuvda (${products.filter((p) => p.isActive && !p.isDraft).length})`,
                      },
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setProductStatusFilter(st.id as any)}
                        className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                          productStatusFilter === st.id
                            ? "bg-[#5B2E10] text-white"
                            : "text-slate-700 hover:bg-amber-100/60"
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
                    {["Barchasi", ...categories.map((c) => c.name)].map((catName) => (
                      <button
                        key={catName}
                        type="button"
                        onClick={() => setProductCategoryFilter(catName)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition whitespace-nowrap cursor-pointer ${
                          productCategoryFilter === catName
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {catName}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      downloadProfessionalCsv({
                        filename: `sweetmarket-mahsulotlar-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: "SWEETMARKET — MAHSULOTLAR KATALOGI VA OMBOR",
                        organization: "SweetMarket Admin CRM",
                        filterSummary: `Kategoriya: ${productCategoryFilter}${
                          productSearch.trim() ? ` | Qidiruv: "${productSearch.trim()}"` : ""
                        }`,
                        columns: [
                          { header: "ID", type: "integer", value: (p) => p.id },
                          { header: "Mahsulot nomi", type: "text", value: (p) => p.name },
                          { header: "Kategoriya", type: "text", value: (p) => p.category },
                          { header: "Sotuvchi / Hamkor", type: "text", value: (p) => p.seller },
                          { header: "Hamkor tannarxi (so'm)", type: "currency", value: (p) => Number(p.partnerPrice ?? p.price ?? 0) },
                          { header: "Katalog narxi (so'm)", type: "currency", value: (p) => Number(p.price || 0) },
                          { header: "Vazni / Hajmi", type: "text", value: (p) => p.weight || "-" },
                          { header: "Tayyorlash vaqti", type: "text", value: (p) => p.prepTime || "-" },
                          { header: "Ombor (ta)", type: "integer", sum: true, value: (p) => Number(p.stock || 0) },
                          {
                            header: "Sotilgan (ta)",
                            type: "integer",
                            sum: true,
                            value: (p) => Number(p.salesCount || 0),
                          },
                          {
                            header: "Taxminiy tushum (so'm)",
                            type: "currency",
                            sum: true,
                            value: (p) => Number(p.price || 0) * Number(p.salesCount || 0),
                          },
                          { header: "Reyting", type: "number", value: (p) => Number(p.rating || 0) },
                          {
                            header: "Holat",
                            type: "text",
                            value: (p) => (p.isDraft ? "Qoralama" : p.isActive ? "Faol" : "Yashirin"),
                          },
                        ],
                        rows: filteredProducts,
                      });
                      showToast("Mahsulotlar katalogi CSV fayliga eksport qilindi");
                    }}
                    className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Eksport</span>
                  </button>
                </div>
              </div>

              {/* Products Table */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Mahsulot</th>
                        <th className="px-4 py-3">Kategoriya</th>
                        <th className="px-4 py-3">Hamkor / Sex</th>
                        <th className="px-4 py-3 text-right">Tannarx &rarr; Sotuv narxi</th>
                        <th className="px-4 py-3 text-right">Ombor / Sotuv</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Amallar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredProducts.map((p) => (
                        <tr key={p.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate max-w-[220px] flex items-center gap-1.5">
                                  <span>{p.name}</span>
                                  {Array.isArray(p.galleryImages) && p.galleryImages.length > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-slate-600">
                                      +{p.galleryImages.length} rasm
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {p.weight} · {p.prepTime}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-slate-700">{p.category}</td>
                          <td className="px-4 py-3 text-slate-600 font-medium">{p.seller}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            <div className="font-bold text-slate-900">{Number(p.price).toLocaleString()} so&apos;m</div>
                            <div className="text-[10.5px] text-slate-500">
                              Tannarx: {Number(p.partnerPrice ?? p.price).toLocaleString()} ·{" "}
                              {p.markupType === "percent"
                                ? `+${p.markupValue || 0}%`
                                : p.markupType === "fixed"
                                ? `+${Number(p.markupValue || 0).toLocaleString()}`
                                : "0 ustama"}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-slate-700 tabular-nums">
                            {p.stock} ta · {p.salesCount} sotildi
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-1">
                              {p.isDraft && (
                                <span className="px-2 py-0.5 rounded border text-[10.5px] font-bold bg-amber-50 text-amber-800 border-amber-200">
                                  Qoralama
                                </span>
                              )}
                              {p.pricingStatus === "pending_review" && (
                                <span className="px-2 py-0.5 rounded border text-[10.5px] font-bold bg-sky-50 text-sky-700 border-sky-200">
                                  Tasdiq kutmoqda
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/products/${p.id}`, {
                                    method: "PATCH",
                                    body: JSON.stringify({
                                      isActive: !p.isActive,
                                      ...(p.isDraft && !p.isActive ? { isDraft: false } : {}),
                                    }),
                                  });
                                  loadAllAdminData("products");
                                }}
                                className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                  p.isActive && !p.isDraft
                                    ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                                    : "text-slate-500 bg-slate-100 border-slate-200"
                                }`}
                              >
                                {p.isActive && !p.isDraft ? "Faol" : "Yashirin"}
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                            {confirmDeleteProductId === p.id ? (
                              <span className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => deleteProduct(p.id)}
                                  className="px-2.5 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold cursor-pointer"
                                >
                                  Tasdiqlash
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteProductId(null)}
                                  className="px-2 py-1 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-semibold cursor-pointer"
                                >
                                  Yo&apos;q
                                </button>
                              </span>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => duplicateProduct(p)}
                                  title="Mahsulotdan nusxa olish"
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-[#5B2E10] hover:bg-amber-50 cursor-pointer"
                                  aria-label="Nusxa olish"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditProductForm(p)}
                                  className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                  aria-label="Tahrirlash"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteProductId(p.id)}
                                  className="px-2 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer inline-flex items-center gap-1 text-[11px] font-semibold"
                                  aria-label="O'chirish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>O&apos;chirish</span>
                                </button>
                              </>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4. CUSTOMERS CRM SECTION */}
          {section === "customers" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={customerSearch}
                      onChange={(e) => setCustomerSearch(e.target.value)}
                      placeholder="Ism, email, 9 xonali Wentric ID, @username, telefon..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 tabular-nums">
                      Jami: {filteredCustomers.length} ta mijoz
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        downloadProfessionalCsv({
                          filename: `sweetmarket-mijozlar-${new Date().toISOString().slice(0, 10)}.csv`,
                          title: "SWEETMARKET — MIJOZLAR VA FOYDALANUVCHILAR REESTRI",
                          organization: "SweetMarket Admin CRM",
                          filterSummary:
                            customerSearch.trim() || customerAuthFilter !== "all"
                              ? `Filtr: ${formatCustomerAuthLabel(customerAuthFilter)}${customerSearch.trim() ? ` · "${customerSearch.trim()}"` : ""}`
                              : "Barcha ro'yxatdan o'tgan foydalanuvchilar",
                          columns: [
                            { header: "Mijoz ID", type: "integer", value: (c) => c.id },
                            {
                              header: "F.I.Sh",
                              type: "text",
                              value: (c) => `${c.firstName || ""} ${c.lastName || ""}`.trim(),
                            },
                            {
                              header: "Auth turi",
                              type: "text",
                              value: (c) => formatCustomerAuthLabel(getCustomerAuthType(c)),
                            },
                            { header: "Email", type: "text", value: (c) => c.email || "-" },
                            {
                              header: "Wentric ID",
                              type: "code",
                              value: (c) => formatWentricCodeCompact(c.wentricCode) || c.wentricId || "-",
                            },
                            {
                              header: "Telegram",
                              type: "text",
                              value: (c) => (c.telegramUsername ? `@${c.telegramUsername}` : "-"),
                            },
                            { header: "Telegram ID", type: "code", value: (c) => c.telegramId || "-" },
                            { header: "Telefon", type: "phone", value: (c) => c.phone },
                            { header: "Manzil", type: "text", value: (c) => c.address || "-" },
                            { header: "Rol", type: "text", value: (c) => formatUserRoleUz(c.role) },
                            {
                              header: "Buyurtmalar (ta)",
                              type: "integer",
                              sum: true,
                              value: (c) => Number(c.ordersCount || 0),
                            },
                            {
                              header: "Jami Xarid (so'm)",
                              type: "currency",
                              sum: true,
                              value: (c) => Number(c.totalSpent || 0),
                            },
                            {
                              header: "Bonus Balansi (so'm)",
                              type: "currency",
                              sum: true,
                              value: (c) => Number(c.bonusCoins || 0),
                            },
                            { header: "Ro'yxatdan o'tgan sana", type: "date", value: (c) => c.createdAt },
                          ],
                          rows: filteredCustomers,
                        });
                        showToast("Mijozlar bazasi professional CSV fayliga eksport qilindi");
                      }}
                      className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV Eksport</span>
                    </button>
                  </div>
                </div>

                {/* Auth provider filter bar */}
                <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
                  {(
                    [
                      { key: "all", label: "Barchasi", count: customerAuthSummary.total },
                      { key: "wentric", label: "Wentric ID", count: customerAuthSummary.wentric },
                      { key: "both", label: "Wentric + Telegram", count: customerAuthSummary.both },
                      { key: "telegram", label: "Telegram", count: customerAuthSummary.telegram },
                      { key: "staff", label: "Xodim", count: customerAuthSummary.staff },
                      { key: "guest", label: "Mehmon / Veb", count: customerAuthSummary.guest },
                    ] as const
                  )
                    .filter((item) => item.key === "all" || item.key === "wentric" || item.key === "both" || item.key === "telegram" || item.count > 0)
                    .map((item) => {
                      const active = customerAuthFilter === item.key;
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setCustomerAuthFilter(item.key)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 border transition cursor-pointer ${
                            active
                              ? item.key === "wentric" || item.key === "both"
                                ? "bg-[#0A0A0C] text-white border-[#0A0A0C]"
                                : item.key === "telegram"
                                ? "bg-sky-600 text-white border-sky-600"
                                : "bg-slate-900 text-white border-slate-900"
                              : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {item.key === "wentric" && (
                            <img
                              src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg"
                              alt=""
                              className="w-3.5 h-3.5 rounded-[4px] object-cover scale-110"
                            />
                          )}
                          {item.key === "telegram" && <Send className="w-3 h-3" />}
                          <span>{item.label}</span>
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] tabular-nums ${
                              active ? "bg-white/20 text-white" : "bg-white text-slate-500 border border-slate-200"
                            }`}
                          >
                            {item.count}
                          </span>
                        </button>
                      );
                    })}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Mijoz</th>
                        <th className="px-4 py-3">Auth turi</th>
                        <th className="px-4 py-3">Kontakt</th>
                        <th className="px-4 py-3">Rol</th>
                        <th className="px-4 py-3 text-right">Buyurtmalar</th>
                        <th className="px-4 py-3 text-right">Jami Xarid</th>
                        <th className="px-4 py-3 text-right">Bonuslar</th>
                        <th className="px-4 py-3 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredCustomers.map((c) => {
                        const authType = getCustomerAuthType(c);
                        const formattedWCode = formatWentricCodeCompact(c.wentricCode);
                        return (
                        <tr key={c.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">
                              {c.firstName} {c.lastName || ""}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate max-w-[220px]">
                              {c.address}
                            </div>
                            {c.latitude != null && c.longitude != null && (
                              <div className="mt-1 flex items-center gap-2 text-[10px] font-semibold">
                                <a
                                  href={`https://www.google.com/maps?q=${Number(c.latitude).toFixed(6)},${Number(c.longitude).toFixed(6)}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                                >
                                  <MapPin className="w-2.5 h-2.5" />
                                  <span>Google Maps</span>
                                </a>
                                <a
                                  href={`https://yandex.com/maps/?pt=${Number(c.longitude).toFixed(6)},${Number(c.latitude).toFixed(6)}&z=16&l=map`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-amber-700 hover:underline"
                                >
                                  Yandex
                                </a>
                              </div>
                            )}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            {authType === "both" ? (
                              <div className="space-y-1">
                                <div className="inline-flex items-center gap-1">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#0A0A0C] text-white text-[10.5px] font-semibold">
                                    <img
                                      src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg"
                                      alt=""
                                      className="w-3 h-3 rounded-[3px] object-cover scale-110"
                                    />
                                    <span>Wentric</span>
                                  </span>
                                  <span className="text-slate-400 text-[10px] font-bold">+</span>
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10.5px] font-semibold">
                                    <Send className="w-2.5 h-2.5" />
                                    <span>TG</span>
                                  </span>
                                </div>
                                {formattedWCode && (
                                  <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                                    ID: {formattedWCode}
                                  </div>
                                )}
                              </div>
                            ) : authType === "wentric" ? (
                              <div className="space-y-1">
                                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#0A0A0C] text-white text-[10.5px] font-semibold">
                                  <img
                                    src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg"
                                    alt=""
                                    className="w-3 h-3 rounded-[3px] object-cover scale-110"
                                  />
                                  <span>Wentric ID</span>
                                </span>
                                {formattedWCode && (
                                  <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                                    ID: {formattedWCode}
                                  </div>
                                )}
                              </div>
                            ) : authType === "telegram" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10.5px] font-semibold">
                                <Send className="w-3 h-3" />
                                <span>Telegram</span>
                              </span>
                            ) : authType === "staff" ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10.5px] font-semibold">
                                <KeyRound className="w-3 h-3" />
                                <span>Login/Parol</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-semibold">
                                Mehmon / Veb
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3">
                            {c.email && (
                              <div className="text-slate-800 font-medium truncate max-w-[190px]">
                                {c.email}
                              </div>
                            )}
                            {(c.telegramUsername || c.telegramId) && (
                              <div className="text-sky-700 text-[11px]">
                                {c.telegramUsername ? `@${c.telegramUsername}` : `TG ID: ${c.telegramId}`}
                              </div>
                            )}
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {c.phone && c.phone !== "Kiritilmagan" ? c.phone : !c.email && !c.telegramId ? "Kiritilmagan" : "Telefon yo'q"}
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[11px] font-semibold ${
                                c.isMasterAdmin
                                  ? "bg-amber-100 text-[#5B2E10] border-amber-300"
                                  : c.role === "admin"
                                  ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                  : c.role === "manager"
                                  ? "bg-sky-50 text-sky-700 border-sky-200"
                                  : c.role === "marketer"
                                  ? "bg-violet-50 text-violet-700 border-violet-200"
                                  : c.role === "courier"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : "bg-slate-100 text-slate-700 border-slate-200"
                              }`}
                            >
                              {c.isMasterAdmin ? "Master Admin" : c.role}
                            </span>
                            {c.isBlocked && (
                              <span className="ml-1.5 text-rose-600 font-semibold">· Bloklangan</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {c.ordersCount}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {Number(c.totalSpent || 0).toLocaleString()} so'm
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold text-amber-700 tabular-nums">
                            {Number(c.bonusCoins || 0).toLocaleString()}
                          </td>
                          <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                            {c.telegramId && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    const resp = await apiFetch(
                                      `/api/admin/customers/${c.id}/request-location-bot`,
                                      { method: "POST" }
                                    );
                                    showToast(resp.message || "Botdan lokatsiya so'raldi!");
                                  } catch (err: any) {
                                    showToast(err.message);
                                  }
                                }}
                                title="Mijozga Telegram botda GPS lokatsiya yuborish tugmasini jo'natish"
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <MapPin className="w-3 h-3" />
                                <span>Lokatsiya so&apos;rash</span>
                              </button>
                            )}
                            {isMasterAdmin && c.role !== "admin" && (
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/admin/customers/${c.id}/promote`, {
                                      method: "POST",
                                    });
                                    showToast(`${c.firstName} Admin lavozimiga tayinlandi!`);
                                    loadAllAdminData("customers");
                                  } catch (err: any) {
                                    showToast(err.message);
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-[#5B2E10] font-semibold cursor-pointer"
                              >
                                Admin qilish
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={async () => {
                                setSelectedCustomer(c);
                                setCustBonusInput(String(c.bonusCoins || 0));
                                setCustRoleInput(c.role || "customer");
                                setCustBlockedInput(Boolean(c.isBlocked));
                                setCustNotesInput(c.notes || "");
                                setSelectedCustomerOrders([]);
                                setLoadingCustomerOrders(true);
                                try {
                                  const ordData = await apiFetch(`/api/admin/customers/${c.id}/orders`);
                                  setSelectedCustomerOrders(ordData.orders || []);
                                } catch {
                                  setSelectedCustomerOrders([]);
                                } finally {
                                  setLoadingCustomerOrders(false);
                                }
                              }}
                              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                            >
                              Boshqarish
                            </button>
                          </td>
                        </tr>
                        );
                      })}
                      {filteredCustomers.length === 0 && (
                        <tr>
                          <td colSpan={8} className="px-4 py-10 text-center text-xs text-slate-400">
                            Tanlangan filtr yoki qidiruv bo&apos;yicha mijoz topilmadi.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4B. PARTNER RESTAURANTS + CREDENTIALS + BRAND & LOGO VERIFICATION SECTION */}
          {section === "restaurants" && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 self-start">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    {editingRestaurantId
                      ? "Restoran va Kirish Ma'lumotlarini Tahrirlash"
                      : "Yangi Hamkor Restoran va Login Yaratish"}
                  </h2>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Har bir restoranga alohida havola (/restorant_nomi), login va parol beriladi.
                  </p>
                </div>

                {lastCreatedCredentials && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg space-y-1.5 text-[11px]">
                    <div className="font-bold text-emerald-800 flex items-center justify-between">
                      <span>Kirish ma&apos;lumotlari tayyor!</span>
                      <button
                        type="button"
                        onClick={() => setLastCreatedCredentials(null)}
                        className="text-emerald-700 hover:text-emerald-900 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-slate-700 break-all">
                      Havola: <span className="font-mono font-semibold">{lastCreatedCredentials.url}</span>
                    </div>
                    <div className="text-slate-700">
                      Login: <span className="font-mono font-semibold">{lastCreatedCredentials.login}</span>
                      {lastCreatedCredentials.password && (
                        <>
                          {" "}
                          · Parol:{" "}
                          <span className="font-mono font-semibold">{lastCreatedCredentials.password}</span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const text =
                          `SweetMarket Hamkor Kabineti (${lastCreatedCredentials.name})\n` +
                          `Havola: ${lastCreatedCredentials.url}\n` +
                          `Login: ${lastCreatedCredentials.login}\n` +
                          (lastCreatedCredentials.password ? `Parol: ${lastCreatedCredentials.password}` : "");
                        navigator.clipboard.writeText(text);
                        showToast("Havola, login va parol nusxalandi!");
                      }}
                      className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Hamkor uchun nusxalash</span>
                    </button>
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const cleanSlug = (restForm.slug || restForm.name)
                        .toLowerCase()
                        .replace(/['’`]/g, "")
                        .replace(/[^a-z0-9_-]+/g, "_")
                        .replace(/^[_-]+|[_-]+$/g, "")
                        .slice(0, 50);

                      const payload: Record<string, unknown> = {
                        name: restForm.name,
                        slug: cleanSlug || undefined,
                        partnerCategory: restForm.partnerCategory || "Restoran",
                        description: restForm.description,
                        address: restForm.address,
                        pickupAddressNote: restForm.pickupAddressNote.trim() || null,
                        latitude: restForm.latitude,
                        longitude: restForm.longitude,
                        phone: restForm.phone,
                        specialties: restForm.specialtiesText
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                        ownerTelegramId: restForm.ownerTelegramId.trim() || null,
                        partnerTelegramUsername: restForm.partnerTelegramUsername.trim() || null,
                        ownerUserId: restForm.ownerUserId ? Number(restForm.ownerUserId) : null,
                        notifyTelegramOnLink: restForm.notifyTelegramOnLink,
                        loginUsername: restForm.loginUsername.trim() || undefined,
                        loginPassword: restForm.loginPassword.trim() || undefined,
                        legalName: restForm.legalName.trim() || undefined,
                        stirInn: restForm.stirInn.trim() || undefined,
                        mfo: restForm.mfo.trim() || undefined,
                        bankAccount: restForm.bankAccount.trim() || undefined,
                        ownerName: restForm.ownerName.trim() || undefined,
                        ownerPhone: restForm.ownerPhone.trim() || undefined,
                        vatRate: Number(restForm.vatRate || 0),
                        isVerified: restForm.isVerified,
                        acceptsCustomAiCakes: restForm.acceptsCustomAiCakes,
                        prepCapacity: Number(restForm.prepCapacity || 10),
                        rating: restForm.rating || "4.9",
                        customDomain: restForm.customDomain.trim(),
                        customDomainTargetMode: restForm.customDomainTargetMode,
                        isActive: restForm.isActive,
                      };

                      let savedRest: any = null;
                      if (editingRestaurantId) {
                        const res = await apiFetch(`/api/admin/restaurants/${editingRestaurantId}`, {
                          method: "PATCH",
                          body: JSON.stringify(payload),
                        });
                        savedRest = res.restaurant;
                        showToast(
                          res.telegramNotified
                            ? "Restoran yangilandi va egasiga Telegram kirish havolasi yuborildi!"
                            : "Restoran va kirish ma'lumotlari yangilandi!"
                        );
                      } else {
                        const res = await apiFetch("/api/admin/restaurants", {
                          method: "POST",
                          body: JSON.stringify(payload),
                        });
                        savedRest = res.restaurant;
                        showToast(
                          res.telegramNotified
                            ? "Yangi hamkor yaratildi va Telegram botda kirish havolasi yuborildi!"
                            : "Yangi hamkor restoran va kabinet yaratildi!"
                        );
                      }

                      if (savedRest && (restForm.loginUsername.trim() || savedRest.loginUsername)) {
                        const activeCabinetBase =
                          settings.cabinetDomainEnabled !== false &&
                          settings.cabinetDomainStatus === "active" &&
                          settings.cabinetDomain
                            ? `https://${String(settings.cabinetDomain).trim().toLowerCase()}`
                            : window.location.origin;
                        setLastCreatedCredentials({
                          name: savedRest.name,
                          url: `${activeCabinetBase}/partner/${savedRest.slug}`,
                          login: savedRest.loginUsername || restForm.loginUsername.trim(),
                          password: restForm.loginPassword.trim() || undefined,
                        });
                      }

                      setEditingRestaurantId(null);
                      setRestForm({
                        name: "",
                        slug: "",
                        partnerCategory: "Restoran",
                        description: "",
                        address: "",
                        pickupAddressNote: "",
                        latitude: null,
                        longitude: null,
                        phone: "",
                        specialtiesText: "",
                        ownerTelegramId: "",
                        partnerTelegramUsername: "",
                        ownerUserId: "",
                        notifyTelegramOnLink: true,
                        loginUsername: "",
                        loginPassword: "",
                        legalName: "",
                        stirInn: "",
                        mfo: "",
                        bankAccount: "",
                        ownerName: "",
                        ownerPhone: "",
                        vatRate: "0",
                        isVerified: false,
                        acceptsCustomAiCakes: false,
                        prepCapacity: "12",
                        rating: "4.9",
                        customDomain: "",
                        customDomainTargetMode: "storefront",
                        isActive: true,
                      });
                      if (savedRest?.customDomain) {
                        setDomainModalRest(savedRest);
                        setDomainModalVerification(null);
                      }
                      loadAllAdminData("restaurants");
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="space-y-3 text-xs"
                >
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Restoran / Brend nomi</label>
                    <input
                      required
                      value={restForm.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setRestForm((p) => ({
                          ...p,
                          name: val,
                          slug:
                            !editingRestaurantId && !p.slug
                              ? val
                                  .toLowerCase()
                                  .replace(/['’`]/g, "")
                                  .replace(/[^a-z0-9]+/g, "_")
                                  .replace(/^_+|_+$/g, "")
                                  .slice(0, 40)
                              : p.slug,
                        }));
                      }}
                      placeholder="Masalan: Asalli Tortlar"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Hamkor toifasi</label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {(["Pishiriqchi", "Restoran", "Sexchi"] as const).map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setRestForm((p) => ({ ...p, partnerCategory: cat }))}
                          className={`py-2 px-2 rounded-lg border text-[11px] font-bold transition cursor-pointer ${
                            restForm.partnerCategory === cat
                              ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                              : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          {cat}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Kabinet Havolasi (URL slug)
                    </label>
                    <div className="flex items-center bg-slate-50 border border-slate-200 rounded-lg overflow-hidden">
                      <span className="px-2.5 py-2 text-[11px] text-slate-400 bg-slate-100 border-r border-slate-200 font-mono shrink-0">
                        /
                      </span>
                      <input
                        value={restForm.slug}
                        onChange={(e) =>
                          setRestForm((p) => ({
                            ...p,
                            slug: e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, ""),
                          }))
                        }
                        placeholder="restorant_nomi"
                        className="flex-1 px-2.5 py-2 bg-transparent font-mono text-slate-900 focus:outline-none"
                      />
                    </div>
                    <p className="text-[10.5px] text-slate-400 mt-1 font-mono truncate">
                      {typeof window !== "undefined" ? window.location.origin : "https://sweetmarket.uz"}/
                      {restForm.slug || "restorant_nomi"}
                    </p>
                  </div>

                  {/* Custom Reseller Domain (Eskiz / DNS) */}
                  <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-lg space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
                        <Globe className="w-3.5 h-3.5 text-sky-700" />
                        <span>Shaxsiy Domain (Eskiz / DNS)</span>
                      </span>
                      <span className="text-[10px] font-semibold text-sky-800">Ixtiyoriy</span>
                    </div>
                    <input
                      value={restForm.customDomain}
                      onChange={(e) =>
                        setRestForm((p) => ({
                          ...p,
                          customDomain: e.target.value.trim().toLowerCase(),
                        }))
                      }
                      placeholder="shop.brend.uz yoki brend.uz"
                      className="w-full px-2.5 py-1.5 bg-white border border-sky-200 rounded-md font-mono text-slate-900"
                    />
                    {(() => {
                      if (!restForm.customDomain.trim()) {
                        return (
                          <p className="text-[10.5px] text-slate-500">
                            Reseller do&apos;koni va kabinetiga shaxsiy domen ulash uchun kiriting. Saqlagach Eskiz DNS jadvali ochiladi.
                          </p>
                        );
                      }
                      const check = validateCustomDomainInput(restForm.customDomain);
                      return check.ok ? (
                        <p className="text-[10.5px] text-emerald-700 font-medium">
                          ✓ Format to&apos;g&apos;ri: <span className="font-mono">{check.domain}</span>
                        </p>
                      ) : (
                        <p className="text-[10.5px] text-rose-700 font-medium">{check.error}</p>
                      );
                    })()}
                    <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() =>
                          setRestForm((p) => ({ ...p, customDomainTargetMode: "storefront" }))
                        }
                        className={`py-1.5 px-2 rounded-md border text-[10.5px] font-semibold cursor-pointer text-center ${
                          restForm.customDomainTargetMode === "storefront"
                            ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        Vitrina (+ /kabinet)
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setRestForm((p) => ({ ...p, customDomainTargetMode: "cabinet" }))
                        }
                        className={`py-1.5 px-2 rounded-md border text-[10.5px] font-semibold cursor-pointer text-center ${
                          restForm.customDomainTargetMode === "cabinet"
                            ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                            : "bg-white text-slate-700 border-slate-200"
                        }`}
                      >
                        To&apos;g&apos;ridan-to&apos;g&apos;ri Kabinet
                      </button>
                    </div>
                  </div>

                  <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-800 inline-flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-[#5B2E10]" />
                        <span>Hamkor Login va Paroli</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const baseLogin = (restForm.slug || restForm.name || "partner")
                            .toLowerCase()
                            .replace(/[^a-z0-9_]/g, "")
                            .slice(0, 14);
                          const randPass = `SM${Math.floor(100000 + Math.random() * 900000)}`;
                          setRestForm((p) => ({
                            ...p,
                            loginUsername: p.loginUsername || `${baseLogin}_admin`,
                            loginPassword: randPass,
                          }));
                        }}
                        className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                      >
                        Tasodifiy yaratish
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Login
                        </label>
                        <input
                          value={restForm.loginUsername}
                          onChange={(e) =>
                            setRestForm((p) => ({
                              ...p,
                              loginUsername: e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ""),
                            }))
                          }
                          placeholder="zira_admin"
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          {editingRestaurantId ? "Yangi parol (ixtiyoriy)" : "Parol"}
                        </label>
                        <input
                          type="text"
                          value={restForm.loginPassword}
                          onChange={(e) => setRestForm((p) => ({ ...p, loginPassword: e.target.value }))}
                          placeholder={editingRestaurantId ? "O'zgartirish uchun..." : "Kamida 4 belgi"}
                          className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-md font-mono"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Ixtisosligi (AI tanlash uchun vergul bilan)
                    </label>
                    <input
                      required
                      value={restForm.specialtiesText}
                      onChange={(e) => setRestForm((p) => ({ ...p, specialtiesText: e.target.value }))}
                      placeholder="shokoladli, 1 qatli, to'y, medovik, pista, savat shirinliklari"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Tavsif</label>
                    <textarea
                      rows={2}
                      value={restForm.description}
                      onChange={(e) => setRestForm((p) => ({ ...p, description: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Manzil</label>
                      <input
                        value={restForm.address}
                        onChange={(e) => setRestForm((p) => ({ ...p, address: e.target.value }))}
                        placeholder="Chilonzor 5-kv"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-600 mb-1">Telefon</label>
                      <input
                        value={restForm.phone}
                        onChange={(e) => setRestForm((p) => ({ ...p, phone: e.target.value }))}
                        placeholder="+998 90 ..."
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">
                      Manzil izohi (Mo&apos;ljal, bino/qavat/kirish kodi)
                    </label>
                    <input
                      value={restForm.pickupAddressNote}
                      onChange={(e) => setRestForm((p) => ({ ...p, pickupAddressNote: e.target.value }))}
                      placeholder="Masalan: Oq bino, 1-qavat, kirish eshigi chapda"
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <RealInteractiveMap
                    latitude={restForm.latitude}
                    longitude={restForm.longitude}
                    addressNote={restForm.pickupAddressNote || null}
                    heightClass="h-[220px]"
                    title="Hamkor do'kon xarita lokatsiyasi"
                    onChange={({ latitude, longitude, resolvedAddress }) =>
                      setRestForm((p) => ({
                        ...p,
                        latitude,
                        longitude,
                        address: p.address.trim() ? p.address : resolvedAddress?.slice(0, 140) || p.address,
                      }))
                    }
                  />
                  <div>
                    <label className="block font-semibold text-slate-600 mb-1">Kunlik quvvat</label>
                    <input
                      type="number"
                      value={restForm.prepCapacity}
                      onChange={(e) => setRestForm((p) => ({ ...p, prepCapacity: e.target.value }))}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>

                  {/* Manual Telegram Owner Linking (Passwordless Bot Auth Key / WebApp) */}
                  <div className="p-3 bg-sky-50/60 border border-sky-200 rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-sky-950 inline-flex items-center gap-1.5">
                        <Send className="w-3.5 h-3.5 text-sky-700" />
                        <span>Telegram Foydalanuvchiga Bog&apos;lash</span>
                      </span>
                      {(restForm.ownerTelegramId || restForm.ownerUserId) && (
                        <button
                          type="button"
                          onClick={() =>
                            setRestForm((p) => ({
                              ...p,
                              ownerUserId: "",
                              ownerTelegramId: "",
                              partnerTelegramUsername: "",
                            }))
                          }
                          className="text-[10.5px] font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Bog&apos;lanishni tozalash
                        </button>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Ro&apos;yxatdan o&apos;tgan Telegram foydalanuvchini tanlash
                      </label>
                      <select
                        value={restForm.ownerUserId}
                        onChange={(e) => {
                          const uid = e.target.value;
                          const matched = telegramUsers.find((u) => String(u.id) === uid);
                          setRestForm((p) => ({
                            ...p,
                            ownerUserId: uid,
                            ownerTelegramId: matched?.telegramId || "",
                            partnerTelegramUsername: matched?.telegramUsername || "",
                          }));
                        }}
                        className="w-full px-2.5 py-2 bg-white border border-sky-200 rounded-md text-slate-900"
                      >
                        <option value="">— Ro&apos;yxatdan tanlang yoki ID / @username kiriting —</option>
                        {telegramUsers.map((u) => (
                          <option key={u.id} value={String(u.id)}>
                            {u.firstName} {u.lastName || ""} (
                            {u.telegramUsername ? `@${u.telegramUsername}` : "username yo'q"} · ID:{" "}
                            {u.telegramId})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          Telegram ID (qo&apos;lda)
                        </label>
                        <input
                          value={restForm.ownerTelegramId}
                          onChange={(e) =>
                            setRestForm((p) => ({
                              ...p,
                              ownerUserId: "",
                              ownerTelegramId: e.target.value.replace(/[^0-9-]/g, ""),
                            }))
                          }
                          placeholder="123456789"
                          className="w-full px-2.5 py-1.5 bg-white border border-sky-200 rounded-md font-mono"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-1">
                          @username (ixtiyoriy)
                        </label>
                        <input
                          value={restForm.partnerTelegramUsername}
                          onChange={(e) =>
                            setRestForm((p) => ({
                              ...p,
                              ownerUserId: "",
                              partnerTelegramUsername: e.target.value.replace(/^@/, ""),
                            }))
                          }
                          placeholder="restoran_egasi"
                          className="w-full px-2.5 py-1.5 bg-white border border-sky-200 rounded-md font-mono"
                        />
                      </div>
                    </div>

                    <label className="flex items-center gap-2 cursor-pointer text-[11px] font-medium text-sky-900">
                      <input
                        type="checkbox"
                        checked={restForm.notifyTelegramOnLink}
                        onChange={(e) =>
                          setRestForm((p) => ({ ...p, notifyTelegramOnLink: e.target.checked }))
                        }
                      />
                      <span>Bog&apos;langanda Telegram botda parolsiz kirish havolasini yuborish</span>
                    </label>
                  </div>
                  {/* Yuridik & Soliq Rekvizitlari (AES-256-GCM Shifrlangan) */}
                  <div className="p-3 bg-emerald-50/40 border border-emerald-200 rounded-lg space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-emerald-900 inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-emerald-700" />
                        <span>YaTT / MChJ Rekvizitlari (AES-256)</span>
                      </span>
                      <span className="text-[10px] font-semibold text-emerald-700">Shifrlanadi</span>
                    </div>
                    <input
                      value={restForm.legalName}
                      onChange={(e) => setRestForm((p) => ({ ...p, legalName: e.target.value }))}
                      placeholder='Masalan: "SweetLab" MChJ yoki YaTT Aliyev'
                      className="w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded-md"
                    />
                    <div className="grid grid-cols-3 gap-2">
                      <input
                        value={restForm.stirInn}
                        onChange={(e) =>
                          setRestForm((p) => ({ ...p, stirInn: e.target.value.replace(/\D/g, "").slice(0, 14) }))
                        }
                        placeholder="STIR (INN)"
                        className="px-2.5 py-1.5 bg-white border border-emerald-200 rounded-md font-mono"
                      />
                      <input
                        value={restForm.mfo}
                        onChange={(e) =>
                          setRestForm((p) => ({ ...p, mfo: e.target.value.replace(/\D/g, "").slice(0, 8) }))
                        }
                        placeholder="MFO"
                        className="px-2.5 py-1.5 bg-white border border-emerald-200 rounded-md font-mono"
                      />
                      <select
                        value={restForm.vatRate}
                        onChange={(e) => setRestForm((p) => ({ ...p, vatRate: e.target.value }))}
                        className="px-2 py-1.5 bg-white border border-emerald-200 rounded-md"
                      >
                        <option value="0">QQS 0%</option>
                        <option value="12">QQS 12%</option>
                        <option value="15">QQS 15%</option>
                      </select>
                    </div>
                    <input
                      value={restForm.bankAccount}
                      onChange={(e) =>
                        setRestForm((p) => ({ ...p, bankAccount: e.target.value.replace(/\D/g, "").slice(0, 24) }))
                      }
                      placeholder="Hisob raqami (H/R, 20 xonali)"
                      className="w-full px-2.5 py-1.5 bg-white border border-emerald-200 rounded-md font-mono"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        value={restForm.ownerName}
                        onChange={(e) => setRestForm((p) => ({ ...p, ownerName: e.target.value }))}
                        placeholder="Rahbar F.I.Sh"
                        className="px-2.5 py-1.5 bg-white border border-emerald-200 rounded-md"
                      />
                      <input
                        value={restForm.ownerPhone}
                        onChange={(e) => setRestForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                        placeholder="Rahbar tel (+998...)"
                        className="px-2.5 py-1.5 bg-white border border-emerald-200 rounded-md font-mono"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                      <input
                        type="checkbox"
                        checked={restForm.isActive}
                        onChange={(e) => setRestForm((p) => ({ ...p, isActive: e.target.checked }))}
                      />
                      <span>Faol hamkor</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-sky-700">
                      <input
                        type="checkbox"
                        checked={restForm.isVerified}
                        onChange={(e) => setRestForm((p) => ({ ...p, isVerified: e.target.checked }))}
                      />
                      <span>Tasdiqlangan belgi (✓)</span>
                    </label>
                    <label className="flex items-center gap-2 cursor-pointer font-semibold text-amber-800">
                      <input
                        type="checkbox"
                        checked={restForm.acceptsCustomAiCakes}
                        onChange={(e) =>
                          setRestForm((p) => ({ ...p, acceptsCustomAiCakes: e.target.checked }))
                        }
                      />
                      <span>AI maxsus tort buyurtmalarini bajaradi</span>
                    </label>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 py-2.5 bg-[#5B2E10] text-white font-semibold rounded-lg cursor-pointer"
                    >
                      {editingRestaurantId ? "Yangilash" : "+ Restoran va Login Yaratish"}
                    </button>
                    {editingRestaurantId && (
                      <button
                        type="button"
                        onClick={() => {
                          setEditingRestaurantId(null);
                          setRestForm({
                            name: "",
                            slug: "",
                            partnerCategory: "Restoran",
                            description: "",
                            address: "",
                            pickupAddressNote: "",
                            latitude: null,
                            longitude: null,
                            phone: "",
                            specialtiesText: "",
                            ownerTelegramId: "",
                            partnerTelegramUsername: "",
                            ownerUserId: "",
                            notifyTelegramOnLink: true,
                            loginUsername: "",
                            loginPassword: "",
                            legalName: "",
                            stirInn: "",
                            mfo: "",
                            bankAccount: "",
                            ownerName: "",
                            ownerPhone: "",
                            vatRate: "0",
                            isVerified: false,
                            acceptsCustomAiCakes: false,
                            prepCapacity: "12",
                            rating: "4.9",
                            customDomain: "",
                            customDomainTargetMode: "storefront",
                            isActive: true,
                          });
                        }}
                        className="px-3 py-2 bg-slate-100 text-slate-700 font-semibold rounded-lg cursor-pointer"
                      >
                        Bekor
                      </button>
                    )}
                  </div>
                </form>
              </div>

              <div className="xl:col-span-2 space-y-4">
                {/* Filter Bar */}
                <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                    {[
                      { id: "all", label: `Barchasi (${restaurants.length})` },
                      {
                        id: "applications",
                        label: `Hamkor bo'ling Arizalari (${
                          partnerApplications.filter((a) => a.status === "pending").length
                        }/${partnerApplications.length})`,
                      },
                      {
                        id: "pending_brand",
                        label: `Brend Arizalari (${
                          restaurants.filter((r) => r.brandStatus === "pending").length
                        })`,
                      },
                      {
                        id: "verified",
                        label: `Tasdiqlangan ✓ (${restaurants.filter((r) => r.isVerified).length})`,
                      },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setRestaurantFilter(tab.id as any)}
                        className={`px-3 py-1.5 font-semibold rounded-md transition cursor-pointer whitespace-nowrap ${
                          restaurantFilter === tab.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (restaurantFilter === "applications") {
                        downloadProfessionalCsv({
                          filename: `sweetmarket-hamkor-arizalari-${new Date().toISOString().slice(0, 10)}.csv`,
                          title: "SWEETMARKET — HAMKOR BO'LISH ARIZALARI REESTRI",
                          organization: "SweetMarket Admin CRM",
                          filterSummary: "Hamkor bo'ling arizalari",
                          columns: [
                            { header: "Ariza kodi", type: "code", value: (a) => a.applicationCode },
                            { header: "Sana", type: "date", value: (a) => a.createdAt },
                            { header: "Tashkilot turi", type: "text", value: (a) => a.entityType || "-" },
                            { header: "Toifa", type: "text", value: (a) => a.partnerCategory || "-" },
                            { header: "Brend nomi", type: "text", value: (a) => a.businessName },
                            { header: "Yuridik nomi", type: "text", value: (a) => a.legalName || "-" },
                            { header: "STIR (INN)", type: "code", value: (a) => a.stirInn || "-" },
                            { header: "MFO", type: "code", value: (a) => a.mfo || "-" },
                            { header: "Hisob raqam (H/R)", type: "code", value: (a) => a.bankAccount || "-" },
                            { header: "Rahbar F.I.Sh", type: "text", value: (a) => a.ownerName || "-" },
                            { header: "Telefon", type: "phone", value: (a) => a.phone },
                            { header: "Shahar / Manzil", type: "text", value: (a) => a.cityAddress || "-" },
                            {
                              header: "Telegram",
                              type: "text",
                              value: (a) => (a.telegramUsername ? `@${a.telegramUsername}` : "-"),
                            },
                            {
                              header: "Holat",
                              type: "text",
                              value: (a) =>
                                a.status === "approved"
                                  ? "Tasdiqlangan"
                                  : a.status === "rejected"
                                  ? "Rad etilgan"
                                  : a.status === "contacted"
                                  ? "Bog'lanildi"
                                  : "Yangi ariza",
                            },
                            { header: "Admin izohi", type: "text", value: (a) => a.adminNote || "-" },
                          ],
                          rows: partnerApplications,
                        });
                        showToast("Hamkor arizalari CSV fayliga eksport qilindi");
                      } else {
                        const filteredRests = restaurants.filter((r) => {
                          if (restaurantFilter === "pending_brand") return r.brandStatus === "pending";
                          if (restaurantFilter === "verified") return Boolean(r.isVerified);
                          return true;
                        });
                        downloadProfessionalCsv({
                          filename: `sweetmarket-hamkorlar-${new Date().toISOString().slice(0, 10)}.csv`,
                          title: "SWEETMARKET — HAMKOR QANDOLATXONALAR VA RESTORANLAR REESTRI",
                          organization: "SweetMarket Admin CRM",
                          filterSummary:
                            restaurantFilter === "verified"
                              ? "Faqat tasdiqlangan hamkorlar"
                              : restaurantFilter === "pending_brand"
                              ? "Brend tasdig'i kutilayotganlar"
                              : "Barcha hamkorlar",
                          columns: [
                            { header: "ID", type: "integer", value: (r) => r.id },
                            { header: "Hamkor nomi", type: "text", value: (r) => r.name },
                            { header: "Slug / Havola", type: "code", value: (r) => `/partner/${r.slug}` },
                            { header: "Toifa", type: "text", value: (r) => r.partnerCategory || "Restoran" },
                            { header: "Yuridik nomi", type: "text", value: (r) => r.legalName || "-" },
                            { header: "STIR (INN)", type: "code", value: (r) => r.stirInn || "-" },
                            { header: "MFO", type: "code", value: (r) => r.mfo || "-" },
                            { header: "Hisob raqam (H/R)", type: "code", value: (r) => r.bankAccount || "-" },
                            { header: "QQS (%)", type: "percent", value: (r) => Number(r.vatRate || 0) },
                            { header: "Telefon", type: "phone", value: (r) => r.phone },
                            { header: "Manzil", type: "text", value: (r) => r.address || "-" },
                            { header: "Ish vaqti", type: "text", value: (r) => r.workingHours || "-" },
                            { header: "Kunlik quvvat", type: "integer", value: (r) => Number(r.prepCapacity || 0) },
                            { header: "Reyting", type: "number", value: (r) => Number(r.rating || 0) },
                            { header: "Tasdiqlangan", type: "boolean", value: (r) => Boolean(r.isVerified) },
                            { header: "Faol", type: "boolean", value: (r) => Boolean(r.isActive) },
                            { header: "Qo'shilgan sana", type: "date", value: (r) => r.createdAt },
                          ],
                          rows: filteredRests,
                        });
                        showToast("Hamkorlar reestri CSV fayliga eksport qilindi");
                      }
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Eksport</span>
                  </button>
                </div>

                {restaurantFilter === "applications" ? (
                  <div className="space-y-3">
                    {partnerApplications.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
                        Hozircha &ldquo;Hamkor bo&apos;ling&rdquo; arizalari kelib tushmagan
                      </div>
                    ) : (
                      partnerApplications.map((app) => (
                        <div
                          key={app.id}
                          className={`bg-white border rounded-xl p-4 space-y-3 text-xs ${
                            app.status === "pending"
                              ? "border-amber-300 bg-amber-50/15"
                              : app.status === "approved"
                              ? "border-emerald-200"
                              : "border-slate-200"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-[#5B2E10]">
                                  {app.applicationCode}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 font-bold text-[#5B2E10]">
                                  {app.partnerCategory || "Pishiriqchi"}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-700">
                                  {app.entityType}
                                </span>
                                {app.isEncrypted && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 font-semibold">
                                    <Lock className="w-3 h-3" /> AES-256
                                  </span>
                                )}
                              </div>
                              <h3 className="text-sm font-bold text-slate-900 mt-1">
                                {app.businessName} —{" "}
                                <span className="text-slate-600 font-medium">{app.legalName}</span>
                              </h3>
                            </div>
                            <span
                              className={`px-2.5 py-1 rounded border text-[11px] font-bold ${
                                app.status === "approved"
                                  ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                  : app.status === "rejected"
                                  ? "bg-rose-50 text-rose-700 border-rose-200"
                                  : app.status === "contacted"
                                  ? "bg-sky-50 text-sky-700 border-sky-200"
                                  : "bg-amber-50 text-amber-800 border-amber-200"
                              }`}
                            >
                              {app.status === "approved"
                                ? "Tasdiqlangan"
                                : app.status === "rejected"
                                ? "Rad etilgan"
                                : app.status === "contacted"
                                ? "Bog'lanildi"
                                : "Yangi ariza"}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px]">
                            <div>
                              <span className="text-slate-400 block">STIR (INN):</span>
                              <strong className="font-mono text-slate-900">{app.stirInn || "-"}</strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">MFO / H/R:</span>
                              <strong className="font-mono text-slate-900 truncate block">
                                {app.mfo || "-"} {app.bankAccount ? `· ${app.bankAccount}` : ""}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Rahbar & Telefon:</span>
                              <strong className="text-slate-900">
                                {app.ownerName} · {app.phone}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-400 block">Manzil & Telegram:</span>
                              <strong className="text-slate-900 block">
                                {app.cityAddress}
                                {app.telegramUsername ? ` · @${app.telegramUsername}` : ""}
                              </strong>
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                {app.telegramId && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-700 text-[10px] font-semibold">
                                    TG tasdiqlangan
                                  </span>
                                )}
                                {typeof app.latitude === "number" &&
                                  typeof app.longitude === "number" && (
                                    <>
                                      <a
                                        href={`https://maps.google.com/?q=${app.latitude},${app.longitude}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-semibold hover:bg-emerald-100"
                                      >
                                        Google Maps
                                      </a>
                                      <a
                                        href={`https://yandex.uz/maps/?pt=${app.longitude},${app.latitude}&z=16&l=map`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold hover:bg-amber-100"
                                      >
                                        Yandex
                                      </a>
                                    </>
                                  )}
                              </div>
                            </div>
                          </div>

                          {app.description && (
                            <p className="text-slate-600">{app.description}</p>
                          )}

                          {app.status !== "approved" && (
                            <div className="space-y-2 pt-1">
                              <input
                                type="text"
                                value={appNotes[app.id] ?? app.adminNote ?? ""}
                                onChange={(e) =>
                                  setAppNotes((prev) => ({ ...prev, [app.id]: e.target.value }))
                                }
                                placeholder="Admin izohi (masalan: qo'ng'iroq qilindi, hujjat tekshirildi)..."
                                className="w-full px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                              />
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={approvingAppId === app.id}
                                  onClick={async () => {
                                    setApprovingAppId(app.id);
                                    try {
                                      const res = await apiFetch(
                                        `/api/admin/partner-applications/${app.id}/approve`,
                                        {
                                          method: "POST",
                                          body: JSON.stringify({
                                            adminNote: appNotes[app.id] || undefined,
                                          }),
                                        }
                                      );
                                      setApprovedAppResult(res);
                                      showToast("Ariza tasdiqlandi va himoyali kabinet ochildi!");
                                      loadAllAdminData("restaurants");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    } finally {
                                      setApprovingAppId(null);
                                    }
                                  }}
                                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                                >
                                  <FileCheck2 className="w-3.5 h-3.5" />
                                  <span>
                                    {approvingAppId === app.id
                                      ? "Yaratilmoqda..."
                                      : "Tasdiqlash & Kabinet ochish"}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/partner-applications/${app.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({
                                          status: "contacted",
                                          adminNote: appNotes[app.id] || undefined,
                                        }),
                                      });
                                      showToast("Ariza holati 'Bog'lanildi' ga o'zgartirildi");
                                      loadAllAdminData("restaurants");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="px-3 py-2 bg-sky-50 hover:bg-sky-100 text-sky-700 font-semibold rounded-lg cursor-pointer"
                                >
                                  Bog&apos;lanildi
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/partner-applications/${app.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({
                                          status: "rejected",
                                          adminNote: appNotes[app.id] || "Ma'lumotlar to'liq emas",
                                        }),
                                      });
                                      showToast("Ariza rad etildi");
                                      loadAllAdminData("restaurants");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded-lg cursor-pointer"
                                >
                                  Rad etish
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 content-start">
                    {restaurants
                      .filter((r) => {
                        if (restaurantFilter === "pending_brand") return r.brandStatus === "pending";
                        if (restaurantFilter === "verified") return Boolean(r.isVerified);
                        return true;
                      })
                      .map((rest) => {
                      const hasPendingBrand = rest.brandStatus === "pending";
                      const portalUrl =
                        typeof window !== "undefined"
                          ? `${window.location.origin}/partner/${rest.slug}`
                          : `/partner/${rest.slug}`;

                      return (
                        <div
                          key={rest.id}
                          className={`bg-white rounded-xl p-4 space-y-3 text-xs flex flex-col justify-between border ${
                            hasPendingBrand ? "border-amber-300 bg-amber-50/20" : "border-slate-200"
                          }`}
                        >
                          <div className="space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex items-center gap-3 min-w-0">
                                {rest.logoUrl ? (
                                  <img
                                    src={rest.logoUrl}
                                    alt={rest.name}
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded-xl object-cover border border-slate-200 shrink-0"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 font-bold shrink-0">
                                    {String(rest.name || "R").slice(0, 2).toUpperCase()}
                                  </div>
                                )}
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5">
                                    <h3 className="text-sm font-bold text-slate-900 truncate">
                                      {rest.name}
                                    </h3>
                                    {rest.isVerified && (
                                      <BadgeCheck
                                        className="w-4 h-4 text-sky-600 shrink-0"
                                        aria-label="Tasdiqlangan brend"
                                      />
                                    )}
                                  </div>
                                  <p className="text-[11px] text-slate-500 truncate">{rest.address}</p>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="px-2 py-0.5 rounded border text-[10px] font-bold bg-amber-50 text-[#5B2E10] border-amber-200">
                                  {rest.partnerCategory || "Restoran"}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                                    rest.isActive
                                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                      : "bg-slate-100 text-slate-500 border-slate-200"
                                  }`}
                                >
                                  {rest.isActive ? `${rest.rating}★ Faol` : "Nofaol"}
                                </span>
                              </div>
                            </div>

                            {/* Dedicated Link & Credentials Box */}
                            <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[11px] text-slate-800 truncate flex items-center gap-1">
                                  <Link2 className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span>/partner/{rest.slug}</span>
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard.writeText(portalUrl);
                                      showToast(`/partner/${rest.slug} havolasi nusxalandi`);
                                    }}
                                    className="px-2 py-0.5 rounded bg-white border border-slate-200 hover:bg-slate-100 text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                                  >
                                    Nusxa
                                  </button>
                                  <a
                                    href={`/partner/${rest.slug}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2 py-0.5 rounded bg-[#5B2E10] text-white text-[10.5px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <span>Ochish</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                                <span>
                                  Login:{" "}
                                  <strong className="font-mono text-slate-900">
                                    {rest.loginUsername || "Loginsiz (Bot orqali)"}
                                  </strong>
                                </span>
                                  {rest.lastLoginAt && (
                                  <span className="text-[10.5px] text-slate-500 tabular-nums">
                                    Oxirgi kirish:{" "}
                                    {new Date(rest.lastLoginAt).toLocaleString("uz-UZ", {
                                      day: "2-digit",
                                      month: "2-digit",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                )}
                              </div>

                              {/* Custom Domain & Eskiz DNS Row */}
                              <div className="pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                                {rest.customDomain ? (
                                  <>
                                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                                      <Globe className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                                      <a
                                        href={toSafeHref(`https://${rest.customDomain}`) || "#"}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="font-mono text-[11px] font-bold text-sky-900 hover:underline truncate"
                                      >
                                        {rest.customDomain}
                                      </a>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${
                                          rest.customDomainStatus === "active"
                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                            : rest.customDomainStatus === "failed"
                                            ? "bg-rose-50 text-rose-700 border-rose-200"
                                            : "bg-amber-50 text-amber-800 border-amber-200"
                                        }`}
                                      >
                                        {rest.customDomainStatus === "active"
                                          ? "DNS Faol ✓"
                                          : rest.customDomainStatus === "failed"
                                          ? "DNS Xato"
                                          : "DNS Kutilmoqda"}
                                      </span>
                                      <span className="px-1.5 py-0.5 rounded bg-slate-200/70 text-slate-700 text-[10px] font-semibold">
                                        {rest.customDomainTargetMode === "cabinet"
                                          ? "Kabinet"
                                          : "Vitrina + /kabinet"}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setDomainModalRest(rest);
                                          setDomainModalVerification(null);
                                        }}
                                        className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 text-[10.5px] font-semibold cursor-pointer"
                                      >
                                        Eskiz DNS
                                      </button>
                                      <button
                                        type="button"
                                        disabled={isVerifyingDomainId === rest.id}
                                        onClick={async () => {
                                          setIsVerifyingDomainId(rest.id);
                                          try {
                                            const res = await apiFetch(
                                              `/api/admin/restaurants/${rest.id}/verify-domain`,
                                              { method: "POST" }
                                            );
                                            showToast(
                                              res.verification?.diagnosticUz ||
                                                "DNS holati yangilandi"
                                            );
                                            if (res.restaurant) {
                                              setDomainModalRest(res.restaurant);
                                              setDomainModalVerification(res.verification || null);
                                            }
                                            loadAllAdminData("restaurants");
                                          } catch (err: any) {
                                            showToast(err.message);
                                          } finally {
                                            setIsVerifyingDomainId(null);
                                          }
                                        }}
                                        className="px-2 py-0.5 rounded bg-white hover:bg-slate-100 border border-slate-200 text-slate-800 text-[10.5px] font-semibold cursor-pointer inline-flex items-center gap-1 disabled:opacity-60"
                                      >
                                        {isVerifyingDomainId === rest.id ? (
                                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                        ) : (
                                          <RefreshCw className="w-2.5 h-2.5" />
                                        )}
                                        <span>Tekshirish</span>
                                      </button>
                                    </div>
                                  </>
                                ) : (
                                  <div className="flex items-center justify-between w-full gap-2">
                                    <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                                      <Globe className="w-3 h-3 text-slate-400" />
                                      <span>Shaxsiy domain ulanmagan</span>
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingRestaurantId(rest.id);
                                        setRestForm({
                                          name: rest.name || "",
                                          slug: rest.slug || "",
                                          partnerCategory: rest.partnerCategory || "Restoran",
                                          description: rest.description || "",
                                          address: rest.address || "",
                                          pickupAddressNote: rest.pickupAddressNote || "",
                                          latitude:
                                            typeof rest.latitude === "number" ? rest.latitude : null,
                                          longitude:
                                            typeof rest.longitude === "number" ? rest.longitude : null,
                                          phone: rest.phone || "",
                                          specialtiesText: Array.isArray(rest.specialties)
                                            ? rest.specialties.join(", ")
                                            : "",
                                          ownerTelegramId: rest.ownerTelegramId || "",
                                          partnerTelegramUsername: rest.partnerTelegramUsername || "",
                                          ownerUserId: rest.ownerUserId ? String(rest.ownerUserId) : "",
                                          notifyTelegramOnLink: true,
                                          loginUsername: rest.loginUsername || "",
                                          loginPassword: "",
                                          legalName: rest.legalName || "",
                                          stirInn: rest.stirInn || "",
                                          mfo: rest.mfo || "",
                                          bankAccount: rest.bankAccount || "",
                                          ownerName: rest.ownerName || "",
                                          ownerPhone: rest.ownerPhone || "",
                                          vatRate: String(rest.vatRate ?? 0),
                                          isVerified: Boolean(rest.isVerified),
                                          acceptsCustomAiCakes: Boolean(rest.acceptsCustomAiCakes),
                                          prepCapacity: String(rest.prepCapacity || 10),
                                          rating: String(rest.rating || "4.9"),
                                          customDomain: rest.customDomain || "",
                                          customDomainTargetMode:
                                            rest.customDomainTargetMode === "cabinet"
                                              ? "cabinet"
                                              : "storefront",
                                          isActive: rest.isActive !== false,
                                        });
                                        showToast(
                                          "Chap tarafdagi formada shaxsiy domenni kiriting va Yangilash tugmasini bosing."
                                        );
                                      }}
                                      className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10.5px] font-semibold cursor-pointer"
                                    >
                                      + Domain ulash
                                    </button>
                                  </div>
                                )}
                              </div>

                              <div className="pt-1.5 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
                                <span className="text-[11px] inline-flex items-center gap-1.5 min-w-0">
                                  <Send
                                    className={`w-3 h-3 shrink-0 ${
                                      rest.ownerTelegramId ? "text-sky-600" : "text-slate-400"
                                    }`}
                                  />
                                  {rest.ownerTelegramId ? (
                                    <span className="text-sky-900 font-semibold truncate">
                                      {rest.partnerTelegramUsername
                                        ? `@${rest.partnerTelegramUsername} · `
                                        : ""}
                                      ID: <span className="font-mono">{rest.ownerTelegramId}</span>
                                    </span>
                                  ) : (
                                    <span className="text-amber-700 font-medium">
                                      Telegram egasiga bog&apos;lanmagan
                                    </span>
                                  )}
                                </span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setTgLinkModalRest(rest);
                                      setTgModalUserId(rest.ownerUserId ? String(rest.ownerUserId) : "");
                                      setTgModalManualId(rest.ownerTelegramId || "");
                                      setTgModalUsername(rest.partnerTelegramUsername || "");
                                      setTgModalSearch("");
                                      setTgModalNotify(true);
                                    }}
                                    className="px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 text-[10.5px] font-semibold cursor-pointer"
                                  >
                                    {rest.ownerTelegramId ? "TG O'zgartirish" : "+ TG Bog'lash"}
                                  </button>
                                  {rest.ownerTelegramId && (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await apiFetch(
                                            `/api/admin/restaurants/${rest.id}/send-bot-link`,
                                            { method: "POST" }
                                          );
                                          showToast(
                                            "Parolsiz kirish (WebApp & Chrome Auth Key) Telegram botga yuborildi!"
                                          );
                                        } catch (err: any) {
                                          showToast(err.message);
                                        }
                                      }}
                                      className="px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10.5px] font-semibold cursor-pointer"
                                    >
                                      Kirish havolasi yuborish
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>

                            {/* Pending Brand & Logo Verification Application */}
                            {hasPendingBrand && (
                              <div className="p-3 bg-white border border-amber-300 rounded-lg space-y-2.5">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold text-amber-800 inline-flex items-center gap-1">
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Brend & Logotip Arizasi Kutilmoqda</span>
                                  </span>
                                  {rest.brandSubmittedAt && (
                                    <span className="text-[10.5px] font-mono text-slate-500 tabular-nums">
                                      {new Date(rest.brandSubmittedAt).toLocaleString("uz-UZ", {
                                        day: "2-digit",
                                        month: "2-digit",
                                        year: "numeric",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-3">
                                  {rest.pendingLogoUrl && (
                                    <img
                                      src={rest.pendingLogoUrl}
                                      alt={rest.pendingBrandName || rest.name}
                                      referrerPolicy="no-referrer"
                                      className="w-14 h-14 rounded-xl object-cover border border-amber-200 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="font-bold text-slate-900 text-xs truncate">
                                      Yangi brend: {rest.pendingBrandName || rest.name}
                                    </div>
                                    {rest.pendingDescription && (
                                      <p className="text-[11px] text-slate-600 line-clamp-2">
                                        {rest.pendingDescription}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <input
                                  type="text"
                                  value={brandRejectNotes[rest.id] || ""}
                                  onChange={(e) =>
                                    setBrandRejectNotes((prev) => ({ ...prev, [rest.id]: e.target.value }))
                                  }
                                  placeholder="Izoh (ixtiyoriy, rad etilganda sabab)..."
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-[11px]"
                                />

                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await apiFetch(`/api/admin/restaurants/${rest.id}/brand-review`, {
                                          method: "POST",
                                          body: JSON.stringify({
                                            action: "approve",
                                            note: brandRejectNotes[rest.id] || undefined,
                                          }),
                                        });
                                        showToast("Brend va logotip tasdiqlandi! Galochka (✓) berildi.");
                                        loadAllAdminData("restaurants");
                                      } catch (err: any) {
                                        showToast(err.message);
                                      }
                                    }}
                                    className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <BadgeCheck className="w-3.5 h-3.5" />
                                    <span>Brend & Logotipni Tasdiqlash (✓)</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      try {
                                        await apiFetch(`/api/admin/restaurants/${rest.id}/brand-review`, {
                                          method: "POST",
                                          body: JSON.stringify({
                                            action: "reject",
                                            note: brandRejectNotes[rest.id] || undefined,
                                          }),
                                        });
                                        showToast("Ariza rad etildi");
                                        loadAllAdminData("restaurants");
                                      } catch (err: any) {
                                        showToast(err.message);
                                      }
                                    }}
                                    className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold rounded-lg cursor-pointer"
                                  >
                                    Rad
                                  </button>
                                </div>
                              </div>
                            )}

                            {/* Timestamps summary */}
                            <div className="text-[11px] text-slate-500 space-y-0.5 tabular-nums">
                              {rest.brandSubmittedAt && (
                                <div>
                                  Ariza vaqti:{" "}
                                  <span className="text-slate-700">
                                    {new Date(rest.brandSubmittedAt).toLocaleString("uz-UZ")}
                                  </span>
                                </div>
                              )}
                              {rest.brandReviewedAt && (
                                <div>
                                  Ko&apos;rib chiqilgan:{" "}
                                  <span className="text-emerald-700 font-medium">
                                    {new Date(rest.brandReviewedAt).toLocaleString("uz-UZ")}
                                  </span>
                                </div>
                              )}
                              <div>
                                Yaratilgan:{" "}
                                <span>{new Date(rest.createdAt).toLocaleDateString("uz-UZ")}</span>
                                {rest.phone ? ` · ${rest.phone}` : ""}
                              </div>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/restaurants/${rest.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({ isVerified: !rest.isVerified }),
                                      });
                                      showToast(
                                        !rest.isVerified
                                          ? "Galochka (✓) berildi"
                                          : "Galochka olib tashlandi"
                                      );
                                      loadAllAdminData("restaurants");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                    rest.isVerified
                                      ? "bg-sky-50 border-sky-200 text-sky-700"
                                      : "bg-slate-50 border-slate-200 text-slate-600"
                                  }`}
                                >
                                  <BadgeCheck className="w-3.5 h-3.5" />
                                  <span>{rest.isVerified ? "Tasdiqlangan ✓" : "✓ Berish"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/restaurants/${rest.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({
                                          acceptsCustomAiCakes: !rest.acceptsCustomAiCakes,
                                        }),
                                      });
                                      showToast(
                                        !rest.acceptsCustomAiCakes
                                          ? "AI maxsus tort qabuli YOQILDI"
                                          : "AI maxsus tort qabuli O'CHIRILDI"
                                      );
                                      loadAllAdminData("restaurants");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                    rest.acceptsCustomAiCakes
                                      ? "bg-amber-50 border-amber-200 text-[#5B2E10]"
                                      : "bg-slate-50 border-slate-200 text-slate-500"
                                  }`}
                                >
                                  <Sparkles className="w-3.5 h-3.5" />
                                  <span>AI Tort: {rest.acceptsCustomAiCakes ? "ON" : "OFF"}</span>
                                </button>
                                {typeof rest.latitude === "number" && typeof rest.longitude === "number" && (
                                  <span className="px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10.5px] font-semibold inline-flex items-center gap-1">
                                    <MapPin className="w-3 h-3" />
                                    Xarita
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingRestaurantId(rest.id);
                                    setRestForm({
                                      name: rest.name || "",
                                      slug: rest.slug || "",
                                      partnerCategory: rest.partnerCategory || "Restoran",
                                      description: rest.description || "",
                                      address: rest.address || "",
                                      pickupAddressNote: rest.pickupAddressNote || "",
                                      latitude: typeof rest.latitude === "number" ? rest.latitude : null,
                                      longitude: typeof rest.longitude === "number" ? rest.longitude : null,
                                      phone: rest.phone || "",
                                      specialtiesText: Array.isArray(rest.specialties)
                                        ? rest.specialties.join(", ")
                                        : "",
                                      ownerTelegramId: rest.ownerTelegramId || "",
                                      partnerTelegramUsername: rest.partnerTelegramUsername || "",
                                      ownerUserId: rest.ownerUserId ? String(rest.ownerUserId) : "",
                                      notifyTelegramOnLink: true,
                                      loginUsername: rest.loginUsername || "",
                                      loginPassword: "",
                                      legalName: rest.legalName || "",
                                      stirInn: rest.stirInn || "",
                                      mfo: rest.mfo || "",
                                      bankAccount: rest.bankAccount || "",
                                      ownerName: rest.ownerName || "",
                                      ownerPhone: rest.ownerPhone || "",
                                      vatRate: String(rest.vatRate ?? 0),
                                      isVerified: Boolean(rest.isVerified),
                                      acceptsCustomAiCakes: Boolean(rest.acceptsCustomAiCakes),
                                      prepCapacity: String(rest.prepCapacity || 10),
                                      rating: String(rest.rating || "4.9"),
                                      customDomain: rest.customDomain || "",
                                      customDomainTargetMode:
                                        rest.customDomainTargetMode === "cabinet"
                                          ? "cabinet"
                                          : "storefront",
                                      isActive: rest.isActive !== false,
                                    });
                                  }}
                                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Tahrirlash</span>
                                </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  await apiFetch(`/api/admin/restaurants/${rest.id}`, {
                                    method: "DELETE",
                                  });
                                  showToast("Restoran o'chirildi");
                                  loadAllAdminData("restaurants");
                                }}
                                className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                                aria-label="O'chirish"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 4C. PARTNER FINANCIAL SETTLEMENTS & PAYOUTS SECTION */}
          {section === "payouts" && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900">
                    Hamkorlar bilan Moliyaviy Hisob-Kitob Reestri
                  </h2>
                  <p className="text-xs text-slate-500">
                    Savdo aylanmasi, platforma komissiyasi va o&apos;tkazilgan to&apos;lovlar balansi
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadProfessionalCsv({
                      filename: `sweetmarket-hamkor-balanslari-${new Date().toISOString().slice(0, 10)}.csv`,
                      title: "SWEETMARKET — HAMKORLAR MOLIYAVIY HISOB-KITOB REESTRI",
                      organization: "SweetMarket Moliya Bo'limi",
                      filterSummary: "Joriy balans va o'tkazmalar holati",
                      columns: [
                        { header: "Hamkor", type: "text", value: (s) => s.restaurantName },
                        { header: "Yuridik nomi", type: "text", value: (s) => s.legalName || "-" },
                        { header: "STIR (INN)", type: "code", value: (s) => s.stirInn || "-" },
                        { header: "MFO", type: "code", value: (s) => s.mfo || "-" },
                        { header: "Hisob raqami (H/R)", type: "code", value: (s) => s.bankAccount || "-" },
                        { header: "QQS (%)", type: "percent", value: (s) => Number(s.vatRate || 0) },
                        {
                          header: "Buyurtmalar (ta)",
                          type: "integer",
                          sum: true,
                          value: (s) => Number(s.ordersCount || 0),
                        },
                        {
                          header: "Jami savdo (so'm)",
                          type: "currency",
                          sum: true,
                          value: (s) => Number(s.grossSales || 0),
                        },
                        {
                          header: "Platforma haqi (so'm)",
                          type: "currency",
                          sum: true,
                          value: (s) => Number(s.platformFees || 0),
                        },
                        {
                          header: "Hamkor sof ulushi (so'm)",
                          type: "currency",
                          sum: true,
                          value: (s) => Number(s.netOwedTotal || 0),
                        },
                        {
                          header: "O'tkazilgan (so'm)",
                          type: "currency",
                          sum: true,
                          value: (s) => Number(s.paidTotal || 0),
                        },
                        {
                          header: "Qoldiq qarzdorlik (so'm)",
                          type: "currency",
                          sum: true,
                          value: (s) => Number(s.balanceDue || 0),
                        },
                      ],
                      rows: payoutSummaries,
                    });
                    showToast("Hamkor hisob-kitob reestri CSV fayliga eksport qilindi");
                  }}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Reestr CSV</span>
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Hamkor / Yuridik Shaxs</th>
                        <th className="px-4 py-3 text-right">Buyurtmalar</th>
                        <th className="px-4 py-3 text-right">Jami Savdo</th>
                        <th className="px-4 py-3 text-right">Platforma haqi</th>
                        <th className="px-4 py-3 text-right">Hamkor ulushi</th>
                        <th className="px-4 py-3 text-right">To&apos;langan</th>
                        <th className="px-4 py-3 text-right">Qoldiq qarzdorlik</th>
                        <th className="px-4 py-3 text-right">Amal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payoutSummaries.map((s) => (
                        <tr key={s.restaurantId} className="hover:bg-slate-50">
                          <td className="px-4 py-3">
                            <div className="font-bold text-slate-900">{s.restaurantName}</div>
                            <div className="text-[11px] text-slate-500">
                              {s.legalName} {s.stirInn ? `· STIR: ${s.stirInn}` : ""}
                            </div>
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">{s.ordersCount}</td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums">
                            {Number(s.grossSales || 0).toLocaleString()} so&apos;m
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-500">
                            {Number(s.platformFees || 0).toLocaleString()} so&apos;m
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                            {Number(s.netOwedTotal || 0).toLocaleString()} so&apos;m
                          </td>
                          <td className="px-4 py-3 text-right font-mono text-emerald-700 font-semibold tabular-nums">
                            {Number(s.paidTotal || 0).toLocaleString()} so&apos;m
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-[#5B2E10] tabular-nums">
                            {Number(s.balanceDue || 0).toLocaleString()} so&apos;m
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => {
                                setPayoutModalTarget(s);
                                setPayoutAmountInput(String(Math.max(0, Number(s.balanceDue || 0))));
                                setPayoutNoteInput("");
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold cursor-pointer"
                            >
                              To&apos;lov qayd etish
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2">
                  <span className="font-bold text-xs text-slate-800">
                    O&apos;tkazilgan To&apos;lovlar Tarixi ({payoutRecords.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      downloadProfessionalCsv({
                        filename: `sweetmarket-otkazmalar-tarixi-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: "SWEETMARKET — HAMKORLARGA O'TKAZILGAN TO'LOVLAR JURNALI",
                        organization: "SweetMarket Moliya Bo'limi",
                        columns: [
                          { header: "ID", type: "integer", value: (p) => p.id },
                          { header: "To'lov sanasi", type: "date", value: (p) => p.paidAt || p.createdAt },
                          { header: "Hamkor", type: "text", value: (p) => p.restaurantName },
                          { header: "Hisob davri", type: "text", value: (p) => p.periodLabel || "-" },
                          { header: "To'lov usuli", type: "text", value: (p) => p.paymentMethod || "-" },
                          { header: "Hujjat / Izoh", type: "text", value: (p) => p.referenceNote || p.note || "-" },
                          {
                            header: "O'tkazilgan summa (so'm)",
                            type: "currency",
                            sum: true,
                            value: (p) => Number(p.amount || 0),
                          },
                        ],
                        rows: payoutRecords,
                      });
                      showToast("O'tkazmalar tarixi CSV fayliga eksport qilindi");
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>O&apos;tkazmalar CSV</span>
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-2.5">Sana</th>
                        <th className="px-4 py-2.5">Hamkor</th>
                        <th className="px-4 py-2.5">Davr</th>
                        <th className="px-4 py-2.5">To&apos;lov usuli</th>
                        <th className="px-4 py-2.5">Izoh</th>
                        <th className="px-4 py-2.5 text-right">Summa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {payoutRecords.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-400">
                            Hozircha to&apos;lovlar qayd etilmagan
                          </td>
                        </tr>
                      ) : (
                        payoutRecords.map((p) => (
                          <tr key={p.id}>
                            <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 tabular-nums">
                              {new Date(p.createdAt).toLocaleString("uz-UZ")}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-slate-900">{p.restaurantName}</td>
                            <td className="px-4 py-2.5 text-slate-600">{p.periodLabel}</td>
                            <td className="px-4 py-2.5 text-slate-700">{p.paymentMethod}</td>
                            <td className="px-4 py-2.5 text-slate-500">{p.referenceNote || "-"}</td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-700 tabular-nums">
                              {Number(p.amount || 0).toLocaleString()} so&apos;m
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4D. FINANCIAL MONITORING, NET PROFIT & TAX SYSTEM */}
          {section === "monitoring" && (
            <div className="space-y-6">
              {/* Top Filter & Controls */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                    {[
                      { id: "today" as const, label: "Bugun" },
                      { id: "7d" as const, label: "7 kun" },
                      { id: "30d" as const, label: "30 kun" },
                      { id: "month" as const, label: "Ushbu oy" },
                      { id: "all" as const, label: "Barchasi" },
                      { id: "custom" as const, label: "Sana" },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setMonitoringPeriod(p.id);
                          refreshMonitoring(p.id, monitoringStatusMode, monitoringFrom, monitoringTo);
                        }}
                        className={`px-3 py-1.5 rounded-md font-semibold cursor-pointer transition ${
                          monitoringPeriod === p.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  {monitoringPeriod === "custom" && (
                    <div className="flex items-center gap-1.5 text-xs">
                      <input
                        type="date"
                        value={monitoringFrom}
                        onChange={(e) => setMonitoringFrom(e.target.value)}
                        className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                      <span className="text-slate-400">—</span>
                      <input
                        type="date"
                        value={monitoringTo}
                        onChange={(e) => setMonitoringTo(e.target.value)}
                        className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          refreshMonitoring("custom", monitoringStatusMode, monitoringFrom, monitoringTo)
                        }
                        className="px-3 py-1.5 bg-[#5B2E10] text-white rounded-lg font-semibold cursor-pointer"
                      >
                        Ko&apos;rish
                      </button>
                    </div>
                  )}

                  <select
                    value={monitoringStatusMode}
                    onChange={(e) => {
                      const val = e.target.value as "active" | "paid";
                      setMonitoringStatusMode(val);
                      refreshMonitoring(monitoringPeriod, val, monitoringFrom, monitoringTo);
                    }}
                    className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700"
                  >
                    <option value="active">Barcha faol zakazlar</option>
                    <option value="paid">Faqat to&apos;langan / yetkazilgan</option>
                  </select>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMonitoringConfig((v) => !v)}
                    className="px-3 py-2 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[#5B2E10] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    <span>Foyda & Soliq Stavkasi</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const rows = monitoringData?.orders || [];
                      const periodLabels: Record<string, string> = {
                        today: "Bugun",
                        "7d": "So'nggi 7 kun",
                        "30d": "So'nggi 30 kun",
                        month: "Ushbu oy",
                        all: "Barcha davr",
                        custom: `${monitoringFrom || "-"} dan ${monitoringTo || "-"} gacha`,
                      };
                      const summary = monitoringData?.summary || {};
                      downloadProfessionalCsv({
                        filename: `sweetmarket-oborot-soliq-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: "SWEETMARKET — OBOROT MONITORINGI, SOF FOYDA VA SOLIQ HISOBOTI",
                        organization: "SweetMarket Buxgalteriya & Tahlil",
                        filterSummary: `Davr: ${periodLabels[monitoringPeriod] || monitoringPeriod} | Rejim: ${
                          monitoringStatusMode === "paid"
                            ? "Faqat to'langan / yetkazilgan"
                            : "Barcha faol buyurtmalar"
                        }`,
                        metadata: [
                          {
                            label: "Soliqqa tortiladigan baza",
                            value:
                              settings?.turnoverTaxBase === "gross"
                                ? "Jami aylanma (GMV)"
                                : "Platforma komissiyasi (Hamkor ulushi soliqsiz)",
                          },
                          {
                            label: "Oborot solig'i stavkasi",
                            value: `${Number(settings?.turnoverTaxPercent ?? 4)}% (${
                              settings?.turnoverTaxName || "Aylanma solig'i"
                            })`,
                          },
                          {
                            label: "Jami GMV (ekran bo'yicha)",
                            value: `${Number(summary.grossTurnover || 0).toLocaleString()} so'm`,
                          },
                          {
                            label: "Sof foyda (soliqdan keyin)",
                            value: `${Number(summary.netProfit || 0).toLocaleString()} so'm`,
                          },
                        ],
                        columns: [
                          { header: "Buyurtma №", type: "code", value: (o: any) => o.orderNumber },
                          { header: "Sana va vaqt", type: "date", value: (o: any) => o.createdAt },
                          { header: "Hamkor", type: "text", value: (o: any) => o.restaurantName },
                          { header: "Hamkor toifasi", type: "text", value: (o: any) => o.partnerCategory || "-" },
                          {
                            header: "Jami Savdo GMV (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.grossTurnover || 0),
                          },
                          {
                            header: "Hamkor haqqi soliqsiz (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.partnerShare || 0),
                          },
                          {
                            header: "Platforma komissiyasi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.platformCut || 0),
                          },
                          {
                            header: "Aylanma solig'i (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.turnoverTax || 0),
                          },
                          {
                            header: "Qo'shimcha soliq (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.extraTaxes || 0),
                          },
                          {
                            header: "Jami soliq (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.totalTaxes || 0),
                          },
                          {
                            header: "Sof foyda (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o: any) => Number(o.netProfit || 0),
                          },
                          {
                            header: "To'lov holati",
                            type: "text",
                            value: (o: any) => formatPaymentStatusUz(o.paymentStatus),
                          },
                          {
                            header: "Buyurtma holati",
                            type: "text",
                            value: (o: any) => formatOrderStatusUz(o.status),
                          },
                        ],
                        rows,
                      });
                      showToast("Oborot va soliq hisoboti CSV fayliga eksport qilindi");
                    }}
                    className="px-3.5 py-2 bg-[#5B2E10] hover:bg-[#462109] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Hisobot CSV</span>
                  </button>
                </div>
              </div>

              {/* Inline Quick Settings for Profit Margin & Taxes */}
              {showMonitoringConfig && settings && (
                <div className="bg-amber-50/50 border border-amber-200 rounded-xl p-5 space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Tezkor Foyda Kesish va Soliqlar Sozlamasi
                      </h3>
                      <p className="text-[11px] text-slate-600">
                        Bu yerda kiritilgan foiz/summa va soliqlar barcha monitoring hisob-kitoblarida darhol qo&apos;llanadi.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSection("settings")}
                      className="text-xs font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                    >
                      To&apos;liq Sozlamalarga o&apos;tish →
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Platforma Foyda Kesish Usuli
                      </label>
                      <select
                        value={settings.platformCommissionMode || "percent"}
                        onChange={(e) =>
                          setSettings({ ...settings, platformCommissionMode: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-semibold"
                      >
                        <option value="percent">Oborotdan foiz (%)</option>
                        <option value="fixed">Har buyurtmadan aniq summa (so&apos;m)</option>
                        <option value="both">Foiz (%) + Aniq summa (so&apos;m)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Foyda Foizi (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={80}
                        value={settings.platformCommissionPercent ?? 5}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            platformCommissionPercent: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Aniq Summa (so&apos;m / zakaz)
                      </label>
                      <input
                        type="number"
                        min={0}
                        value={settings.platformCommissionFixed ?? 0}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            platformCommissionFixed: Number(e.target.value),
                          })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg tabular-nums font-bold"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Asosiy Soliq Nomi
                      </label>
                      <input
                        type="text"
                        value={settings.turnoverTaxName ?? "Aylanma (oborot) solig'i"}
                        onChange={(e) =>
                          setSettings({ ...settings, turnoverTaxName: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Oborot Solig&apos;i Stavkasi (%)
                      </label>
                      <input
                        type="number"
                        step="0.1"
                        min={0}
                        max={60}
                        value={settings.turnoverTaxPercent ?? 4}
                        onChange={(e) =>
                          setSettings({ ...settings, turnoverTaxPercent: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg tabular-nums font-bold"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        Soliq Hisoblash Bazasi
                      </label>
                      <select
                        value={settings.turnoverTaxBase || "platform_commission"}
                        onChange={(e) =>
                          setSettings({ ...settings, turnoverTaxBase: e.target.value })
                        }
                        className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-semibold"
                      >
                        <option value="platform_commission">
                          Faqat bizning komissiyadan (Restoran haqqisiz)
                        </option>
                        <option value="gross_turnover">
                          Jami mijoz to&apos;lovidan (GMV — Restoran haqqi bilan)
                        </option>
                      </select>
                    </div>
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiFetch("/api/admin/settings", {
                            method: "PATCH",
                            body: JSON.stringify({
                              platformCommissionMode: settings.platformCommissionMode,
                              platformCommissionPercent: settings.platformCommissionPercent,
                              platformCommissionFixed: settings.platformCommissionFixed,
                              turnoverTaxName: settings.turnoverTaxName,
                              turnoverTaxPercent: settings.turnoverTaxPercent,
                              turnoverTaxBase: settings.turnoverTaxBase,
                              extraTaxesJson: settings.extraTaxesJson || [],
                            }),
                          });
                          setSettings(res.settings);
                          showToast("Foyda va soliq stavkalari yangilandi!");
                          await refreshMonitoring();
                        } catch (err: any) {
                          showToast(err.message);
                        }
                      }}
                      className="px-4 py-2 bg-[#5B2E10] text-white font-semibold rounded-lg cursor-pointer"
                    >
                      Saqlash va Qayta Hisoblash
                    </button>
                  </div>
                </div>
              )}

              {/* 4 KPI Summary Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Umumiy Savdo (GMV)
                  </p>
                  <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">
                    {Number(monitoringData?.summary?.grossTurnover || 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Restoranlar haqqi (soliqsiz):{" "}
                    {Number(monitoringData?.summary?.partnerShareTotal || 0).toLocaleString()} so&apos;m
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      Bizning Oborot (Komissiya)
                    </p>
                    <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-[#5B2E10]">
                      {monitoringData?.config?.platformCommissionMode === "fixed"
                        ? `${Number(monitoringData?.config?.platformCommissionFixed || 0).toLocaleString()} so'm`
                        : monitoringData?.config?.platformCommissionMode === "both"
                        ? `${monitoringData?.config?.platformCommissionPercent || 0}% + ${Number(
                            monitoringData?.config?.platformCommissionFixed || 0
                          ).toLocaleString()}`
                        : `${monitoringData?.config?.platformCommissionPercent ?? 5}%`}
                    </span>
                  </div>
                  <p className="text-2xl font-bold text-[#5B2E10] mt-1 tabular-nums">
                    {Number(monitoringData?.summary?.platformRevenue || 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    {monitoringData?.summary?.ordersCount || 0} ta zakaz · Soliqqa tortiladigan baza
                  </p>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    {monitoringData?.config?.turnoverTaxBase === "gross_turnover"
                      ? "Jami Soliqlar (GMV Baza)"
                      : "Soliqlar (Faqat Komissiyadan)"}
                  </p>
                  <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
                    -{Number(monitoringData?.summary?.totalTaxes || 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                    Oborot solig&apos;i:{" "}
                    {Number(monitoringData?.summary?.turnoverTaxTotal || 0).toLocaleString()} · Qo&apos;shimcha:{" "}
                    {Number(monitoringData?.summary?.extraTaxesTotal || 0).toLocaleString()}
                  </p>
                </div>

                <div
                  className={`rounded-xl p-4 border ${
                    Number(monitoringData?.summary?.netProfit || 0) >= 0
                      ? "bg-emerald-50/70 border-emerald-200"
                      : "bg-rose-50 border-rose-200"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-800">
                      Sof Foyda (Net Profit)
                    </p>
                    <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 text-[10.5px] font-bold text-emerald-800 tabular-nums">
                      {monitoringData?.summary?.profitMarginPercent ?? 0}%
                    </span>
                  </div>
                  <p
                    className={`text-2xl font-bold mt-1 tabular-nums ${
                      Number(monitoringData?.summary?.netProfit || 0) >= 0
                        ? "text-emerald-800"
                        : "text-rose-700"
                    }`}
                  >
                    {Number(monitoringData?.summary?.netProfit || 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-emerald-800/80 mt-1">
                    Formula: Bizning komissiya − Soliqlar
                  </p>
                </div>
              </div>

              {/* Taxes Breakdown + Partner Category Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Soliqlar Tizimi Kesimi
                    </h3>
                    {monitoringLoading && (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />
                    )}
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Soliq nomi</th>
                        <th className="px-4 py-2.5">Stavka</th>
                        <th className="px-4 py-2.5">Baza</th>
                        <th className="px-4 py-2.5 text-right">Summa</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(monitoringData?.taxBreakdown || []).map((tx: any) => (
                        <tr key={tx.id}>
                          <td className="px-4 py-2.5 font-semibold text-slate-900">{tx.name}</td>
                          <td className="px-4 py-2.5 font-mono text-slate-700">
                            {tx.type === "fixed"
                              ? `${Number(tx.rate).toLocaleString()} so'm/zakaz`
                              : `${tx.rate}%`}
                          </td>
                          <td className="px-4 py-2.5 text-slate-500">
                            {tx.base === "gross_turnover"
                              ? "Jami savdo (GMV)"
                              : "Bizning komissiya"}
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-rose-700 tabular-nums">
                            {Number(tx.totalAmount || 0).toLocaleString()} so&apos;m
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Pishiriqchi, Restoran va Sexchilar Kesimi
                    </h3>
                  </div>
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Toifa</th>
                        <th className="px-4 py-2.5">Zakaz</th>
                        <th className="px-4 py-2.5 text-right">Savdo (GMV)</th>
                        <th className="px-4 py-2.5 text-right">Komissiya</th>
                        <th className="px-4 py-2.5 text-right">Sof foyda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(monitoringData?.byCategory || []).length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                            Tanlangan davrda buyurtmalar yo&apos;q
                          </td>
                        </tr>
                      ) : (
                        (monitoringData?.byCategory || []).map((c: any) => (
                          <tr key={c.category}>
                            <td className="px-4 py-2.5 font-bold text-slate-900">{c.category}</td>
                            <td className="px-4 py-2.5 tabular-nums text-slate-600">
                              {c.ordersCount}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                              {Number(c.grossTurnover || 0).toLocaleString()} so&apos;m
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#5B2E10] font-semibold">
                              {Number(c.platformRevenue || 0).toLocaleString()} so&apos;m
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-700">
                              {Number(c.netProfit || 0).toLocaleString()} so&apos;m
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Per-order Profit & Tax Ledger */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Buyurtmalar Bo&apos;yicha Foyda va Soliq Jurnali
                  </h3>
                  <span className="text-[11px] text-slate-400">Oxirgi 150 ta buyurtma</span>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-[11px] uppercase text-slate-500">
                      <tr>
                        <th className="px-4 py-2.5">Zakaz</th>
                        <th className="px-4 py-2.5">Hamkor & Toifa</th>
                        <th className="px-4 py-2.5 text-right">Jami (GMV)</th>
                        <th className="px-4 py-2.5 text-right">Restoran Haqqi</th>
                        <th className="px-4 py-2.5 text-right">Komissiyamiz</th>
                        <th className="px-4 py-2.5 text-right">Soliq</th>
                        <th className="px-4 py-2.5 text-right">Sof Foyda</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(monitoringData?.orders || []).length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                            Tanlangan davrda buyurtmalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        (monitoringData?.orders || []).map((ord: any) => (
                          <tr key={ord.id}>
                            <td className="px-4 py-2.5">
                              <span className="font-mono font-bold text-slate-900 block">
                                {ord.orderNumber}
                              </span>
                              <span className="text-[10.5px] text-slate-400">
                                {new Date(ord.createdAt).toLocaleDateString("uz-UZ")} ·{" "}
                                {ord.paymentStatus === "paid" ? "To'langan" : "Kutilmoqda"}
                              </span>
                            </td>
                            <td className="px-4 py-2.5">
                              <span className="font-semibold text-slate-900 block">
                                {ord.restaurantName}
                              </span>
                              <span className="text-[10.5px] text-slate-500">
                                {ord.partnerCategory}
                              </span>
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-500">
                              {Number(ord.grossTurnover || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-700">
                              {Number(ord.partnerShare || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-[#5B2E10] font-semibold">
                              +{Number(ord.platformCut || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono tabular-nums text-rose-600">
                              -{Number(ord.totalTaxes || 0).toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums text-emerald-700">
                              {Number(ord.netProfit || 0).toLocaleString()} so&apos;m
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 5. AI CAKES ARIZALARI & NARXLASH SECTION */}
          {section === "ai_cakes" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
                  {[
                    { id: "all", label: "Barchasi" },
                    { id: "pending_quote", label: "Narx Kutilmoqda" },
                    { id: "quoted", label: "Tasdiqlangan" },
                    { id: "generated", label: "Yangi Dizayn" },
                    { id: "ordered", label: "Buyurtma" },
                    { id: "rejected", label: "Rad Etilgan" },
                  ].map((tab) => {
                    const count =
                      tab.id === "all"
                        ? aiCakes.length
                        : aiCakes.filter((c) => (c.quoteStatus || "generated") === tab.id).length;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAiCakeStatusFilter(tab.id)}
                        className={`px-3 py-1.5 font-semibold rounded-md transition cursor-pointer ${
                          aiCakeStatusFilter === tab.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab.label} ({count})
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-[11px] text-slate-500">
                    Telegram bot buyrug&apos;i: <code className="bg-slate-100 px-1.5 py-0.5 rounded font-mono">/narx &lt;ID&gt; &lt;summa&gt; [vaqt]</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const filteredCakes = aiCakes.filter(
                        (c) => aiCakeStatusFilter === "all" || (c.quoteStatus || "generated") === aiCakeStatusFilter
                      );
                      downloadProfessionalCsv({
                        filename: `sweetmarket-ai-tort-arizalari-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: "SWEETMARKET — AI TORT STUDIYASI ARIZALARI",
                        organization: "SweetMarket Admin CRM",
                        filterSummary: `Holat: ${
                          aiCakeStatusFilter === "all" ? "Barchasi" : formatQuoteStatusUz(aiCakeStatusFilter)
                        }`,
                        columns: [
                          { header: "Ariza ID", type: "integer", value: (c) => c.id },
                          { header: "Sana", type: "date", value: (c) => c.createdAt },
                          { header: "Ta'm", type: "text", value: (c) => c.flavor },
                          { header: "Hajm", type: "text", value: (c) => c.size },
                          { header: "Bezak", type: "text", value: (c) => c.topping },
                          { header: "Tadbir", type: "text", value: (c) => c.occasion },
                          { header: "Biriktirilgan hamkor", type: "text", value: (c) => c.matchedRestaurantName || "Tanlanmagan" },
                          {
                            header: "Min. taxmin (so'm)",
                            type: "currency",
                            value: (c) => Number(c.estimatedMinPrice || 0),
                          },
                          {
                            header: "Max. taxmin (so'm)",
                            type: "currency",
                            value: (c) => Number(c.estimatedMaxPrice || 0),
                          },
                          {
                            header: "Tasdiqlangan narx (so'm)",
                            type: "currency",
                            sum: true,
                            value: (c) => Number(c.ownerQuotedPrice || 0),
                          },
                          { header: "Tayyorlash muddati", type: "text", value: (c) => c.ownerPrepTime || "-" },
                          {
                            header: "Holat",
                            type: "text",
                            value: (c) => formatQuoteStatusUz(c.quoteStatus || "generated"),
                          },
                          { header: "Tavsif / Prompt", type: "text", value: (c) => c.prompt || "-" },
                        ],
                        rows: filteredCakes,
                      });
                      showToast("AI tort arizalari CSV fayliga eksport qilindi");
                    }}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV Eksport</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {aiCakes.filter(
                  (c) => aiCakeStatusFilter === "all" || (c.quoteStatus || "generated") === aiCakeStatusFilter
                ).length === 0 ? (
                  <div className="col-span-full bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-400">
                    Ushbu bo&apos;limda AI tort arizalari topilmadi.
                  </div>
                ) : (
                  aiCakes
                    .filter(
                      (c) =>
                        aiCakeStatusFilter === "all" || (c.quoteStatus || "generated") === aiCakeStatusFilter
                    )
                    .map((cake) => {
                      const qStatus = cake.quoteStatus || "generated";
                      return (
                        <div
                          key={cake.id}
                          className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                        >
                          <div className="h-48 bg-slate-100 relative overflow-hidden">
                            {cake.imageUrl ? (
                              <img
                                src={cake.imageUrl}
                                alt={cake.flavor}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-slate-400 text-xs">
                                Rasm saqlanmagan
                              </div>
                            )}
                            <span
                              className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full text-[10px] font-bold shadow-xs ${
                                qStatus === "pending_quote"
                                  ? "bg-amber-500 text-white"
                                  : qStatus === "quoted"
                                  ? "bg-emerald-600 text-white"
                                  : qStatus === "rejected"
                                  ? "bg-rose-600 text-white"
                                  : qStatus === "ordered"
                                  ? "bg-sky-600 text-white"
                                  : "bg-slate-900/80 text-white"
                              }`}
                            >
                              #{cake.id} ·{" "}
                              {qStatus === "pending_quote"
                                ? "Narx Kutilmoqda"
                                : qStatus === "quoted"
                                ? "Tasdiqlangan"
                                : qStatus === "rejected"
                                ? "Rad Etilgan"
                                : qStatus === "ordered"
                                ? "Buyurtma"
                                : "Yangi"}
                            </span>
                          </div>
                          <div className="p-4 flex-1 flex flex-col justify-between space-y-3 text-xs">
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <h3 className="text-sm font-bold text-slate-900">
                                  {cake.flavor} · {cake.size}
                                </h3>
                                {cake.ownerQuotedPrice ? (
                                  <span className="font-mono font-bold text-emerald-700 tabular-nums">
                                    {Number(cake.ownerQuotedPrice).toLocaleString()} so&apos;m
                                  </span>
                                ) : (
                                  <span className="font-mono text-[11px] font-semibold text-amber-700 tabular-nums">
                                    ~{Number(cake.estimatedMinPrice || 0).toLocaleString()}–
                                    {Number(cake.estimatedMaxPrice || 0).toLocaleString()}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-500">
                                Bezak: {cake.topping} · {cake.occasion}
                              </p>
                              <div className="p-2 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                                <div className="font-semibold text-slate-800 flex items-center gap-1.5">
                                  <Store className="w-3.5 h-3.5 text-[#6F3A17]" />
                                  <span>Restoran: {cake.matchedRestaurantName || "Tanlanmagan"}</span>
                                </div>
                                {cake.aiMatchReason && (
                                  <p className="text-[11px] text-slate-600">{cake.aiMatchReason}</p>
                                )}
                              </div>
                              {cake.prompt && (
                                <p className="text-slate-600 line-clamp-2">
                                  <span className="font-semibold">Izoh:</span> {cake.prompt}
                                </p>
                              )}
                              {toSafeHref(cake.referenceImageUrl) && (
                                <div className="p-2 bg-amber-50/70 border border-amber-200 rounded-lg flex items-center gap-2.5">
                                  <img
                                    src={toSafeHref(cake.referenceImageUrl)!}
                                    alt="Mijoz namunasi"
                                    referrerPolicy="no-referrer"
                                    className="w-11 h-11 rounded-md object-cover border border-amber-200 shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[11px] font-semibold text-amber-950">
                                      Mijoz yuklagan namuna
                                    </div>
                                    <a
                                      href={toSafeHref(cake.referenceImageUrl)!}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B2E10] hover:underline"
                                    >
                                      <span>To&apos;liq ochish</span>
                                      <ExternalLink className="w-3 h-3" />
                                    </a>
                                  </div>
                                </div>
                              )}
                              <div className="text-[11px] text-slate-500">
                                Mijoz: {cake.creatorName} {cake.creatorPhone ? `(${cake.creatorPhone})` : ""}
                              </div>
                            </div>

                            <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setQuoteTargetCake(cake);
                                  setQuotePriceInput(
                                    cake.ownerQuotedPrice
                                      ? String(cake.ownerQuotedPrice)
                                      : String(cake.estimatedMaxPrice || 260000)
                                  );
                                  setQuotePrepInput(cake.ownerPrepTime || "2–3 soat");
                                  setQuoteNoteInput(cake.ownerNote || "");
                                  setQuoteRestaurantInput(
                                    cake.matchedRestaurantId ? String(cake.matchedRestaurantId) : ""
                                  );
                                }}
                                className="flex-1 px-3 py-2 rounded-lg bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold cursor-pointer"
                              >
                                {cake.ownerQuotedPrice ? "Narxni Yangilash" : "Narx Qo'yish"}
                              </button>
                              <button
                                type="button"
                                onClick={async () => {
                                  try {
                                    await apiFetch(`/api/admin/ai-cakes/${cake.id}/publish`, {
                                      method: "POST",
                                      body: JSON.stringify({}),
                                    });
                                    showToast("AI tort asosiy katalogga chiqarildi!");
                                    loadAllAdminData("ai_cakes");
                                  } catch (err: any) {
                                    showToast(err.message);
                                  }
                                }}
                                className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer"
                              >
                                Katalogga
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })
                )}
              </div>
            </div>
          )}

          {/* 5B. BIDIRECTIONAL CUSTOMER SUPPORT CHAT SECTION */}
          {section === "chats" && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 h-[calc(100vh-145px)] min-h-[540px]">
              {/* Left Thread Directory */}
              <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col min-h-0">
                <div className="p-3.5 border-b border-slate-200 space-y-2.5">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={chatSearch}
                      onChange={(e) => setChatSearch(e.target.value)}
                      placeholder="Mijoz ismi, @username yoki ID..."
                      className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-[11px] font-semibold">
                    {[
                      { id: "all", label: "Barchasi" },
                      { id: "open", label: "Ochiq" },
                      { id: "closed", label: "Yopiq" },
                    ].map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setChatStatusFilter(tab.id as "all" | "open" | "closed")}
                        className={`flex-1 py-1.5 rounded-md cursor-pointer transition ${
                          chatStatusFilter === tab.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
                  {chatThreads
                    .filter((t) => chatStatusFilter === "all" || t.status === chatStatusFilter)
                    .filter((t) => {
                      const q = chatSearch.toLowerCase().trim();
                      if (!q) return true;
                      return (
                        String(t.customerName || "").toLowerCase().includes(q) ||
                        String(t.customerUsername || "").toLowerCase().includes(q) ||
                        String(t.telegramId || "").includes(q)
                      );
                    })
                    .map((thread) => {
                      const selected = selectedChatThread?.id === thread.id;
                      const unread = Number(thread.unreadAdminCount || 0);
                      return (
                        <button
                          key={thread.id}
                          type="button"
                          onClick={() => openChatThread(thread)}
                          className={`w-full text-left px-4 py-3 flex items-start justify-between gap-3 transition cursor-pointer ${
                            selected ? "bg-amber-50/70 border-l-2 border-l-[#5B2E10]" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-xs text-slate-900 truncate">
                                {thread.customerName || "Mijoz"}
                              </span>
                              <span
                                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                                  thread.status === "open"
                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                    : "bg-slate-100 text-slate-500 border-slate-200"
                                }`}
                              >
                                {thread.status === "open" ? "Ochiq" : "Yopiq"}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {thread.lastMessagePreview || "Suhbat boshlandi"}
                            </p>
                          </div>
                          <div className="text-right shrink-0 space-y-1">
                            <div className="text-[10px] text-slate-400 tabular-nums">
                              {thread.lastMessageAt
                                ? new Date(thread.lastMessageAt).toLocaleTimeString("uz-UZ", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })
                                : ""}
                            </div>
                            {unread > 0 && (
                              <span className="inline-block px-1.5 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold tabular-nums">
                                {unread}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}

                  {chatThreads.length === 0 && (
                    <div className="p-8 text-center text-xs text-slate-400">
                      Hozircha Telegram bot orqali yozilgan chat murojaatlari yo&apos;q.
                    </div>
                  )}
                </div>
              </div>

              {/* Right Conversation Stream & Composer */}
              <div className="lg:col-span-8 flex flex-col min-h-0 bg-slate-50/50">
                {!selectedChatThread ? (
                  <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
                    <MessageSquare className="w-8 h-8 text-slate-300" />
                    <p className="text-sm font-semibold text-slate-700">
                      Mijoz suhbatini tanlang
                    </p>
                    <p className="text-xs text-slate-500 max-w-sm">
                      Mijozlar Telegram botda /chat orqali yuborgan matn va rasmlar shu yerda hamda
                      Admin Telegram chatida bir vaqtda ko&apos;rinadi.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="px-5 py-3.5 bg-white border-b border-slate-200 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {selectedChatThread.customerName}
                          </h3>
                          <span className="text-[11px] font-mono text-slate-400">
                            #CHAT-{selectedChatThread.id}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          {selectedChatThread.customerUsername
                            ? `@${selectedChatThread.customerUsername} · `
                            : ""}
                          Telegram ID: {selectedChatThread.telegramId}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          const nextStatus =
                            selectedChatThread.status === "open" ? "closed" : "open";
                          try {
                            const res = await apiFetch(
                              `/api/admin/chats/${selectedChatThread.id}/status`,
                              {
                                method: "PATCH",
                                body: JSON.stringify({ status: nextStatus }),
                              }
                            );
                            setSelectedChatThread(res.thread);
                            setChatThreads((prev) =>
                              prev.map((t) => (t.id === res.thread.id ? res.thread : t))
                            );
                            showToast(
                              nextStatus === "closed" ? "Suhbat yopildi" : "Suhbat qayta ochildi"
                            );
                          } catch (err: any) {
                            showToast(err.message);
                          }
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                          selectedChatThread.status === "open"
                            ? "bg-slate-100 hover:bg-slate-200 text-slate-700 border-slate-200"
                            : "bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border-emerald-200"
                        }`}
                      >
                        {selectedChatThread.status === "open" ? "Suhbatni Yopish" : "Qayta Ochish"}
                      </button>
                    </div>

                    <div className="flex-1 overflow-y-auto p-5 space-y-3">
                      {loadingChatMessages ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          Xabarlar yuklanmoqda...
                        </div>
                      ) : chatMessages.length === 0 ? (
                        <div className="py-10 text-center text-xs text-slate-400">
                          Ushbu suhbatda hali xabarlar yo&apos;q.
                        </div>
                      ) : (
                        chatMessages.map((msg) => {
                          const isAdminMsg = msg.senderType === "admin";
                          return (
                            <div
                              key={msg.id}
                              className={`flex ${isAdminMsg ? "justify-end" : "justify-start"}`}
                            >
                              <div
                                className={`max-w-[78%] rounded-xl px-3.5 py-2.5 text-xs space-y-1.5 ${
                                  isAdminMsg
                                    ? "bg-[#5B2E10] text-white"
                                    : "bg-white border border-slate-200 text-slate-800"
                                }`}
                              >
                                <div
                                  className={`flex items-center justify-between gap-4 text-[10px] ${
                                    isAdminMsg ? "text-amber-200" : "text-slate-400"
                                  }`}
                                >
                                  <span className="font-semibold">{msg.senderName}</span>
                                  <span className="tabular-nums">
                                    {msg.createdAt
                                      ? new Date(msg.createdAt).toLocaleTimeString("uz-UZ", {
                                          hour: "2-digit",
                                          minute: "2-digit",
                                        })
                                      : ""}
                                  </span>
                                </div>
                                {msg.photoUrl && (
                                  <img
                                    src={msg.photoUrl}
                                    alt="Chat media"
                                    referrerPolicy="no-referrer"
                                    className="max-h-56 w-auto rounded-lg object-cover border border-black/10"
                                  />
                                )}
                                {msg.messageText && (
                                  <p className="whitespace-pre-wrap leading-relaxed">
                                    {msg.messageText}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>

                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!chatReplyInput.trim() && !chatReplyPhotoUrl) return;
                        setIsSendingChatReply(true);
                        try {
                          const res = await apiFetch(
                            `/api/admin/chats/${selectedChatThread.id}/reply`,
                            {
                              method: "POST",
                              body: JSON.stringify({
                                text: chatReplyInput.trim(),
                                photoUrl: chatReplyPhotoUrl,
                              }),
                            }
                          );
                          setChatMessages((prev) => [...prev, res.message]);
                          setChatReplyInput("");
                          setChatReplyPhotoUrl(null);
                          loadAllAdminData("chats");
                        } catch (err: any) {
                          showToast(err.message || "Javob yuborib bo'lmadi");
                        } finally {
                          setIsSendingChatReply(false);
                        }
                      }}
                      className="p-3.5 bg-white border-t border-slate-200 space-y-2"
                    >
                      {chatReplyPhotoUrl && (
                        <div className="flex items-center gap-2 text-xs bg-slate-50 border border-slate-200 rounded-lg p-2">
                          <img
                            src={chatReplyPhotoUrl}
                            alt="Biriktirilgan rasm"
                            className="w-10 h-10 rounded object-cover"
                          />
                          <span className="flex-1 text-slate-600 truncate">
                            Rasm biriktirildi
                          </span>
                          <button
                            type="button"
                            onClick={() => setChatReplyPhotoUrl(null)}
                            className="p-1 text-slate-500 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={isUploadingBlob}
                          onClick={() => chatFileRef.current?.click()}
                          className="p-2.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
                          title="Rasm biriktirish"
                        >
                          <ImagePlus className="w-4 h-4" />
                        </button>
                        <input
                          value={chatReplyInput}
                          onChange={(e) => setChatReplyInput(e.target.value)}
                          placeholder="Mijozga javob yozing (Telegram botga darhol boradi)..."
                          className="flex-1 px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                        />
                        <button
                          type="submit"
                          disabled={isSendingChatReply || (!chatReplyInput.trim() && !chatReplyPhotoUrl)}
                          className="px-4 py-2.5 rounded-lg bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isSendingChatReply ? "..." : "Yuborish"}</span>
                        </button>
                      </div>
                    </form>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 6. MARKETING (PROMOS & BANNERS) SECTION */}
          {section === "marketing" && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Promo Codes Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-slate-900">Promokodlar Boshqaruvi</h2>
                  <button
                    type="button"
                    onClick={() => {
                      downloadProfessionalCsv({
                        filename: `sweetmarket-promokodlar-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: "SWEETMARKET — PROMOKODLAR VA AKSIYALAR REESTRI",
                        organization: "SweetMarket Marketing",
                        columns: [
                          { header: "Kod", type: "code", value: (pr) => pr.code },
                          { header: "Tavsif", type: "text", value: (pr) => pr.title },
                          {
                            header: "Chegirma turi",
                            type: "text",
                            value: (pr) =>
                              pr.discountType === "percent"
                                ? "Foiz (%)"
                                : pr.discountType === "bonus_coins"
                                ? "Bonus tanga (so'm)"
                                : "Qat'iy chegirma (so'm)",
                          },
                          { header: "Qiymati", type: "number", value: (pr) => Number(pr.value || 0) },
                          {
                            header: "Min. buyurtma (so'm)",
                            type: "currency",
                            value: (pr) => Number(pr.minOrderAmount || 0),
                          },
                          {
                            header: "Ishlatilgan (ta)",
                            type: "integer",
                            sum: true,
                            value: (pr) => Number(pr.usedCount || 0),
                          },
                          {
                            header: "Limit (ta)",
                            type: "integer",
                            sum: true,
                            value: (pr) => Number(pr.maxUses || 0),
                          },
                          { header: "Faol", type: "boolean", value: (pr) => Boolean(pr.isActive) },
                        ],
                        rows: promos,
                      });
                      showToast("Promokodlar CSV fayliga eksport qilindi");
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-slate-700 bg-slate-50 border border-slate-200 hover:bg-slate-100 rounded-md inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>CSV</span>
                  </button>
                </div>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiFetch("/api/admin/promos", {
                        method: "POST",
                        body: JSON.stringify({
                          code: promoForm.code,
                          title: promoForm.title,
                          discountType: promoForm.discountType,
                          value: Number(promoForm.value),
                          minOrderAmount: Number(promoForm.minOrderAmount),
                          maxUses: Number(promoForm.maxUses),
                        }),
                      });
                      setPromoForm({
                        code: "",
                        title: "",
                        discountType: "bonus_coins",
                        value: "25000",
                        minOrderAmount: "0",
                        maxUses: "200",
                      });
                      showToast("Promokod yaratildi!");
                      loadAllAdminData("marketing");
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="grid grid-cols-2 gap-2.5 pb-4 border-b border-slate-200"
                >
                  <input
                    required
                    value={promoForm.code}
                    onChange={(e) => setPromoForm((p) => ({ ...p, code: e.target.value.toUpperCase() }))}
                    placeholder="Kod (masalan: SWEET30)"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg font-mono"
                  />
                  <input
                    required
                    value={promoForm.title}
                    onChange={(e) => setPromoForm((p) => ({ ...p, title: e.target.value }))}
                    placeholder="Tavsifi"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <select
                    value={promoForm.discountType}
                    onChange={(e) => setPromoForm((p) => ({ ...p, discountType: e.target.value }))}
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="bonus_coins">Bonus tanga (so'm)</option>
                    <option value="percent">Foiz chegirma (%)</option>
                    <option value="fixed">Qat'iy chegirma (so'm)</option>
                  </select>
                  <input
                    required
                    type="number"
                    value={promoForm.value}
                    onChange={(e) => setPromoForm((p) => ({ ...p, value: e.target.value }))}
                    placeholder="Qiymati"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                  />
                  <input
                    type="number"
                    value={promoForm.minOrderAmount}
                    onChange={(e) => setPromoForm((p) => ({ ...p, minOrderAmount: e.target.value }))}
                    placeholder="Min buyurtma"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 bg-[#5B2E10] text-white text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    + Promokod Yaratish
                  </button>
                </form>

                <div className="space-y-2.5">
                  {promos.map((pr) => (
                    <div
                      key={pr.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-mono font-bold text-slate-900">
                          {pr.code}{" "}
                          <span className="font-sans font-normal text-slate-500">
                            · {pr.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {pr.discountType === "percent"
                            ? `${pr.value}% chegirma`
                            : `${Number(pr.value).toLocaleString()} so'm`}{" "}
                          · Ishlatildi: {pr.usedCount}/{pr.maxUses}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin/promos/${pr.id}`, {
                                method: "PATCH",
                                body: JSON.stringify({ isActive: !pr.isActive }),
                              });
                              await loadAllAdminData("marketing");
                            } catch (err: any) {
                              showToast(err?.message || "Promokodni yangilab bo'lmadi");
                            }
                          }}
                          className={`px-2 py-1 rounded border text-[11px] font-semibold cursor-pointer ${
                            pr.isActive
                              ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                              : "text-slate-500 bg-white border-slate-200"
                          }`}
                        >
                          {pr.isActive ? "Faol" : "O'chiq"}
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await apiFetch(`/api/admin/promos/${pr.id}`, { method: "DELETE" });
                              setPromos((prev) => prev.filter((item) => item.id !== pr.id));
                              showToast("Promokod o'chirildi");
                              await loadAllAdminData("marketing");
                            } catch (err: any) {
                              showToast(err?.message || "Promokodni o'chirib bo'lmadi");
                            }
                          }}
                          className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          aria-label="O'chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Home Screen Banners Card */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Bosh Sahifa Taklif Bannerlari</h2>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      await apiFetch("/api/admin/banners", {
                        method: "POST",
                        body: JSON.stringify(bannerForm),
                      });
                      setBannerForm({
                        title: "",
                        subtitle: "",
                        discountLabel: "20% Chegirma",
                        ctaText: "Ko'rish",
                        promoCode: "",
                        imageUrl: "/src/assets/images/product_chocolates_1796101392911.jpg",
                      });
                      showToast("Banner qo'shildi!");
                      loadAllAdminData("marketing");
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="space-y-2.5 pb-4 border-b border-slate-200"
                >
                  <div className="grid grid-cols-2 gap-2.5">
                    <input
                      required
                      value={bannerForm.title}
                      onChange={(e) => setBannerForm((b) => ({ ...b, title: e.target.value }))}
                      placeholder="Banner sarlavhasi"
                      className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <input
                      required
                      value={bannerForm.discountLabel}
                      onChange={(e) =>
                        setBannerForm((b) => ({ ...b, discountLabel: e.target.value }))
                      }
                      placeholder="Aksiya belgisi (masalan: 25% Chegirma)"
                      className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <input
                    required
                    value={bannerForm.subtitle}
                    onChange={(e) => setBannerForm((b) => ({ ...b, subtitle: e.target.value }))}
                    placeholder="Qisqa tavsif matni"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      value={bannerForm.imageUrl}
                      onChange={(e) => setBannerForm((b) => ({ ...b, imageUrl: e.target.value }))}
                      placeholder="Rasm URL"
                      className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => bannerFileRef.current?.click()}
                      className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-xs font-semibold rounded-lg flex items-center gap-1 cursor-pointer"
                    >
                      <ImagePlus className="w-3.5 h-3.5" />
                      <span>Blob</span>
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-[#5B2E10] text-white text-xs font-semibold rounded-lg cursor-pointer"
                    >
                      + Qo'shish
                    </button>
                  </div>
                </form>

                <div className="space-y-2.5">
                  {banners.map((bn) => (
                    <div
                      key={bn.id}
                      className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={bn.imageUrl}
                          alt={bn.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-10 rounded object-cover border border-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-900 truncate">{bn.title}</div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {bn.discountLabel} · {bn.subtitle}
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch(`/api/admin/banners/${bn.id}`, { method: "DELETE" });
                            setBanners((prev) => prev.filter((item) => item.id !== bn.id));
                            showToast("Banner o'chirildi");
                            await loadAllAdminData("marketing");
                          } catch (err: any) {
                            showToast(err?.message || "Bannerni o'chirib bo'lmadi");
                          }
                        }}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer shrink-0"
                        aria-label="O'chirish"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* 7. VERCEL BLOB MEDIA SECTION */}
          {section === "media" && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {["all", "product", "custom_cake", "avatar", "banner", "general"].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setMediaFilter(p)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition cursor-pointer ${
                        mediaFilter === p
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {p === "all" ? "Barchasi" : p}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={isUploadingBlob}
                  onClick={() => mediaFileRef.current?.click()}
                  className="px-4 py-2 bg-[#5B2E10] text-white text-xs font-semibold rounded-lg flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <ImagePlus className="w-4 h-4" />
                  <span>{isUploadingBlob ? "Yuklanmoqda..." : "Blob ga Rasm Yuklash"}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
                {mediaFiles
                  .filter((m) => mediaFilter === "all" || m.purpose === mediaFilter)
                  .map((file) => (
                    <div
                      key={file.id}
                      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col"
                    >
                      <img
                        src={file.blobUrl}
                        alt={file.fileName}
                        referrerPolicy="no-referrer"
                        className="w-full h-36 object-cover bg-slate-100"
                      />
                      <div className="p-3 text-xs space-y-2 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="font-semibold text-slate-800 truncate">{file.fileName}</div>
                          <div className="text-[11px] text-slate-400 tabular-nums">
                            {file.purpose} · {Math.round((file.sizeBytes || 0) / 1024)} KB
                          </div>
                        </div>
                        <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(file.blobUrl);
                              showToast("URL nusxalandi");
                            }}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Nusxa</span>
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await apiFetch(`/api/admin/media/${file.id}`, { method: "DELETE" });
                              showToast("Blob fayli o'chirildi");
                              loadAllAdminData("media");
                            }}
                            className="text-rose-600 hover:text-rose-700 cursor-pointer"
                            aria-label="O'chirish"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {section === "presentation" && (
            <AdminPresentationStudio apiFetch={apiFetch} />
          )}

          {section === "mail" && (
            <AdminMailWorkspace
              apiFetch={apiFetch}
              onUnreadCountChange={setMailUnreadCount}
              isFullscreen={false}
              onToggleFullscreen={() => toggleMailFullscreen(true)}
            />
          )}

          {/* 8. SETTINGS, SECURITY (2FA) & TELEGRAM BOT SECTION */}
          {section === "settings" && (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              {/* Store Settings Form */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <h2 className="text-sm font-bold text-slate-900">Do'kon, Keshbek va Yetkazib Berish Sozlamalari</h2>
                {settings && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const rawSlots =
                          slotsInputText ??
                          (Array.isArray(settings.selfDeliveryTimeSlots)
                            ? settings.selfDeliveryTimeSlots.join(", ")
                            : "09:00 – 12:00, 12:00 – 15:00, 15:00 – 18:00, 18:00 – 21:00, 21:00 – 23:00");
                        const parsedSlots = rawSlots
                          .split(",")
                          .map((s: string) => s.trim())
                          .filter(Boolean);
                        const res = await apiFetch("/api/admin/settings", {
                          method: "PATCH",
                          body: JSON.stringify({
                            ...settings,
                            selfDeliveryTimeSlots: parsedSlots.length ? parsedSlots : undefined,
                          }),
                        });
                        setSettings(res.settings);
                        setSlotsInputText(null);
                        showToast("Sozlamalar saqlandi!");
                      } catch (err: any) {
                        showToast(err.message);
                      }
                    }}
                    className="space-y-3 text-xs"
                  >
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Do'kon nomi</label>
                        <input
                          value={settings.storeName || ""}
                          onChange={(e) => setSettings({ ...settings, storeName: e.target.value })}
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Qo'llab-quvvatlash telefoni</label>
                        <input
                          value={settings.supportPhone || ""}
                          onChange={(e) =>
                            setSettings({ ...settings, supportPhone: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Ish vaqti</label>
                        <input
                          value={settings.workingHours || ""}
                          onChange={(e) =>
                            setSettings({ ...settings, workingHours: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">AI Rasm Modeli</label>
                        <select
                          value={settings.aiImageModel || "black-forest-labs/FLUX.1-schnell"}
                          onChange={(e) =>
                            setSettings({ ...settings, aiImageModel: e.target.value })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          <option value="black-forest-labs/FLUX.1-schnell">
                            Runware / Stability / FLUX.1 Schnell
                          </option>
                          <option value="black-forest-labs/FLUX.1-dev">
                            FLUX.1 Dev (Fotorealistik Studio)
                          </option>
                          <option value="gpt-image-2.5-flare">
                            OpenAI GPT Image 2.5
                          </option>
                        </select>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Tez (Ekspress) yetkazish
                        </label>
                        <input
                          type="number"
                          value={settings.expressDeliveryFee ?? 35000}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              expressDeliveryFee: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          O&apos;rtacha (Standart) yetkazish
                        </label>
                        <input
                          type="number"
                          value={settings.standardDeliveryFee ?? settings.deliveryFee ?? 15000}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              standardDeliveryFee: Number(e.target.value),
                              deliveryFee: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Loob (Rejali) yetkazish
                        </label>
                        <input
                          type="number"
                          value={settings.slowDeliveryFee ?? 8000}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              slowDeliveryFee: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Bepul chegara (O&apos;rtacha/Loob)
                        </label>
                        <input
                          type="number"
                          value={settings.freeDeliveryThreshold ?? 200000}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              freeDeliveryThreshold: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Xizmat haqi (%)
                        </label>
                        <input
                          type="number"
                          value={settings.serviceFeePercent ?? 5}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              serviceFeePercent: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Xizmat haqi limiti (max)
                        </label>
                        <input
                          type="number"
                          value={settings.serviceFeeMax ?? 35000}
                          onChange={(e) =>
                            setSettings({
                              ...settings,
                              serviceFeeMax: Number(e.target.value),
                            })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">Keshbek (%)</label>
                        <input
                          type="number"
                          value={settings.cashbackPercent ?? 5}
                          onChange={(e) =>
                            setSettings({ ...settings, cashbackPercent: Number(e.target.value) })
                          }
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                        />
                      </div>
                    </div>

                    {/* O'zim olib ketaman bonusi & O'zimiz yetkazamiz standarti */}
                    <div className="pt-3 border-t border-slate-200 space-y-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        O&apos;zim olib ketaman bonusi va O&apos;zimiz yetkazamiz standarti
                      </p>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-emerald-800 mb-1">
                            O&apos;zim olib ketaman bonusi (so&apos;m — mijozga sovg&apos;a)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={settings.pickupBonusAmount ?? 3400}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                pickupBonusAmount: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-full px-3 py-2 bg-emerald-50/50 border border-emerald-200 rounded-lg tabular-nums font-semibold text-emerald-950"
                          />
                          <p className="text-[10.5px] text-slate-500 mt-1">
                            Mijoz o&apos;zi olib ketsa yetkazish 0 so&apos;m va hisobiga ushbu bonus qo&apos;shiladi.
                          </p>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            O&apos;zimiz yetkazish (Vaqtli) tarifi (so&apos;m)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={settings.scheduledDeliveryFee ?? 12000}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                scheduledDeliveryFee: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                          />
                        </div>
                      </div>

                      {/* Admin-Controlled Secure Welcome Bonus */}
                      <div className="p-3 bg-amber-50/50 border border-amber-200 rounded-xl space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-bold text-slate-900">
                              Yangi Foydalanuvchilar uchun Xush Kelibsiz Bonusi
                            </div>
                            <p className="text-[11px] text-slate-600">
                              45,000 standart bonus olib tashlandi. Bonus faqat siz yoqsangiz, tasdiqlangan
                              yangi Telegram hisoblariga 1 marta xavfsiz beriladi.
                            </p>
                          </div>
                          <label className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-white border border-amber-200 font-semibold text-slate-800 cursor-pointer shrink-0">
                            <input
                              type="checkbox"
                              checked={Boolean(settings.welcomeBonusEnabled)}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  welcomeBonusEnabled: e.target.checked,
                                })
                              }
                            />
                            <span>{settings.welcomeBonusEnabled ? "Yoqilgan" : "O'chirilgan"}</span>
                          </label>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Xush kelibsiz bonusi miqdori (so&apos;m, 0 – 1,000,000)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1000000}
                              value={settings.welcomeBonusAmount ?? 0}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  welcomeBonusAmount: Math.max(
                                    0,
                                    Math.min(1000000, Math.round(Number(e.target.value || 0)))
                                  ),
                                })
                              }
                              className="w-full px-3 py-2 bg-white border border-amber-200 rounded-lg tabular-nums font-bold text-slate-900"
                            />
                          </div>
                          <button
                            type="button"
                            disabled={isResettingLegacyBonus}
                            onClick={async () => {
                              setIsResettingLegacyBonus(true);
                              try {
                                const res = await apiFetch(
                                  "/api/admin/settings/reset-legacy-welcome-bonus",
                                  { method: "POST" }
                                );
                                showToast(
                                  `${Number(res.clearedCount || 0)} ta buyurtmasiz hisobdan eski 45,000 bonus 0 ga tushirildi!`
                                );
                              } catch (err: any) {
                                showToast(err.message);
                              } finally {
                                setIsResettingLegacyBonus(false);
                              }
                            }}
                            className="px-3 py-2 bg-white hover:bg-rose-50 border border-rose-200 text-rose-700 font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            {isResettingLegacyBonus
                              ? "Tozalanmoqda..."
                              : "Eski 45,000 bonuslarni 0 ga tushirish"}
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Tayyor tort min (daq)
                          </label>
                          <input
                            type="number"
                            min={15}
                            max={180}
                            value={settings.readyCakeMinMinutes ?? 45}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                readyCakeMinMinutes: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-emerald-50/40 border border-emerald-200 rounded-lg tabular-nums font-semibold text-emerald-950"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Maxsus tort min (soat)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={72}
                            value={settings.selfDeliveryMinHours ?? 3}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                selfDeliveryMinHours: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Standart oyna (soat)
                          </label>
                          <input
                            type="number"
                            min={3}
                            max={72}
                            value={settings.selfDeliveryStandardHoursMax ?? 24}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                selfDeliveryStandardHoursMax: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Max oldindan (kun)
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            value={settings.selfDeliveryMaxDays ?? 10}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                selfDeliveryMaxDays: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block font-semibold text-slate-600 mb-1">
                          Mijoz tanlaydigan vaqt oraliqlari (vergul bilan ajrating)
                        </label>
                        <input
                          type="text"
                          value={
                            slotsInputText ??
                            (Array.isArray(settings.selfDeliveryTimeSlots)
                              ? settings.selfDeliveryTimeSlots.join(", ")
                              : "09:00 – 12:00, 12:00 – 15:00, 15:00 – 18:00, 18:00 – 21:00, 21:00 – 23:00")
                          }
                          onChange={(e) => setSlotsInputText(e.target.value)}
                          placeholder="09:00 – 12:00, 12:00 – 15:00, 15:00 – 18:00, 18:00 – 21:00"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                        />
                      </div>
                    </div>
                    {/* Platforma Foyda (Komissiya) va Soliqlar Tizimi */}
                    <div className="pt-4 border-t border-slate-200 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#5B2E10]">
                          Monitoring: Platforma Foyda Kesishi & Soliqlar Tizimi
                        </p>
                        <button
                          type="button"
                          onClick={() => setSection("monitoring")}
                          className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                        >
                          Monitoringni ochish →
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Oborotdan foyda olish usuli
                          </label>
                          <select
                            value={settings.platformCommissionMode || "percent"}
                            onChange={(e) =>
                              setSettings({ ...settings, platformCommissionMode: e.target.value })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                          >
                            <option value="percent">Foiz (%) kesish</option>
                            <option value="fixed">Aniq summa (so&apos;m)</option>
                            <option value="both">Foiz (%) + Aniq summa</option>
                          </select>
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Platforma foyda foizi (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={80}
                            value={settings.platformCommissionPercent ?? 5}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                platformCommissionPercent: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-amber-50/40 border border-amber-200 rounded-lg tabular-nums font-bold"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Har zakazdan aniq summa (so&apos;m)
                          </label>
                          <input
                            type="number"
                            min={0}
                            value={settings.platformCommissionFixed ?? 0}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                platformCommissionFixed: Math.max(0, Number(e.target.value)),
                              })
                            }
                            className="w-full px-3 py-2 bg-amber-50/40 border border-amber-200 rounded-lg tabular-nums font-bold"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Asosiy soliq nomi
                          </label>
                          <input
                            type="text"
                            value={settings.turnoverTaxName ?? "Aylanma (oborot) solig'i"}
                            onChange={(e) =>
                              setSettings({ ...settings, turnoverTaxName: e.target.value })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Oborot solig&apos;i (%)
                          </label>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            max={60}
                            value={settings.turnoverTaxPercent ?? 4}
                            onChange={(e) =>
                              setSettings({
                                ...settings,
                                turnoverTaxPercent: Number(e.target.value),
                              })
                            }
                            className="w-full px-3 py-2 bg-rose-50/40 border border-rose-200 rounded-lg tabular-nums font-bold"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-600 mb-1">
                            Soliq bazasi
                          </label>
                          <select
                            value={settings.turnoverTaxBase || "platform_commission"}
                            onChange={(e) =>
                              setSettings({ ...settings, turnoverTaxBase: e.target.value })
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                          >
                            <option value="platform_commission">
                              Faqat bizning komissiyadan (Restoran haqqisiz)
                            </option>
                            <option value="gross_turnover">
                              Jami mijoz to&apos;lovidan (GMV)
                            </option>
                          </select>
                        </div>
                      </div>

                      {/* Custom Extra Taxes List */}
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-2.5">
                        <p className="text-[11px] font-bold text-slate-700">
                          Qo&apos;shimcha Soliqlar / Majburiy To&apos;lovlar (QQS, Daromad solig&apos;i, Ekquiring)
                        </p>
                        {Array.isArray(settings.extraTaxesJson) &&
                          settings.extraTaxesJson.length > 0 && (
                            <div className="space-y-1.5">
                              {settings.extraTaxesJson.map((tx: any) => (
                                <div
                                  key={tx.id}
                                  className="flex flex-wrap items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-3 py-1.5"
                                >
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="checkbox"
                                      checked={tx.isActive !== false}
                                      onChange={(e) => {
                                        const next = (settings.extraTaxesJson || []).map((x: any) =>
                                          x.id === tx.id
                                            ? { ...x, isActive: e.target.checked }
                                            : x
                                        );
                                        setSettings({ ...settings, extraTaxesJson: next });
                                      }}
                                    />
                                    <span className="font-semibold text-slate-900">{tx.name}</span>
                                    <span className="font-mono text-[11px] text-rose-700 font-bold">
                                      {tx.type === "fixed"
                                        ? `${Number(tx.rate).toLocaleString()} so'm/zakaz`
                                        : `${tx.rate}%`}
                                    </span>
                                    <span className="text-[10.5px] text-slate-500">
                                      ({tx.base === "gross_turnover" ? "Jami GMVdan" : "Komissiyamizdan"})
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = (settings.extraTaxesJson || []).filter(
                                        (x: any) => x.id !== tx.id
                                      );
                                      setSettings({ ...settings, extraTaxesJson: next });
                                    }}
                                    className="text-rose-600 hover:text-rose-800 p-1 cursor-pointer"
                                    aria-label="O'chirish"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}

                        <div className="grid grid-cols-1 sm:grid-cols-6 gap-2 pt-1">
                          <input
                            type="text"
                            value={newTaxDraft.name}
                            onChange={(e) =>
                              setNewTaxDraft((p) => ({ ...p, name: e.target.value }))
                            }
                            placeholder="Soliq nomi (masalan: QQS)"
                            className="sm:col-span-2 px-2.5 py-1.5 bg-white border border-slate-200 rounded-md"
                          />
                          <select
                            value={newTaxDraft.type}
                            onChange={(e) =>
                              setNewTaxDraft((p) => ({
                                ...p,
                                type: e.target.value as "percent" | "fixed",
                              }))
                            }
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                          >
                            <option value="percent">Foiz (%)</option>
                            <option value="fixed">Aniq (so&apos;m)</option>
                          </select>
                          <select
                            value={newTaxDraft.base}
                            onChange={(e) =>
                              setNewTaxDraft((p) => ({
                                ...p,
                                base: e.target.value as "gross_turnover" | "platform_commission",
                              }))
                            }
                            disabled={newTaxDraft.type === "fixed"}
                            className="px-2 py-1.5 bg-white border border-slate-200 rounded-md disabled:opacity-50"
                          >
                            <option value="platform_commission">Komissiyadan</option>
                            <option value="gross_turnover">Jami GMVdan</option>
                          </select>
                          <input
                            type="number"
                            step="0.1"
                            min={0}
                            value={newTaxDraft.rate}
                            onChange={(e) =>
                              setNewTaxDraft((p) => ({ ...p, rate: e.target.value }))
                            }
                            placeholder="Stavka"
                            className="px-2.5 py-1.5 bg-white border border-slate-200 rounded-md tabular-nums"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const cleanName = newTaxDraft.name.trim();
                              if (!cleanName) {
                                showToast("Soliq nomini kiriting");
                                return;
                              }
                              const nextList = [
                                ...(Array.isArray(settings.extraTaxesJson)
                                  ? settings.extraTaxesJson
                                  : []),
                                {
                                  id: `tax_${Date.now().toString(36)}`,
                                  name: cleanName,
                                  type: newTaxDraft.type,
                                  rate: Number(newTaxDraft.rate || 0),
                                  base: newTaxDraft.base,
                                  isActive: true,
                                },
                              ];
                              setSettings({ ...settings, extraTaxesJson: nextList });
                              setNewTaxDraft({
                                name: "",
                                type: "percent",
                                rate: "1",
                                base: "platform_commission",
                              });
                            }}
                            className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-md inline-flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Qo&apos;shish</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <button
                      type="submit"
                      className="px-4 py-2 bg-[#5B2E10] text-white font-semibold rounded-lg cursor-pointer"
                    >
                      Sozlamalarni Saqlash
                    </button>
                  </form>
                )}

                {/* Security, Login OTP Channels & TOTP 2FA Authenticator Card */}
                <div className="pt-5 border-t border-slate-200 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <QrCode className="w-4 h-4 text-[#5B2E10]" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Kirish OTP Himoyasi, 2FA Authenticator va Parol Xavfsizligi
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          dashboard?.security?.loginOtpEnabled || dashboard?.security?.totpEnabled
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}
                      >
                        {dashboard?.security?.loginOtpEnabled || dashboard?.security?.totpEnabled
                          ? `Kirish OTP Faol (${
                              dashboard?.security?.loginOtpMethod === "both"
                                ? "Telegram + Authenticator"
                                : dashboard?.security?.loginOtpMethod === "telegram"
                                ? "Telegram Bot"
                                : "Google Authenticator"
                            })`
                          : "OTP Ulanmagan"}
                      </span>
                    </div>
                  </div>

                  {/* Login OTP Method Selector */}
                  {isMasterAdmin && (
                    <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                      <div className="font-bold text-slate-800">
                        Kirishda OTP So&apos;rash Usuli (2-Bosqichli Tasdiqlash):
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Har safar Admin CRM ga parol bilan kirilganda qaysi tasdiqlash kodi so&apos;ralishini tanlang:
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={isTogglingLoginOtp || !dashboard?.security?.telegramOtpAvailable}
                          onClick={() => handleToggleAdminLoginOtp("telegram")}
                          className={`px-3 py-2 rounded-lg font-semibold border cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 ${
                            dashboard?.security?.loginOtpEnabled &&
                            dashboard?.security?.loginOtpMethod === "telegram"
                              ? "bg-sky-600 text-white border-sky-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Telegram Bot OTP</span>
                        </button>
                        <button
                          type="button"
                          disabled={isTogglingLoginOtp || !dashboard?.security?.totpEnabled}
                          onClick={() => handleToggleAdminLoginOtp("totp")}
                          className={`px-3 py-2 rounded-lg font-semibold border cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 ${
                            dashboard?.security?.loginOtpEnabled &&
                            dashboard?.security?.loginOtpMethod === "totp"
                              ? "bg-indigo-600 text-white border-indigo-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Google Authenticator</span>
                        </button>
                        <button
                          type="button"
                          disabled={
                            isTogglingLoginOtp ||
                            !dashboard?.security?.totpEnabled ||
                            !dashboard?.security?.telegramOtpAvailable
                          }
                          onClick={() => handleToggleAdminLoginOtp("both")}
                          className={`px-3 py-2 rounded-lg font-semibold border cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-50 ${
                            dashboard?.security?.loginOtpEnabled &&
                            dashboard?.security?.loginOtpMethod === "both"
                              ? "bg-emerald-600 text-white border-emerald-600"
                              : "bg-white text-slate-700 border-slate-200 hover:bg-slate-100"
                          }`}
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Ikkalasi ham (Telegram + Authenticator)</span>
                        </button>

                        {(dashboard?.security?.loginOtpEnabled || dashboard?.security?.totpEnabled) && (
                          <button
                            type="button"
                            onClick={() => {
                              setOtpDisableMode("all");
                              setOtpDisablePassword("");
                              setOtpDisableCode("");
                              setOtpDisableModalOpen(true);
                            }}
                            className="px-3 py-2 rounded-lg font-semibold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer ml-auto"
                          >
                            Kirish OTP ni O&apos;chirish
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  <p className="text-slate-500 leading-relaxed">
                    Google Authenticator yoki Authy ilovangizni ulang. Kalitni QR kod orqali skanerlashingiz yoki
                    to&apos;g&apos;ridan-to&apos;g&apos;ri Admin Telegram botingizga yuborishingiz mumkin. Yangi QR kod yaratish mavjud
                    faol 2FA ni tasdiqlanmaguncha o&apos;chirmaydi.
                  </p>

                  {totpFeedback && (
                    <div
                      className={`p-3 rounded-lg border text-xs font-medium ${
                        totpFeedback.type === "error"
                          ? "bg-rose-50 border-rose-200 text-rose-800"
                          : totpFeedback.type === "success"
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                          : "bg-sky-50 border-sky-200 text-sky-800"
                      }`}
                    >
                      {totpFeedback.text}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={isSettingUpTotp}
                      onClick={async () => {
                        setIsSettingUpTotp(true);
                        setTotpFeedback(null);
                        try {
                          const res = await apiFetch("/api/admin/auth/totp/setup", {
                            method: "POST",
                            body: JSON.stringify({ sendToTelegram: false }),
                          });
                          setTotpSetupData(res);
                          setTotpEnableCode("");
                          setTotpFeedback({
                            type: "info",
                            text: "Yangi 2FA QR kod yaratildi. Google Authenticator ilovasida skanerlang va 6 xonali kodni kiriting.",
                          });
                          showToast("2FA QR kodi yaratildi");
                        } catch (err: any) {
                          const msg = err?.message || "2FA QR kodini yaratib bo'lmadi.";
                          setTotpFeedback({ type: "error", text: msg });
                          showToast(msg);
                        } finally {
                          setIsSettingUpTotp(false);
                        }
                      }}
                      className="px-3 py-2 bg-slate-900 text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      {isSettingUpTotp ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <QrCode className="w-3.5 h-3.5" />
                      )}
                      <span>2FA QR Yaratish</span>
                    </button>

                    <button
                      type="button"
                      disabled={isSettingUpTotp}
                      onClick={async () => {
                        setIsSettingUpTotp(true);
                        setTotpFeedback(null);
                        try {
                          const res = await apiFetch("/api/admin/auth/totp/setup", {
                            method: "POST",
                            body: JSON.stringify({ sendToTelegram: true }),
                          });
                          setTotpSetupData(res);
                          setTotpEnableCode("");
                          if (res.telegramSent) {
                            const msg = `2FA kaliti Admin Telegram botingizga (${res.maskedRecipient || "Telegram"}) yuborildi!`;
                            setTotpFeedback({ type: "success", text: msg });
                            showToast(msg);
                          } else {
                            const msg =
                              res.telegramError ||
                              "QR yaratildi, lekin Telegramga yuborib bo'lmadi. QR kodni to'g'ridan-to'g'ri skanerlang.";
                            setTotpFeedback({ type: "info", text: msg });
                            showToast(msg);
                          }
                        } catch (err: any) {
                          const msg = err?.message || "2FA kalitini yaratishda xatolik.";
                          setTotpFeedback({ type: "error", text: msg });
                          showToast(msg);
                        } finally {
                          setIsSettingUpTotp(false);
                        }
                      }}
                      className="px-3 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>QR + Telegram Botga Kalit Yuborish</span>
                    </button>

                    {dashboard?.security?.totpEnabled && isMasterAdmin && (
                      <button
                        type="button"
                        onClick={() => {
                          setOtpDisableMode("totp_only");
                          setOtpDisablePassword("");
                          setOtpDisableCode("");
                          setOtpDisableModalOpen(true);
                        }}
                        className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-semibold rounded-lg cursor-pointer"
                      >
                        Authenticator 2FA ni O&apos;chirish
                      </button>
                    )}
                  </div>

                  {totpSetupData && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        const cleanCode = totpEnableCode.replace(/\D/g, "").slice(0, 6);
                        if (cleanCode.length !== 6) {
                          setTotpFeedback({
                            type: "error",
                            text: "6 xonali Authenticator kodini to'liq kiriting.",
                          });
                          return;
                        }
                        setIsVerifyingTotp(true);
                        setTotpFeedback(null);
                        try {
                          await apiFetch("/api/admin/auth/totp/verify-enable", {
                            method: "POST",
                            body: JSON.stringify({ code: cleanCode }),
                          });
                          setTotpEnableCode("");
                          setTotpSetupData(null);
                          setOtpConnectPromptDismissed(true);
                          setTotpFeedback({
                            type: "success",
                            text: "2FA Authenticator muvaffaqiyatli bog'landi va faollashtirildi!",
                          });
                          showToast("2FA Authenticator muvaffaqiyatli faollashtirildi!");
                          await loadAllAdminData("settings");
                        } catch (err: any) {
                          const msg = err?.message || "2FA kodini tasdiqlab bo'lmadi.";
                          setTotpFeedback({ type: "error", text: msg });
                          showToast(msg);
                        } finally {
                          setIsVerifyingTotp(false);
                        }
                      }}
                      className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col sm:flex-row gap-4 items-center"
                    >
                      {totpSetupData.qrDataUrl ? (
                        <img
                          src={totpSetupData.qrDataUrl}
                          alt="2FA QR Code"
                          className="w-32 h-32 rounded-lg border border-slate-200 bg-white p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-32 h-32 rounded-lg border border-dashed border-amber-300 bg-amber-50 p-2 shrink-0 flex flex-col items-center justify-center text-center gap-1 text-[10px] text-amber-800 font-medium">
                          <KeyRound className="w-5 h-5" />
                          <span>QR o&apos;rniga pastdagi kalitni qo&apos;lda kiriting</span>
                        </div>
                      )}
                      <div className="space-y-2 flex-1 min-w-0 w-full">
                        <div>
                          <p className="text-[11px] font-semibold text-slate-600">Maxfiy kalit (Base32):</p>
                          <div className="flex items-center gap-2 mt-1">
                            <code className="px-2 py-1 bg-white border border-slate-200 rounded font-mono text-[11px] truncate flex-1">
                              {totpSetupData.secret}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(totpSetupData.secret);
                                showToast("2FA kalit nusxalandi");
                              }}
                              className="p-1.5 bg-white border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                              aria-label="Nusxalash"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <input
                            type="text"
                            inputMode="numeric"
                            autoComplete="one-time-code"
                            maxLength={6}
                            value={totpEnableCode}
                            onChange={(e) => setTotpEnableCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                            placeholder="6 xonali kod"
                            className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono tracking-widest"
                          />
                          <button
                            type="submit"
                            disabled={isVerifyingTotp || totpEnableCode.length !== 6}
                            className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                          >
                            {isVerifyingTotp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                            <span>Tasdiqlash</span>
                          </button>
                        </div>
                        <p className="text-[11px] text-slate-500">
                          Maslahat: agar kod qabul qilinmasa, telefoningiz sozlamalarida vaqtni avtomatik
                          (tarmoq bo&apos;yicha) rejimiga o&apos;tkazing.
                        </p>
                      </div>
                    </form>
                  )}

                  {/* Change Master Admin Password Box */}
                  {isMasterAdmin && !authStatus.envPasscodeActive && (
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (
                          adminPwNew.length < 8 ||
                          !/[A-Za-z]/.test(adminPwNew) ||
                          !/\d/.test(adminPwNew)
                        ) {
                          showToast("Yangi parol kamida 8 ta belgidan iborat bo'lib, harf va raqam qatnashishi shart");
                          return;
                        }
                        if (adminPwNew !== adminPwConfirm) {
                          showToast("Yangi parollar mos kelmadi");
                          return;
                        }
                        setIsChangingAdminPw(true);
                        try {
                          const res = await apiFetch("/api/admin/auth/password/change", {
                            method: "POST",
                            body: JSON.stringify({
                              currentPassword: adminPwCurrent,
                              newPassword: adminPwNew,
                            }),
                          });
                          setAdminPwCurrent("");
                          setAdminPwNew("");
                          setAdminPwConfirm("");
                          showToast(res.message || "Admin paroli yangilandi!");
                        } catch (err: any) {
                          showToast(err.message || "Parolni yangilab bo'lmadi");
                        } finally {
                          setIsChangingAdminPw(false);
                        }
                      }}
                      className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5"
                    >
                      <div className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#5B2E10]" />
                        <span>Master Admin Parolini Yangilash</span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <input
                          type="password"
                          required
                          value={adminPwCurrent}
                          onChange={(e) => setAdminPwCurrent(e.target.value)}
                          placeholder="Joriy parol"
                          className="px-3 py-2 bg-white border border-slate-200 rounded-lg"
                        />
                        <input
                          type="password"
                          required
                          value={adminPwNew}
                          onChange={(e) => setAdminPwNew(e.target.value)}
                          placeholder="Yangi parol (8+ belgi)"
                          className="px-3 py-2 bg-white border border-slate-200 rounded-lg"
                        />
                        <input
                          type="password"
                          required
                          value={adminPwConfirm}
                          onChange={(e) => setAdminPwConfirm(e.target.value)}
                          placeholder="Yangi parolni tasdiqlang"
                          className="px-3 py-2 bg-white border border-slate-200 rounded-lg"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isChangingAdminPw}
                        className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                      >
                        {isChangingAdminPw ? "Saqlanmoqda..." : "Parolni Yangilash"}
                      </button>
                    </form>
                  )}
                </div>

                {/* 5-Layer Anti-Impersonation Master Admin Shield */}
                {isMasterAdmin && (
                  <div className="pt-5 border-t border-slate-200 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-[#5B2E10]" />
                        <div>
                          <h3 className="text-sm font-bold text-slate-900">
                            Master Admin Qalqoni (5 Qadam Anti-Impersonation)
                          </h3>
                          <p className="text-[11px] text-slate-500">
                            Soxta admin kirishiga qarshi Passkey, Telegram Panic, Step-Up 2FA, IP/Qurilma bog&apos;lash va Audit kanali
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded border text-[11px] font-mono font-semibold bg-slate-100 text-slate-800 border-slate-200">
                          Sessiya v{securityPolicyData?.sessionVersion ?? dashboard?.security?.sessionVersion ?? 1}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            securityPolicyData?.panicLocked
                              ? "bg-rose-100 text-rose-800 border-rose-300"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {securityPolicyData?.panicLocked ? "PANIC BLOKDA" : "Himoya Faol"}
                        </span>
                      </div>
                    </div>

                    {/* Global Kill-Switch & Panic Buttons */}
                    <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="font-bold text-rose-950 flex items-center gap-1.5">
                          <Radio className="w-3.5 h-3.5 text-rose-600" />
                          <span>Telegram &amp; Panel Favqulodda Boshqaruvi</span>
                        </div>
                        <p className="text-[11px] text-rose-900/80">
                          Botda <code>/panic</code>, <code>/unpanic</code>, <code>/sec_status</code> buyruqlari ham 1 soniyada ishlaydi.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isRevokingSessions}
                          onClick={async () => {
                            setIsRevokingSessions(true);
                            try {
                              const res = await apiFetch("/api/admin/auth/sessions/revoke-all", {
                                method: "POST",
                              });
                              if (res.token) {
                                adminTokenRef.current = res.token;
                                setAdminToken(res.token);
                              }
                              await refreshSecurityPolicy();
                              showToast(res.message || "Barcha boshqa sessiyalar tugatildi!");
                            } catch (err: any) {
                              showToast(err?.message || "Sessiyalarni tugatib bo'lmadi");
                            } finally {
                              setIsRevokingSessions(false);
                            }
                          }}
                          className="px-3 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {isRevokingSessions ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <LogOut className="w-3.5 h-3.5" />
                          )}
                          <span>Barcha Boshqa Sessiyalarni Tugatish</span>
                        </button>
                        <button
                          type="button"
                          disabled={isTriggeringPanic}
                          onClick={async () => {
                            setIsTriggeringPanic(true);
                            try {
                              const res = await apiFetch("/api/admin/auth/panic", {
                                method: "POST",
                              });
                              authEpochRef.current += 1;
                              adminTokenRef.current = null;
                              setAdminToken(null);
                              setCookieAuthenticated(false);
                              showToast(res.message || "Panic rejimi yoqildi!");
                              void refreshAuthStatus({ skipSessionCheck: true });
                            } catch (err: any) {
                              showToast(err?.message || "Panic rejimini yoqib bo'lmadi");
                            } finally {
                              setIsTriggeringPanic(false);
                            }
                          }}
                          className="px-3 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {isTriggeringPanic ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <ShieldBan className="w-3.5 h-3.5" />
                          )}
                          <span>Panic Bloklash</span>
                        </button>
                      </div>
                    </div>

                    {/* Passkey / WebAuthn Biometric Keys */}
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Fingerprint className="w-4 h-4 text-emerald-700" />
                          <div>
                            <div className="font-bold text-slate-900">
                              Passkey / FaceID / USB Kalitlar (WebAuthn FIDO2)
                            </div>
                            <p className="text-[11px] text-slate-500">
                              Parol va OTP o&apos;g&apos;irlansa ham soxta sayt yoki begona qurilmadan kirib bo&apos;lmaydi
                            </p>
                          </div>
                        </div>
                        <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[11px] font-semibold text-slate-700">
                          {(securityPolicyData?.passkeys || []).length} ta kalit
                        </span>
                      </div>

                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          maxLength={60}
                          value={passkeyLabelInput}
                          onChange={(e) => setPasskeyLabelInput(e.target.value)}
                          placeholder="Kalit nomi (masalan: Sardor iPhone FaceID yoki MacBook)"
                          className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={isRegisteringPasskey}
                          onClick={handleRegisterPasskey}
                          className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                        >
                          {isRegisteringPasskey ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Fingerprint className="w-3.5 h-3.5" />
                          )}
                          <span>Passkey Kalit Qo&apos;shish</span>
                        </button>
                      </div>

                      {(securityPolicyData?.passkeys || []).length > 0 && (
                        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                          {(securityPolicyData?.passkeys || []).map((pk: any) => (
                            <div
                              key={pk.id}
                              className="px-3 py-2.5 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate flex items-center gap-1.5">
                                  <Fingerprint className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>{pk.label}</span>
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  {pk.deviceType} ·{" "}
                                  {pk.lastUsedAt
                                    ? `Oxirgi kirish: ${new Date(pk.lastUsedAt).toLocaleString("uz-UZ")}`
                                    : "Hali ishlatilmagan"}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={deletingPasskeyId === pk.id}
                                onClick={async () => {
                                  setDeletingPasskeyId(pk.id);
                                  try {
                                    const res = await apiFetch(`/api/admin/auth/passkeys/${pk.id}`, {
                                      method: "DELETE",
                                    });
                                    setSecurityPolicyData((prev: any) =>
                                      prev
                                        ? {
                                            ...prev,
                                            passkeys: res.passkeys || [],
                                            passkeyCount: (res.passkeys || []).length,
                                          }
                                        : prev
                                    );
                                    void refreshAuthStatus({ skipSessionCheck: true });
                                    showToast("Passkey o'chirildi");
                                  } catch (err: any) {
                                    showToast(err?.message || "Passkey ni o'chirib bo'lmadi");
                                  } finally {
                                    setDeletingPasskeyId(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                              >
                                O&apos;chirish
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Session Binding, Login Alerts, IP Allowlist & Immutable Audit Channel */}
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                      <div className="font-bold text-slate-900">
                        Sessiya Bog&apos;lash, Real-vaqt Ogohlantirish va Audit Kanali
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                        <label className="flex items-start gap-2.5 p-2.5 bg-white border border-slate-200 rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={policyDraft.loginAlertEnabled}
                            onChange={(e) =>
                              setPolicyDraft((p) => ({ ...p, loginAlertEnabled: e.target.checked }))
                            }
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div>
                            <div className="font-semibold text-slate-800">
                              Real-vaqt Telegram kirish signali
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Har bir admin kirishida &laquo;Bu men emasman!&raquo; 1-bosish tugmasi bilan xabar yuboradi
                            </div>
                          </div>
                        </label>

                        <label className="flex items-start gap-2.5 p-2.5 bg-white border border-slate-200 rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={policyDraft.stepUpRequired}
                            onChange={(e) =>
                              setPolicyDraft((p) => ({ ...p, stepUpRequired: e.target.checked }))
                            }
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div>
                            <div className="font-semibold text-slate-800">
                              Step-Up 2FA (Qayta tasdiqlash)
                            </div>
                            <div className="text-[11px] text-slate-500">
                              Parol, API kalit, OAuth/AI ruxsatlari va rol berishda qayta 2FA so&apos;raydi
                            </div>
                          </div>
                        </label>

                        <label className="flex items-start gap-2.5 p-2.5 bg-white border border-slate-200 rounded-lg cursor-pointer">
                          <input
                            type="checkbox"
                            checked={policyDraft.bindSessionToDevice}
                            onChange={(e) =>
                              setPolicyDraft((p) => ({ ...p, bindSessionToDevice: e.target.checked }))
                            }
                            className="mt-0.5 rounded border-slate-300"
                          />
                          <div>
                            <div className="font-semibold text-slate-800">
                              Sessiyani brauzerga bog&apos;lash
                            </div>
                            <div className="text-[11px] text-slate-500">
                              O&apos;g&apos;irlangan cookie boshqa qurilma/brauzerda avtomatik rad etiladi
                            </div>
                          </div>
                        </label>

                        <div className="p-2.5 bg-white border border-slate-200 rounded-lg space-y-1">
                          <label className="block font-semibold text-slate-800">
                            Sessiyani IP ga bog&apos;lash rejimi
                          </label>
                          <select
                            value={policyDraft.bindSessionToIp}
                            onChange={(e) =>
                              setPolicyDraft((p) => ({
                                ...p,
                                bindSessionToIp: e.target.value as "off" | "subnet" | "strict",
                              }))
                            }
                            className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded text-xs font-medium"
                          >
                            <option value="subnet">Subnet (/24) bog&apos;lash — Tavsiya etiladi</option>
                            <option value="strict">Qat&apos;iy aniq IP bog&apos;lash (Strict)</option>
                            <option value="off">IP bog&apos;lamaslik (Faqat brauzer + vN)</option>
                          </select>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="font-semibold text-slate-700">
                              Ruxsat etilgan Admin IP / CIDR (Allowlist)
                            </label>
                            {currentClientInfo?.ip && (
                              <button
                                type="button"
                                onClick={() => {
                                  const existing = policyDraft.allowedAdminIps
                                    .split(/[\s,;]+/)
                                    .map((s) => s.trim())
                                    .filter(Boolean);
                                  if (!existing.includes(currentClientInfo.ip)) {
                                    existing.push(currentClientInfo.ip);
                                  }
                                  setPolicyDraft((p) => ({
                                    ...p,
                                    allowedAdminIps: existing.join(", "),
                                  }));
                                }}
                                className="text-[11px] font-semibold text-sky-700 hover:underline cursor-pointer"
                              >
                                + Joriy IP ({currentClientInfo.ip})
                              </button>
                            )}
                          </div>
                          <input
                            type="text"
                            value={policyDraft.allowedAdminIps}
                            onChange={(e) =>
                              setPolicyDraft((p) => ({ ...p, allowedAdminIps: e.target.value }))
                            }
                            placeholder="Bo'sh = barcha IP (yoki 84.54.70.12, 185.139.138.0/24)"
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono text-[11px]"
                          />
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <label className="font-semibold text-slate-700">
                              O&apos;zgarmas Telegram Audit Kanal ID
                            </label>
                            <button
                              type="button"
                              disabled={isTestingAuditChannel}
                              onClick={async () => {
                                setIsTestingAuditChannel(true);
                                try {
                                  const res = await apiFetch(
                                    "/api/admin/security-policy/test-audit-channel",
                                    { method: "POST" }
                                  );
                                  showToast(res.message || "Audit kanaliga test xabar yuborildi!");
                                } catch (err: any) {
                                  showToast(err?.message || "Audit kanalini sinab bo'lmadi");
                                } finally {
                                  setIsTestingAuditChannel(false);
                                }
                              }}
                              className="text-[11px] font-semibold text-emerald-700 hover:underline cursor-pointer disabled:opacity-60"
                            >
                              {isTestingAuditChannel ? "Yuborilmoqda..." : "Kanalni sinash"}
                            </button>
                          </div>
                          <input
                            type="text"
                            value={policyDraft.immutableAuditChatId}
                            onChange={(e) =>
                              setPolicyDraft((p) => ({ ...p, immutableAuditChatId: e.target.value }))
                            }
                            placeholder="-1001234567890 (yoki ADMIN_AUDIT_CHANNEL_ID)"
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg font-mono text-[11px]"
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        {currentClientInfo && (
                          <span className="text-[11px] text-slate-500">
                            Joriy qurilma: <b>{currentClientInfo.uaLabel}</b> · IP:{" "}
                            <code>{currentClientInfo.ip}</code>
                          </span>
                        )}
                        <button
                          type="button"
                          disabled={isSavingSecurityPolicy}
                          onClick={async () => {
                            setIsSavingSecurityPolicy(true);
                            try {
                              const res = await apiFetch("/api/admin/security-policy", {
                                method: "PATCH",
                                body: JSON.stringify(policyDraft),
                              });
                              if (res.policy) {
                                setSecurityPolicyData(res.policy);
                              }
                              void refreshAuthStatus({ skipSessionCheck: true });
                              showToast("Xavfsizlik siyosati muvaffaqiyatli saqlandi!");
                            } catch (err: any) {
                              showToast(err?.message || "Xavfsizlik siyosatini saqlab bo'lmadi");
                            } finally {
                              setIsSavingSecurityPolicy(false);
                            }
                          }}
                          className="px-4 py-2 bg-[#5B2E10] hover:bg-[#48230B] text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5 ml-auto disabled:opacity-60"
                        >
                          {isSavingSecurityPolicy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Xavfsizlik Siyosatini Saqlash</span>
                        </button>
                      </div>
                    </div>

                    {/* Honeypot / Soxta Panel & Yashirin Jumboq (Master Admin) */}
                    <div className="p-4 rounded-xl bg-amber-50/50 border border-amber-200 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <EyeOff className="w-4 h-4 text-[#5B2E10]" />
                          <div>
                            <div className="font-bold text-slate-900">
                              Soxta Panel &amp; Yashirin Jumboq Qulfi (Honeypot)
                            </div>
                            <p className="text-[11px] text-slate-600">
                              Begona yoki bosim ostida kiruvchi soxta CRM ma&apos;lumotlarini ko&apos;radi. Faqat{" "}
                              <b>3×3 jumboq kataklarini</b> terish (logotipni 5 marta bosish yoki{" "}
                              <code>Alt+Shift+S</code>) orqali haqiqiy kirish oynasi ochiladi.
                            </p>
                          </div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                            securityPolicyData?.decoyMode === "always_decoy"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : securityPolicyData?.decoyMode === "duress_only"
                              ? "bg-amber-100 text-amber-800 border-amber-300"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {securityPolicyData?.decoyMode === "always_decoy"
                            ? "Doimiy Niqob Faol"
                            : securityPolicyData?.decoyMode === "duress_only"
                            ? "Qopqon Parol Faol"
                            : "O'chirilgan"}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {/* Mode + Duress Password + Alert */}
                        <div className="space-y-3 bg-white border border-slate-200 rounded-xl p-3.5">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Kirish Rejimi
                            </label>
                            <select
                              value={decoyDraftMode}
                              onChange={(e) =>
                                setDecoyDraftMode(
                                  e.target.value as "off" | "duress_only" | "always_decoy"
                                )
                              }
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium cursor-pointer"
                            >
                              <option value="off">O&apos;chirilgan — oddiy admin kirish oynasi</option>
                              <option value="duress_only">
                                Qopqon Parol (Duress) — maxsus soxta parol kiritilganda ochiladi
                              </option>
                              <option value="always_decoy">
                                Doimiy Niqob — har qanday kiruvchiga darhol Soxta Panel ko&apos;rsatiladi
                              </option>
                            </select>
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <label className="font-semibold text-slate-700">
                                Qopqon (Duress) Paroli
                              </label>
                              {securityPolicyData?.decoyPasswordConfigured && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    setIsSavingDecoyPolicy(true);
                                    try {
                                      const res = await apiFetch(
                                        "/api/admin/security-policy/decoy/configure",
                                        {
                                          method: "POST",
                                          body: JSON.stringify({
                                            decoyMode: decoyDraftMode,
                                            clearDecoyPassword: true,
                                          }),
                                        }
                                      );
                                      if (res.policy) setSecurityPolicyData(res.policy);
                                      showToast("Qopqon parol o'chirildi");
                                    } catch (err: any) {
                                      showToast(err?.message || "Qopqon parolni o'chirib bo'lmadi");
                                    } finally {
                                      setIsSavingDecoyPolicy(false);
                                    }
                                  }}
                                  className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                >
                                  Parolni o&apos;chirish
                                </button>
                              )}
                            </div>
                            <input
                              type="password"
                              value={decoyPasswordDraft}
                              onChange={(e) => setDecoyPasswordDraft(e.target.value)}
                              placeholder={
                                securityPolicyData?.decoyPasswordConfigured
                                  ? "O'rnatilgan (yangilash uchun kiriting)"
                                  : "Masalan: soxta parol (min 6 belgi)"
                              }
                              autoComplete="new-password"
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                            />
                            <p className="text-[10px] text-slate-500 mt-1">
                              Kimdir parolingizni so&apos;rasa shu parolni bering — tizim xato chiqarmasdan
                              soxta CRM ga kirgazib, sizga Telegramdan ogohlantirish yuboradi.
                            </p>
                          </div>

                          <label className="flex items-center gap-2 text-slate-700 cursor-pointer pt-1">
                            <input
                              type="checkbox"
                              checked={decoyAlertDraft}
                              onChange={(e) => setDecoyAlertDraft(e.target.checked)}
                              className="rounded border-slate-300"
                            />
                            <span>
                              Soxta panelga kirilganda Telegramga zudlik bilan ogohlantirish yuborish
                            </span>
                          </label>
                        </div>

                        {/* 3x3 Puzzle Builder */}
                        <div className="space-y-3 bg-white border border-slate-200 rounded-xl p-3.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-slate-700">
                              3×3 Yashirin Jumboq Tartibi (4–9 katak)
                            </span>
                            <span className="text-[11px] text-slate-500">
                              {securityPolicyData?.decoyPuzzleConfigured
                                ? `Saqlangan (${securityPolicyData.decoyPuzzleLength} katak${
                                    securityPolicyData.decoyHasPin ? " + PIN" : ""
                                  })`
                                : "Hali sozlanmagan"}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 gap-2 max-w-[230px]">
                            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((num) => {
                              const idx = decoyPatternDraft.indexOf(num);
                              const active = idx !== -1;
                              return (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() =>
                                    setDecoyPatternDraft((prev) =>
                                      prev.includes(num)
                                        ? prev.filter((x) => x !== num)
                                        : prev.length >= 9
                                        ? prev
                                        : [...prev, num]
                                    )
                                  }
                                  className={`h-11 rounded-lg border font-bold text-xs tabular-nums relative transition cursor-pointer ${
                                    active
                                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                                      : "bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200"
                                  }`}
                                >
                                  <span>{num}</span>
                                  {active && (
                                    <span className="absolute top-1 right-1.5 text-[9px] text-amber-200">
                                      #{idx + 1}
                                    </span>
                                  )}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-between text-[11px] text-slate-500">
                            <span>
                              Tanlandi:{" "}
                              <strong className="tabular-nums">
                                {decoyPatternDraft.length > 0
                                  ? decoyPatternDraft.join(" → ")
                                  : "o'zgarishsiz"}
                              </strong>
                            </span>
                            {decoyPatternDraft.length > 0 && (
                              <button
                                type="button"
                                onClick={() => setDecoyPatternDraft([])}
                                className="text-rose-600 font-semibold hover:underline cursor-pointer"
                              >
                                Tozalash
                              </button>
                            )}
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <label className="font-semibold text-slate-700">
                                Qo&apos;shimcha Kalit PIN (ixtiyoriy, 4–24 belgi)
                              </label>
                              {securityPolicyData?.decoyHasPin && (
                                <label className="inline-flex items-center gap-1 text-[11px] text-rose-700 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={decoyClearPin}
                                    onChange={(e) => setDecoyClearPin(e.target.checked)}
                                  />
                                  <span>PIN ni o&apos;chirish</span>
                                </label>
                              )}
                            </div>
                            <input
                              type="password"
                              disabled={decoyClearPin}
                              value={decoyPinDraft}
                              onChange={(e) => setDecoyPinDraft(e.target.value)}
                              placeholder="Masalan: 4920 (kataklar qayta tanlanganda qo'llanadi)"
                              autoComplete="new-password"
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs disabled:opacity-50"
                            />
                          </div>
                        </div>
                      </div>

                      <p className="text-[11px] text-amber-900 bg-amber-100/70 border border-amber-200 rounded-lg px-3 py-2">
                        <strong>Eslatma:</strong> &ldquo;Doimiy Niqob&rdquo; faqat sessiyangiz yopilganda ko&apos;rinadi. Oddiy{" "}
                        <b>Do&apos;konga O&apos;tish</b> tugmasini bossangiz sessiya saqlanib qoladi — qayta kirishda soxta panelni ko&apos;rish uchun{" "}
                        <b>Qulflash va Chiqish</b> tugmasidan foydalaning.
                      </p>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewDecoyMode(true)}
                            className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Soxta Panelda Sinash</span>
                          </button>
                          {securityPolicyData?.decoyMode === "always_decoy" &&
                            securityPolicyData?.decoyPuzzleConfigured && (
                              <button
                                type="button"
                                onClick={handleAdminLogout}
                                className="px-3.5 py-2 bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5"
                              >
                                <Lock className="w-3.5 h-3.5" />
                                <span>Hozir Qulflash</span>
                              </button>
                            )}
                        </div>

                        <button
                          type="button"
                          disabled={isSavingDecoyPolicy}
                          onClick={async () => {
                            if (
                              decoyDraftMode === "always_decoy" &&
                              !securityPolicyData?.decoyPuzzleConfigured &&
                              decoyPatternDraft.length < 4
                            ) {
                              showToast(
                                "Doimiy niqob rejimini yoqishdan oldin kamida 4 ta jumboq katagini tanlang."
                              );
                              return;
                            }
                            if (decoyPatternDraft.length > 0 && decoyPatternDraft.length < 4) {
                              showToast("Jumboq uchun kamida 4 ta katak tanlang.");
                              return;
                            }
                            setIsSavingDecoyPolicy(true);
                            try {
                              const payload: Record<string, any> = {
                                decoyMode: decoyDraftMode,
                                decoyAlertEnabled: decoyAlertDraft,
                              };
                              if (decoyPatternDraft.length >= 4) {
                                payload.pattern = decoyPatternDraft;
                              }
                              if (decoyClearPin) {
                                payload.clearPin = true;
                              } else if (decoyPinDraft.trim()) {
                                payload.pin = decoyPinDraft.trim();
                              }
                              if (decoyPasswordDraft.trim()) {
                                payload.decoyPassword = decoyPasswordDraft.trim();
                              }
                              const res = await apiFetch(
                                "/api/admin/security-policy/decoy/configure",
                                {
                                  method: "POST",
                                  body: JSON.stringify(payload),
                                }
                              );
                              if (res.policy) {
                                setSecurityPolicyData(res.policy);
                              }
                              setDecoyPatternDraft([]);
                              setDecoyPinDraft("");
                              setDecoyClearPin(false);
                              setDecoyPasswordDraft("");
                              void refreshAuthStatus({ skipSessionCheck: true });
                              showToast("Soxta Panel va Jumboq sozlamalari saqlandi!");
                            } catch (err: any) {
                              showToast(
                                err?.message || "Soxta Panel sozlamalarini saqlab bo'lmadi"
                              );
                            } finally {
                              setIsSavingDecoyPolicy(false);
                            }
                          }}
                          className="px-4 py-2 bg-[#5B2E10] hover:bg-[#48230B] text-white font-semibold rounded-lg cursor-pointer inline-flex items-center gap-1.5 disabled:opacity-60"
                        >
                          {isSavingDecoyPolicy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>Soxta Panel Sozlamasini Saqlash</span>
                        </button>
                      </div>
                    </div>

                    {/* Trusted Devices */}
                    {(securityPolicyData?.trustedDevices || []).length > 0 && (
                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
                        <div className="flex items-center gap-2 font-bold text-slate-900">
                          <Laptop className="w-4 h-4 text-sky-700" />
                          <span>Ishonchli Qurilmalar Ro&apos;yxati</span>
                        </div>
                        <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-lg">
                          {(securityPolicyData?.trustedDevices || []).map((dev: any) => (
                            <div
                              key={dev.fingerprint}
                              className="px-3 py-2 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">
                                  {dev.uaLabel || "Brauzer"}{" "}
                                  <span className="font-mono text-[10px] text-slate-500">
                                    ({dev.ipPrefix || dev.ip})
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500">
                                  Tasdiqlangan:{" "}
                                  {dev.trustedAt
                                    ? new Date(dev.trustedAt).toLocaleString("uz-UZ")
                                    : "-"}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={revokingDeviceFp === dev.fingerprint}
                                onClick={async () => {
                                  setRevokingDeviceFp(dev.fingerprint);
                                  try {
                                    const res = await apiFetch(
                                      `/api/admin/security-policy/trusted-devices/${encodeURIComponent(dev.fingerprint)}`,
                                      { method: "DELETE" }
                                    );
                                    setSecurityPolicyData((prev: any) =>
                                      prev
                                        ? {
                                            ...prev,
                                            trustedDevices: res.trustedDevices || [],
                                          }
                                        : prev
                                    );
                                    showToast("Qurilma ishonchli ro'yxatdan o'chirildi");
                                  } catch (err: any) {
                                    showToast(err?.message || "Qurilmani o'chirib bo'lmadi");
                                  } finally {
                                    setRevokingDeviceFp(null);
                                  }
                                }}
                                className="px-2.5 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                              >
                                O&apos;chirish
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* OTP-Protected Platform Pause / Resume Kill-Switch */}
                <div className="pt-5 border-t border-slate-200 space-y-3 text-xs">
                  {(() => {
                    const isPaused = Boolean(
                      settings?.platformPaused ?? dashboard?.settings?.platformPaused
                    );
                    return (
                      <div
                        className={`p-4 rounded-xl border space-y-3 ${
                          isPaused
                            ? "bg-amber-50/70 border-amber-300"
                            : "bg-rose-50/60 border-rose-200"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Power
                              className={`w-4 h-4 ${isPaused ? "text-amber-700" : "text-rose-600"}`}
                            />
                            <h3 className="text-sm font-bold text-slate-900">
                              Platforma Faoliyatini Boshqarish (OTP)
                            </h3>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                              isPaused
                                ? "bg-amber-100 text-amber-800 border-amber-300"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {isPaused ? "Faoliyat To'xtatilgan" : "Platforma Faol"}
                          </span>
                        </div>

                        <p className="text-slate-600 leading-relaxed">
                          YaTT ga o&apos;tish yoki texnik ishlar paytida do&apos;kon, yangi buyurtmalar va
                          TolovGo to&apos;lovlarini bir tugma bilan to&apos;liq to&apos;xtatishingiz mumkin.
                          Admin panel doimo ochiq qoladi. Har bir o&apos;zgartirish <b>OTP kod</b> bilan
                          tasdiqlanadi.
                        </p>

                        <div className="space-y-2">
                          <label className="block font-semibold text-slate-700">
                            Mijozlarga ko&apos;rsatiladigan xabar:
                          </label>
                          <textarea
                            rows={2}
                            maxLength={500}
                            value={platformPauseDraftMessage}
                            onChange={(e) => setPlatformPauseDraftMessage(e.target.value)}
                            placeholder={DEFAULT_PAUSE_MSG}
                            className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs"
                          />
                        </div>

                        {!isPaused && (
                          <label className="flex items-center gap-2 text-slate-700 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={platformDisableTolovgo}
                              onChange={(e) => setPlatformDisableTolovgo(e.target.checked)}
                              className="rounded border-slate-300"
                            />
                            <span>TolovGo onlayn to&apos;lovlarini ham birga o&apos;chirish (tavsiya etiladi)</span>
                          </label>
                        )}

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setPlatformTargetPaused(!isPaused);
                              setPlatformPauseDraftMessage(
                                (platformPauseDraftMessage || "").trim() ||
                                  settings?.platformPauseMessage ||
                                  DEFAULT_PAUSE_MSG
                              );
                              setPlatformOtpCode("");
                              setPlatformOtpError(null);
                              setPlatformOtpInfo(null);
                              setPlatformModalOpen(true);
                            }}
                            className={`px-4 py-2 font-semibold rounded-lg text-white cursor-pointer inline-flex items-center gap-1.5 ${
                              isPaused
                                ? "bg-emerald-600 hover:bg-emerald-700"
                                : "bg-rose-600 hover:bg-rose-700"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            <span>
                              {isPaused
                                ? "Faoliyatni qayta yoqish (OTP)"
                                : "Faoliyatni to'liq o'chirish (OTP)"}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Seller Portal Subdomain, TolovGo Gateway, Telegram Bot Webhook & Broadcast */}
              <div className="space-y-6">
                {/* Seller Portal Domain (seller.sweetmarket.uz · Eskiz DNS) */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#5B2E10]" />
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Seller Portali Domeni (seller.sweetmarket.uz · Eskiz DNS)
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Yangi seller/hamkor bo&apos;lmoqchi bo&apos;lganlar uchun alohida kirish va ariza domeni
                        </p>
                      </div>
                    </div>
                    {settings && (
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          settings.sellerDomainEnabled === false
                            ? "bg-slate-100 text-slate-600 border-slate-200"
                            : settings.sellerDomainStatus === "active"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : settings.sellerDomainStatus === "failed"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {settings.sellerDomainEnabled === false
                          ? "O'chirilgan"
                          : settings.sellerDomainStatus === "active"
                          ? "Faol (Ulangan)"
                          : settings.sellerDomainStatus === "failed"
                          ? "DNS topilmadi"
                          : "DNS kutilmoqda"}
                      </span>
                    )}
                  </div>

                  {settings && (() => {
                    const currentDomain = String(settings.sellerDomain ?? DEFAULT_SELLER_DOMAIN);
                    const normalizedPreview = currentDomain.trim().toLowerCase();
                    const validationPreview = normalizedPreview
                      ? validateSellerPortalDomainInput(normalizedPreview)
                      : { ok: true as const, domain: null };
                    const guide =
                      settings.sellerDomainDnsGuide &&
                      settings.sellerDomainDnsGuide.domain === normalizedPreview
                        ? settings.sellerDomainDnsGuide
                        : normalizedPreview && validationPreview.ok && validationPreview.domain
                        ? buildEskizDnsRecords(
                            validationPreview.domain,
                            settings.sellerDomainVerificationToken || null,
                            dnsConfig
                          )
                        : null;

                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={settings.sellerDomainEnabled !== false}
                              onChange={(e) =>
                                setSettings({ ...settings, sellerDomainEnabled: e.target.checked })
                              }
                              className="rounded border-slate-300"
                            />
                            <span>Seller domeni yoqilgan</span>
                          </label>
                          {normalizedPreview !== DEFAULT_SELLER_DOMAIN && (
                            <button
                              type="button"
                              onClick={() =>
                                setSettings({
                                  ...settings,
                                  sellerDomain: DEFAULT_SELLER_DOMAIN,
                                  sellerDomainEnabled: true,
                                })
                              }
                              className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                            >
                              Standart: {DEFAULT_SELLER_DOMAIN}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Seller / Hamkor Domeni
                            </label>
                            <input
                              type="text"
                              value={currentDomain}
                              onChange={(e) =>
                                setSettings({ ...settings, sellerDomain: e.target.value })
                              }
                              placeholder="seller.sweetmarket.uz"
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                            />
                            {!validationPreview.ok && (
                              <p className="text-[11px] text-rose-600 mt-1">
                                {validationPreview.error}
                              </p>
                            )}
                          </div>
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Domenda ochiladigan sahifa
                            </label>
                            <select
                              value={settings.sellerDomainTargetMode || "apply"}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  sellerDomainTargetMode: e.target.value,
                                })
                              }
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-semibold"
                            >
                              <option value="apply">
                                Seller bo&apos;lish arizasi sahifasi (/hamkor-bolish)
                              </option>
                              <option value="directory">
                                Hamkorlar va Kabinetga kirish (/partner)
                              </option>
                            </select>
                          </div>
                        </div>

                        {(sellerDomainVerification?.diagnosticUz || settings.sellerDomainLastError) && (
                          <div
                            className={`p-2.5 rounded-lg border text-[11px] font-medium ${
                              (sellerDomainVerification?.status || settings.sellerDomainStatus) ===
                              "active"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : (sellerDomainVerification?.status ||
                                    settings.sellerDomainStatus) === "failed"
                                ? "bg-rose-50 border-rose-200 text-rose-800"
                                : "bg-amber-50 border-amber-200 text-amber-900"
                            }`}
                          >
                            {sellerDomainVerification?.diagnosticUz || settings.sellerDomainLastError}
                          </div>
                        )}

                        {guide && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-800">
                                Eskiz.uz DNS yozuvlari ({guide.rootDomain} → {guide.subdomainLabel})
                              </span>
                              <a
                                href={`https://${guide.domain}/`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-[#5B2E10] hover:underline inline-flex items-center gap-1"
                              >
                                <span>https://{guide.domain}/</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>

                            <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                              <table className="w-full text-left text-[11px]">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                  <tr>
                                    <th className="px-2.5 py-1.5 font-semibold">Turi</th>
                                    <th className="px-2.5 py-1.5 font-semibold">Host</th>
                                    <th className="px-2.5 py-1.5 font-semibold">Qiymat</th>
                                    <th className="px-2.5 py-1.5 font-semibold text-right">Nusxa</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {guide.records.map((rec: any, rIdx: number) => (
                                    <tr key={`${rec.type}-${rec.host}-${rIdx}`}>
                                      <td className="px-2.5 py-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold">
                                          {rec.type}
                                        </span>
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-800">
                                        {rec.host}
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono text-slate-700 break-all">
                                        {rec.value}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard?.writeText(rec.value);
                                            showToast(`${rec.type} qiymati nusxalandi`);
                                          }}
                                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            <p className="text-[10.5px] text-slate-500 leading-relaxed">
                              Eskiz.uz → Domenlar → <b>{guide.rootDomain}</b> → DNS boshqaruvi bo&apos;limiga
                              yuqoridagi <b>CNAME</b> yozuvini qo&apos;shing va Vercel Project → Domains
                              ro&apos;yxatiga <b>{guide.domain}</b> ni biriktiring.
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isSavingSellerDomain || !validationPreview.ok}
                            onClick={async () => {
                              setIsSavingSellerDomain(true);
                              setSellerDomainVerification(null);
                              try {
                                const res = await apiFetch("/api/admin/settings", {
                                  method: "PATCH",
                                  body: JSON.stringify({
                                    sellerDomain: currentDomain.trim(),
                                    sellerDomainEnabled: settings.sellerDomainEnabled !== false,
                                    sellerDomainTargetMode:
                                      settings.sellerDomainTargetMode || "apply",
                                  }),
                                });
                                if (res.settings) setSettings(res.settings);
                                if (res.dnsConfig) setDnsConfig(res.dnsConfig);
                                showToast("Seller domeni sozlamalari saqlandi!");
                              } catch (err: any) {
                                showToast(err.message);
                              } finally {
                                setIsSavingSellerDomain(false);
                              }
                            }}
                            className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            {isSavingSellerDomain ? "Saqlanmoqda..." : "Seller Domenini Saqlash"}
                          </button>

                          <button
                            type="button"
                            disabled={
                              isVerifyingSellerDomain ||
                              !normalizedPreview ||
                              !validationPreview.ok
                            }
                            onClick={async () => {
                              setIsVerifyingSellerDomain(true);
                              try {
                                const res = await apiFetch(
                                  "/api/admin/settings/verify-seller-domain",
                                  {
                                    method: "POST",
                                    body: JSON.stringify({
                                      sellerDomain: normalizedPreview,
                                    }),
                                  }
                                );
                                if (res.settings) setSettings(res.settings);
                                if (res.dnsConfig) setDnsConfig(res.dnsConfig);
                                if (res.verification) {
                                  setSellerDomainVerification(res.verification);
                                }
                                showToast(
                                  res.verification?.verified
                                    ? `${normalizedPreview} DNS faol va ulandi!`
                                    : res.verification?.diagnosticUz ||
                                        "DNS yozuvi hali topilmadi"
                                );
                              } catch (err: any) {
                                showToast(err.message);
                              } finally {
                                setIsVerifyingSellerDomain(false);
                              }
                            }}
                            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {isVerifyingSellerDomain ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            <span>DNS (Eskiz) ni hozir tekshirish</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Partner Cabinets Unified Domain (my.sweetmarket.uz · Eskiz DNS) */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Store className="w-4 h-4 text-[#5B2E10]" />
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Hamkorlar Dashboard Kabineti (my.sweetmarket.uz · Eskiz DNS)
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Barcha hamkor va resellerlar o&apos;z kabinetiga yagona dashboard domeni orqali kiradi
                        </p>
                      </div>
                    </div>
                    {settings && (
                      <span
                        className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          settings.cabinetDomainEnabled === false
                            ? "bg-slate-100 text-slate-600 border-slate-200"
                            : settings.cabinetDomainStatus === "active"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : settings.cabinetDomainStatus === "failed"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {settings.cabinetDomainEnabled === false
                          ? "O'chirilgan"
                          : settings.cabinetDomainStatus === "active"
                          ? "Faol (Ulangan)"
                          : settings.cabinetDomainStatus === "failed"
                          ? "DNS topilmadi"
                          : "DNS kutilmoqda"}
                      </span>
                    )}
                  </div>

                  {settings && (() => {
                    const currentCabDomain = String(
                      settings.cabinetDomain ?? DEFAULT_CABINET_DOMAIN
                    );
                    const normalizedCabPreview = currentCabDomain.trim().toLowerCase();
                    const cabValidationPreview = normalizedCabPreview
                      ? validateSellerPortalDomainInput(normalizedCabPreview)
                      : { ok: true as const, domain: null };
                    const cabGuide =
                      settings.cabinetDomainDnsGuide &&
                      settings.cabinetDomainDnsGuide.domain === normalizedCabPreview
                        ? settings.cabinetDomainDnsGuide
                        : normalizedCabPreview &&
                          cabValidationPreview.ok &&
                          cabValidationPreview.domain
                        ? buildEskizDnsRecords(
                            cabValidationPreview.domain,
                            settings.cabinetDomainVerificationToken || null,
                            dnsConfig
                          )
                        : null;

                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                            <input
                              type="checkbox"
                              checked={settings.cabinetDomainEnabled !== false}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  cabinetDomainEnabled: e.target.checked,
                                })
                              }
                              className="rounded border-slate-300"
                            />
                            <span>Yagona dashboard domeni yoqilgan</span>
                          </label>
                          {normalizedCabPreview !== DEFAULT_CABINET_DOMAIN && (
                            <button
                              type="button"
                              onClick={() =>
                                setSettings({
                                  ...settings,
                                  cabinetDomain: DEFAULT_CABINET_DOMAIN,
                                  cabinetDomainEnabled: true,
                                })
                              }
                              className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                            >
                              Standart: {DEFAULT_CABINET_DOMAIN}
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block font-semibold text-slate-700 mb-1">
                              Barcha Hamkorlar Dashboard Domeni
                            </label>
                            <input
                              type="text"
                              value={currentCabDomain}
                              onChange={(e) =>
                                setSettings({
                                  ...settings,
                                  cabinetDomain: e.target.value,
                                })
                              }
                              placeholder="my.sweetmarket.uz"
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                            />
                            {!cabValidationPreview.ok && (
                              <p className="text-[11px] text-rose-600 mt-1">
                                {cabValidationPreview.error}
                              </p>
                            )}
                          </div>
                          <div className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] text-[11px] text-[#5D473A] flex flex-col justify-center">
                            <span className="font-bold text-[#23140B]">
                              Qanday ishlaydi?
                            </span>
                            <span className="mt-0.5 leading-relaxed">
                              Hamkorlar o&apos;z saytlariga alohida dashboard domeni ulamasa ham,{" "}
                              <b className="font-mono">
                                https://{normalizedCabPreview || DEFAULT_CABINET_DOMAIN}/
                              </b>{" "}
                              manzili orqali barcha hamkorlar kabinetiga kirishlari mumkin.
                            </span>
                          </div>
                        </div>

                        {(cabinetDomainVerification?.diagnosticUz ||
                          settings.cabinetDomainLastError) && (
                          <div
                            className={`p-2.5 rounded-lg border text-[11px] font-medium ${
                              (cabinetDomainVerification?.status ||
                                settings.cabinetDomainStatus) === "active"
                                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                                : (cabinetDomainVerification?.status ||
                                    settings.cabinetDomainStatus) === "failed"
                                ? "bg-rose-50 border-rose-200 text-rose-800"
                                : "bg-amber-50 border-amber-200 text-amber-900"
                            }`}
                          >
                            {cabinetDomainVerification?.diagnosticUz ||
                              settings.cabinetDomainLastError}
                          </div>
                        )}

                        {cabGuide && (
                          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-bold text-slate-800">
                                Eskiz.uz DNS yozuvlari ({cabGuide.rootDomain} →{" "}
                                {cabGuide.subdomainLabel})
                              </span>
                              <a
                                href={`https://${cabGuide.domain}/`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-[11px] font-semibold text-[#5B2E10] hover:underline inline-flex items-center gap-1"
                              >
                                <span>https://{cabGuide.domain}/</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>

                            <div className="overflow-x-auto bg-white border border-slate-200 rounded-lg">
                              <table className="w-full text-left text-[11px]">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                                  <tr>
                                    <th className="px-2.5 py-1.5 font-semibold">Turi</th>
                                    <th className="px-2.5 py-1.5 font-semibold">Host</th>
                                    <th className="px-2.5 py-1.5 font-semibold">Qiymat</th>
                                    <th className="px-2.5 py-1.5 font-semibold text-right">
                                      Nusxa
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {cabGuide.records.map((rec: any, rIdx: number) => (
                                    <tr key={`cab-${rec.type}-${rec.host}-${rIdx}`}>
                                      <td className="px-2.5 py-1.5">
                                        <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white font-mono text-[10px] font-bold">
                                          {rec.type}
                                        </span>
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono font-semibold text-slate-800">
                                        {rec.host}
                                      </td>
                                      <td className="px-2.5 py-1.5 font-mono text-slate-700 break-all">
                                        {rec.value}
                                      </td>
                                      <td className="px-2.5 py-1.5 text-right">
                                        <button
                                          type="button"
                                          onClick={() => {
                                            navigator.clipboard?.writeText(rec.value);
                                            showToast(`${rec.type} qiymati nusxalandi`);
                                          }}
                                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 rounded font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                        >
                                          <Copy className="w-3 h-3" />
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>

                            <p className="text-[10.5px] text-slate-500 leading-relaxed">
                              Muhim: <b>Vercel Project → Settings → Domains</b> ga ham{" "}
                              <b>{cabGuide.domain}</b> ni qo&apos;shing va Eskiz.uz → Domenlar →{" "}
                              <b>{cabGuide.rootDomain}</b> → DNS ga Vercel bergan CNAME qiymatini
                              (odatda <code className="font-mono">cname.vercel-dns.com</code> yoki{" "}
                              <code className="font-mono">*.vercel-dns-*.com</code>) kiriting.
                            </p>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            disabled={isSavingCabinetDomain || !cabValidationPreview.ok}
                            onClick={async () => {
                              setIsSavingCabinetDomain(true);
                              setCabinetDomainVerification(null);
                              try {
                                const res = await apiFetch("/api/admin/settings", {
                                  method: "PATCH",
                                  body: JSON.stringify({
                                    cabinetDomain: currentCabDomain.trim(),
                                    cabinetDomainEnabled:
                                      settings.cabinetDomainEnabled !== false,
                                  }),
                                });
                                if (res.settings) setSettings(res.settings);
                                if (res.dnsConfig) setDnsConfig(res.dnsConfig);
                                showToast("Hamkorlar dashboard domeni sozlamalari saqlandi!");
                              } catch (err: any) {
                                showToast(err.message);
                              } finally {
                                setIsSavingCabinetDomain(false);
                              }
                            }}
                            className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                          >
                            {isSavingCabinetDomain
                              ? "Saqlanmoqda..."
                              : "Dashboard Domenini Saqlash"}
                          </button>

                          <button
                            type="button"
                            disabled={
                              isVerifyingCabinetDomain ||
                              !normalizedCabPreview ||
                              !cabValidationPreview.ok
                            }
                            onClick={async () => {
                              setIsVerifyingCabinetDomain(true);
                              try {
                                const res = await apiFetch(
                                  "/api/admin/settings/verify-cabinet-domain",
                                  {
                                    method: "POST",
                                    body: JSON.stringify({
                                      cabinetDomain: normalizedCabPreview,
                                    }),
                                  }
                                );
                                if (res.settings) setSettings(res.settings);
                                if (res.dnsConfig) setDnsConfig(res.dnsConfig);
                                if (res.verification) {
                                  setCabinetDomainVerification(res.verification);
                                }
                                showToast(
                                  res.verification?.verified
                                    ? `${normalizedCabPreview} DNS faol va ulandi!`
                                    : res.verification?.diagnosticUz ||
                                        "DNS yozuvi hali topilmadi"
                                );
                              } catch (err: any) {
                                showToast(err.message);
                              } finally {
                                setIsVerifyingCabinetDomain(false);
                              }
                            }}
                            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                          >
                            {isVerifyingCabinetDomain ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RefreshCw className="w-3.5 h-3.5" />
                            )}
                            <span>DNS (Eskiz) ni hozir tekshirish</span>
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* TolovGo Unified Payment Gateway & Webhook Security */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-[#5B2E10]" />
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          TolovGo Yagona To&apos;lov Tizimi &amp; Webhook Himoyasi
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Ichida Payme, Click, Uzum Bank, Uzcard va Humo mavjud yagona shlyuz
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        settings?.tolovgoConfigured
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {settings?.tolovgoConfigured ? "Faol (Ulangan)" : "Kalit kiritilmagan"}
                    </span>
                  </div>

                  {settings && (
                    <div className="space-y-3">
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                        <input
                          type="checkbox"
                          checked={settings.tolovgoEnabled !== false}
                          onChange={(e) =>
                            setSettings({ ...settings, tolovgoEnabled: e.target.checked })
                          }
                          className="rounded border-slate-300"
                        />
                        <span>TolovGo orqali onlayn to&apos;lov qabul qilish faol</span>
                      </label>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Merchant ID (ixtiyoriy)
                          </label>
                          <input
                            type="text"
                            value={settings.tolovgoMerchantId || ""}
                            onChange={(e) =>
                              setSettings({ ...settings, tolovgoMerchantId: e.target.value })
                            }
                            placeholder="Masalan: sweetmarket_uz"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">
                            Webhook Ruxsat Etilgan Domen (CORS)
                          </label>
                          <input
                            type="text"
                            value={settings.tolovgoWebhookDomain ?? "tolovgo.uz"}
                            onChange={(e) =>
                              setSettings({ ...settings, tolovgoWebhookDomain: e.target.value })
                            }
                            placeholder="tolovgo.uz, pay.tolovgo.uz"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-semibold text-slate-700">
                              TolovGo API Key (X-Api-Key)
                            </label>
                            {settings.hasTolovgoApiKey && (
                              <span className="text-[10.5px] font-mono text-emerald-700">
                                Saqlangan: {settings.tolovgoApiKeyMasked || "••••"}
                              </span>
                            )}
                          </div>
                          <input
                            type="password"
                            autoComplete="new-password"
                            value={tolovgoApiKeyInput}
                            onChange={(e) => setTolovgoApiKeyInput(e.target.value)}
                            placeholder={
                              settings.hasTolovgoApiKey
                                ? "Yangilash uchun yangi API kalit kiriting..."
                                : "TolovGo API kalitini kiriting..."
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                          />
                        </div>

                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="font-semibold text-slate-700">
                              Webhook Secret Key (HMAC / Kalit)
                            </label>
                            {settings.hasTolovgoSecretKey && (
                              <span className="text-[10.5px] font-mono text-emerald-700">
                                Saqlangan: {settings.tolovgoSecretKeyMasked || "••••"}
                              </span>
                            )}
                          </div>
                          <input
                            type="password"
                            autoComplete="new-password"
                            value={tolovgoSecretKeyInput}
                            onChange={(e) => setTolovgoSecretKeyInput(e.target.value)}
                            placeholder={
                              settings.hasTolovgoSecretKey
                                ? "Yangilash uchun yangi Secret Key kiriting..."
                                : "TolovGo Secret Key kiriting..."
                            }
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                          />
                        </div>
                      </div>

                      <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg space-y-1.5 text-[11px] text-amber-950">
                        <p className="font-bold">Gibrid Webhook Xavfsizligi (CORS + Secret Key):</p>
                        <p className="text-amber-900 leading-relaxed">
                          • <strong>Secret Key bilan kelsa:</strong> Header (
                          <code className="font-mono">X-TolovGo-Signature</code> /{" "}
                          <code className="font-mono">X-Webhook-Secret</code>) yoki body kaliti
                          AES-256 shifrlangan Secret Key bilan solishtiriladi (noto&apos;g&apos;ri bo&apos;lsa 401).
                          <br />• <strong>Kalitsiz kelsa ham:</strong> So&apos;rov CORS / Origin / Referer yoki
                          DNS IP orqali faqat yuqoridagi{" "}
                          <code className="font-mono font-semibold">
                            {settings.tolovgoWebhookDomain || "tolovgo.uz"}
                          </code>{" "}
                          domenidan kelgandagina ruxsat beriladi va TolovGo API orqali qayta tekshiriladi.
                        </p>
                      </div>

                      <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <span className="text-[10.5px] text-slate-500 block">
                            TolovGo kabinetiga kiritiladigan Webhook / Callback URL:
                          </span>
                          <code className="font-mono text-[11px] text-slate-900 truncate block">
                            {settings.tolovgoWebhookUrl ||
                              (typeof window !== "undefined"
                                ? `${window.location.origin}/api/payments/tolovgo/webhook`
                                : "/api/payments/tolovgo/webhook")}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const url =
                              settings.tolovgoWebhookUrl ||
                              `${window.location.origin}/api/payments/tolovgo/webhook`;
                            navigator.clipboard?.writeText(url);
                            showToast("TolovGo Webhook URL nusxalandi");
                          }}
                          className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 rounded-md font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Copy className="w-3 h-3" />
                          <span>Nusxalash</span>
                        </button>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <button
                          type="button"
                          disabled={isSavingTolovgo}
                          onClick={async () => {
                            setIsSavingTolovgo(true);
                            try {
                              const payload: Record<string, any> = {
                                tolovgoEnabled: settings.tolovgoEnabled !== false,
                                tolovgoMerchantId: settings.tolovgoMerchantId || "",
                                tolovgoWebhookDomain: settings.tolovgoWebhookDomain || "tolovgo.uz",
                              };
                              if (tolovgoApiKeyInput.trim()) {
                                payload.tolovgoApiKey = tolovgoApiKeyInput.trim();
                              }
                              if (tolovgoSecretKeyInput.trim()) {
                                payload.tolovgoSecretKey = tolovgoSecretKeyInput.trim();
                              }
                              const res = await apiFetch("/api/admin/settings", {
                                method: "PATCH",
                                body: JSON.stringify(payload),
                              });
                              if (res.settings) setSettings(res.settings);
                              setTolovgoApiKeyInput("");
                              setTolovgoSecretKeyInput("");
                              showToast("TolovGo sozlamalari shifrlanib saqlandi!");
                            } catch (err: any) {
                              showToast(err.message);
                            } finally {
                              setIsSavingTolovgo(false);
                            }
                          }}
                          className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          {isSavingTolovgo ? "Saqlanmoqda..." : "TolovGo Kalit va CORSni Saqlash"}
                        </button>
                        {settings.hasTolovgoSecretKey && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const res = await apiFetch("/api/admin/settings", {
                                  method: "PATCH",
                                  body: JSON.stringify({ clearTolovgoSecretKey: true }),
                                });
                                if (res.settings) setSettings(res.settings);
                                setTolovgoSecretKeyInput("");
                                showToast("Secret Key o'chirildi (faqat CORS domen nazorati faol)");
                              } catch (err: any) {
                                showToast(err.message);
                              }
                            }}
                            className="px-3 py-2 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg font-semibold cursor-pointer"
                          >
                            Secret Keyni o&apos;chirish
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-slate-900">Telegram Bot & Webhook</h2>
                    <button
                      type="button"
                      disabled={isSettingUpWebhook}
                      onClick={async () => {
                        setIsSettingUpWebhook(true);
                        try {
                          const data = await apiFetch("/api/telegram/webhook/setup", {
                            method: "POST",
                            body: JSON.stringify({}),
                          });
                          showToast(`Webhook sozlandi: ${data.webhookUrl || "OK"}`);
                          loadAllAdminData("settings");
                        } catch (err: any) {
                          showToast(err.message);
                        } finally {
                          setIsSettingUpWebhook(false);
                        }
                      }}
                      className="px-3 py-1.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg cursor-pointer"
                    >
                      {isSettingUpWebhook ? "Sozlanmoqda..." : "Webhookni Qayta Ulash"}
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
                    <div>
                      <span className="text-slate-400">Bot username:</span>{" "}
                      <span className="font-semibold text-slate-800">
                        {dashboard?.services?.botUsername
                          ? `@${dashboard.services.botUsername}`
                          : "Kiritilmagan"}
                      </span>
                    </div>
                    <div>
                      <span className="text-slate-400">Rasm AI Provayder:</span>{" "}
                      <span className="font-semibold text-slate-800">
                        {dashboard?.services?.imageAiConfigured
                          ? dashboard?.services?.imageProvider || "Ulangan"
                          : "Serverda sozlanmagan"}
                      </span>
                    </div>
                    <div className="col-span-2 truncate">
                      <span className="text-slate-400">Webhook URL:</span>{" "}
                      <span className="font-mono text-slate-700">
                        {dashboard?.services?.webhookInfo?.url || "Sozlanmagan"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Telegram Broadcast */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
                  <div className="flex items-center gap-2">
                    <Megaphone className="w-4 h-4 text-[#6F3A17]" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Telegram Mijozlarga Xabarnoma Yuborish
                    </h2>
                  </div>
                  <textarea
                    rows={3}
                    value={telegramBroadcastText}
                    onChange={(e) => setTelegramBroadcastText(e.target.value)}
                    placeholder="Barcha Telegram orqali kirgan mijozlarga yangi aksiya yoki xabar yozing (HTML teglar qo'llab-quvvatlanadi)..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#6F3A17]"
                  />
                  <button
                    type="button"
                    disabled={isSendingBroadcast || !telegramBroadcastText.trim()}
                    onClick={async () => {
                      setIsSendingBroadcast(true);
                      try {
                        const res = await apiFetch("/api/admin/telegram/broadcast", {
                          method: "POST",
                          body: JSON.stringify({ message: telegramBroadcastText }),
                        });
                        showToast(
                          `${res.sentCount} / ${res.totalTargeted} ta mijozga yuborildi!`
                        );
                        setTelegramBroadcastText("");
                      } catch (err: any) {
                        showToast(err.message);
                      } finally {
                        setIsSendingBroadcast(false);
                      }
                    }}
                    className="px-4 py-2 bg-[#5B2E10] text-white font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{isSendingBroadcast ? "Yuborilmoqda..." : "Telegramda Tarqatish"}</span>
                  </button>
                </div>

                {/* System Health Diagnostics & Birthday Reminders Scheduler Card */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Activity className="w-4 h-4 text-emerald-600" />
                      <h2 className="text-sm font-bold text-slate-900">
                        Tizim Diagnostikasi &amp; Tug&apos;ilgan kun Eslatmalari
                      </h2>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const d = await apiFetch("/api/admin/diagnostics");
                          setDiagnostics(d.diagnostics || null);
                          showToast("Diagnostika yangilandi");
                        } catch (err: any) {
                          showToast(err.message);
                        }
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-lg font-semibold text-slate-700 cursor-pointer"
                    >
                      Tekshirish
                    </button>
                  </div>

                  {diagnostics && (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-slate-400 block">PostgreSQL DB</span>
                        <strong className={diagnostics.database?.ok ? "text-emerald-700" : "text-rose-700"}>
                          {diagnostics.database?.ok
                            ? `Ulangan (${diagnostics.database?.latencyMs} ms)`
                            : "Uzilgan"}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-slate-400 block">AES-256 Shifrlash</span>
                        <strong className="text-emerald-700">
                          Faol ({diagnostics.encryption?.encryptedPartnersCount || 0}/
                          {diagnostics.encryption?.totalPartnersCount || 0})
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-slate-400 block">Runware / Stability / Gemini</span>
                        <strong className="text-slate-800">
                          {[
                            diagnostics.imageAi?.runwareConfigured ? "Runware" : null,
                            diagnostics.imageAi?.stabilityConfigured ? "Stability" : null,
                            diagnostics.imageAi?.geminiConfigured ? "Gemini" : null,
                          ]
                            .filter(Boolean)
                            .join(" · ") || "Yo'q"}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                        <span className="text-slate-400 block">TolovGo / Vercel Blob</span>
                        <strong className="text-slate-800">
                          {diagnostics.tolovgo?.configured ? "TolovGo ✓" : "TolovGo —"} ·{" "}
                          {diagnostics.blobStorage?.configured ? "Blob ✓" : "Blob —"}
                        </strong>
                      </div>
                      <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 col-span-2 flex items-center justify-between gap-2">
                        <div>
                          <span className="text-slate-400 block">Tug&apos;ilgan kun eslatmalari</span>
                          <strong className="text-slate-800 tabular-nums">
                            {diagnostics.remindersCount || 0} ta do&apos;st ro&apos;yxatda
                          </strong>
                        </div>
                        <button
                          type="button"
                          disabled={isRunningReminders}
                          onClick={async () => {
                            setIsRunningReminders(true);
                            try {
                              const r = await apiFetch("/api/admin/reminders/run-now", {
                                method: "POST",
                              });
                              showToast(`Tekshirildi: ${r.checked}, Yuborildi: ${r.sent}`);
                            } catch (err: any) {
                              showToast(err.message);
                            } finally {
                              setIsRunningReminders(false);
                            }
                          }}
                          className="px-3 py-1.5 bg-[#5B2E10] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-60"
                        >
                          {isRunningReminders ? "..." : "Hozir yuborish"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 12. ANDROID & API SYSTEM SECTION */}
          {section === "api_system" && (
            <div className="space-y-6">
              {/* Top Base URL & DOCX Guide Strip */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2">
                    <Smartphone className="w-4 h-4 text-[#5B2E10] shrink-0" />
                    <h2 className="text-sm font-bold text-slate-900">
                      Kotlin Native Android API (v1) &amp; Hujjat
                    </h2>
                  </div>
                  <p className="text-xs text-slate-500">
                    WebView&apos;siz noldan Kotlin (Retrofit2 + OkHttp3) ilovasini ulash uchun xavfsiz REST API tizimi.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                    <span className="text-slate-500 font-medium">Base URL:</span>
                    <code className="px-2.5 py-1 bg-slate-50 border border-slate-200 rounded font-mono text-slate-900 select-all">
                      {typeof window !== "undefined" ? `${window.location.origin}/api/v1/` : "/api/v1/"}
                    </code>
                    <button
                      type="button"
                      onClick={() => {
                        const baseUrl =
                          typeof window !== "undefined" ? `${window.location.origin}/api/v1/` : "/api/v1/";
                        navigator.clipboard?.writeText(baseUrl);
                        showToast("API Base URL nusxalandi");
                      }}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Nusxalash</span>
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    disabled={isDownloadingDocx}
                    onClick={async () => {
                      setIsDownloadingDocx(true);
                      try {
                        const headers: Record<string, string> = {
                          "X-Requested-With": "XMLHttpRequest",
                        };
                        if (adminToken) headers.Authorization = `Bearer ${adminToken}`;
                        const res = await fetch("/api/admin/api-docs/docx", {
                          headers,
                          credentials: "include",
                        });
                        if (!res.ok) throw new Error("DOCX faylni yuklab bo'lmadi.");
                        const blob = await res.blob();
                        const url = URL.createObjectURL(blob);
                        const link = document.createElement("a");
                        link.href = url;
                        link.download = "SweetMarket_Kotlin_Android_API_Guide.docx";
                        document.body.appendChild(link);
                        link.click();
                        document.body.removeChild(link);
                        URL.revokeObjectURL(url);
                        showToast("Kotlin API DOCX qo'llanma yuklab olindi!");
                      } catch (err: any) {
                        showToast(err.message || "Yuklashda xatolik");
                      } finally {
                        setIsDownloadingDocx(false);
                      }
                    }}
                    className="px-4 py-2.5 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-2 cursor-pointer whitespace-nowrap disabled:opacity-60"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{isDownloadingDocx ? "Tayyorlanmoqda..." : "DOCX Qo'llanma Yuklab Olish"}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingApiKey(null);
                      setApiKeyForm({
                        name: "",
                        bundleId: "uz.sweetmarket.app",
                        sha256Cert: "",
                        rateLimitPerMinute: "180",
                        minAppVersionCode: "1",
                        allowedIps: "",
                        enforceBundleId: false,
                        requireSignature: false,
                        allowedScopes: ["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"],
                      });
                      setShowApiKeyModal(true);
                    }}
                    className="px-4 py-2.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Yangi Kalit Yaratish</span>
                  </button>
                </div>
              </div>

              {/* KPI Summary Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Jami API Kalitlar</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {apiKeysList.length}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    {apiKeysList.filter((k) => k.isActive).length} ta faol
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Umumiy API So&apos;rovlar</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {apiKeysList.reduce((sum, k) => sum + Number(k.requestCount || 0), 0).toLocaleString()}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Real vaqt hisoblagichi</div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">Android API Holati</div>
                  <div
                    className={`text-xl font-bold mt-1 ${
                      apiSecurityConfig.androidApiEnabled ? "text-emerald-700" : "text-rose-700"
                    }`}
                  >
                    {apiSecurityConfig.androidApiEnabled ? "Faol (Ochiq)" : "To'xtatilgan"}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                    Min versiya: v{apiSecurityConfig.androidMinVersionCode}+
                  </div>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-4">
                  <div className="text-xs text-slate-500">HMAC-SHA256 Himoya</div>
                  <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                    {apiKeysList.filter((k) => k.requireSignature).length} / {apiKeysList.length}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">Imzo bilan himoyalangan</div>
                </div>
              </div>

              {/* Global Security Policy & Kill Switch */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-[#5B2E10]" />
                    <h3 className="text-sm font-bold text-slate-900">
                      Global Android Himoya Siyosati va Versiya Nazorati
                    </h3>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-800">
                    <input
                      type="checkbox"
                      checked={apiSecurityConfig.androidApiEnabled}
                      onChange={(e) =>
                        setApiSecurityConfig((prev) => ({
                          ...prev,
                          androidApiEnabled: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300"
                    />
                    <span>Android API Tizimi Faol (O&apos;chirilsa 503 javob qaytaradi)</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Minimal Android VersionCode (X-App-Version)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={999999}
                      value={apiSecurityConfig.androidMinVersionCode}
                      onChange={(e) =>
                        setApiSecurityConfig((prev) => ({
                          ...prev,
                          androidMinVersionCode: Math.max(1, Number(e.target.value || 1)),
                        }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1">
                      Texnik tanaffus xabari (API o&apos;chirilganda Android ilovaga ko&apos;rsatiladi)
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={apiSecurityConfig.androidMaintenanceMessage}
                        onChange={(e) =>
                          setApiSecurityConfig((prev) => ({
                            ...prev,
                            androidMaintenanceMessage: e.target.value,
                          }))
                        }
                        className="flex-1 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={isSavingApiSecurity}
                        onClick={async () => {
                          setIsSavingApiSecurity(true);
                          try {
                            const res = await apiFetch("/api/admin/api-security", {
                              method: "PATCH",
                              body: JSON.stringify(apiSecurityConfig),
                            });
                            if (res.securityConfig) setApiSecurityConfig(res.securityConfig);
                            showToast("Global Android API himoyasi saqlandi!");
                          } catch (err: any) {
                            showToast(err.message);
                          } finally {
                            setIsSavingApiSecurity(false);
                          }
                        }}
                        className="px-4 py-2 bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-60"
                      >
                        {isSavingApiSecurity ? "Saqlanmoqda..." : "Siyosatni Saqlash"}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* API Keys Table with Search & Status Filter */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={apiKeySearch}
                      onChange={(e) => setApiKeySearch(e.target.value)}
                      placeholder="Kalit nomi, package ID yoki kalit bo'yicha qidirish..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                    {[
                      { id: "all", label: "Barchasi" },
                      { id: "active", label: "Faol" },
                      { id: "inactive", label: "Nofaol" },
                    ].map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setApiKeyStatusFilter(f.id as any)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md transition cursor-pointer whitespace-nowrap ${
                          apiKeyStatusFilter === f.id
                            ? "bg-white text-slate-900 shadow-xs"
                            : "text-slate-600 hover:text-slate-900"
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Nomi &amp; Package ID</th>
                        <th className="px-4 py-3">API Kalit (X-API-Key)</th>
                        <th className="px-4 py-3">Himoya &amp; Filtrlar</th>
                        <th className="px-4 py-3">Modullar (Scopes)</th>
                        <th className="px-4 py-3 text-right">So&apos;rovlar</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Amallar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {apiKeysList
                        .filter((k) => {
                          if (apiKeyStatusFilter === "active" && !k.isActive) return false;
                          if (apiKeyStatusFilter === "inactive" && k.isActive) return false;
                          if (apiKeySearch.trim()) {
                            const q = apiKeySearch.trim().toLowerCase();
                            return (
                              String(k.name || "").toLowerCase().includes(q) ||
                              String(k.bundleId || "").toLowerCase().includes(q) ||
                              String(k.key || "").toLowerCase().includes(q)
                            );
                          }
                          return true;
                        })
                        .map((k) => {
                          const revealed = Boolean(revealedKeyIds[k.id]);
                          const maskedKey = `${String(k.key).slice(0, 11)}••••${String(k.key).slice(-4)}`;
                          const scopes = Array.isArray(k.allowedScopes) ? k.allowedScopes : [];
                          return (
                            <tr key={k.id} className="hover:bg-slate-50">
                              <td className="px-4 py-3">
                                <div className="font-semibold text-slate-900">{k.name}</div>
                                <div className="text-[11px] text-slate-500 font-mono">
                                  {k.bundleId} · v{k.minAppVersionCode || 1}+
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="flex items-center gap-1.5">
                                  <code className="font-mono text-[11px] text-slate-800 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded">
                                    {revealed ? k.key : maskedKey}
                                  </code>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setRevealedKeyIds((prev) => ({ ...prev, [k.id]: !prev[k.id] }))
                                    }
                                    className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                                    title={revealed ? "Yashirish" : "Ko'rsatish"}
                                  >
                                    {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      navigator.clipboard?.writeText(k.key);
                                      showToast("API kaliti nusxalandi");
                                    }}
                                    className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
                                    title="Kalitni nusxalash"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                                {k.signingSecret && (
                                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                                    <span>HMAC Secret:</span>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard?.writeText(k.signingSecret);
                                        showToast("HMAC Signing Secret nusxalandi");
                                      }}
                                      className="text-[#5B2E10] font-semibold hover:underline cursor-pointer"
                                    >
                                      Nusxalash
                                    </button>
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3 text-[11px] text-slate-600">
                                <div className="font-mono tabular-nums font-semibold text-slate-800">
                                  {k.rateLimitPerMinute} req/min
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  {[
                                    k.enforceBundleId ? "Bundle Tekshiruvi" : null,
                                    k.requireSignature ? "HMAC-SHA256" : null,
                                    k.sha256Cert ? "APK Cert" : null,
                                    k.allowedIps ? "IP Filtr" : null,
                                  ]
                                    .filter(Boolean)
                                    .join(" · ") || "Standart Kalit Himoyasi"}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-[11px] text-slate-600 max-w-[180px]">
                                <div className="truncate" title={scopes.join(", ")}>
                                  {scopes.length === 7 ? "Barcha modullar (7/7)" : scopes.join(", ")}
                                </div>
                              </td>
                              <td className="px-4 py-3 text-right font-mono tabular-nums">
                                <div className="font-bold text-slate-900">
                                  {Number(k.requestCount || 0).toLocaleString()}
                                </div>
                                <div className="text-[10px] text-slate-400">
                                  {k.lastUsedAt
                                    ? new Date(k.lastUsedAt).toLocaleDateString("uz-UZ")
                                    : "Ishlatilmagan"}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/api-keys/${k.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({ isActive: !k.isActive }),
                                      });
                                      showToast(k.isActive ? "API kalit to'xtatildi" : "API kalit faollashtirildi");
                                      loadAllAdminData("api_system");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                    k.isActive
                                      ? "text-emerald-700 bg-emerald-50 border-emerald-200"
                                      : "text-slate-500 bg-slate-100 border-slate-200"
                                  }`}
                                >
                                  {k.isActive ? "Faol" : "Nofaol"}
                                </button>
                              </td>
                              <td className="px-4 py-3 text-right space-x-1 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingApiKey(k);
                                    setApiKeyForm({
                                      name: k.name || "",
                                      bundleId: k.bundleId || "uz.sweetmarket.app",
                                      sha256Cert: k.sha256Cert || "",
                                      rateLimitPerMinute: String(k.rateLimitPerMinute || 120),
                                      minAppVersionCode: String(k.minAppVersionCode || 1),
                                      allowedIps: k.allowedIps || "",
                                      enforceBundleId: Boolean(k.enforceBundleId),
                                      requireSignature: Boolean(k.requireSignature),
                                      allowedScopes: Array.isArray(k.allowedScopes)
                                        ? k.allowedScopes
                                        : ["catalog", "auth", "orders", "ai_cake", "profile", "reminders", "legal"],
                                    });
                                    setShowApiKeyModal(true);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <Edit3 className="w-3 h-3" />
                                  <span>Sozlash</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/api-keys/${k.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({ rotateKey: true }),
                                      });
                                      showToast("Kalit xavfsiz yangilandi (Rotated)!");
                                      loadAllAdminData("api_system");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-semibold cursor-pointer"
                                  title="Yangi token generatsiya qilish"
                                >
                                  Yangilash
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/api-keys/${k.id}`, { method: "DELETE" });
                                      showToast("API kalit o'chirildi");
                                      loadAllAdminData("api_system");
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                  title="O'chirish"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      {apiKeysList.length === 0 && (
                        <tr>
                          <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                            Hali API kalitlar yo&apos;q. Yangi kalit yarating.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Live API Filter Playground + Endpoint Reference */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
                  <div className="flex items-center gap-2">
                    <Filter className="w-4 h-4 text-[#5B2E10]" />
                    <h3 className="text-sm font-bold text-slate-900">
                      API Filtrlar &amp; So&apos;rov Sinovchisi (/api/v1/products)
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-slate-700 mb-1">Sinov API Kaliti (X-API-Key)</label>
                      <select
                        value={apiTestKey}
                        onChange={(e) => setApiTestKey(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                      >
                        <option value="">Kalit tanlang...</option>
                        {apiKeysList.map((k) => (
                          <option key={k.id} value={k.key}>
                            {k.name} ({k.bundleId}) {k.isActive ? "" : "[NOFAOL]"}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Kategoriya (category)</label>
                      <input
                        type="text"
                        value={apiTestCategory}
                        onChange={(e) => setApiTestCategory(e.target.value)}
                        placeholder="Masalan: Tortlar"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Qidiruv (search)</label>
                      <input
                        type="text"
                        value={apiTestSearch}
                        onChange={(e) => setApiTestSearch(e.target.value)}
                        placeholder="Masalan: shokolad"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Min Narx (minPrice)</label>
                      <input
                        type="number"
                        value={apiTestMinPrice}
                        onChange={(e) => setApiTestMinPrice(e.target.value)}
                        placeholder="50000"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Max Narx (maxPrice)</label>
                      <input
                        type="number"
                        value={apiTestMaxPrice}
                        onChange={(e) => setApiTestMaxPrice(e.target.value)}
                        placeholder="300000"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">Saralash (sortBy)</label>
                      <select
                        value={apiTestSort}
                        onChange={(e) => setApiTestSort(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                      >
                        <option value="newest">Eng yangilari (newest)</option>
                        <option value="price_asc">Arzonidan qimmatiga (price_asc)</option>
                        <option value="price_desc">Qimmatidan arzoniga (price_desc)</option>
                        <option value="rating">Yuqori reyting (rating)</option>
                        <option value="popular">Eng ko&apos;p sotilgan (popular)</option>
                      </select>
                    </div>
                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={apiTestLoading || !apiTestKey}
                        onClick={async () => {
                          setApiTestLoading(true);
                          try {
                            const qs = new URLSearchParams();
                            if (apiTestCategory.trim()) qs.set("category", apiTestCategory.trim());
                            if (apiTestSearch.trim()) qs.set("search", apiTestSearch.trim());
                            if (apiTestMinPrice.trim()) qs.set("minPrice", apiTestMinPrice.trim());
                            if (apiTestMaxPrice.trim()) qs.set("maxPrice", apiTestMaxPrice.trim());
                            if (apiTestSort) qs.set("sortBy", apiTestSort);
                            qs.set("limit", "10");
                            const selectedKeyObj = apiKeysList.find((k) => k.key === apiTestKey);
                            const res = await fetch(`/api/v1/products?${qs.toString()}`, {
                              headers: {
                                "X-API-Key": apiTestKey,
                                "X-App-Package": selectedKeyObj?.bundleId || "uz.sweetmarket.app",
                                "X-App-Version": String(selectedKeyObj?.minAppVersionCode || 1),
                              },
                            });
                            const data = await res.json().catch(() => ({}));
                            setApiTestResult({ status: res.status, body: data });
                            loadAllAdminData("api_system");
                          } catch (err: any) {
                            setApiTestResult({ status: 0, body: { error: err.message } });
                          } finally {
                            setApiTestLoading(false);
                          }
                        }}
                        className="w-full px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>{apiTestLoading ? "Sinov..." : "So'rov Yuborish"}</span>
                      </button>
                    </div>
                  </div>

                  {apiTestResult && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-slate-600">Server Javobi:</span>
                        <span
                          className={`font-mono ${
                            apiTestResult.status >= 200 && apiTestResult.status < 300
                              ? "text-emerald-700"
                              : "text-rose-700"
                          }`}
                        >
                          HTTP {apiTestResult.status}
                        </span>
                      </div>
                      <pre className="p-3 bg-slate-900 text-slate-100 rounded-lg overflow-x-auto max-h-56 text-[11px] font-mono">
                        {JSON.stringify(apiTestResult.body, null, 2)}
                      </pre>
                    </div>
                  )}
                </div>

                {/* Full Endpoint Coverage Summary */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <FileText className="w-4 h-4 text-[#5B2E10]" />
                      <h3 className="text-sm font-bold text-slate-900">
                        Android Web-Saytdek Ishlashi Uchun Tayyor Endpointlar
                      </h3>
                    </div>
                  </div>
                  <div className="divide-y divide-slate-100 text-[11px]">
                    {[
                      { m: "GET", path: "/api/v1/bootstrap", desc: "Katalog, bannerlar, restoranlar, TolovGo holati" },
                      { m: "GET", path: "/api/v1/products", desc: "Filtrlar: category, search, targetGender, targetRecipient, sortBy" },
                      { m: "GET", path: "/api/v1/restaurants", desc: "Hamkorlar: category, search, acceptsCustomAiCakes" },
                      { m: "POST", path: "/api/v1/auth/telegram-code/create", desc: "Telegram Bot orqali xavfsiz kirish (Bearer token)" },
                      { m: "GET/PATCH", path: "/api/v1/me", desc: "Mijoz profili, bonuslar, tug'ilgan kun va TolovGo" },
                      { m: "GET/POST", path: "/api/v1/cart/* & /favorites/*", desc: "Savatcha va sevimli mahsulotlarni sinxronlash" },
                      { m: "POST", path: "/api/v1/orders", desc: "Buyurtma yaratish (paymentMethod='TolovGo') + payUrl qaytarish" },
                      { m: "POST", path: "/api/v1/payments/tolovgo/create", desc: "To'lanmagan buyurtma uchun TolovGo havola olish" },
                      { m: "GET", path: "/api/v1/payments/tolovgo/status/:orderNumber", desc: "Android ilovadan to'lov holatini real-vaqt tekshirish" },
                      { m: "POST", path: "/api/v1/ai-cakes/generate", desc: "AI tort dizayn yaratish va restoranga narx so'rovi yuborish" },
                      { m: "GET/POST", path: "/api/v1/reminders", desc: "Yaqinlarning tug'ilgan kun eslatmalari" },
                    ].map((ep) => (
                      <div key={ep.path} className="py-2 flex items-center justify-between gap-3">
                        <div className="font-mono font-semibold text-slate-900 truncate">
                          <span className="text-[#5B2E10] mr-2">{ep.m}</span>
                          {ep.path}
                        </div>
                        <span className="text-slate-500 text-right shrink-0 max-w-[230px] truncate">
                          {ep.desc}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1 text-[11px] text-slate-600">
                    <div className="font-bold text-slate-900">
                      Yagona To&apos;lov Qoidasi (Android &amp; Web):
                    </div>
                    <p>
                      Barcha onlayn to&apos;lovlar yagona <strong>TolovGo</strong> tizimi orqali
                      amalga oshiriladi (ichida Payme, Click, Uzum Bank, Uzcard, Humo mavjud). Android
                      ilovada <code className="font-mono">paymentMethod: &quot;TolovGo&quot;</code>{" "}
                      yuboring va qaytgan <code className="font-mono">tolovgoPayUrl</code> ni Custom
                      Tabs da oching. Sozlamalar bo&apos;limidan TolovGo Secret Key va CORS domenini
                      boshqarishingiz mumkin.
                    </p>
                  </div>
                </div>
              </div>

              {/* SweetMarket Store Control MCP + OAuth 2.0 Panel */}
              {(() => {
                const origin =
                  typeof window !== "undefined" ? window.location.origin : "https://www.sweetmarket.uz";
                const storeMcpUrl = `${origin}/store-mcp`;
                const storeMetaUrl = `${origin}/.well-known/oauth-protected-resource/store-mcp`;
                const storeClients = storeMcpClients.filter((cl) =>
                  String(cl.scopes || "").includes("store:")
                );
                const storeTokens = storeMcpTokens.filter((tok) =>
                  String(tok.scope || "").includes("store:")
                );
                const reloadStoreMcp = async () => {
                  setStoreMcpLoading(true);
                  try {
                    const res = await apiFetch("/api/admin/mail/oauth/clients");
                    setStoreMcpClients(res?.clients || []);
                    setStoreMcpTokens(res?.tokens || []);
                  } catch (err: any) {
                    showToast(err?.message || "Store MCP ma'lumotlari yuklanmadi.");
                  } finally {
                    setStoreMcpLoading(false);
                  }
                };

                return (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <Bot className="w-4 h-4 text-[#5B2E10]" />
                          <h3 className="text-sm font-bold text-slate-900">
                            SweetMarket Do&apos;kon Boshqaruvi — ChatGPT &amp; AI MCP Server (OAuth 2.0)
                          </h3>
                          <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                            SweetMail&apos;dan Izolyatsiyalangan
                          </span>
                        </div>
                        <p className="text-xs text-slate-500">
                          ChatGPT, Claude yoki Cursor AI orqali do&apos;kon statistikasini kuzatish, buyurtma holatini
                          yangilash, mahsulot qoldiq/narxini boshqarish va xavfsizlik hisobotini ko&apos;rish uchun
                          alohida himoyalangan MCP server.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={reloadStoreMcp}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${storeMcpLoading ? "animate-spin" : ""}`} />
                        <span>Yangilash</span>
                      </button>
                    </div>

                    {/* Endpoint URLs */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                        <div className="font-semibold text-slate-700">
                          Store Control MCP URL (ChatGPT / Claude / Cursor uchun):
                        </div>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono text-[11px] text-slate-900 truncate select-all">
                            {storeMcpUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(storeMcpUrl);
                              showToast("Store MCP URL nusxalandi");
                            }}
                            className="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white rounded font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Nusxa</span>
                          </button>
                        </div>
                      </div>

                      <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                        <div className="font-semibold text-slate-700">
                          OAuth 2.0 Protected Resource Metadata (RFC 9728):
                        </div>
                        <div className="flex items-center gap-2">
                          <code className="flex-1 px-2.5 py-1.5 bg-white border border-slate-200 rounded font-mono text-[11px] text-slate-900 truncate select-all">
                            {storeMetaUrl}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(storeMetaUrl);
                              showToast("Store OAuth Metadata URL nusxalandi");
                            }}
                            className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 rounded font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Nusxa</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Built-in Security Guarantees & Tool Capabilities */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 text-xs">
                      <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-200 space-y-2">
                        <div className="flex items-center gap-1.5 font-bold text-amber-950">
                          <Lock className="w-3.5 h-3.5 text-amber-800" />
                          <span>Do&apos;kon Xavfsizlik Qoidalari (Avtomatik Himoya)</span>
                        </div>
                        <ul className="space-y-1.5 text-[11px] text-amber-900 list-disc pl-4">
                          <li>
                            <strong>SweetMail bilan qat&apos;iy ajratilgan:</strong> Pochta tokenlari do&apos;konga,
                            do&apos;kon tokenlari esa pochtaga (<code className="font-mono">/mcp</code>) kira olmaydi.
                          </li>
                          <li>
                            <strong>To&apos;lov va maxfiy kalitlar yopiq:</strong> AI <code className="font-mono">paymentStatus</code> ni
                            o&apos;zgartira olmaydi, buyurtma/mahsulot o&apos;chira olmaydi, STIR/Bank/TolovGo kalitlarini ko&apos;ra olmaydi.
                          </li>
                          <li>
                            <strong>Shaxsiy raqamlar yashirilgan &amp; Audit:</strong> Mijoz telefoni niqoblanadi,
                            har bir o&apos;zgartirish <code className="font-mono">auditLogs</code> ga yoziladi va
                            10 daqiqada max 20 ta o&apos;zgartirish bilan cheklanadi.
                          </li>
                          <li>
                            <strong>Do&apos;konni pauza qilish:</strong> Faqat <strong>Master Admin</strong> tasdiqlagan
                            <code className="font-mono">store:settings:write</code> ruxsati bilan ishlaydi.
                          </li>
                        </ul>
                      </div>

                      <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                        <div className="flex items-center gap-1.5 font-bold text-slate-900">
                          <Activity className="w-3.5 h-3.5 text-[#5B2E10]" />
                          <span>12 ta Mavjud AI Nazorat Instrumenti (Tools)</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                          {[
                            { name: "get_store_overview", mode: "O'qish" },
                            { name: "list_orders", mode: "O'qish" },
                            { name: "get_order_detail", mode: "O'qish" },
                            { name: "list_products", mode: "O'qish" },
                            { name: "list_partners_and_requests", mode: "O'qish" },
                            { name: "get_security_and_audit_report", mode: "O'qish" },
                            { name: "update_order_status", mode: "Yozish" },
                            { name: "update_product_availability", mode: "Yozish" },
                            { name: "upload_product_image", mode: "Yozish" },
                            { name: "create_image_upload_link", mode: "Yozish" },
                            { name: "create_product", mode: "Yozish" },
                            { name: "set_store_pause_status", mode: "Master" },
                          ].map((tool) => (
                            <div
                              key={tool.name}
                              className="px-2.5 py-1.5 rounded bg-white border border-slate-200 flex items-center justify-between gap-2"
                            >
                              <code className="font-mono text-slate-800 truncate">{tool.name}</code>
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                                  tool.mode === "O'qish"
                                    ? "bg-slate-100 text-slate-700"
                                    : tool.mode === "Yozish"
                                    ? "bg-amber-100 text-amber-800"
                                    : "bg-rose-100 text-rose-700"
                                }`}
                              >
                                {tool.mode}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Manual Store OAuth Client Generator */}
                    <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-white">
                      <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                        <KeyRound className="w-4 h-4 text-[#5B2E10]" />
                        <span>Qo&apos;lda Store OAuth 2.0 Client yaratish (ChatGPT / Custom Connector uchun)</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-[1fr_1.4fr_auto] gap-2.5 items-end text-xs">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Ilova nomi
                          </label>
                          <input
                            type="text"
                            value={storeMcpClientName}
                            onChange={(e) => setStoreMcpClientName(e.target.value)}
                            placeholder="ChatGPT Store Control"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                            Redirect URI (HTTPS)
                          </label>
                          <input
                            type="text"
                            value={storeMcpRedirectUri}
                            onChange={(e) => setStoreMcpRedirectUri(e.target.value)}
                            placeholder="https://chatgpt.com/connector_platform_oauth_redirect"
                            className="w-full px-3 py-2 rounded-lg border border-slate-200 font-mono"
                          />
                        </div>
                        <button
                          type="button"
                          disabled={
                            creatingStoreMcpClient ||
                            !storeMcpClientName.trim() ||
                            !storeMcpRedirectUri.trim()
                          }
                          onClick={async () => {
                            setCreatingStoreMcpClient(true);
                            try {
                              const data = await apiFetch("/api/admin/mail/oauth/clients", {
                                method: "POST",
                                body: JSON.stringify({
                                  clientName: storeMcpClientName.trim(),
                                  redirectUri: storeMcpRedirectUri.trim(),
                                  withSecret: storeMcpWithSecret,
                                  resourceType: "store",
                                }),
                              });
                              if (data?.client?.clientId) {
                                setFreshStoreMcpCredentials({
                                  clientId: data.client.clientId,
                                  clientSecret: data.clientSecret || null,
                                  clientName: data.client.clientName,
                                });
                              }
                              showToast("Store Control OAuth Client yaratildi!");
                              await reloadStoreMcp();
                            } catch (err: any) {
                              showToast(err?.message || "Store OAuth Client yaratib bo'lmadi.");
                            } finally {
                              setCreatingStoreMcpClient(false);
                            }
                          }}
                          className="px-4 py-2 rounded-lg bg-[#5B2E10] text-white font-semibold hover:bg-[#4a240c] disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
                        >
                          {creatingStoreMcpClient ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Plus className="w-3.5 h-3.5" />
                          )}
                          <span>Store Client yaratish</span>
                        </button>
                      </div>
                      <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={storeMcpWithSecret}
                          onChange={(e) => setStoreMcpWithSecret(e.target.checked)}
                          className="rounded border-slate-300"
                        />
                        <span>Client Secret ham generatsiya qilish (Confidential OAuth app uchun)</span>
                      </label>

                      {freshStoreMcpCredentials && (
                        <div className="p-3 rounded-lg bg-amber-50 border border-amber-300 text-xs text-amber-950 space-y-2">
                          <div className="font-bold">
                            Yangi Store OAuth ma&apos;lumotlari ({freshStoreMcpCredentials.clientName}) — Client Secret faqat bir marta ko&apos;rsatiladi:
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold">Client ID:</span>
                            <code className="bg-white px-2 py-1 rounded border border-amber-200 font-mono">
                              {freshStoreMcpCredentials.clientId}
                            </code>
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(freshStoreMcpCredentials.clientId);
                                showToast("Client ID nusxalandi");
                              }}
                              className="px-2 py-1 rounded bg-amber-800 text-white text-[11px] font-semibold cursor-pointer"
                            >
                              Nusxa
                            </button>
                          </div>
                          {freshStoreMcpCredentials.clientSecret && (
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold">Client Secret:</span>
                              <code className="bg-white px-2 py-1 rounded border border-amber-200 font-mono break-all">
                                {freshStoreMcpCredentials.clientSecret}
                              </code>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard?.writeText(
                                    freshStoreMcpCredentials.clientSecret || ""
                                  );
                                  showToast("Client Secret nusxalandi");
                                }}
                                className="px-2 py-1 rounded bg-amber-800 text-white text-[11px] font-semibold cursor-pointer"
                              >
                                Nusxa
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Connected Store OAuth Clients & Active Store Tokens */}
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                      <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                        <h4 className="text-xs font-bold text-slate-900">
                          Ro&apos;yxatdan o&apos;tgan Store OAuth Ilovalar ({storeClients.length})
                        </h4>
                        {storeClients.length === 0 ? (
                          <div className="text-xs text-slate-400 py-3">
                            Hali Store OAuth ilovasi ulanmagan. ChatGPT ulanganda avtomatik qo&apos;shiladi.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {storeClients.map((cl) => (
                              <div
                                key={cl.id}
                                className="p-3 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="font-bold text-slate-900 flex flex-wrap items-center gap-1.5">
                                    <span>{cl.clientName}</span>
                                    <code className="text-[11px] font-normal px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                      {cl.clientId}
                                    </code>
                                  </div>
                                  <div className="text-[11px] text-slate-500 truncate">
                                    Scopes: {cl.scopes}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/mail/oauth/clients/${cl.id}`, {
                                        method: "DELETE",
                                      });
                                      showToast("Store OAuth ilova va tokenlari o'chirildi.");
                                      await reloadStoreMcp();
                                    } catch (err: any) {
                                      showToast(err?.message || "O'chirib bo'lmadi.");
                                    }
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>O&apos;chirish</span>
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="border border-slate-200 rounded-xl p-4 space-y-2.5 bg-white">
                        <h4 className="text-xs font-bold text-slate-900">
                          Faol Store MCP Token Sessiyalari ({storeTokens.length})
                        </h4>
                        {storeTokens.length === 0 ? (
                          <div className="text-xs text-slate-400 py-3">
                            Hozircha faol Store MCP token sessiyalari yo&apos;q.
                          </div>
                        ) : (
                          <div className="space-y-2">
                            {storeTokens.map((tok) => (
                              <div
                                key={tok.id}
                                className="p-3 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                              >
                                <div className="min-w-0 space-y-0.5">
                                  <div className="font-semibold text-slate-900">
                                    {tok.clientName}
                                  </div>
                                  <div className="text-[11px] text-slate-500">
                                    Scopes: <code>{tok.scope}</code>
                                    {tok.lastUsedAt
                                      ? ` · Oxirgi faollik: ${new Date(tok.lastUsedAt).toLocaleString("uz-UZ")}`
                                      : ""}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await apiFetch(`/api/admin/mail/oauth/tokens/${tok.id}/revoke`, {
                                        method: "POST",
                                      });
                                      showToast("Store MCP token sessiyasi bekor qilindi.");
                                      await reloadStoreMcp();
                                    } catch (err: any) {
                                      showToast(err?.message || "Bekor qilib bo'lmadi.");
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
                  </div>
                );
              })()}
            </div>
          )}

          {/* 12A-2. CONNECTED APPS & INTEGRATIONS MEGA CONTROL HUB */}
          {section === "connected_apps" && (
            <AdminConnectedAppsHub
              apiFetch={apiFetch}
              showToast={showToast}
              isMasterAdmin={isMasterAdmin}
              onNavigateSection={(next) => setSection(next)}
            />
          )}

          {/* 12B. SECURITY PATENTS & INTRUSION INCIDENTS SECTION */}
          {section === "security_alerts" && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[
                  {
                    label: "Jami Xavfsizlik Patentlari",
                    val: String(securityIncidentsList.length),
                    sub: "Barcha qayd etilgan urinishlar",
                  },
                  {
                    label: "Hozir Bloklangan IPlar",
                    val: String(securityStats.activeBlockedCount),
                    sub: "Faol himoya ostida",
                  },
                  {
                    label: "O'qilmagan Yangi Xabarlar",
                    val: String(securityStats.unreadCount),
                    sub: "Administrator tasdig'ini kutmoqda",
                  },
                  {
                    label: "Oxirgi 24 Soatda",
                    val: String(securityStats.total24hCount),
                    sub: "5 urinishdan bloklangan hujumlar",
                  },
                ].map((stat) => (
                  <div key={stat.label} className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-xs font-medium text-slate-500">{stat.label}</p>
                    <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stat.val}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{stat.sub}</p>
                  </div>
                ))}
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 flex-1">
                    <div className="relative flex-1 min-w-[220px] max-w-sm">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={securitySearch}
                        onChange={(e) => setSecuritySearch(e.target.value)}
                        placeholder="IP, shahar, patent kodi yoki endpoint..."
                        className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {[
                        { id: "all", label: "Barchasi" },
                        { id: "blocked", label: "Faol Blok" },
                        { id: "unread", label: "O'qilmagan" },
                        { id: "unblocked", label: "Yechilgan" },
                      ].map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setSecurityFilter(tab.id as any)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-md transition cursor-pointer whitespace-nowrap ${
                            securityFilter === tab.id
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {securityStats.unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await apiFetch("/api/admin/security-alerts/read-all", {
                              method: "POST",
                            });
                            showToast("Barcha patentlar o'qildi deb belgilandi");
                            loadAllAdminData("security_alerts");
                          } catch (err: any) {
                            showToast(err.message);
                          }
                        }}
                        className="px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                      >
                        Barchasini o&apos;qildi
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        downloadProfessionalCsv({
                          filename: `sweetmarket-xavfsizlik-patentlari-${new Date()
                            .toISOString()
                            .slice(0, 10)}.csv`,
                          title: "SWEETMARKET — XAVFSIZLIK PATENTLARI VA BLOKLANGAN IP REESTRI",
                          organization: "SweetMarket Security Operations",
                          filterSummary: `Jami yozuvlar: ${securityIncidentsList.length}`,
                          columns: [
                            { header: "Patent Kodi", type: "code", value: (i: any) => i.incidentCode },
                            { header: "IP Manzil", type: "code", value: (i: any) => i.ipAddress },
                            { header: "Davlat", type: "text", value: (i: any) => i.country },
                            { header: "Hudud", type: "text", value: (i: any) => i.region },
                            { header: "Shahar", type: "text", value: (i: any) => i.city },
                            { header: "Provayder", type: "text", value: (i: any) => i.isp },
                            { header: "Nishon Endpoint", type: "code", value: (i: any) => i.targetEndpoint },
                            { header: "Urinishlar", type: "number", value: (i: any) => i.attemptsCount },
                            { header: "Holat", type: "text", value: (i: any) => i.status },
                            { header: "Yaratilgan vaqt", type: "date", value: (i: any) => i.createdAt },
                          ],
                          rows: securityIncidentsList,
                        });
                        showToast("Xavfsizlik patentlari CSV ga eksport qilindi!");
                      }}
                      className="px-3 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV Yuklash</span>
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <tr>
                        <th className="px-4 py-3">Patent &amp; Vaqt</th>
                        <th className="px-4 py-3">IP &amp; Provayder</th>
                        <th className="px-4 py-3">Hudud / Joylashuv</th>
                        <th className="px-4 py-3">Nishon &amp; Urinish</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Amallar</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {(() => {
                        const nowMs = Date.now();
                        const filtered = securityIncidentsList.filter((item) => {
                          const isStillBlocked =
                            item.status === "blocked" && new Date(item.blockedUntil).getTime() > nowMs;
                          if (securityFilter === "blocked" && !isStillBlocked) return false;
                          if (securityFilter === "unread" && item.isReadByAdmin) return false;
                          if (securityFilter === "unblocked" && item.status !== "unblocked") return false;
                          if (securitySearch.trim()) {
                            const q = securitySearch.trim().toLowerCase();
                            return (
                              item.incidentCode.toLowerCase().includes(q) ||
                              item.ipAddress.toLowerCase().includes(q) ||
                              item.city.toLowerCase().includes(q) ||
                              item.country.toLowerCase().includes(q) ||
                              item.targetEndpoint.toLowerCase().includes(q)
                            );
                          }
                          return true;
                        });

                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="px-4 py-12 text-center text-slate-400">
                                Hozircha ushbu filtr bo&apos;yicha xavfsizlik patentlari yo&apos;q. Tizim himoyada.
                              </td>
                            </tr>
                          );
                        }

                        return filtered.map((inc) => {
                          const isStillBlocked =
                            inc.status === "blocked" && new Date(inc.blockedUntil).getTime() > nowMs;
                          return (
                            <tr
                              key={inc.id}
                              className={`hover:bg-slate-50 ${!inc.isReadByAdmin ? "bg-rose-50/40" : ""}`}
                            >
                              <td className="px-4 py-3">
                                <div className="font-mono font-bold text-slate-900">
                                  {inc.incidentCode}
                                  {!inc.isReadByAdmin && (
                                    <span className="ml-2 text-[10px] font-sans font-bold text-rose-600">
                                      YANGI
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                                  {new Date(inc.createdAt).toLocaleString("uz-UZ", {
                                    timeZone: "Asia/Tashkent",
                                  })}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-mono font-semibold text-slate-900 tabular-nums">
                                  {inc.ipAddress}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[200px]">
                                  {inc.isp}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-medium text-slate-800">
                                  {inc.country} · {inc.city}
                                </div>
                                <div className="text-[11px] text-slate-500 truncate max-w-[190px]">
                                  {inc.region}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-mono text-[11px] text-slate-800">
                                  {inc.targetEndpoint}
                                </div>
                                <div className="text-[11px] text-rose-600 font-semibold tabular-nums">
                                  {inc.attemptsCount} / 5 urinish
                                  {inc.attemptedIdentifier ? ` · ${inc.attemptedIdentifier}` : ""}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                {isStillBlocked ? (
                                  <span className="text-rose-700 font-semibold">
                                    Bloklangan (
                                    {Math.max(
                                      1,
                                      Math.ceil((new Date(inc.blockedUntil).getTime() - nowMs) / 60000)
                                    )}{" "}
                                    daq)
                                  </span>
                                ) : inc.status === "unblocked" ? (
                                  <span className="text-emerald-700 font-semibold">Blok yechilgan</span>
                                ) : inc.status === "detected" ? (
                                  <span className="text-amber-700 font-semibold">Shubhali so&apos;rov</span>
                                ) : (
                                  <span className="text-slate-500 font-medium">Muddati tugagan</span>
                                )}
                              </td>
                              <td className="px-4 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setSelectedSecurityIncident(inc);
                                      if (!inc.isReadByAdmin) {
                                        await apiFetch(`/api/admin/security-alerts/${inc.id}/read`, {
                                          method: "POST",
                                        }).catch(() => {});
                                        loadAllAdminData("security_alerts");
                                      }
                                    }}
                                    className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold cursor-pointer whitespace-nowrap"
                                  >
                                    Dossier
                                  </button>
                                  {isStillBlocked ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await apiFetch(
                                            `/api/admin/security-alerts/${inc.id}/unblock`,
                                            { method: "POST" }
                                          );
                                          showToast(`${inc.ipAddress} bloki yechildi!`);
                                          loadAllAdminData("security_alerts");
                                        } catch (err: any) {
                                          showToast(err.message);
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                    >
                                      <Unlock className="w-3 h-3" />
                                      <span>Yechish</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        try {
                                          await apiFetch(
                                            `/api/admin/security-alerts/${inc.id}/reblock`,
                                            {
                                              method: "POST",
                                              body: JSON.stringify({ durationMinutes: 60 }),
                                            }
                                          );
                                          showToast(`${inc.ipAddress} 60 daqiqaga bloklandi!`);
                                          loadAllAdminData("security_alerts");
                                        } catch (err: any) {
                                          showToast(err.message);
                                        }
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer whitespace-nowrap"
                                    >
                                      Bloklash
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 13. SETTINGS & DIAGNOSTICS SECTION */}
        </main>
      </div>

      {/* ORDER INSPECTOR MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900 font-mono">
                  {selectedOrder.orderNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  {selectedOrder.customerName} · {selectedOrder.phone || "Telefon yo'q"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <p className="font-semibold text-slate-700">Buyurtma tarkibi:</p>
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-1.5">
                {(selectedOrder.itemsJson || []).map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {it.name} × {it.quantity}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {(Number(it.unitPrice) * Number(it.quantity)).toLocaleString()} so'm
                    </span>
                  </div>
                ))}
                <div className="border-t border-slate-200 pt-1.5 flex justify-between font-bold text-slate-900">
                  <span>Jami ({selectedOrder.paymentMethod})</span>
                  <span className="font-mono tabular-nums">
                    {Number(selectedOrder.totalAmount).toLocaleString()} so'm
                  </span>
                </div>
              </div>
              <div className="flex items-start justify-between gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3">
                <div className="space-y-1 text-slate-700">
                  <p>
                    <span className="font-semibold">Manzil:</span> {selectedOrder.deliveryAddress}
                  </p>
                  {(() => {
                    const ordLat =
                      selectedOrder.deliveryLatitude ?? selectedOrder.customerLatitude ?? null;
                    const ordLon =
                      selectedOrder.deliveryLongitude ?? selectedOrder.customerLongitude ?? null;
                    const addrMatch = String(selectedOrder.deliveryAddress || "").match(
                      /\[(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)\]/
                    );
                    const finalLat =
                      ordLat != null && Number.isFinite(Number(ordLat))
                        ? Number(ordLat)
                        : addrMatch
                        ? Number(addrMatch[1])
                        : null;
                    const finalLon =
                      ordLon != null && Number.isFinite(Number(ordLon))
                        ? Number(ordLon)
                        : addrMatch
                        ? Number(addrMatch[2])
                        : null;

                    return (
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        {finalLat != null && finalLon != null && (
                          <>
                            <a
                              href={`https://www.google.com/maps?q=${finalLat.toFixed(6)},${finalLon.toFixed(6)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold inline-flex items-center gap-1"
                            >
                              <MapPin className="w-3 h-3" />
                              <span>Google Maps</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                            <a
                              href={`https://yandex.com/maps/?pt=${finalLon.toFixed(6)},${finalLat.toFixed(6)}&z=16&l=map`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-[#5B2E10] border border-amber-200 font-semibold inline-flex items-center gap-1"
                            >
                              <span>Yandex Maps</span>
                              <ExternalLink className="w-2.5 h-2.5" />
                            </a>
                          </>
                        )}
                        {selectedOrder.customerTelegramId && (
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                const resp = await apiFetch(
                                  `/api/admin/orders/${selectedOrder.id}/request-location-bot`,
                                  { method: "POST" }
                                );
                                showToast(resp.message || "Botga lokatsiya so'rovi yuborildi!");
                              } catch (err: any) {
                                showToast(err.message);
                              }
                            }}
                            className="px-2 py-1 rounded-md bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <MapPin className="w-3 h-3 text-emerald-600" />
                            <span>Botdan lokatsiya so&apos;rash</span>
                          </button>
                        )}
                      </div>
                    );
                  })()}
                  <p>
                    <span className="font-semibold">To&apos;lov holati:</span>{" "}
                    <span className={selectedOrder.paymentStatus === "paid" ? "text-emerald-700 font-bold" : "text-amber-700 font-semibold"}>
                      {selectedOrder.paymentStatus === "paid" ? "To'langan (TolovGo)" : "To'lov kutilmoqda"}
                    </span>
                  </p>
                  {selectedOrder.cakeInscription && (
                    <p className="text-amber-900 font-semibold">
                      Tortga yozuv: &quot;{selectedOrder.cakeInscription}&quot;
                    </p>
                  )}
                  {Array.isArray(selectedOrder.birthdayExtrasJson) && selectedOrder.birthdayExtrasJson.length > 0 && (
                    <p className="text-slate-700 font-semibold">
                      Bayram qo&apos;shimchalari: {selectedOrder.birthdayExtrasJson.join(", ")} (+
                      {Number(selectedOrder.birthdayExtrasTotal || 0).toLocaleString()} so&apos;m)
                    </p>
                  )}
                  {selectedOrder.scheduledDeliveryAt && (
                    <p className="text-amber-800 font-semibold tabular-nums">
                      Belgilangan vaqt: {selectedOrder.scheduledDeliveryAt}
                    </p>
                  )}
                  {Number(selectedOrder.pickupBonusAwarded || 0) > 0 && (
                    <p className="text-emerald-700 font-semibold tabular-nums">
                      O&apos;zim olib ketaman bonusi: +{Number(selectedOrder.pickupBonusAwarded).toLocaleString()} so&apos;m
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const ordLat =
                      selectedOrder.deliveryLatitude ?? selectedOrder.customerLatitude ?? null;
                    const ordLon =
                      selectedOrder.deliveryLongitude ?? selectedOrder.customerLongitude ?? null;
                    const summaryText = [
                      `Buyurtma: ${selectedOrder.orderNumber}`,
                      `Mijoz: ${selectedOrder.customerName} (${selectedOrder.phone || "Raqamsiz"})`,
                      `Manzil: ${selectedOrder.deliveryAddress}`,
                      ordLat != null && ordLon != null
                        ? `Xarita: https://www.google.com/maps?q=${Number(ordLat).toFixed(6)},${Number(ordLon).toFixed(6)}`
                        : null,
                      selectedOrder.scheduledDeliveryAt
                        ? `Vaqt: ${selectedOrder.scheduledDeliveryAt}`
                        : null,
                      `Summa: ${Number(selectedOrder.totalAmount).toLocaleString()} so'm (${selectedOrder.paymentMethod})`,
                    ]
                      .filter(Boolean)
                      .join("\n");
                    navigator.clipboard?.writeText(summaryText);
                    showToast("Kuryer uchun ma'lumot nusxalandi!");
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Nusxalash</span>
                </button>
              </div>
              {(() => {
                const ordLat =
                  selectedOrder.deliveryLatitude ?? selectedOrder.customerLatitude ?? null;
                const ordLon =
                  selectedOrder.deliveryLongitude ?? selectedOrder.customerLongitude ?? null;
                const addrMatch = String(selectedOrder.deliveryAddress || "").match(
                  /\[(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)\]/
                );
                const finalLat =
                  ordLat != null && Number.isFinite(Number(ordLat))
                    ? Number(ordLat)
                    : addrMatch
                    ? Number(addrMatch[1])
                    : null;
                const finalLon =
                  ordLon != null && Number.isFinite(Number(ordLon))
                    ? Number(ordLon)
                    : addrMatch
                    ? Number(addrMatch[2])
                    : null;
                if (finalLat == null || finalLon == null || selectedOrder.deliverySpeed === "pickup") {
                  return null;
                }
                return (
                  <RealInteractiveMap
                    mode="view"
                    heightClass="h-[180px]"
                    latitude={finalLat}
                    longitude={finalLon}
                    title={`Yetkazish nuqtasi (${selectedOrder.orderNumber})`}
                    addressNote={selectedOrder.deliveryAddress}
                  />
                );
              })()}
              {Array.isArray(selectedOrder.attachmentsJson) &&
                selectedOrder.attachmentsJson.length > 0 && (
                  <div className="pt-2 space-y-2">
                    <p className="font-semibold text-slate-700">
                      Buyurtmaga biriktirilgan fayllar va dizaynlar (
                      {selectedOrder.attachmentsJson.length}):
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {selectedOrder.attachmentsJson.map((att: any, idx: number) => {
                        const safeUrl =
                          typeof att?.url === "string" &&
                          (att.url.startsWith("https://") || att.url.startsWith("http://"))
                            ? att.url
                            : "";
                        const isPdf =
                          att?.mimeType === "application/pdf" ||
                          safeUrl.toLowerCase().endsWith(".pdf");
                        return (
                          <div
                            key={`${att?.url || idx}-${idx}`}
                            className="p-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center gap-2.5"
                          >
                            {isPdf || !safeUrl ? (
                              <div className="w-11 h-11 rounded-md bg-amber-100 text-[#5B2E10] flex items-center justify-center shrink-0">
                                <FileText className="w-5 h-5" />
                              </div>
                            ) : (
                              <img
                                src={safeUrl}
                                alt={att?.fileName || "Biriktirilgan rasm"}
                                referrerPolicy="no-referrer"
                                className="w-11 h-11 rounded-md object-cover border border-slate-200 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold text-slate-800 truncate">
                                {att?.fileName || `Fayl #${idx + 1}`}
                              </div>
                              {att?.source && (
                                <div className="text-[10px] text-slate-500">
                                  {att.source === "ai_cake"
                                    ? "AI tort dizayni"
                                    : "Mijoz yuklagan fayl"}
                                </div>
                              )}
                              {safeUrl && (
                                <a
                                  href={safeUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B2E10] hover:underline mt-0.5"
                                >
                                  <span>{isPdf ? "PDF ochish" : "To'liq ko'rish"}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Buyurtma holati</label>
                <select
                  value={orderEditStatus}
                  onChange={(e) => setOrderEditStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">To'lov holati</label>
                <select
                  value={orderEditPaymentStatus}
                  onChange={(e) => setOrderEditPaymentStatus(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                >
                  <option value="pending">Kutilmoqda</option>
                  <option value="paid">To'langan</option>
                  <option value="refunded">Qaytarilgan</option>
                </select>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kuryer ismi</label>
                <input
                  value={orderEditCourier}
                  onChange={(e) => setOrderEditCourier(e.target.value)}
                  placeholder="Masalan: Jasur (Matiz)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Admin izohi</label>
                <input
                  value={orderEditNote}
                  onChange={(e) => setOrderEditNote(e.target.value)}
                  placeholder="Ichki izoh..."
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-between items-center gap-2 pt-2">
              <button
                type="button"
                disabled={downloadingReceiptId === selectedOrder.id}
                onClick={() => handleDownloadAdminReceipt(selectedOrder.id)}
                className="px-3.5 py-2 text-xs font-semibold text-[#5B2E10] bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{downloadingReceiptId === selectedOrder.id ? "Yuklanmoqda..." : "PDF Fiskal Chek"}</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await apiFetch(`/api/admin/orders/${selectedOrder.id}`, {
                        method: "PATCH",
                        body: JSON.stringify({
                          status: orderEditStatus,
                          paymentStatus: orderEditPaymentStatus,
                          courierName: orderEditCourier,
                          adminNote: orderEditNote,
                        }),
                      });
                      setSelectedOrder(null);
                      showToast(
                        res.telegramNotified
                          ? "Saqlandi va mijozga Telegramda xabar yuborildi!"
                          : "Buyurtma holati yangilandi!"
                      );
                      loadAllAdminData("orders");
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] rounded-lg cursor-pointer"
                >
                  Saqlash & Mijozni Xabardor Qilish
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Old product modal removed — inline editor is inside section === "products" */}

      {/* CUSTOMER 360 EDIT & ORDER HISTORY MODAL */}
      {selectedCustomer && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {selectedCustomer.firstName} {selectedCustomer.lastName || ""}
                </h3>
                <p className="text-slate-500">
                  {selectedCustomer.telegramUsername
                    ? `@${selectedCustomer.telegramUsername}`
                    : selectedCustomer.telegramId
                    ? `TG ID: ${selectedCustomer.telegramId}`
                    : selectedCustomer.phone || "Veb mijoz"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-semibold text-slate-700">Manzil: </span>
                  <span className="text-slate-800">{selectedCustomer.address || "Belgilanmagan"}</span>
                </div>
                {selectedCustomer.telegramId && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const resp = await apiFetch(
                          `/api/admin/customers/${selectedCustomer.id}/request-location-bot`,
                          { method: "POST" }
                        );
                        showToast(resp.message || "Botdan lokatsiya so'raldi!");
                      } catch (err: any) {
                        showToast(err.message);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Botdan so&apos;rash</span>
                  </button>
                )}
              </div>
              {selectedCustomer.latitude != null && selectedCustomer.longitude != null && (
                <div className="flex flex-wrap gap-2">
                  <a
                    href={`https://www.google.com/maps?q=${Number(selectedCustomer.latitude).toFixed(6)},${Number(selectedCustomer.longitude).toFixed(6)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-md bg-white border border-emerald-200 text-emerald-800 font-semibold inline-flex items-center gap-1 hover:bg-emerald-50"
                  >
                    <MapPin className="w-3 h-3" />
                    <span>Google Maps</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                  <a
                    href={`https://yandex.com/maps/?pt=${Number(selectedCustomer.longitude).toFixed(6)},${Number(selectedCustomer.latitude).toFixed(6)}&z=16&l=map`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-2.5 py-1 rounded-md bg-white border border-amber-200 text-[#5B2E10] font-semibold inline-flex items-center gap-1 hover:bg-amber-50"
                  >
                    <span>Yandex Maps</span>
                    <ExternalLink className="w-2.5 h-2.5" />
                  </a>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bonuslar (so'm)</label>
                <input
                  type="number"
                  value={custBonusInput}
                  onChange={(e) => setCustBonusInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg tabular-nums"
                />
                <div className="flex gap-1 mt-1.5">
                  {[10000, 50000, -10000].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() =>
                        setCustBonusInput((prev) => String(Math.max(0, Number(prev || 0) + delta)))
                      }
                      className="px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-[#5B2E10] font-semibold cursor-pointer tabular-nums"
                    >
                      {delta > 0 ? `+${(delta / 1000).toFixed(0)}k` : `${(delta / 1000).toFixed(0)}k`}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rol</label>
                <select
                  value={custRoleInput}
                  disabled={selectedCustomer.role === "admin" || selectedCustomer.isMasterAdmin}
                  onChange={(e) => setCustRoleInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg disabled:opacity-60"
                >
                  <option value="customer">Mijoz</option>
                  <option value="courier">Kuryer</option>
                  <option value="marketer">Marketingchi</option>
                  <option value="manager">Menejer</option>
                  {(isMasterAdmin || selectedCustomer.role === "admin") && (
                    <option value="admin">Admin</option>
                  )}
                </select>
                {(selectedCustomer.role === "admin" || selectedCustomer.isMasterAdmin) && (
                  <p className="text-[10px] text-amber-700 mt-1">
                    Admin maqomini oddiy foydalanuvchiga tushirib bo'lmaydi.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">CRM Izoh</label>
              <textarea
                rows={2}
                value={custNotesInput}
                onChange={(e) => setCustNotesInput(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            {!selectedCustomer.isMasterAdmin && (
              <label className="inline-flex items-center gap-2 cursor-pointer font-medium text-rose-600">
                <input
                  type="checkbox"
                  checked={custBlockedInput}
                  onChange={(e) => setCustBlockedInput(e.target.checked)}
                />
                <span>Hisobni bloklash</span>
              </label>
            )}

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <p className="font-semibold text-slate-700">Mijozning So'nggi Buyurtmalari</p>
              {loadingCustomerOrders ? (
                <p className="text-slate-400">Yuklanmoqda...</p>
              ) : selectedCustomerOrders.length === 0 ? (
                <p className="text-slate-400">Buyurtmalar topilmadi</p>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                  {selectedCustomerOrders.map((co) => (
                    <div
                      key={co.id}
                      className="p-2 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between"
                    >
                      <div>
                        <span className="font-mono font-bold text-slate-800">{co.orderNumber}</span>
                        <span className="text-slate-400 ml-2">
                          {new Date(co.createdAt).toLocaleDateString("uz-UZ")} · {co.status}
                        </span>
                      </div>
                      <span className="font-mono font-bold text-slate-900 tabular-nums">
                        {Number(co.totalAmount).toLocaleString()} so'm
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSelectedCustomer(null)}
                className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/api/admin/customers/${selectedCustomer.id}`, {
                      method: "PATCH",
                      body: JSON.stringify({
                        bonusCoins: Number(custBonusInput),
                        role: custRoleInput,
                        isBlocked: custBlockedInput,
                        notes: custNotesInput,
                      }),
                    });
                    setSelectedCustomer(null);
                    showToast("Mijoz ma'lumotlari saqlandi!");
                    loadAllAdminData("customers");
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="px-4 py-2 font-semibold text-white bg-[#5B2E10] rounded-lg cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI CAKE QUOTE APPROVAL MODAL */}
      {quoteTargetCake && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  AI Tort #{quoteTargetCake.id} Narxini Tasdiqlash
                </h3>
                <p className="text-slate-500">
                  {quoteTargetCake.flavor} · {quoteTargetCake.size}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setQuoteTargetCake(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {quoteTargetCake.imageUrl && (
              <img
                src={quoteTargetCake.imageUrl}
                alt={quoteTargetCake.flavor}
                referrerPolicy="no-referrer"
                className="w-full h-44 object-cover rounded-xl border border-slate-200"
              />
            )}

            {toSafeHref(quoteTargetCake.referenceImageUrl) && (
              <div className="p-2.5 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
                <img
                  src={toSafeHref(quoteTargetCake.referenceImageUrl)!}
                  alt="Mijoz namunasi"
                  referrerPolicy="no-referrer"
                  className="w-14 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-slate-800">Mijoz yuklagan namuna rasm</div>
                  <a
                    href={toSafeHref(quoteTargetCake.referenceImageUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5B2E10] hover:underline mt-0.5"
                  >
                    <span>To&apos;liq ko&apos;rish</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            )}

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-1">
              <div className="font-bold text-[#5B2E10] tabular-nums">
                AI Taxminiy: ~{Number(quoteTargetCake.estimatedMinPrice || 0).toLocaleString()} –{" "}
                {Number(quoteTargetCake.estimatedMaxPrice || 0).toLocaleString()} so&apos;m
              </div>
              {quoteTargetCake.aiMatchReason && (
                <p className="text-[11px] text-amber-900">{quoteTargetCake.aiMatchReason}</p>
              )}
              {quoteTargetCake.prompt && (
                <p className="text-[11px] text-slate-700">Mijoz izohi: {quoteTargetCake.prompt}</p>
              )}
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Restoran</label>
              <select
                value={quoteRestaurantInput}
                onChange={(e) => setQuoteRestaurantInput(e.target.value)}
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
              >
                <option value="">Restoran tanlanmagan</option>
                {restaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Yakuniy narx (so&apos;m)</label>
                <input
                  type="number"
                  value={quotePriceInput}
                  onChange={(e) => setQuotePriceInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-bold tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Tayyorlash vaqti</label>
                <input
                  type="text"
                  value={quotePrepInput}
                  onChange={(e) => setQuotePrepInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">Mijozga izoh</label>
              <input
                type="text"
                value={quoteNoteInput}
                onChange={(e) => setQuoteNoteInput(e.target.value)}
                placeholder="Masalan: Tabrik yozuvi bepul qo'shiladi"
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/api/admin/ai-cakes/${quoteTargetCake.id}/quote`, {
                      method: "POST",
                      body: JSON.stringify({
                        action: "reject",
                        matchedRestaurantId: quoteRestaurantInput ? Number(quoteRestaurantInput) : null,
                        ownerNote: quoteNoteInput || "Hozircha bu dizaynni qabul qila olmaymiz.",
                      }),
                    });
                    setQuoteTargetCake(null);
                    showToast("Ariza rad etildi");
                    loadAllAdminData("ai_cakes");
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="px-3 py-2 font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
              >
                Rad Etish
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/api/admin/ai-cakes/${quoteTargetCake.id}/quote`, {
                      method: "POST",
                      body: JSON.stringify({
                        action: "quote",
                        quotedPrice: Number(quotePriceInput),
                        ownerPrepTime: quotePrepInput,
                        ownerNote: quoteNoteInput,
                        matchedRestaurantId: quoteRestaurantInput ? Number(quoteRestaurantInput) : null,
                      }),
                    });
                    setQuoteTargetCake(null);
                    showToast("Yakuniy narx tasdiqlandi va mijozga xabar yuborildi!");
                    loadAllAdminData("ai_cakes");
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
              >
                Narxni Tasdiqlash
              </button>
            </div>
          </div>
        </div>
      )}
      {/* PARTNER APPLICATION APPROVED CREDENTIALS MODAL */}
      {approvedAppResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <h3 className="text-base font-bold text-slate-900">
                  Hamkor Kabineti Yaratildi!
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setApprovedAppResult(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
              <div>
                <span className="text-emerald-800 block text-[11px]">Himoyali kabinet havolasi:</span>
                <strong className="font-mono text-slate-900 break-all">
                  {approvedAppResult.fullPortalUrl || approvedAppResult.portalUrl}
                </strong>
              </div>
              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-emerald-200">
                <div>
                  <span className="text-emerald-800 block text-[11px]">Login:</span>
                  <strong className="font-mono text-slate-900">{approvedAppResult.loginUsername}</strong>
                </div>
                <div>
                  <span className="text-emerald-800 block text-[11px]">Vaqtinchalik parol:</span>
                  <strong className="font-mono text-slate-900">{approvedAppResult.initialPassword}</strong>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(approvedAppResult.welcomeMessage || "");
                showToast("Hamkor uchun tayyor taklifnoma va kirish ma'lumotlari nusxalandi!");
              }}
              className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>Taklifnomani Nusxalash</span>
            </button>
          </div>
        </div>
      )}

      {/* RECORD PARTNER PAYOUT MODAL */}
      {payoutModalTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Hamkorga To&apos;lov Qayd Etish
                </h3>
                <p className="text-slate-500">{payoutModalTarget.restaurantName}</p>
              </div>
              <button
                type="button"
                onClick={() => setPayoutModalTarget(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">To&apos;lov summasi (so&apos;m)</label>
                <input
                  type="number"
                  min={1000}
                  value={payoutAmountInput}
                  onChange={(e) => setPayoutAmountInput(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-bold tabular-nums"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">To&apos;lov usuli</label>
                  <select
                    value={payoutMethodInput}
                    onChange={(e) => setPayoutMethodInput(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  >
                    <option value="Bank o'tkazmasi">Bank o&apos;tkazmasi</option>
                    <option value="Karta / P2P">Karta / P2P</option>
                    <option value="Naqd">Naqd</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hisob davri</label>
                  <input
                    type="text"
                    value={payoutPeriodInput}
                    onChange={(e) => setPayoutPeriodInput(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">To&apos;lov hujjati / izoh</label>
                <input
                  type="text"
                  value={payoutNoteInput}
                  onChange={(e) => setPayoutNoteInput(e.target.value)}
                  placeholder="Masalan: To'lov topshiriqnomasi #124"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPayoutModalTarget(null)}
                className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="button"
                disabled={isSubmittingPayout}
                onClick={async () => {
                  setIsSubmittingPayout(true);
                  try {
                    await apiFetch("/api/admin/payouts", {
                      method: "POST",
                      body: JSON.stringify({
                        restaurantId: payoutModalTarget.restaurantId,
                        amount: Number(payoutAmountInput),
                        paymentMethod: payoutMethodInput,
                        periodLabel: payoutPeriodInput,
                        referenceNote: payoutNoteInput,
                      }),
                    });
                    setPayoutModalTarget(null);
                    showToast("To'lov qayd etildi va hamkorga xabar yuborildi!");
                    loadAllAdminData("payouts");
                  } catch (err: any) {
                    showToast(err.message);
                  } finally {
                    setIsSubmittingPayout(false);
                  }
                }}
                className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer disabled:opacity-60"
              >
                {isSubmittingPayout ? "Saqlanmoqda..." : "To'lovni Tasdiqlash"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* API KEY CREATE / EDIT SECURITY & FILTERS MODAL */}
      {showApiKeyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!apiKeyForm.name.trim()) {
                showToast("Kalit nomini kiriting");
                return;
              }
              setIsSavingApiKey(true);
              try {
                const payload = {
                  name: apiKeyForm.name.trim(),
                  bundleId: apiKeyForm.bundleId.trim() || "uz.sweetmarket.app",
                  sha256Cert: apiKeyForm.sha256Cert.trim(),
                  rateLimitPerMinute: Number(apiKeyForm.rateLimitPerMinute || 120),
                  minAppVersionCode: Number(apiKeyForm.minAppVersionCode || 1),
                  allowedIps: apiKeyForm.allowedIps.trim(),
                  enforceBundleId: apiKeyForm.enforceBundleId,
                  requireSignature: apiKeyForm.requireSignature,
                  allowedScopes: apiKeyForm.allowedScopes,
                };
                if (editingApiKey) {
                  await apiFetch(`/api/admin/api-keys/${editingApiKey.id}`, {
                    method: "PATCH",
                    body: JSON.stringify(payload),
                  });
                  showToast("API kaliti va himoya filtrlari yangilandi!");
                } else {
                  await apiFetch("/api/admin/api-keys", {
                    method: "POST",
                    body: JSON.stringify(payload),
                  });
                  showToast("Yangi Android API kaliti yaratildi!");
                }
                setShowApiKeyModal(false);
                loadAllAdminData("api_system");
              } catch (err: any) {
                showToast(err.message);
              } finally {
                setIsSavingApiKey(false);
              }
            }}
            className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {editingApiKey ? "API Kalit & Himoya Filtrlarini Sozlash" : "Yangi Android API Kalit Yaratish"}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Rate Limit, Package ID, HMAC-SHA256 imzo va IP filtrlarini belgilang
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApiKeyModal(false)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Kalit Nomi</label>
                <input
                  required
                  value={apiKeyForm.name}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, name: e.target.value }))}
                  placeholder="Masalan: SweetMarket Kotlin v1.0"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Android Package (Bundle ID)</label>
                <input
                  required
                  value={apiKeyForm.bundleId}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, bundleId: e.target.value }))}
                  placeholder="uz.sweetmarket.app"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Rate Limit (so&apos;rov / daqiqa)</label>
                <input
                  type="number"
                  min={10}
                  max={5000}
                  value={apiKeyForm.rateLimitPerMinute}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, rateLimitPerMinute: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Min APK VersionCode</label>
                <input
                  type="number"
                  min={1}
                  max={999999}
                  value={apiKeyForm.minAppVersionCode}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, minAppVersionCode: e.target.value }))}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  Ruxsat etilgan IP manzillar filtri (ixtiyoriy, vergul bilan ajrating)
                </label>
                <input
                  value={apiKeyForm.allowedIps}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, allowedIps: e.target.value }))}
                  placeholder="Bo'sh qoldirilsa barcha IP lardan ruxsat beriladi"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 mb-1">
                  APK Release SHA-256 Barmoq Izi (ixtiyoriy, X-App-Cert himoyasi)
                </label>
                <input
                  value={apiKeyForm.sha256Cert}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, sha256Cert: e.target.value }))}
                  placeholder="Masalan: A1:B2:C3:... (bo'sh qoldirilsa tekshirilmaydi)"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
              <div className="font-bold text-slate-800">Qo&apos;shimcha Xavfsizlik Qoidalari:</div>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={apiKeyForm.enforceBundleId}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, enforceBundleId: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                <span>X-App-Package header majburiy yukoridagi Android Bundle ID ga mos bo&apos;lsin</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer text-slate-700">
                <input
                  type="checkbox"
                  checked={apiKeyForm.requireSignature}
                  onChange={(e) => setApiKeyForm((f) => ({ ...f, requireSignature: e.target.checked }))}
                  className="rounded border-slate-300"
                />
                <span>HMAC-SHA256 Imzo (X-Timestamp + X-Signature) majburiy tekshirilsin</span>
              </label>
            </div>

            <div className="space-y-2">
              <div className="font-bold text-slate-800">Ruxsat etilgan API Modullari (Scopes):</div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { id: "catalog", label: "Katalog (catalog)" },
                  { id: "auth", label: "Kirish (auth)" },
                  { id: "orders", label: "Buyurtma (orders)" },
                  { id: "ai_cake", label: "AI Tort (ai_cake)" },
                  { id: "profile", label: "Profil (profile)" },
                  { id: "reminders", label: "Eslatma (reminders)" },
                  { id: "legal", label: "Oferta (legal)" },
                ].map((sc) => {
                  const checked = apiKeyForm.allowedScopes.includes(sc.id);
                  return (
                    <label
                      key={sc.id}
                      className="flex items-center gap-1.5 p-2 rounded-lg border border-slate-200 bg-white cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) => {
                          setApiKeyForm((f) => ({
                            ...f,
                            allowedScopes: e.target.checked
                              ? Array.from(new Set([...f.allowedScopes, sc.id]))
                              : f.allowedScopes.filter((s) => s !== sc.id),
                          }));
                        }}
                        className="rounded border-slate-300"
                      />
                      <span className="truncate">{sc.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowApiKeyModal(false)}
                className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
              >
                Bekor qilish
              </button>
              <button
                type="submit"
                disabled={isSavingApiKey}
                className="px-4 py-2 font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg cursor-pointer disabled:opacity-60"
              >
                {isSavingApiKey ? "Saqlanmoqda..." : editingApiKey ? "Saqlash" : "Kalit Yaratish"}
              </button>
            </div>
          </form>
        </div>
      )}
      {tgLinkModalRest && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setIsSavingTgLink(true);
              try {
                const res = await apiFetch(
                  `/api/admin/restaurants/${tgLinkModalRest.id}/link-telegram`,
                  {
                    method: "POST",
                    body: JSON.stringify({
                      ownerUserId: tgModalUserId ? Number(tgModalUserId) : undefined,
                      ownerTelegramId: tgModalManualId.trim() || undefined,
                      partnerTelegramUsername: tgModalUsername.trim() || undefined,
                      notifyTelegram: tgModalNotify,
                    }),
                  }
                );
                setTgLinkModalRest(null);
                showToast(
                  res.telegramNotified
                    ? "Telegram foydalanuvchi bog'landi va botga parolsiz kirish havolasi yuborildi!"
                    : "Restoran Telegram foydalanuvchiga muvaffaqiyatli bog'landi!"
                );
                loadAllAdminData("restaurants");
              } catch (err: any) {
                showToast(err.message);
              } finally {
                setIsSavingTgLink(false);
              }
            }}
            className="bg-white rounded-2xl border border-slate-200 max-w-lg w-full p-5 space-y-4 text-xs"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Restoran Kabinetini Telegram Foydalanuvchiga Bog&apos;lash
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {tgLinkModalRest.name} (/partner/{tgLinkModalRest.slug})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTgLinkModalRest(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2">
              <label className="block font-semibold text-slate-700">
                1. Ro&apos;yxatdagi Telegram foydalanuvchilardan qidirish
              </label>
              <input
                type="text"
                value={tgModalSearch}
                onChange={(e) => setTgModalSearch(e.target.value)}
                placeholder="Ism, @username yoki Telegram ID bo'yicha qidiring..."
                className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
              />
              <select
                size={Math.min(
                  6,
                  Math.max(
                    2,
                    telegramUsers.filter((u) => {
                      const q = tgModalSearch.trim().toLowerCase();
                      if (!q) return true;
                      return `${u.firstName} ${u.lastName || ""} ${u.telegramUsername || ""} ${u.telegramId || ""}`
                        .toLowerCase()
                        .includes(q);
                    }).length
                  )
                )}
                value={tgModalUserId}
                onChange={(e) => {
                  const uid = e.target.value;
                  const matched = telegramUsers.find((u) => String(u.id) === uid);
                  setTgModalUserId(uid);
                  setTgModalManualId(matched?.telegramId || "");
                  setTgModalUsername(matched?.telegramUsername || "");
                }}
                className="w-full px-2.5 py-1.5 bg-white border border-slate-200 rounded-lg text-slate-900"
              >
                {telegramUsers
                  .filter((u) => {
                    const q = tgModalSearch.trim().toLowerCase();
                    if (!q) return true;
                    return `${u.firstName} ${u.lastName || ""} ${u.telegramUsername || ""} ${u.telegramId || ""}`
                      .toLowerCase()
                      .includes(q);
                  })
                  .map((u) => (
                    <option key={u.id} value={String(u.id)}>
                      {u.firstName} {u.lastName || ""} —{" "}
                      {u.telegramUsername ? `@${u.telegramUsername}` : "usernamesiz"} (ID:{" "}
                      {u.telegramId})
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  2. Yoki raqamli Telegram ID
                </label>
                <input
                  value={tgModalManualId}
                  onChange={(e) => {
                    setTgModalUserId("");
                    setTgModalManualId(e.target.value.replace(/[^0-9-]/g, ""));
                  }}
                  placeholder="Masalan: 8925536385"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Yoki @username
                </label>
                <input
                  value={tgModalUsername}
                  onChange={(e) => {
                    setTgModalUserId("");
                    setTgModalUsername(e.target.value.replace(/^@/, ""));
                  }}
                  placeholder="hamkor_username"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-slate-700 font-medium">
              <input
                type="checkbox"
                checked={tgModalNotify}
                onChange={(e) => setTgModalNotify(e.target.checked)}
              />
              <span>
                Bog&apos;langandan so&apos;ng egasiga botda WebApp + Chrome Auth Key kirish tugmasini yuborish
              </span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
              {tgLinkModalRest.ownerTelegramId ? (
                <button
                  type="button"
                  disabled={isSavingTgLink}
                  onClick={async () => {
                    setIsSavingTgLink(true);
                    try {
                      await apiFetch(
                        `/api/admin/restaurants/${tgLinkModalRest.id}/link-telegram`,
                        {
                          method: "POST",
                          body: JSON.stringify({ unlinkTelegram: true }),
                        }
                      );
                      setTgLinkModalRest(null);
                      showToast("Restoran Telegram bog'lanishidan uzildi.");
                      loadAllAdminData("restaurants");
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setIsSavingTgLink(false);
                    }
                  }}
                  className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                >
                  Telegramni uzish
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTgLinkModalRest(null)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 font-semibold cursor-pointer"
                >
                  Bekor
                </button>
                <button
                  type="submit"
                  disabled={isSavingTgLink}
                  className="px-4 py-2 rounded-lg bg-[#5B2E10] hover:bg-[#4D2409] text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isSavingTgLink ? "Saqlanmoqda..." : "Saqlash va Bog'lash"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* SECURITY PATENT DOSSIER INSPECTOR MODAL */}
      {selectedSecurityIncident && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-xl w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 font-mono">
                    {selectedSecurityIncident.incidentCode}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Xavfsizlik Patenti ·{" "}
                    {new Date(selectedSecurityIncident.createdAt).toLocaleString("uz-UZ", {
                      timeZone: "Asia/Tashkent",
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSecurityIncident(null)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-slate-50 border border-slate-200 rounded-xl p-4">
              <div>
                <p className="text-slate-400">IP Manzili</p>
                <p className="font-mono font-bold text-slate-900 tabular-nums mt-0.5">
                  {selectedSecurityIncident.ipAddress}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Hudud / Shahar</p>
                <p className="font-semibold text-slate-900 mt-0.5">
                  {selectedSecurityIncident.country}, {selectedSecurityIncident.region},{" "}
                  {selectedSecurityIncident.city}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Aloqa Provayderi (ISP)</p>
                <p className="font-medium text-slate-800 mt-0.5">{selectedSecurityIncident.isp}</p>
              </div>
              <div>
                <p className="text-slate-400">Nishon Bo&apos;limi</p>
                <p className="font-mono font-semibold text-rose-700 mt-0.5 break-all">
                  {selectedSecurityIncident.targetEndpoint}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-400">Qurilma va Brauzer (User-Agent)</p>
                <p className="text-slate-700 mt-0.5 break-words">
                  {selectedSecurityIncident.userAgent}
                </p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-slate-400">Qidiruv / Monitoring Holati</p>
                <p className="font-bold text-rose-700 mt-0.5">
                  {selectedSecurityIncident.evidenceJson?.watchlistStatus ||
                    "FAOL KUZATUV VA QIDIRUV RO'YXATIGA KIRITILDI"}
                </p>
              </div>
            </div>

            {Array.isArray(selectedSecurityIncident.evidenceJson?.actionsTaken) && (
              <div className="space-y-1.5 text-xs">
                <p className="font-bold text-slate-800">Tizim bajargan avtomatik choralar:</p>
                <ul className="space-y-1 text-slate-600 list-disc pl-5">
                  {selectedSecurityIncident.evidenceJson.actionsTaken.map((a, idx) => (
                    <li key={idx}>{a}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/api/admin/security-alerts/${selectedSecurityIncident.id}`, {
                      method: "DELETE",
                    });
                    setSelectedSecurityIncident(null);
                    showToast("Patent o'chirildi");
                    loadAllAdminData("security_alerts");
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="px-3 py-2 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-600 hover:text-rose-700 font-semibold cursor-pointer"
              >
                Yozuvni o&apos;chirish
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await apiFetch(
                        `/api/admin/security-alerts/${selectedSecurityIncident.id}/unblock`,
                        { method: "POST" }
                      );
                      setSelectedSecurityIncident(null);
                      showToast("IP bloki yechildi!");
                      loadAllAdminData("security_alerts");
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Unlock className="w-3.5 h-3.5" />
                  <span>IP Blokini Yechish</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSecurityIncident(null)}
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white font-semibold cursor-pointer"
                >
                  Yopish
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* OTP Confirmation Modal for Platform Pause / Resume */}
      {platformModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full border border-slate-200 shadow-2xl overflow-hidden text-xs">
            <div
              className={`px-5 py-4 flex items-center justify-between text-white ${
                platformTargetPaused ? "bg-rose-600" : "bg-emerald-600"
              }`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <Power className="w-4 h-4" />
                <span>
                  {platformTargetPaused
                    ? "Faoliyatni to'liq o'chirish"
                    : "Faoliyatni qayta yoqish"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setPlatformModalOpen(false)}
                className="p-1 rounded-lg hover:bg-white/20 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const cleanOtp = platformOtpCode.replace(/\D/g, "").slice(0, 6);
                if (cleanOtp.length !== 6) {
                  setPlatformOtpError("6 xonali OTP kodini kiriting.");
                  return;
                }
                setIsSubmittingPlatformStatus(true);
                setPlatformOtpError(null);
                try {
                  const resp = await apiFetch("/api/admin/platform-status", {
                    method: "POST",
                    body: JSON.stringify({
                      paused: platformTargetPaused,
                      message: platformPauseDraftMessage.trim() || DEFAULT_PAUSE_MSG,
                      disableTolovgo: platformTargetPaused && platformDisableTolovgo,
                      otpCode: cleanOtp,
                    }),
                  });
                  if (resp?.settings) {
                    setSettings(resp.settings);
                  }
                  setPlatformModalOpen(false);
                  setPlatformOtpCode("");
                  showToast(
                    platformTargetPaused
                      ? "Platforma faoliyati vaqtincha to'xtatildi!"
                      : "Platforma faoliyati qayta yoqildi!"
                  );
                  await loadAllAdminData("settings");
                } catch (err: any) {
                  setPlatformOtpError(err?.message || "Tasdiqlashda xatolik yuz berdi.");
                } finally {
                  setIsSubmittingPlatformStatus(false);
                }
              }}
              className="p-5 space-y-4"
            >
              <p className="text-slate-600 leading-relaxed">
                {platformTargetPaused
                  ? "Ushbu amal do'kon va yangi buyurtmalarni mijozlar uchun vaqtincha yopadi. Admin panel ishlab turadi."
                  : "Platforma yana barcha mijozlar uchun ochiladi va buyurtmalar qabul qilina boshlaydi."}
              </p>

              <div className="space-y-1.5">
                <p className="font-semibold text-slate-700">Tasdiqlash kodi manbasi:</p>
                <p className="text-[11px] text-slate-500">
                  {dashboard?.security?.totpEnabled
                    ? "Google Authenticator 2FA ilovangizdagi 6 xonali kodni kiriting yoki pastdagi tugma bilan Telegramga bir martalik kod oling."
                    : "Hozircha 2FA Authenticator ulanmagan. Pastdagi tugma orqali Telegramga bir martalik OTP kod yuboring (yoki avval Sozlamalarda 2FA ni bog'lang)."}
                </p>
              </div>

              <button
                type="button"
                disabled={isSendingPlatformOtp}
                onClick={async () => {
                  setIsSendingPlatformOtp(true);
                  setPlatformOtpError(null);
                  setPlatformOtpInfo(null);
                  try {
                    const resp = await apiFetch("/api/admin/auth/action-otp/send", {
                      method: "POST",
                      body: JSON.stringify({
                        purpose: "platform_status",
                        targetPaused: platformTargetPaused,
                      }),
                    });
                    setPlatformOtpInfo(
                      `6 xonali OTP kod Telegramingizga (${resp.maskedRecipient || "Admin"}) yuborildi. Kod 5 daqiqa amal qiladi.`
                    );
                    showToast("OTP kod Telegramga yuborildi!");
                  } catch (err: any) {
                    setPlatformOtpError(err?.message || "Telegramga OTP yuborib bo'lmadi.");
                  } finally {
                    setIsSendingPlatformOtp(false);
                  }
                }}
                className="w-full py-2 px-3 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSendingPlatformOtp ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
                <span>Telegramga bir martalik OTP kod yuborish</span>
              </button>

              {platformOtpInfo && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-medium">
                  {platformOtpInfo}
                </div>
              )}

              {platformOtpError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 font-medium">
                  {platformOtpError}
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block font-semibold text-slate-700">
                  6 xonali OTP tasdiqlash kodi
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  autoFocus
                  value={platformOtpCode}
                  onChange={(e) => setPlatformOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="000000"
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-300 rounded-lg font-mono text-base text-center tracking-[0.35em]"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setPlatformModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isSubmittingPlatformStatus || platformOtpCode.length !== 6}
                  className={`px-4 py-2 rounded-lg text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    platformTargetPaused
                      ? "bg-rose-600 hover:bg-rose-700"
                      : "bg-emerald-600 hover:bg-emerald-700"
                  }`}
                >
                  {isSubmittingPlatformStatus && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {platformTargetPaused ? "Tasdiqlash va o'chirish" : "Tasdiqlash va yoqish"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ESKIZ DNS & CUSTOM DOMAIN SETUP MODAL */}
      {domainModalRest && domainModalRest.customDomain && (() => {
        const guide =
          domainModalRest.customDomainDnsGuide ||
          buildEskizDnsRecords(
            domainModalRest.customDomain,
            domainModalRest.customDomainVerificationToken || null,
            dnsConfig
          );
        return (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl max-h-[92vh] overflow-y-auto text-xs">
              <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-sky-50 border border-sky-200 text-sky-700 flex items-center justify-center shrink-0">
                    <Globe className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900">
                      Eskiz.uz DNS Sozlash — {domainModalRest.name}
                    </h3>
                    <div className="flex flex-wrap items-center gap-2 mt-0.5">
                      <span className="font-mono font-bold text-sky-800">
                        {domainModalRest.customDomain}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold border ${
                          domainModalRest.customDomainStatus === "active"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : domainModalRest.customDomainStatus === "failed"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {domainModalRest.customDomainStatus === "active"
                          ? "DNS Faol ✓"
                          : domainModalRest.customDomainStatus === "failed"
                          ? "DNS Xato"
                          : "DNS Kutilmoqda"}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-semibold">
                        Rejim:{" "}
                        {domainModalRest.customDomainTargetMode === "cabinet"
                          ? "To'g'ridan-to'g'ri Hamkor Kabineti"
                          : "Mahsulot Vitrinasi (/kabinet ham ishlaydi)"}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDomainModalRest(null);
                    setDomainModalVerification(null);
                  }}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                  aria-label="Yopish"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {(domainModalVerification?.diagnosticUz || domainModalRest.customDomainLastError) && (
                <div
                  className={`p-3 rounded-xl border ${
                    domainModalRest.customDomainStatus === "active"
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : domainModalRest.customDomainStatus === "failed"
                      ? "bg-rose-50 border-rose-200 text-rose-900"
                      : "bg-amber-50 border-amber-200 text-amber-900"
                  }`}
                >
                  <div className="font-bold mb-0.5">Oxirgi DNS tekshiruvi natijasi:</div>
                  <p>
                    {domainModalVerification?.diagnosticUz || domainModalRest.customDomainLastError}
                  </p>
                  {domainModalVerification && (
                    <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] font-mono">
                      <span>CNAME: {domainModalVerification.cnameOk ? "✓ Mos" : domainModalVerification.resolvedCnames?.join(", ") || "Yo'q"}</span>
                      <span>A (IP): {domainModalVerification.aOk ? "✓ Mos" : domainModalVerification.resolvedIps?.join(", ") || "Yo'q"}</span>
                      <span>TXT: {domainModalVerification.txtOk ? "✓ Tasdiqlandi" : "Topilmadi"}</span>
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-slate-900">
                    Eskiz.uz DNS boshqaruviga kiritiladigan yozuvlar:
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {guide.isSubdomain ? "Subdomain sozlamasi" : "Asosiy domen (Root) sozlamasi"}
                  </span>
                </div>

                <div className="overflow-x-auto border border-slate-200 rounded-xl">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-50 text-[11px] text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3 font-bold">Turi</th>
                        <th className="py-2 px-3 font-bold">Host / Nom</th>
                        <th className="py-2 px-3 font-bold">Qiymat (Target / IP)</th>
                        <th className="py-2 px-3 font-bold">TTL</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {guide.records.map((rec: any, idx: number) => (
                        <tr key={idx} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3 align-top">
                            <span className="px-2 py-0.5 rounded bg-slate-900 text-white font-mono text-[10.5px] font-bold">
                              {rec.type}
                            </span>
                            {rec.required && (
                              <div className="text-[9.5px] text-emerald-700 font-bold mt-1">
                                Majburiy
                              </div>
                            )}
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="flex items-center gap-1.5">
                              <code className="font-mono font-bold text-slate-900 bg-slate-100 px-1.5 py-0.5 rounded">
                                {rec.host}
                              </code>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(rec.host);
                                  showToast(`Host "${rec.host}" nusxalandi`);
                                }}
                                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer"
                                title="Hostni nusxalash"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 align-top">
                            <div className="flex items-center gap-1.5">
                              <code className="font-mono text-sky-900 bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded break-all">
                                {rec.value}
                              </code>
                              <button
                                type="button"
                                onClick={() => {
                                  navigator.clipboard.writeText(rec.value);
                                  showToast(`Qiymat nusxalandi: ${rec.value}`);
                                }}
                                className="p-1 rounded hover:bg-slate-200 text-slate-500 cursor-pointer shrink-0"
                                title="Qiymatni nusxalash"
                              >
                                <Copy className="w-3 h-3" />
                              </button>
                            </div>
                            <p className="text-[10.5px] text-slate-500 mt-1">{rec.purposeUz}</p>
                          </td>
                          <td className="py-2.5 px-3 align-top font-mono text-slate-600 tabular-nums">
                            {rec.ttl}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                <p className="font-bold text-slate-800">Eskiz.uz va Hosting ulash tartibi:</p>
                <ol className="list-decimal pl-4 space-y-1 text-slate-600">
                  {guide.stepsUz.map((step: string, idx: number) => (
                    <li key={idx}>{step}</li>
                  ))}
                </ol>
                <p className="text-[11px] text-slate-500 pt-1">
                  Tayyor bo&apos;lgach manzillar: Vitrina —{" "}
                  <span className="font-mono text-slate-800">https://{domainModalRest.customDomain}/</span>{" "}
                  · Reseller kabineti —{" "}
                  <span className="font-mono text-slate-800">https://{domainModalRest.customDomain}/kabinet</span>
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setDomainModalRest(null);
                    setDomainModalVerification(null);
                  }}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Yopish
                </button>
                <button
                  type="button"
                  disabled={isVerifyingDomainId === domainModalRest.id}
                  onClick={async () => {
                    setIsVerifyingDomainId(domainModalRest.id);
                    try {
                      const res = await apiFetch(
                        `/api/admin/restaurants/${domainModalRest.id}/verify-domain`,
                        { method: "POST" }
                      );
                      setDomainModalVerification(res.verification || null);
                      if (res.restaurant) setDomainModalRest(res.restaurant);
                      showToast(res.verification?.diagnosticUz || "DNS tekshirildi");
                      loadAllAdminData("restaurants");
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setIsVerifyingDomainId(null);
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-[#5B2E10] hover:bg-[#48230B] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {isVerifyingDomainId === domainModalRest.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  <span>DNS (Eskiz) ni hozir tekshirish</span>
                </button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* POST-LOGIN OTP CONNECTION OFFER MODAL */}
      {dashboard?.security &&
        !dashboard.security.loginOtpEnabled &&
        !dashboard.security.totpEnabled &&
        !otpConnectPromptDismissed &&
        isMasterAdmin && (
          <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
            <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
                    <ShieldCheck className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Kirish Xavfsizligi: 2FA OTP ni Ulang!
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Admin CRM hisobingizda hali 2-bosqichli OTP himoyasi yoqilmagan.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setOtpConnectPromptDismissed(true)}
                  className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                  aria-label="Yopish"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl text-indigo-950 leading-relaxed">
                Parolni kimdir bilib qolgan taqdirda ham, har bir kirishda 6 xonali bir martalik OTP kodi
                talab qilinadi. Parolni tiklash ham aynan OTP orqali ishlaydi.
              </div>

              <div className="space-y-2">
                {dashboard.security.telegramOtpAvailable && (
                  <button
                    type="button"
                    disabled={isTogglingLoginOtp}
                    onClick={() => handleToggleAdminLoginOtp("telegram")}
                    className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    <Send className="w-4 h-4" />
                    <span>Telegram Bot OTP ni Hoziroq Yoqish</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setOtpConnectPromptDismissed(true);
                    setSection("settings");
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#5B2E10] hover:bg-[#48230B] text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <QrCode className="w-4 h-4" />
                  <span>Google Authenticator (QR) Ulash</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOtpConnectPromptDismissed(true)}
                  className="w-full py-2 rounded-lg text-slate-500 hover:text-slate-800 font-semibold cursor-pointer"
                >
                  Keyinroq eslatish
                </button>
              </div>
            </div>
          </div>
        )}

      {/* VERIFIED OTP / TOTP DISABLE MODAL */}
      {otpDisableModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {otpDisableMode === "totp_only"
                    ? "Authenticator 2FA ni O'chirish"
                    : "Barcha Kirish OTP Himoyasini O'chirish"}
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Xavfsizlik uchun joriy Admin parolini yoki 6 xonali Authenticator kodini kiriting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOtpDisableModalOpen(false)}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setIsDisablingOtp(true);
                setTotpFeedback(null);
                try {
                  const endpoint =
                    otpDisableMode === "totp_only"
                      ? "/api/admin/auth/totp/disable"
                      : "/api/admin/auth/login-otp/config";
                  const body =
                    otpDisableMode === "totp_only"
                      ? {
                          currentPassword: otpDisablePassword || undefined,
                          otpCode: otpDisableCode || undefined,
                        }
                      : {
                          enabled: false,
                          currentPassword: otpDisablePassword || undefined,
                          otpCode: otpDisableCode || undefined,
                        };
                  await apiFetch(endpoint, {
                    method: "POST",
                    body: JSON.stringify(body),
                  });
                  setOtpDisableModalOpen(false);
                  setTotpSetupData(null);
                  setTotpFeedback({
                    type: "info",
                    text:
                      otpDisableMode === "totp_only"
                        ? "Google Authenticator 2FA o'chirildi."
                        : "Kirish OTP himoyasi o'chirildi.",
                  });
                  showToast("Himoya sozlamasi yangilandi");
                  await loadAllAdminData("settings");
                } catch (err: any) {
                  showToast(err?.message || "Tasdiqlash muvaffaqiyatsiz");
                } finally {
                  setIsDisablingOtp(false);
                }
              }}
              className="space-y-3"
            >
              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Joriy Admin Paroli (yoki Passcode)
                </label>
                <input
                  type="password"
                  value={otpDisablePassword}
                  onChange={(e) => setOtpDisablePassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              {dashboard?.security?.totpEnabled && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Yoki 6 xonali Authenticator kodi
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpDisableCode}
                    onChange={(e) => setOtpDisableCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg font-mono tracking-widest"
                  />
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setOtpDisableModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                >
                  Bekor qilish
                </button>
                <button
                  type="submit"
                  disabled={isDisablingOtp || (!otpDisablePassword && otpDisableCode.length !== 6)}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold cursor-pointer disabled:opacity-60"
                >
                  {isDisablingOtp ? "Tekshirilmoqda..." : "Tasdiqlash va O'chirish"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* STEP-UP 2FA / PASSKEY CONFIRMATION MODAL */}
      {stepUpRequest && (
        <div className="fixed inset-0 z-[70] bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    Qayta Xavfsizlik Tasdiqlashi (Step-Up 2FA)
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tasdiq 5 daqiqa davomida amal qiladi
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rej = stepUpRequest.reject;
                  setStepUpRequest(null);
                  rej(new Error("Xavfsizlik tasdiqlashi bekor qilindi."));
                }}
                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-950 leading-relaxed">
              {stepUpRequest.message}
            </div>

            {stepUpInfo && (
              <div className="p-2.5 bg-sky-50 border border-sky-200 rounded-lg text-sky-900 font-medium">
                {stepUpInfo}
              </div>
            )}

            {stepUpError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 font-medium">
                {stepUpError}
              </div>
            )}

            {stepUpRequest.methods.passkey && (
              <div className="space-y-2">
                <button
                  type="button"
                  disabled={stepUpBusy}
                  onClick={handleStepUpPasskey}
                  className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-xl cursor-pointer inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  {stepUpBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Fingerprint className="w-4 h-4 text-emerald-400" />
                  )}
                  <span>Passkey / Biometriya bilan Tasdiqlash</span>
                </button>
                {!stepUpRequest.methods.totp && !stepUpRequest.methods.telegram && (
                  <button
                    type="button"
                    onClick={() => {
                      const rej = stepUpRequest.reject;
                      setStepUpRequest(null);
                      rej(new Error("Xavfsizlik tasdiqlashi bekor qilindi."));
                    }}
                    className="w-full py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                )}
              </div>
            )}

            {(stepUpRequest.methods.totp || stepUpRequest.methods.telegram) && (
              <form onSubmit={handleStepUpVerifyOtp} className="space-y-3 pt-1">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    {stepUpRequest.methods.totp
                      ? "Google Authenticator yoki Telegram 6 xonali Step-Up kodi"
                      : "Telegramga yuborilgan 6 xonali Step-Up kodi"}
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={6}
                    autoFocus={!stepUpRequest.methods.passkey}
                    value={stepUpOtpCode}
                    onChange={(e) => setStepUpOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-3 py-2.5 text-sm text-center bg-slate-50 border border-slate-200 rounded-lg font-mono tracking-[0.35em]"
                  />
                </div>

                {stepUpRequest.methods.telegram && (
                  <button
                    type="button"
                    disabled={stepUpSendingTg || stepUpBusy}
                    onClick={handleStepUpSendTelegramOtp}
                    className="w-full py-2 px-3 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-800 font-semibold cursor-pointer inline-flex items-center justify-center gap-1.5 disabled:opacity-60"
                  >
                    {stepUpSendingTg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Telegramga Step-Up OTP kod yuborish</span>
                  </button>
                )}

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      const rej = stepUpRequest.reject;
                      setStepUpRequest(null);
                      rej(new Error("Xavfsizlik tasdiqlashi bekor qilindi."));
                    }}
                    className="px-4 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Bekor qilish
                  </button>
                  <button
                    type="submit"
                    disabled={stepUpBusy || stepUpOtpCode.length !== 6}
                    className="px-4 py-2 rounded-lg bg-[#5B2E10] hover:bg-[#48230B] text-white font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {stepUpBusy ? "Tekshirilmoqda..." : "Tasdiqlash"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
