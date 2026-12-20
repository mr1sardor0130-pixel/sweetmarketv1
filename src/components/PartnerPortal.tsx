import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  BarChart3,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  ExternalLink,
  FileText,
  Gift,
  Globe,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  LayoutGrid,
  List,
  Lock,
  LogOut,
  MapPin,
  Menu,
  MessageSquare,
  Minus,
  Navigation,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  Settings,
  Shield,
  ShieldCheck,
  ShoppingBag,
  Smartphone,
  Sparkles,
  Star,
  Store,
  Trash2,
  Truck,
  UserCheck,
  Wallet,
  Wand2,
  X,
} from "lucide-react";
import { toSafeHref, toSafeTelHref } from "../lib/safeUrl";
import { triggerSecurityLockdown } from "../lib/securityLockdownClient";
import { downloadOfficialReceiptPdf } from "../lib/receiptPdf";
import { GIFT_RECIPIENT_OPTIONS, PRODUCT_GENDER_OPTIONS } from "../lib/cakeRules";
import {
  computeCustomerPrice,
  normalizeMarkupType,
  ProductMarkupType,
} from "../lib/pricing";
import RealInteractiveMap from "./RealInteractiveMap";
import type { ReadyCakeEditRequestRecord } from "../types/storefront";
import {
  downloadProfessionalCsv,
  formatDeliverySpeedUz,
  formatOrderStatusUz,
  formatPaymentStatusUz,
  formatQuoteStatusUz,
} from "../lib/csvExport";

type PartnerSection =
  | "overview"
  | "products"
  | "quotes"
  | "readyRequests"
  | "orders"
  | "finance"
  | "reviews"
  | "systems"
  | "profile";

interface PartnerPortalProps {
  slug: string;
  onExitPortal: () => void;
  myDomainMode?: boolean;
  cabinetDomainName?: string;
}

interface AdminDeliveryStandard {
  pickupBonusAmount: number;
  scheduledDeliveryFee: number;
  readyCakeMinMinutes?: number;
  selfDeliveryMinHours: number;
  selfDeliveryStandardHoursMax: number;
  selfDeliveryMaxDays: number;
  selfDeliveryTimeSlots: string[];
}

const SECTION_TITLES: Record<PartnerSection, string> = {
  overview: "Brend & Statistika",
  products: "Mahsulotlar va Kategoriyalar",
  quotes: "AI Tort Arizalari",
  readyRequests: "Tayyor Tort Tahriri",
  orders: "Buyurtmalar (Zakazlar)",
  finance: "Moliya va To'lovlar",
  reviews: "Mijozlar Sharhlari",
  systems: "Tizimlar va Xarita",
  profile: "Profil va Xavfsizlik",
};

const ORDER_STATUS_META: Record<string, { label: string; colorClass: string }> = {
  pending: { label: "Kutilmoqda", colorClass: "text-amber-800 bg-amber-50 border-amber-200" },
  preparing: { label: "Tayyorlanmoqda", colorClass: "text-blue-800 bg-blue-50 border-blue-200" },
  delivering: { label: "Yo'lda", colorClass: "text-indigo-800 bg-indigo-50 border-indigo-200" },
  completed: { label: "Yetkazildi", colorClass: "text-emerald-800 bg-emerald-50 border-emerald-200" },
  cancelled: { label: "Bekor qilindi", colorClass: "text-rose-800 bg-rose-50 border-rose-200" },
};

const DELIVERY_SPEED_LABELS: Record<string, string> = {
  fast: "Tez (Ekspress)",
  medium: "O'rtacha (Standart)",
  slow: "Loob (Rejali)",
  scheduled: "O'zimiz yetkazamiz",
  pickup: "O'zim olib ketaman",
};

const DEFAULT_ADMIN_STANDARD: AdminDeliveryStandard = {
  pickupBonusAmount: 3400,
  scheduledDeliveryFee: 12000,
  readyCakeMinMinutes: 45,
  selfDeliveryMinHours: 3,
  selfDeliveryStandardHoursMax: 24,
  selfDeliveryMaxDays: 10,
  selfDeliveryTimeSlots: [
    "09:00 – 12:00",
    "12:00 – 15:00",
    "15:00 – 18:00",
    "18:00 – 21:00",
    "21:00 – 23:00",
  ],
};

export default function PartnerPortal({
  slug,
  onExitPortal,
  myDomainMode = false,
  cabinetDomainName,
}: PartnerPortalProps) {
  const [activeSlug, setActiveSlug] = useState<string>(slug);
  useEffect(() => {
    setActiveSlug(slug);
  }, [slug]);

  const [partnerToken, setPartnerToken] = useState<string | null>(null);
  const [authenticated, setAuthenticated] = useState<boolean>(false);
  const [checkingSession, setCheckingSession] = useState<boolean>(true);

  const [directoryRestaurants, setDirectoryRestaurants] = useState<any[]>([]);
  const [directorySearch, setDirectorySearch] = useState<string>("");
  const [activeSessionRestaurant, setActiveSessionRestaurant] = useState<any | null>(null);
  const [publicInfo, setPublicInfo] = useState<any | null>(null);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);

  // Login / OTP / Telegram Auth / Recovery state
  const [authTab, setAuthTab] = useState<"password" | "telegram" | "recovery">("password");
  const [loginInput, setLoginInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isWebAppLoggingIn, setIsWebAppLoggingIn] = useState(false);
  const [webAppDirectoryMatches, setWebAppDirectoryMatches] = useState<any[]>([]);

  // OTP Step 2 state
  const [otpChallenge, setOtpChallenge] = useState<{
    challengeToken: string;
    otpMethod: string;
    telegramSent: boolean;
  } | null>(null);
  const [otpCodeInput, setOtpCodeInput] = useState("");
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);

  // Telegram Auth Login polling state
  const [tgLoginSession, setTgLoginSession] = useState<{
    code: string;
    sessionToken: string;
    deepLink: string | null;
    botUsername: string | null;
  } | null>(null);
  const [isCreatingTgLogin, setIsCreatingTgLogin] = useState(false);

  // Password / Login Recovery state
  const [recoveryMode, setRecoveryMode] = useState<"telegram_code" | "totp">("telegram_code");
  const [recoveryCodeSent, setRecoveryCodeSent] = useState(false);
  const [recoveryCodeInput, setRecoveryCodeInput] = useState("");
  const [recoveryTgSession, setRecoveryTgSession] = useState<{
    code: string;
    sessionToken: string;
    deepLink: string | null;
  } | null>(null);
  const [recoveryVerified, setRecoveryVerified] = useState<{
    recoveryToken: string;
    revealedUsername: string | null;
  } | null>(null);
  const [recoveryNewUsername, setRecoveryNewUsername] = useState("");
  const [recoveryNewPassword, setRecoveryNewPassword] = useState("");
  const [isRecovering, setIsRecovering] = useState(false);

  // Workspace data
  const [section, setSection] = useState<PartnerSection>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [restaurant, setRestaurant] = useState<any | null>(null);
  const [stats, setStats] = useState<any>({});
  const [products, setProducts] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [readyCakeRequests, setReadyCakeRequests] = useState<ReadyCakeEditRequestRecord[]>([]);
  const [orders, setOrders] = useState<any[]>([]);
  const [payouts, setPayouts] = useState<any[]>([]);
  const [partnerReviews, setPartnerReviews] = useState<any[]>([]);
  const [financeData, setFinanceData] = useState<any | null>(null);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(true);
  const [updatingOrderId, setUpdatingOrderId] = useState<number | null>(null);
  const [adminStandard, setAdminStandard] = useState<AdminDeliveryStandard>(DEFAULT_ADMIN_STANDARD);
  const [isVerifyingDomain, setIsVerifyingDomain] = useState(false);
  const [domainCheckResult, setDomainCheckResult] = useState<any | null>(null);

  // Brand, Logo & Banner Application form
  const [brandForm, setBrandForm] = useState({
    brandName: "",
    logoUrl: "",
    bannerImageUrl: "",
    description: "",
    phone: "",
    address: "",
  });
  const [isSubmittingBrand, setIsSubmittingBrand] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Products & Categories state (Inline Editor — No Popups)
  const [productSearch, setProductSearch] = useState("");
  const [productCatFilter, setProductCatFilter] = useState("Barchasi");
  const [productStatusFilter, setProductStatusFilter] = useState<
    "all" | "active" | "draft" | "pending_review"
  >("all");
  const [productViewMode, setProductViewMode] = useState<"table" | "grid">("table");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [showInlineProductEditor, setShowInlineProductEditor] = useState(false);
  const [editingProduct, setEditingProduct] = useState<any | null>(null);
  const [savingProduct, setSavingProduct] = useState(false);
  const [prodForm, setProdForm] = useState({
    name: "",
    category: "Tortlar",
    partnerPrice: "150000",
    markupType: "none" as ProductMarkupType,
    markupValue: "0",
    pricingStatus: "pending_review",
    weight: "1.0 kg",
    prepTime: "45 daqiqa",
    stock: "20",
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

  // AI Cake Quote Filters & Inputs
  const [quoteFilter, setQuoteFilter] = useState<"all" | "pending_quote" | "quoted" | "rejected">("all");
  const [quotePrices, setQuotePrices] = useState<Record<number, string>>({});
  const [quotePreps, setQuotePreps] = useState<Record<number, string>>({});
  const [quoteNotes, setQuoteNotes] = useState<Record<number, string>>({});

  // Ready-made Cake Customization Request Filters & Inputs
  const [readyReqFilter, setReadyReqFilter] = useState<
    "all" | "pending" | "quoted" | "accepted" | "rejected"
  >("all");
  const [readyReqPrices, setReadyReqPrices] = useState<Record<number, string>>({});
  const [readyReqPreps, setReadyReqPreps] = useState<Record<number, string>>({});
  const [readyReqNotes, setReadyReqNotes] = useState<Record<number, string>>({});
  const [respondingReadyReqId, setRespondingReadyReqId] = useState<number | null>(null);

  // Orders Filter & Detail Drawer
  const [orderFilter, setOrderFilter] = useState<
    "all" | "active" | "pickup" | "scheduled" | "completed" | "cancelled"
  >("all");
  const [orderSearch, setOrderSearch] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<any | null>(null);
  const [orderCourierInput, setOrderCourierInput] = useState("");
  const [orderStatusInput, setOrderStatusInput] = useState("pending");
  const [savingOrderModal, setSavingOrderModal] = useState(false);

  // Systems Settings Form
  const [systemsForm, setSystemsForm] = useState({
    workingHours: "09:00 – 22:00",
    isAcceptingOrders: true,
    acceptsCustomAiCakes: true,
    minOrderAmount: "50000",
    prepCapacity: "15",
    phone: "",
    address: "",
    pickupAddressNote: "",
    latitude: null as number | null,
    longitude: null as number | null,
    selfDeliveryEnabled: true,
    customDeliveryHoursMin: "3",
    specialtiesText: "",
  });

  // Partner Profile, Legal/Tax Details, Telegram Link & OTP Security State
  const [profileForm, setProfileForm] = useState({
    ownerName: "",
    ownerPhone: "",
    legalName: "",
    stirInn: "",
    mfo: "",
    bankAccount: "",
    vatRate: "0",
    fiscalTerminalId: "",
    address: "",
    phone: "",
  });
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  const [credForm, setCredForm] = useState({
    loginUsername: "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [isSavingCreds, setIsSavingCreds] = useState(false);

  const [tgLinkSession, setTgLinkSession] = useState<{
    code: string;
    sessionToken: string;
    deepLink: string | null;
    botUsername: string | null;
  } | null>(null);
  const [isCreatingTgLink, setIsCreatingTgLink] = useState(false);

  const [totpSetupData, setTotpSetupData] = useState<{
    secret: string;
    qrDataUrl: string | null;
    qrFallback?: boolean;
    telegramSent: boolean;
  } | null>(null);
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [isSettingUpTotp, setIsSettingUpTotp] = useState(false);
  const [otpDisablePassword, setOtpDisablePassword] = useState("");
  const [isUpdatingOtpConfig, setIsUpdatingOtpConfig] = useState(false);
  const [otpConnectPromptDismissed, setOtpConnectPromptDismissed] = useState(false);
  const [downloadingPdfOrderId, setDownloadingPdfOrderId] = useState<number | null>(null);

  const logoFileRef = useRef<HTMLInputElement | null>(null);
  const bannerFileRef = useRef<HTMLInputElement | null>(null);
  const productFileRef = useRef<HTMLInputElement | null>(null);
  const productGalleryFileRef = useRef<HTMLInputElement | null>(null);
  const productEditorRef = useRef<HTMLFormElement | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const partnerFetch = async (url: string, options: RequestInit = {}) => {
    const headers: Record<string, string> = {
      "X-Requested-With": "XMLHttpRequest",
      ...(options.headers as Record<string, string>),
    };
    if (partnerToken) {
      headers.Authorization = `Bearer ${partnerToken}`;
    }
    if (options.body && !headers["Content-Type"]) {
      headers["Content-Type"] = "application/json";
    }
    const res = await fetch(url, { ...options, headers, credentials: "include" });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      setAuthenticated(false);
      setPartnerToken(null);
      throw new Error(data.error || "Sessiya muddati tugagan. Qayta kiring.");
    }
    if (!res.ok) {
      throw new Error(data.error || "So'rovda xatolik yuz berdi.");
    }
    return data;
  };

  const applyWorkspaceData = (data: any) => {
    if (data.restaurant) {
      setRestaurant(data.restaurant);
      setBrandForm({
        brandName: data.restaurant.pendingBrandName || data.restaurant.name || "",
        logoUrl: data.restaurant.pendingLogoUrl || data.restaurant.logoUrl || "",
        bannerImageUrl: data.restaurant.bannerImageUrl || "",
        description: data.restaurant.pendingDescription ?? data.restaurant.description ?? "",
        phone: data.restaurant.phone || "",
        address: data.restaurant.address || "",
      });
      setSystemsForm({
        workingHours: data.restaurant.workingHours || "09:00 – 22:00",
        isAcceptingOrders: data.restaurant.isAcceptingOrders !== false,
        acceptsCustomAiCakes: data.restaurant.acceptsCustomAiCakes !== false,
        minOrderAmount: String(data.restaurant.minOrderAmount ?? 50000),
        prepCapacity: String(data.restaurant.prepCapacity ?? 15),
        phone: data.restaurant.phone || "",
        address: data.restaurant.address || "",
        pickupAddressNote: data.restaurant.pickupAddressNote || "",
        latitude:
          data.restaurant.latitude !== null && data.restaurant.latitude !== undefined
            ? Number(data.restaurant.latitude)
            : null,
        longitude:
          data.restaurant.longitude !== null && data.restaurant.longitude !== undefined
            ? Number(data.restaurant.longitude)
            : null,
        selfDeliveryEnabled: data.restaurant.selfDeliveryEnabled !== false,
        customDeliveryHoursMin: String(data.restaurant.customDeliveryHoursMin ?? 3),
        specialtiesText: Array.isArray(data.restaurant.specialties)
          ? data.restaurant.specialties.join(", ")
          : "",
      });
      setProfileForm({
        ownerName: data.restaurant.ownerName || "",
        ownerPhone: data.restaurant.ownerPhone || "",
        legalName: data.restaurant.legalName || data.restaurant.name || "",
        stirInn: data.restaurant.stirInn || "",
        mfo: data.restaurant.mfo || "",
        bankAccount: data.restaurant.bankAccount || "",
        vatRate: String(data.restaurant.vatRate ?? 0),
        fiscalTerminalId: data.restaurant.fiscalTerminalId || "",
        address: data.restaurant.address || "",
        phone: data.restaurant.phone || "",
      });
      setCredForm((prev) => ({
        ...prev,
        loginUsername: data.restaurant.loginUsername || "",
      }));
    }
    if (data.adminDeliveryStandard) {
      setAdminStandard(data.adminDeliveryStandard);
    }
    setStats(data.stats || {});
    setProducts(Array.isArray(data.products) ? data.products : []);
    setCategories(Array.isArray(data.categories) ? data.categories : []);
    setQuotes(Array.isArray(data.quotes) ? data.quotes : []);
    setReadyCakeRequests(Array.isArray(data.readyCakeRequests) ? data.readyCakeRequests : []);
    setOrders(Array.isArray(data.orders) ? data.orders : []);
    setPayouts(Array.isArray(data.payouts) ? data.payouts : []);
    setPartnerReviews(Array.isArray(data.reviews) ? data.reviews : []);
    setFinanceData(data.finance || null);
  };

  const refreshWorkspace = async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const data = await partnerFetch("/api/partner/portal/me");
      if (data.restaurant?.slug && data.restaurant.slug.toLowerCase() !== activeSlug.toLowerCase()) {
        setAuthenticated(false);
        return;
      }
      applyWorkspaceData(data);
      setAuthenticated(true);
    } catch {
      if (!silent) setAuthenticated(false);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Silent background auto-polling (~12s) for live incoming orders & AI cake quotes
  useEffect(() => {
    if (!authenticated || !autoRefreshEnabled || showInlineProductEditor || selectedOrder) return;
    const timer = setInterval(() => {
      refreshWorkspace(true);
    }, 12000);
    return () => clearInterval(timer);
  }, [authenticated, autoRefreshEnabled, showInlineProductEditor, selectedOrder, activeSlug]);

  useEffect(() => {
    let cancelled = false;
    const boot = async () => {
      setCheckingSession(true);
      setNotFoundError(null);
      setAuthenticated(false);
      setOtpChallenge(null);
      setTgLoginSession(null);
      setRecoveryVerified(null);
      setLoginError(null);

      const tgWebApp = typeof window !== "undefined" ? (window as any).Telegram?.WebApp : null;
      try {
        tgWebApp?.ready?.();
        tgWebApp?.expand?.();
      } catch {
        // Ignore Telegram WebApp bridge hints outside Telegram
      }
      const tgInitData = typeof tgWebApp?.initData === "string" ? tgWebApp.initData.trim() : "";

      let authHashFromUrl = "";
      if (typeof window !== "undefined") {
        const searchParams = new URLSearchParams(window.location.search);
        authHashFromUrl = (searchParams.get("auth_hash") || "").trim();
        if (!authHashFromUrl && window.location.hash.includes("auth_hash=")) {
          const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
          authHashFromUrl = (hashParams.get("auth_hash") || "").trim();
        }
        if (authHashFromUrl) {
          window.history.replaceState({}, "", window.location.pathname);
        }
      }

      try {
        if (activeSlug === "partner") {
          const [dirRes, meCheckRes] = await Promise.all([
            fetch("/api/partner/portal/directory", { credentials: "include" }),
            fetch("/api/partner/portal/me", { credentials: "include" }).catch(() => null),
          ]);
          const dirData = await dirRes.json().catch(() => ({}));
          if (!cancelled) {
            setDirectoryRestaurants(Array.isArray(dirData.restaurants) ? dirData.restaurants : []);
          }
          if (meCheckRes && meCheckRes.ok) {
            const meCheckData = await meCheckRes.json().catch(() => ({}));
            if (!cancelled && meCheckData?.restaurant?.slug) {
              setActiveSessionRestaurant(meCheckData.restaurant);
            } else if (!cancelled) {
              setActiveSessionRestaurant(null);
            }
          } else if (!cancelled) {
            setActiveSessionRestaurant(null);
          }
          if (tgInitData) {
            const waDirRes = await fetch("/api/partner/portal/auth/telegram-webapp-directory", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-Requested-With": "XMLHttpRequest",
              },
              credentials: "include",
              body: JSON.stringify({ initData: tgInitData }),
            });
            const waDirData = await waDirRes.json().catch(() => ({}));
            if (!cancelled && Array.isArray(waDirData.restaurants)) {
              setWebAppDirectoryMatches(waDirData.restaurants);
            }
          } else if (!cancelled) {
            setWebAppDirectoryMatches([]);
          }
          return;
        }

        const pubRes = await fetch(`/api/partner/portal/public/${encodeURIComponent(activeSlug)}`, {
          credentials: "include",
        });
        const pubData = await pubRes.json().catch(() => ({}));
        if (!pubRes.ok) {
          if (!cancelled) setNotFoundError(pubData.error || "Restoran sahifasi topilmadi.");
          return;
        }
        if (!cancelled) {
          setPublicInfo(pubData.restaurant);
          if (pubData.restaurant?.hasTelegramLinked && !pubData.restaurant?.hasLoginConfigured) {
            setAuthTab("telegram");
          }
        }

        // 1. Exchange single-use Bot Auth Key Hash (?auth_hash=...) in Chrome / browser
        if (authHashFromUrl) {
          const hashRes = await fetch("/api/partner/portal/auth/telegram-hash", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Requested-With": "XMLHttpRequest",
            },
            credentials: "include",
            body: JSON.stringify({ slug: activeSlug, authHash: authHashFromUrl }),
          });
          const hashData = await hashRes.json().catch(() => ({}));
          if (!cancelled) {
            if (hashRes.ok && hashData.token) {
              await completeLoginWithToken(
                hashData.token,
                "Telegram Bot Auth Key orqali kabinetga kirdingiz!"
              );
              return;
            }
            if (hashData.securityLockdown && hashData.incident) {
              triggerSecurityLockdown(hashData.incident);
              return;
            }
            setAuthTab("telegram");
            setLoginError(
              hashData.error ||
                "Bir martalik kirish kaliti eskirgan yoki ishlatilgan. Botdan yangi havola oling."
            );
          }
        }

        // 2. Existing HTTP-only partner cookie session check
        const meRes = await fetch("/api/partner/portal/me", {
          headers: { "X-Requested-With": "XMLHttpRequest" },
          credentials: "include",
        });
        if (meRes.ok) {
          const meData = await meRes.json();
          if (meData.restaurant?.slug?.toLowerCase() === activeSlug.toLowerCase()) {
            if (!cancelled) {
              applyWorkspaceData(meData);
              setAuthenticated(true);
            }
            return;
          }
        }

        // 3. Automatic passwordless Telegram WebApp authentication when opened inside Telegram
        if (tgInitData) {
          const waRes = await fetch("/api/partner/portal/auth/telegram-webapp", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Requested-With": "XMLHttpRequest",
            },
            credentials: "include",
            body: JSON.stringify({ slug: activeSlug, initData: tgInitData }),
          });
          const waData = await waRes.json().catch(() => ({}));
          if (!cancelled) {
            if (waRes.ok && waData.token) {
              await completeLoginWithToken(
                waData.token,
                "Telegram WebApp orqali avtomatik kirdingiz!"
              );
              return;
            }
            if (waData.error) {
              setAuthTab("telegram");
              setLoginError(waData.error);
            }
          }
        }
      } catch {
        if (!cancelled) setNotFoundError("Server bilan aloqa o'rnatib bo'lmadi.");
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };
    boot();
    return () => {
      cancelled = true;
    };
  }, [activeSlug]);

  // Poll Telegram Auth login session when active
  useEffect(() => {
    if (!tgLoginSession || authenticated) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/partner/portal/auth/telegram/status?sessionToken=${encodeURIComponent(
            tgLoginSession.sessionToken
          )}`,
          { credentials: "include" }
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (data.status === "verified" && data.token) {
          setPartnerToken(data.token);
          setTgLoginSession(null);
          const meRes = await fetch("/api/partner/portal/me", {
            headers: {
              "X-Requested-With": "XMLHttpRequest",
              Authorization: `Bearer ${data.token}`,
            },
            credentials: "include",
          });
          if (meRes.ok) {
            applyWorkspaceData(await meRes.json());
          }
          setAuthenticated(true);
          showToast("Telegram Auth orqali muvaffaqiyatli kirdingiz!");
        } else if (data.status === "mismatch") {
          setTgLoginSession(null);
          setLoginError(
            data.error || "Bu Telegram akkaunti ushbu restoran egasiga tegishli emas."
          );
        } else if (data.status === "expired") {
          setTgLoginSession(null);
          setLoginError("Telegram tasdiqlash kodi muddati tugadi. Qayta urining.");
        }
      } catch {
        // Retry on next tick
      }
    }, 2200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tgLoginSession, authenticated]);

  // Poll Recovery Telegram Auth session when active
  useEffect(() => {
    if (!recoveryTgSession || recoveryVerified || authenticated) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/partner/portal/recovery/poll?sessionToken=${encodeURIComponent(
            recoveryTgSession.sessionToken
          )}`,
          { credentials: "include" }
        );
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (data.status === "verified" && data.recoveryToken) {
          setRecoveryTgSession(null);
          setRecoveryVerified({
            recoveryToken: data.recoveryToken,
            revealedUsername: data.revealedUsername || null,
          });
          setRecoveryNewUsername(data.revealedUsername || "");
          showToast("Telegram tasdiqlandi! Endi yangi parol o'rnating.");
        } else if (data.status === "mismatch" || data.status === "expired") {
          setRecoveryTgSession(null);
          setLoginError(data.error || "Tiklash so'rovi muddati tugadi yoki rad etildi.");
        }
      } catch {
        // Retry
      }
    }, 2200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [recoveryTgSession, recoveryVerified, authenticated]);

  // Poll Telegram Linking session from inside Partner Profile
  useEffect(() => {
    if (!tgLinkSession || !authenticated) return;
    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const data = await partnerFetch(
          `/api/partner/portal/security/telegram/link/status?sessionToken=${encodeURIComponent(
            tgLinkSession.sessionToken
          )}`
        );
        if (cancelled) return;
        if (data.status === "verified" && data.restaurant) {
          setTgLinkSession(null);
          setRestaurant(data.restaurant);
          showToast("Telegram hisobingiz kabinetga muvaffaqiyatli ulandi!");
        } else if (data.status === "expired") {
          setTgLinkSession(null);
          showToast("Telegram ulash havolasi muddati tugadi.");
        }
      } catch {
        // Retry
      }
    }, 2200);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [tgLinkSession, authenticated]);

  const completeLoginWithToken = async (token: string, toastMsg: string) => {
    setPartnerToken(token);
    setPasswordInput("");
    setOtpCodeInput("");
    setOtpChallenge(null);
    const meRes = await fetch("/api/partner/portal/me", {
      headers: {
        "X-Requested-With": "XMLHttpRequest",
        Authorization: `Bearer ${token}`,
      },
      credentials: "include",
    });
    if (meRes.ok) {
      applyWorkspaceData(await meRes.json());
    }
    setOtpConnectPromptDismissed(false);
    setAuthenticated(true);
    showToast(toastMsg);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsLoggingIn(true);
    try {
      const res = await fetch("/api/partner/portal/login", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({
          slug: activeSlug,
          login: loginInput.trim(),
          password: passwordInput,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setLoginError(data.error || "Login yoki parol noto'g'ri.");
        return;
      }
      if (data.requiresOtp && data.challengeToken) {
        setOtpChallenge({
          challengeToken: data.challengeToken,
          otpMethod: data.otpMethod || "telegram",
          telegramSent: Boolean(data.telegramSent),
        });
        setOtpCodeInput("");
        return;
      }
      await completeLoginWithToken(data.token, "Do'kon kabinetiga xush kelibsiz!");
    } catch {
      setLoginError("Serverga ulanib bo'lmadi.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleVerifyOtpLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!otpChallenge) return;
    setLoginError(null);
    setIsVerifyingOtp(true);
    try {
      const res = await fetch("/api/partner/portal/login/verify-otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({
          challengeToken: otpChallenge.challengeToken,
          otpCode: otpCodeInput.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setLoginError(data.error || "OTP kodi noto'g'ri.");
        return;
      }
      await completeLoginWithToken(data.token, "2FA OTP tasdiqlandi! Kabinet ochildi.");
    } catch {
      setLoginError("OTP tasdiqlashda xatolik yuz berdi.");
    } finally {
      setIsVerifyingOtp(false);
    }
  };

  const startPartnerTelegramLogin = async () => {
    setLoginError(null);
    setIsCreatingTgLogin(true);
    try {
      const res = await fetch("/api/partner/portal/auth/telegram/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({ slug: activeSlug }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Telegram Auth boshlab bo'lmadi.");
        return;
      }
      setTgLoginSession(data);
    } catch {
      setLoginError("Serverga ulanib bo'lmadi.");
    } finally {
      setIsCreatingTgLogin(false);
    }
  };

  const startPartnerWebAppLogin = async () => {
    const initData =
      typeof window !== "undefined"
        ? String((window as any).Telegram?.WebApp?.initData || "").trim()
        : "";
    if (!initData) {
      setLoginError(
        "Ushbu tugma faqat Telegram ilovasi (WebApp) ichida ochilganda ishlaydi. Chrome brauzerdan kirish uchun botda /partner tugmasini bosing."
      );
      return;
    }
    setLoginError(null);
    setIsWebAppLoggingIn(true);
    try {
      const res = await fetch("/api/partner/portal/auth/telegram-webapp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({ slug: activeSlug, initData }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.token) {
        setLoginError(data.error || "Telegram WebApp orqali kirib bo'lmadi.");
        return;
      }
      await completeLoginWithToken(data.token, "Telegram WebApp orqali kirdingiz!");
    } catch {
      setLoginError("Serverga ulanib bo'lmadi.");
    } finally {
      setIsWebAppLoggingIn(false);
    }
  };

  const handleStartRecovery = async (mode: "telegram_code" | "telegram_auth" | "totp") => {
    setLoginError(null);
    setIsRecovering(true);
    try {
      const res = await fetch("/api/partner/portal/recovery/start", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({ slug: activeSlug, mode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setLoginError(data.error || "Tiklash so'rovini yuborib bo'lmadi.");
        return;
      }
      if (mode === "telegram_auth") {
        setRecoveryTgSession(data);
        setRecoveryCodeSent(false);
      } else {
        setRecoveryMode(mode === "totp" ? "totp" : "telegram_code");
        setRecoveryCodeSent(true);
        setRecoveryCodeInput("");
        setRecoveryTgSession(null);
      }
    } catch {
      setLoginError("Serverga ulanib bo'lmadi.");
    } finally {
      setIsRecovering(false);
    }
  };

  const handleConfirmRecoveryCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setIsRecovering(true);
    try {
      const res = await fetch("/api/partner/portal/recovery/confirm-code", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({ slug: activeSlug, code: recoveryCodeInput.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (data.securityLockdown && data.incident) {
          triggerSecurityLockdown(data.incident);
          return;
        }
        setLoginError(data.error || "Tiklash kodi noto'g'ri.");
        return;
      }
      setRecoveryVerified({
        recoveryToken: data.recoveryToken,
        revealedUsername: data.revealedUsername || null,
      });
      setRecoveryNewUsername(data.revealedUsername || "");
    } catch {
      setLoginError("Tiklash kodini tekshirib bo'lmadi.");
    } finally {
      setIsRecovering(false);
    }
  };

  const handleCompleteRecoveryReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!recoveryVerified) return;
    if (
      recoveryNewPassword.length < 8 ||
      !/[A-Za-z]/.test(recoveryNewPassword) ||
      !/\d/.test(recoveryNewPassword)
    ) {
      setLoginError("Yangi parol kamida 8 ta belgidan iborat bo'lib, harf va raqam qatnashishi shart.");
      return;
    }
    setLoginError(null);
    setIsRecovering(true);
    try {
      const res = await fetch("/api/partner/portal/recovery/reset", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "XMLHttpRequest",
        },
        credentials: "include",
        body: JSON.stringify({
          slug: activeSlug,
          recoveryToken: recoveryVerified.recoveryToken,
          newUsername: recoveryNewUsername.trim() || undefined,
          newPassword: recoveryNewPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoginError(data.error || "Parolni yangilab bo'lmadi.");
        return;
      }
      setRecoveryVerified(null);
      setRecoveryNewPassword("");
      await completeLoginWithToken(data.token, "Login va parol tiklandi! Kabinetga kirdingiz.");
    } catch {
      setLoginError("Serverga ulanib bo'lmadi.");
    } finally {
      setIsRecovering(false);
    }
  };

  const handleDownloadOrderPdfReceipt = async (orderId: number) => {
    setDownloadingPdfOrderId(orderId);
    try {
      const data = await partnerFetch(`/api/partner/portal/orders/${orderId}/receipt`);
      await downloadOfficialReceiptPdf(data.receipt);
      showToast(`Rasmiy fiskal chek (${data.receipt.receiptNumber}.pdf) yuklab olindi!`);
    } catch (err: any) {
      showToast(err.message || "PDF chekni yuklab bo'lmadi.");
    } finally {
      setDownloadingPdfOrderId(null);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/partner/portal/logout", {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      credentials: "include",
    }).catch(() => {});
    setPartnerToken(null);
    setAuthenticated(false);
    setRestaurant(null);
    setActiveSessionRestaurant(null);
    setOtpChallenge(null);
  };

  const openDirectorySelector = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", myDomainMode ? "/" : "/partner");
    }
    setNotFoundError(null);
    setActiveSlug("partner");
  };

  const uploadImage = async (
    file: File,
    purpose: "logo" | "banner" | "product"
  ): Promise<string | null> => {
    if (!file.type.startsWith("image/")) {
      showToast("Faqat rasm fayli tanlang");
      return null;
    }
    if (file.size > 4.5 * 1024 * 1024) {
      showToast("Rasm hajmi 4.5 MB dan oshmasligi kerak");
      return null;
    }
    setIsUploadingImage(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
        reader.readAsDataURL(file);
      });
      const res = await partnerFetch("/api/partner/portal/upload-image", {
        method: "POST",
        body: JSON.stringify({
          dataBase64,
          contentType: file.type,
          originalName: file.name,
          purpose,
        }),
      });
      showToast(res.storedInBlob ? "Rasm bulut xotiraga yuklandi!" : "Rasm yuklandi!");
      return res.url;
    } catch (err: any) {
      showToast(err.message || "Rasmni yuklab bo'lmadi");
      return null;
    } finally {
      setIsUploadingImage(false);
    }
  };

  const openNewProductForm = () => {
    setSection("products");
    setEditingProduct(null);
    setProdForm({
      name: "",
      category: categories[0]?.name || "Tortlar",
      partnerPrice: "150000",
      markupType: "none",
      markupValue: "0",
      pricingStatus: "pending_review",
      weight: "1.0 kg",
      prepTime: "45 daqiqa",
      stock: "20",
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
    setTimeout(() => {
      productEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const openEditProductForm = (p: any) => {
    setSection("products");
    setEditingProduct(p);
    setProdForm({
      name: p.name || "",
      category: p.category || "Tortlar",
      partnerPrice: String(p.partnerPrice ?? p.price ?? 150000),
      markupType: normalizeMarkupType(p.markupType),
      markupValue: String(p.markupValue ?? 0),
      pricingStatus: p.pricingStatus || "approved",
      weight: p.weight || "1.0 kg",
      prepTime: p.prepTime || "45 daqiqa",
      stock: String(p.stock ?? 20),
      imageUrl: p.imageUrl || "",
      galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
      galleryUrlInput: "",
      description: p.description || "",
      tagsText: Array.isArray(p.tags) ? p.tags.join(", ") : "Halol, Yangi pishirilgan",
      targetGender: p.targetGender || "unisex",
      targetRecipients:
        Array.isArray(p.targetRecipients) && p.targetRecipients.length > 0
          ? p.targetRecipients
          : ["all"],
      isSpecialOffer: Boolean(p.isSpecialOffer),
      isDraft: Boolean(p.isDraft),
      isActive: Boolean(p.isDraft) ? false : p.isActive !== false,
    });
    setShowInlineProductEditor(true);
    setTimeout(() => {
      productEditorRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 60);
  };

  const updateQuickStock = async (prod: any, delta: number) => {
    const nextStock = Math.max(0, Number(prod.stock ?? 0) + delta);
    try {
      await partnerFetch(`/api/partner/portal/products/${prod.id}`, {
        method: "PATCH",
        body: JSON.stringify({ stock: nextStock }),
      });
      setProducts((prev) => prev.map((item) => (item.id === prod.id ? { ...item, stock: nextStock } : item)));
      showToast(`${prod.name}: ombor ${nextStock} ta`);
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const quickUpdateOrderStatus = async (orderId: number, nextStatus: string) => {
    setUpdatingOrderId(orderId);
    try {
      await partnerFetch(`/api/partner/portal/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status: nextStatus }),
      });
      const label = ORDER_STATUS_META[nextStatus]?.label || nextStatus;
      showToast(`Buyurtma holati: ${label}`);
      await refreshWorkspace(true);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setUpdatingOrderId(null);
    }
  };

  const toggleQuickAcceptingOrders = async () => {
    if (!restaurant) return;
    const nextVal = !(restaurant.isAcceptingOrders !== false);
    try {
      const res = await partnerFetch("/api/partner/portal/systems", {
        method: "PATCH",
        body: JSON.stringify({ isAcceptingOrders: nextVal }),
      });
      if (res.restaurant) {
        setRestaurant(res.restaurant);
        setSystemsForm((p) => ({ ...p, isAcceptingOrders: nextVal }));
      }
      showToast(nextVal ? "Do'kon buyurtmalar uchun ochildi" : "Do'kon vaqtincha yopildi");
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const toggleQuickCustomAiCakes = async () => {
    if (!restaurant) return;
    const nextVal = !(restaurant.acceptsCustomAiCakes !== false);
    try {
      const res = await partnerFetch("/api/partner/portal/systems", {
        method: "PATCH",
        body: JSON.stringify({ acceptsCustomAiCakes: nextVal }),
      });
      if (res.restaurant) {
        setRestaurant(res.restaurant);
        setSystemsForm((p) => ({ ...p, acceptsCustomAiCakes: nextVal }));
      }
      showToast(
        nextVal
          ? "AI maxsus tort buyurtmalari YOQILDI!"
          : "AI maxsus tort buyurtmalari O'CHIRILDI (faqat tayyor katalog)"
      );
    } catch (err: any) {
      showToast(err.message);
    }
  };

  const handleRespondReadyCakeRequest = async (
    reqId: number,
    action: "quote" | "reject" | "preparing" | "delivering" | "completed"
  ) => {
    setRespondingReadyReqId(reqId);
    try {
      const payload: Record<string, unknown> = {
        action,
        partnerNote: readyReqNotes[reqId] || undefined,
      };
      if (action === "quote") {
        payload.quotedPrice = Number(readyReqPrices[reqId] || 0);
        payload.partnerPrepTime = readyReqPreps[reqId] || "2–3 soat";
      }
      await partnerFetch(`/api/partner/portal/ready-cake-requests/${reqId}/respond`, {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const toastMap: Record<string, string> = {
        quote: "Narx taklifi mijozga yuborildi!",
        reject: "Ariza rad etildi",
        preparing: "Holat: Tayyorlanmoqda",
        delivering: "Holat: Yetkazishga chiqdi",
        completed: "Buyurtma yakunlandi!",
      };
      showToast(toastMap[action] || "Yangilandi!");
      await refreshWorkspace(true);
    } catch (err: any) {
      showToast(err.message);
    } finally {
      setRespondingReadyReqId(null);
    }
  };

  const copyCourierDispatch = (ord: any) => {
    const itemsLine = (ord.itemsJson || [])
      .map((i: any) => `• ${i.name} × ${i.quantity}`)
      .join("\n");
    const text = [
      `📦 Buyurtma: ${ord.orderNumber}`,
      `🏪 Do'kon: ${restaurant?.name || slug}`,
      `👤 Mijoz: ${ord.customerName} (${ord.customerPhone || "Raqamsiz"})`,
      `🚚 Usul: ${DELIVERY_SPEED_LABELS[ord.deliverySpeed] || ord.deliverySpeed || "Standart"}`,
      ord.scheduledDeliveryAt ? `📅 Vaqt: ${ord.scheduledDeliveryAt}` : null,
      ord.deliverySpeed === "pickup"
        ? `📍 Olib ketish punkti: ${restaurant?.pickupAddressNote || restaurant?.address || "-"}`
        : `📍 Manzil: ${ord.deliveryAddress}`,
      ord.courierName ? `🛵 Kuryer: ${ord.courierName}` : null,
      itemsLine ? `\nTarkibi:\n${itemsLine}` : null,
      `\n💰 Summa: ${Number(ord.totalAmount || 0).toLocaleString()} so'm (${ord.paymentMethod || "Payme"})`,
    ]
      .filter(Boolean)
      .join("\n");
    navigator.clipboard?.writeText(text);
    showToast("Kuryer va mijoz ma'lumoti nusxalandi!");
  };

  const portalUrl =
    typeof window !== "undefined" ? `${window.location.origin}/${restaurant?.slug || slug}` : `/${slug}`;

  const prodFormPricingPreview = useMemo(() => {
    return computeCustomerPrice({
      partnerPrice: Number(prodForm.partnerPrice || 0),
      markupType: prodForm.markupType,
      markupValue: Number(prodForm.markupValue || 0),
    });
  }, [prodForm.partnerPrice, prodForm.markupType, prodForm.markupValue]);

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      const matchesCat = productCatFilter === "Barchasi" || p.category === productCatFilter;
      const q = productSearch.toLowerCase().trim();
      const matchesSearch = !q || String(p.name || "").toLowerCase().includes(q);
      if (!matchesCat || !matchesSearch) return false;
      if (productStatusFilter === "draft") return Boolean(p.isDraft);
      if (productStatusFilter === "active") return !p.isDraft && Boolean(p.isActive);
      if (productStatusFilter === "pending_review") return p.pricingStatus === "pending_review";
      return true;
    });
  }, [products, productCatFilter, productSearch, productStatusFilter]);

  const filteredReadyRequests = useMemo(() => {
    return readyCakeRequests.filter((r) => {
      if (readyReqFilter === "all") return true;
      if (readyReqFilter === "accepted") {
        return ["accepted", "preparing", "delivering", "completed"].includes(r.status);
      }
      return r.status === readyReqFilter;
    });
  }, [readyCakeRequests, readyReqFilter]);

  const filteredQuotes = useMemo(() => {
    return quotes.filter((q) => {
      if (quoteFilter === "all") return true;
      return q.quoteStatus === quoteFilter;
    });
  }, [quotes, quoteFilter]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.toLowerCase().trim();
    return orders.filter((o) => {
      const matchesSearch =
        !q ||
        String(o.orderNumber || "").toLowerCase().includes(q) ||
        String(o.customerName || "").toLowerCase().includes(q) ||
        String(o.customerPhone || "").toLowerCase().includes(q) ||
        String(o.deliveryAddress || "").toLowerCase().includes(q);
      if (!matchesSearch) return false;
      if (orderFilter === "active") return !["completed", "cancelled"].includes(o.status);
      if (orderFilter === "pickup") return o.deliverySpeed === "pickup";
      if (orderFilter === "scheduled") return o.deliverySpeed === "scheduled";
      if (orderFilter === "completed") return o.status === "completed";
      if (orderFilter === "cancelled") return o.status === "cancelled";
      return true;
    });
  }, [orders, orderFilter, orderSearch]);

  const lowStockCount = useMemo(
    () => products.filter((p) => Number(p.stock ?? 0) <= 3 && p.isActive).length,
    [products]
  );

  const avgOrderAmount = useMemo(() => {
    const valid = orders.filter((o) => o.status !== "cancelled");
    if (!valid.length) return 0;
    const sum = valid.reduce((acc, o) => acc + Number(o.totalAmount || 0), 0);
    return Math.round(sum / valid.length);
  }, [orders]);

  // Loading state
  if (checkingSession) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E6DFD6] rounded-xl px-6 py-5 flex items-center gap-3 text-sm text-[#4B2510]">
          <RefreshCw className="w-4 h-4 animate-spin" />
          <span>Do&apos;kon kabineti yuklanmoqda...</span>
        </div>
      </div>
    );
  }

  // Slug not found state
  if (notFoundError) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex items-center justify-center p-6">
        <div className="bg-white border border-[#E6DFD6] rounded-2xl max-w-md w-full p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-amber-50 border border-amber-200 mx-auto flex items-center justify-center text-[#4B2510]">
            <Store className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-[#23140B]">Sahifa topilmadi</h1>
            <p className="text-xs text-[#6E5647]">{notFoundError}</p>
          </div>
          <button
            type="button"
            onClick={onExitPortal}
            className="w-full py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-xs font-semibold rounded-lg cursor-pointer inline-flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>SweetMarket Asosiy Do&apos;koniga Qaytish</span>
          </button>
        </div>
      </div>
    );
  }

  // Partner Directory selector when visiting /partner or my.sweetmarket.uz without a store slug
  if (activeSlug === "partner") {
    const q = directorySearch.trim().toLowerCase();
    const filteredDirectory = q
      ? directoryRestaurants.filter((r) => {
          const name = String(r.name || "").toLowerCase();
          const slugVal = String(r.slug || "").toLowerCase();
          const cat = String(r.partnerCategory || "").toLowerCase();
          const addr = String(r.address || "").toLowerCase();
          return (
            name.includes(q) ||
            slugVal.includes(q) ||
            cat.includes(q) ||
            addr.includes(q)
          );
        })
      : directoryRestaurants;

    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col justify-center items-center p-4 sm:p-8">
        <div className="w-full max-w-2xl bg-white border border-[#E6DFD6] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0EAE2] pb-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg font-bold text-[#23140B]">
                  {myDomainMode
                    ? "SweetMarket Hamkorlar Dashboardi"
                    : "Hamkor Do'konlar Kabineti"}
                </h1>
                {myDomainMode && (
                  <span className="px-2 py-0.5 rounded bg-[#FAF6F0] border border-[#E6DFD6] text-[10.5px] font-mono font-semibold text-[#5B2E10]">
                    {cabinetDomainName || "my.sweetmarket.uz"}
                  </span>
                )}
              </div>
              <p className="text-xs text-[#6E5647] mt-0.5">
                {myDomainMode
                  ? "Barcha seller va hamkorlar o'z do'kon dashboardiga shu yerdan kiradi"
                  : "Kirish uchun o'zingizning restoran yoki qandolatxonangizni tanlang"}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <a
                href="https://seller.sweetmarket.uz/"
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 rounded-lg bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Store className="w-3.5 h-3.5" />
                <span>Yangi hamkor bo&apos;lish</span>
              </a>
              <button
                type="button"
                onClick={onExitPortal}
                className="px-3 py-1.5 rounded-lg border border-[#E6DFD6] text-xs font-semibold text-[#5D473A] hover:bg-[#FAF6F0] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Asosiy do&apos;kon</span>
              </button>
            </div>
          </div>

          {activeSessionRestaurant?.slug && (
            <div className="p-4 rounded-xl bg-emerald-50/80 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-lg bg-emerald-700 text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {String(activeSessionRestaurant.name || "S").slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-emerald-800">
                    Sizning faol kabinet sessiyangiz topildi
                  </div>
                  <div className="text-sm font-bold text-emerald-950 truncate">
                    {activeSessionRestaurant.name}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== "undefined") {
                    window.history.pushState(
                      {},
                      "",
                      `/partner/${activeSessionRestaurant.slug}`
                    );
                  }
                  setActiveSlug(activeSessionRestaurant.slug);
                }}
                className="px-3.5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <span>Kabinetni ochish</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {webAppDirectoryMatches.length > 0 && (
            <div className="p-4 rounded-xl bg-sky-50/70 border border-sky-200 space-y-2.5">
              <div className="text-xs font-bold text-sky-950 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5 text-sky-600" />
                <span>Sizning Telegram hisobingizga bog&apos;langan kabinetlar (1 bosishda kirish):</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {webAppDirectoryMatches.map((r) => (
                  <button
                    key={`wa-${r.id}`}
                    type="button"
                    onClick={() => {
                      if (typeof window !== "undefined") {
                        window.history.pushState({}, "", `/partner/${r.slug}`);
                      }
                      setActiveSlug(r.slug);
                    }}
                    className="p-3 rounded-lg bg-white border border-sky-200 hover:border-sky-400 text-left flex items-center gap-3 cursor-pointer"
                  >
                    <div className="w-9 h-9 rounded-lg bg-sky-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {String(r.name || "R").slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="font-bold text-xs text-slate-900 truncate">{r.name}</div>
                      <div className="text-[10.5px] font-mono text-sky-700">
                        Parolsiz WebApp kirish →
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {directoryRestaurants.length > 0 && (
            <div className="relative">
              <Search className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={directorySearch}
                onChange={(e) => setDirectorySearch(e.target.value)}
                placeholder="Do'kon nomi, slug yoki yo'nalish bo'yicha qidiring..."
                className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] text-xs text-[#23140B] focus:outline-none focus:border-[#4B2510]"
              />
            </div>
          )}

          {filteredDirectory.length === 0 ? (
            <div className="p-6 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] text-center space-y-1">
              <div className="text-xs font-bold text-[#23140B]">
                Hamkor do&apos;kon topilmadi
              </div>
              <div className="text-[11px] text-[#6E5647]">
                {directorySearch.trim()
                  ? "Boshqa kalit so'z bilan urinib ko'ring."
                  : "Hozircha ro'yxatdan o'tgan hamkor do'konlar mavjud emas."}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredDirectory.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      window.history.pushState({}, "", `/partner/${r.slug}`);
                    }
                    setActiveSlug(r.slug);
                  }}
                  className="p-4 rounded-xl border border-[#E6DFD6] bg-[#FAF8F5] hover:bg-[#F4ECE2] text-left flex items-center gap-3 transition cursor-pointer"
                >
                  {r.logoUrl ? (
                    <img
                      src={r.logoUrl}
                      alt={r.name}
                      referrerPolicy="no-referrer"
                      className="w-11 h-11 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                    />
                  ) : (
                    <div className="w-11 h-11 rounded-lg bg-[#4B2510] text-white flex items-center justify-center font-bold text-xs shrink-0">
                      {String(r.name || "R").slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="font-bold text-sm text-[#23140B] truncate">{r.name}</span>
                      {r.isVerified && <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />}
                    </div>
                    <div className="text-[11px] font-mono text-[#8A6D5B] truncate">
                      /{r.slug}
                      {r.partnerCategory ? ` · ${r.partnerCategory}` : ""}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // Partner Login Gate (Admin passcode-free, supports OTP 2FA, Telegram Auth, and Self-Service Recovery)
  if (!authenticated || !restaurant) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] flex flex-col justify-center items-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white border border-[#E6DFD6] rounded-2xl overflow-hidden shadow-xs">
          {publicInfo?.bannerImageUrl && (
            <div className="h-28 w-full bg-[#3D1C07] relative overflow-hidden">
              <img
                src={publicInfo.bannerImageUrl}
                alt={publicInfo.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-85"
              />
            </div>
          )}
          <div className="p-6 sm:p-8 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {publicInfo?.logoUrl ? (
                  <img
                    src={publicInfo.logoUrl}
                    alt={publicInfo.name}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-[#E6DFD6] shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-xl bg-[#4B2510] text-white flex items-center justify-center font-bold shrink-0">
                    {String(publicInfo?.name || activeSlug).slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h1 className="text-lg font-bold text-[#23140B] truncate">
                      {publicInfo?.name || activeSlug}
                    </h1>
                    {publicInfo?.isVerified && (
                      <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-[#8A6D5B] font-mono truncate">/{activeSlug}</p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openDirectorySelector}
                  className="text-xs text-[#6E5647] hover:text-[#23140B] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kabinetlar</span>
                </button>
                <span className="text-[#E6DFD6]">|</span>
                <button
                  type="button"
                  onClick={onExitPortal}
                  className="text-xs text-[#6E5647] hover:text-[#23140B] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <span>Do&apos;kon</span>
                </button>
              </div>
            </div>

            {!otpChallenge && (
              <div className="grid grid-cols-3 gap-1 p-1 bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl text-[11.5px] font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("password");
                    setLoginError(null);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    authTab === "password"
                      ? "bg-[#4B2510] text-white"
                      : "text-[#5D473A] hover:text-[#23140B]"
                  }`}
                >
                  Login / Parol
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("telegram");
                    setLoginError(null);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    authTab === "telegram"
                      ? "bg-[#4B2510] text-white"
                      : "text-[#5D473A] hover:text-[#23140B]"
                  }`}
                >
                  Telegram Auth
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthTab("recovery");
                    setLoginError(null);
                  }}
                  className={`py-2 rounded-lg transition cursor-pointer whitespace-nowrap ${
                    authTab === "recovery"
                      ? "bg-[#4B2510] text-white"
                      : "text-[#5D473A] hover:text-[#23140B]"
                  }`}
                >
                  Tiklash
                </button>
              </div>
            )}

            {/* OTP 2FA Step 2 */}
            {otpChallenge ? (
              <form onSubmit={handleVerifyOtpLogin} className="space-y-4 text-xs">
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Ikki bosqichli OTP tasdiqlash</span>
                  </div>
                  <p className="text-[11px]">
                    {otpChallenge.otpMethod === "totp"
                      ? "Google Authenticator / Authy ilovasidagi 6 xonali kodni kiriting."
                      : otpChallenge.otpMethod === "both"
                      ? "Telegram botga yuborilgan yoki Authenticator ilovasidagi 6 xonali kodni kiriting."
                      : "Telegram botingizga yuborilgan 6 xonali bir martalik OTP kodini kiriting."}
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1.5">
                    6 xonali OTP kodi
                  </label>
                  <input
                    required
                    autoFocus
                    maxLength={6}
                    inputMode="numeric"
                    value={otpCodeInput}
                    onChange={(e) => setOtpCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="w-full px-4 py-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono text-center text-lg tracking-[0.4em] font-bold focus:outline-none focus:ring-2 focus:ring-[#4B2510]"
                  />
                </div>

                {loginError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                    {loginError}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOtpChallenge(null);
                      setOtpCodeInput("");
                      setLoginError(null);
                    }}
                    className="px-3.5 py-2.5 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] font-semibold text-[#5D473A] cursor-pointer"
                  >
                    Orqaga
                  </button>
                  <button
                    type="submit"
                    disabled={isVerifyingOtp || otpCodeInput.length < 6}
                    className="flex-1 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                  >
                    {isVerifyingOtp ? "Tekshirilmoqda..." : "Tasdiqlash va Kirish"}
                  </button>
                </div>

                {(otpChallenge.otpMethod === "telegram" || otpChallenge.otpMethod === "both") && (
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await fetch("/api/partner/portal/login/resend-otp", {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            "X-Requested-With": "XMLHttpRequest",
                          },
                          body: JSON.stringify({ challengeToken: otpChallenge.challengeToken }),
                        });
                        if (res.ok) showToast("Yangi OTP kodi Telegram botga yuborildi!");
                      } catch {
                        showToast("Kod yuborib bo'lmadi");
                      }
                    }}
                    className="w-full text-center text-[11px] font-semibold text-[#4B2510] hover:underline cursor-pointer"
                  >
                    Telegram botga yangi OTP kod yuborish
                  </button>
                )}
              </form>
            ) : authTab === "password" ? (
              <div className="space-y-4">
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#23140B]">
                    Hamkor Kabinetiga Kirish
                  </h2>
                  <p className="text-xs text-[#6E5647]">
                    Admin parolisiz — o&apos;z shaxsiy hamkor login va parolingiz bilan kiring.
                    {publicInfo?.partnerOtpEnabled ? " (OTP himoyasi faol)" : ""}
                  </p>
                </div>

                {!publicInfo?.hasLoginConfigured && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900">
                    {publicInfo?.hasTelegramLinked
                      ? "Login/parol hali o'rnatilmagan. Telegram Auth orqali kirib profilingizda o'zingiz o'rnating."
                      : "Ushbu restoran uchun hali login yaratilmagan. Admin yoki Telegram ulash orqali faollashtiring."}
                  </div>
                )}

                <form onSubmit={handleLogin} className="space-y-3.5 text-xs">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1.5">Hamkor Login</label>
                    <input
                      required
                      value={loginInput}
                      onChange={(e) => setLoginInput(e.target.value)}
                      placeholder="Masalan: zira_admin"
                      className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4B2510] font-mono"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="font-semibold text-[#3B1B0B]">Parol</label>
                      <button
                        type="button"
                        onClick={() => {
                          setAuthTab("recovery");
                          setLoginError(null);
                        }}
                        className="text-[11px] font-semibold text-[#4B2510] hover:underline cursor-pointer"
                      >
                        Login yoki parolni unutdingizmi?
                      </button>
                    </div>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        required
                        type="password"
                        value={passwordInput}
                        onChange={(e) => setPasswordInput(e.target.value)}
                        placeholder="••••••••"
                        className="w-full pl-9 pr-3.5 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#4B2510]"
                      />
                    </div>
                  </div>

                  {loginError && (
                    <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                      {loginError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isLoggingIn}
                    className="w-full py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg transition cursor-pointer disabled:opacity-50"
                  >
                    {isLoggingIn ? "Tekshirilmoqda..." : "Kabinetni Ochish"}
                  </button>
                </form>
              </div>
            ) : authTab === "telegram" ? (
              <div className="space-y-4 text-xs">
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#23140B]">
                    Telegram Auth orqali tezkor kirish
                  </h2>
                  <p className="text-[#6E5647]">
                    Kabinetga ulangan Telegram hisobingiz bilan parolsiz va xavfsiz kiring.
                  </p>
                </div>

                {!publicInfo?.hasTelegramLinked ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 space-y-1.5">
                    <p className="font-semibold">Telegram hali ulanmagan</p>
                    <p className="text-[11px]">
                      Administrator admin paneldan ushbu restoran kabinetiga Telegram hisobingizni
                      bog&apos;lab qo&apos;yishi yoki Login/Parol bilan kirib <b>Profil va Xavfsizlik</b>{" "}
                      bo&apos;limidan Telegramni ulashingiz mumkin.
                    </p>
                  </div>
                ) : tgLoginSession ? (
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] space-y-3 text-center">
                    <div className="text-[11px] font-semibold text-[#6E5647]">
                      Tasdiqlash kodi (yoki quyidagi tugmani bosing):
                    </div>
                    <div className="font-mono text-2xl font-bold tracking-[0.25em] text-[#4B2510]">
                      {tgLoginSession.code}
                    </div>
                    {tgLoginSession.deepLink && (
                      <a
                        href={tgLoginSession.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Telegram Botda Tasdiqlash</span>
                      </a>
                    )}
                    <p className="text-[11px] text-[#8A6D5B]">
                      Telegram botda tasdiqlashingiz bilan ushbu sahifa avtomatik ochiladi...
                    </p>
                    <button
                      type="button"
                      onClick={() => setTgLoginSession(null)}
                      className="text-[11px] font-semibold text-[#5D473A] hover:underline cursor-pointer"
                    >
                      Bekor qilish
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {typeof window !== "undefined" && Boolean((window as any).Telegram?.WebApp?.initData) && (
                      <button
                        type="button"
                        disabled={isWebAppLoggingIn}
                        onClick={startPartnerWebAppLogin}
                        className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <Smartphone className="w-4 h-4" />
                        <span>
                          {isWebAppLoggingIn
                            ? "WebApp tekshirilmoqda..."
                            : "Telegram WebApp orqali 1 bosishda kirish"}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={isCreatingTgLogin}
                      onClick={startPartnerTelegramLogin}
                      className="w-full py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {isCreatingTgLogin ? "Kod yaratilmoqda..." : "Telegram Bot orqali kirish"}
                      </span>
                    </button>

                    <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] text-[11px] text-[#5D473A] space-y-1.5">
                      <div className="font-bold text-[#23140B]">
                        Botdan Chrome yoki WebApp orqali parolsiz kirish:
                      </div>
                      <p>
                        Telegram botga <code className="font-mono font-bold">/partner</code> buyrug&apos;ini
                        yuboring — bot sizga login/parolsiz <b>WebApp</b> hamda <b>Chrome (Auth Key Hash)</b>{" "}
                        tugmasini chiqaradi.
                      </p>
                      {publicInfo?.telegramBotUsername && (
                        <a
                          href={`https://t.me/${publicInfo.telegramBotUsername}?start=partner`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                        >
                          <span>@{publicInfo.telegramBotUsername} botini ochish</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                  </div>
                )}

                {loginError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                    {loginError}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="space-y-1">
                  <h2 className="text-sm font-bold text-[#23140B]">
                    Login va Parolni Qayta Tiklash
                  </h2>
                  <p className="text-[#6E5647]">
                    Unutilgan loginni ko&apos;rish va yangi parol o&apos;rnatish uchun ulangan Telegram
                    hisobingiz yoki Google Authenticator (2FA) orqali tasdiqlang.
                  </p>
                </div>

                {!publicInfo?.hasTelegramLinked && !publicInfo?.hasTotpConfigured ? (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900">
                    Ushbu restoranga Telegram yoki 2FA Authenticator bog&apos;lanmagan. Administrator
                    bilan bog&apos;lanib Telegram ID biriktiring.
                  </div>
                ) : recoveryVerified ? (
                  <form onSubmit={handleCompleteRecoveryReset} className="space-y-3">
                    <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                      <div className="font-bold">Tasdiqlash muvaffaqiyatli!</div>
                      {recoveryVerified.revealedUsername && (
                        <div>
                          Sizning amaldagi loginingiz:{" "}
                          <span className="font-mono font-bold">
                            {recoveryVerified.revealedUsername}
                          </span>
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Hamkor Login (o&apos;zgartirish ixtiyoriy)
                      </label>
                      <input
                        required
                        value={recoveryNewUsername}
                        onChange={(e) =>
                          setRecoveryNewUsername(
                            e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, "")
                          )
                        }
                        placeholder="yangi_login"
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Yangi parol (kamida 8 belgi, harf + raqam)
                      </label>
                      <input
                        required
                        type="password"
                        minLength={8}
                        value={recoveryNewPassword}
                        onChange={(e) => setRecoveryNewPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>
                    {loginError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                        {loginError}
                      </div>
                    )}
                    <button
                      type="submit"
                      disabled={isRecovering}
                      className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      {isRecovering ? "Saqlanmoqda..." : "Saqlash va Kabinetga Kirish"}
                    </button>
                  </form>
                ) : recoveryCodeSent ? (
                  <form onSubmit={handleConfirmRecoveryCode} className="space-y-3">
                    <div className="p-3 rounded-lg bg-sky-50 border border-sky-200 text-sky-900">
                      {recoveryMode === "totp"
                        ? "Google Authenticator / Authy ilovangizdagi joriy 6 xonali 2FA kodini kiriting!"
                        : "Loginingiz va 6 xonali tiklash kodi ulangan Telegram hisobingizga yuborildi!"}
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        {recoveryMode === "totp"
                          ? "Authenticator 6 xonali kodi"
                          : "Telegramdan kelgan 6 xonali kod"}
                      </label>
                      <input
                        required
                        maxLength={6}
                        inputMode="numeric"
                        value={recoveryCodeInput}
                        onChange={(e) =>
                          setRecoveryCodeInput(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="000000"
                        className="w-full px-4 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono text-center text-base tracking-[0.3em] font-bold"
                      />
                    </div>
                    {loginError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                        {loginError}
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryCodeSent(false);
                          setLoginError(null);
                        }}
                        className="px-3 py-2 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] font-semibold cursor-pointer"
                      >
                        Orqaga
                      </button>
                      <button
                        type="submit"
                        disabled={isRecovering || recoveryCodeInput.length < 6}
                        className="flex-1 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        Kodni Tasdiqlash
                      </button>
                    </div>
                  </form>
                ) : recoveryTgSession ? (
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] space-y-3 text-center">
                    <div className="font-mono text-2xl font-bold tracking-[0.25em] text-[#4B2510]">
                      {recoveryTgSession.code}
                    </div>
                    {recoveryTgSession.deepLink && (
                      <a
                        href={recoveryTgSession.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Botda Tiklashni Tasdiqlash</span>
                      </a>
                    )}
                    <button
                      type="button"
                      onClick={() => setRecoveryTgSession(null)}
                      className="text-[11px] font-semibold text-[#5D473A] hover:underline cursor-pointer"
                    >
                      Bekor qilish
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {publicInfo?.hasTelegramLinked && (
                      <>
                        <button
                          type="button"
                          disabled={isRecovering}
                          onClick={() => handleStartRecovery("telegram_code")}
                          className="w-full py-2.5 px-4 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Telegramga Tiklash OTP Kodini Yuborish</span>
                        </button>
                        <button
                          type="button"
                          disabled={isRecovering}
                          onClick={() => handleStartRecovery("telegram_auth")}
                          className="w-full py-2.5 px-4 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] text-[#3B1B0B] font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                        >
                          <Shield className="w-3.5 h-3.5" />
                          <span>Telegram Bot Havola bilan Tasdiqlash</span>
                        </button>
                      </>
                    )}
                    {publicInfo?.hasTotpConfigured && (
                      <button
                        type="button"
                        disabled={isRecovering}
                        onClick={() => handleStartRecovery("totp")}
                        className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                      >
                        <KeyRound className="w-3.5 h-3.5" />
                        <span>Google Authenticator (TOTP) kodi bilan tiklash</span>
                      </button>
                    )}
                    {loginError && (
                      <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                        {loginError}
                      </div>
                    )}
                  </div>
                )}

                {loginError && (
                  <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-medium">
                    {loginError}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-screen w-full overflow-hidden bg-[#FAF8F5] text-[#23140B] flex">
      {toast && (
        <div className="fixed top-5 right-5 z-50 bg-[#23140B] text-white px-4 py-2.5 rounded-lg shadow-lg text-xs font-medium flex items-center gap-2 border border-[#4B2510]">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={logoFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadImage(f, "logo");
            if (url) setBrandForm((p) => ({ ...p, logoUrl: url }));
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
            const url = await uploadImage(f, "banner");
            if (url) setBrandForm((p) => ({ ...p, bannerImageUrl: url }));
          }
          e.target.value = "";
        }}
      />
      <input
        ref={productFileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadImage(f, "product");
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
            const url = await uploadImage(f, "product");
            if (url) {
              setProdForm((p) => {
                if (p.galleryImages.includes(url) || p.galleryImages.length >= 8) return p;
                return { ...p, galleryImages: [...p.galleryImages, url] };
              });
            }
          }
          e.target.value = "";
        }}
      />

      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-[#23140B]/40 z-30 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar (260px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-40 w-[260px] shrink-0 bg-white border-r border-[#E6DFD6] flex flex-col justify-between transition-transform duration-200 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div>
          <div className="h-16 px-4 border-b border-[#E6DFD6] flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              {restaurant.logoUrl ? (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  referrerPolicy="no-referrer"
                  className="w-9 h-9 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                />
              ) : (
                <div className="w-9 h-9 rounded-lg bg-[#4B2510] text-white flex items-center justify-center font-bold text-xs shrink-0">
                  {String(restaurant.name || "R").slice(0, 2).toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-bold text-sm text-[#23140B] truncate">
                    {restaurant.name}
                  </span>
                  {restaurant.isVerified && (
                    <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  )}
                </div>
                <div className="text-[11px] font-mono text-[#8A6D5B] truncate">/{restaurant.slug}</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden p-1.5 text-[#6E5647]"
              aria-label="Yopish"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 space-y-1">
            {[
              { id: "overview", label: "Brend & Statistika", icon: LayoutDashboard, badge: 0 },
              {
                id: "orders",
                label: "Zakazlar",
                icon: ShoppingBag,
                badge: Number(stats.activeOrders || 0),
              },
              {
                id: "quotes",
                label: "AI Tort Arizalari",
                icon: Sparkles,
                badge: Number(stats.pendingQuotes || 0),
              },
              {
                id: "readyRequests",
                label: "Tayyor Tort Tahriri",
                icon: Wand2,
                badge: Number(stats.pendingReadyCakeRequests || 0),
              },
              { id: "products", label: "Mahsulotlar", icon: Package, badge: products.length },
              { id: "finance", label: "Moliya & To'lovlar", icon: Wallet, badge: 0 },
              {
                id: "reviews",
                label: "Mijozlar Sharhlari",
                icon: MessageSquare,
                badge: partnerReviews.length,
              },
              { id: "systems", label: "Tizimlar & Xarita", icon: Settings, badge: 0 },
              { id: "profile", label: "Profil & Xavfsizlik", icon: ShieldCheck, badge: 0 },
            ].map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSection(item.id as PartnerSection);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 rounded-lg text-[13px] font-medium flex items-center justify-between gap-2 transition cursor-pointer whitespace-nowrap ${
                    active
                      ? "bg-[#4B2510] text-white"
                      : "text-[#5D473A] hover:bg-[#FAF6F0] hover:text-[#23140B]"
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums shrink-0 ${
                        active ? "bg-amber-300 text-[#3B1B0B]" : "bg-[#F4ECE2] text-[#4B2510]"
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

        <div className="p-4 border-t border-[#E6DFD6] space-y-2">
          <div className="px-3 py-2 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] text-[11px] flex items-center justify-between">
            <span className="font-semibold text-[#5D473A] truncate">
              {restaurant.isVerified ? "Tasdiqlangan ✓" : "Do'kon Kabineti"}
            </span>
            <button
              type="button"
              onClick={toggleQuickAcceptingOrders}
              className={`font-bold cursor-pointer ${
                restaurant.isAcceptingOrders ? "text-emerald-700" : "text-amber-700"
              }`}
            >
              {restaurant.isAcceptingOrders ? "Ochiq" : "Yopiq"}
            </button>
          </div>
          {myDomainMode && (
            <button
              type="button"
              onClick={openDirectorySelector}
              className="w-full px-3 py-2 rounded-lg border border-[#E6DFD6] bg-white hover:bg-[#FAF6F0] text-[#5B2E10] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
            >
              <Store className="w-3.5 h-3.5" />
              <span>Barcha Kabinetlar</span>
            </button>
          )}
          <button
            type="button"
            onClick={onExitPortal}
            className="w-full px-3 py-2 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] hover:bg-[#F4ECE2] text-[#3B1B0B] text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>SweetMarket Do&apos;koniga O&apos;tish</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full px-3 py-2 rounded-lg text-rose-700 hover:bg-rose-50 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Chiqish</span>
          </button>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <header className="h-14 sm:h-16 shrink-0 bg-white border-b border-[#E6DFD6] px-3 sm:px-8 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Menyu"
              className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#E6DFD6] text-[#5D473A] cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-[#8A6D5B] font-medium hidden sm:inline">
                {restaurant.name}
              </span>
              <span className="text-[#D8C9B8] hidden sm:inline">/</span>
              <h1 className="font-bold text-[#23140B] truncate">{SECTION_TITLES[section]}</h1>
              {restaurant.isVerified && (
                <BadgeCheck className="w-4 h-4 text-sky-600 hidden md:inline shrink-0" />
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setAutoRefreshEnabled((v) => !v)}
              title="Har 12 soniyada avtomatik yangilash"
              className={`hidden md:inline-flex px-2.5 py-2 text-[11px] font-semibold rounded-lg border items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                autoRefreshEnabled
                  ? "bg-[#FAF8F5] text-[#4B2510] border-[#E6DFD6]"
                  : "bg-white text-[#8A6D5B] border-[#E6DFD6]"
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              <span>{autoRefreshEnabled ? "Avto: 12s" : "Avto: O'chiq"}</span>
            </button>
            <button
              type="button"
              onClick={toggleQuickAcceptingOrders}
              className={`hidden sm:inline-flex px-3 py-2 text-xs font-semibold rounded-lg border items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                restaurant.isAcceptingOrders
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                  : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
              }`}
            >
              <Store className="w-3.5 h-3.5" />
              <span>{restaurant.isAcceptingOrders ? "Zakazlar: Ochiq" : "Zakazlar: Yopiq"}</span>
            </button>
            <button
              type="button"
              onClick={() => refreshWorkspace(false)}
              className="min-h-[40px] px-2.5 sm:px-3 py-2 text-xs font-semibold text-[#3B1B0B] bg-white border border-[#E6DFD6] hover:bg-[#FAF6F0] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Yangilash</span>
            </button>
            <button
              type="button"
              onClick={() => setSection("profile")}
              className={`hidden md:inline-flex px-3 py-2 text-xs font-semibold rounded-lg border items-center gap-1.5 cursor-pointer whitespace-nowrap transition ${
                section === "profile"
                  ? "bg-[#4B2510] text-white border-[#4B2510]"
                  : "bg-[#FAF8F5] text-[#3B1B0B] border-[#E6DFD6] hover:bg-[#F4ECE2]"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{restaurant.ownerName || restaurant.loginUsername || "Profil"}</span>
              {restaurant.partnerOtpEnabled && (
                <span className="w-2 h-2 rounded-full bg-emerald-500" title="2FA OTP faol" />
              )}
            </button>
            <button
              type="button"
              onClick={openNewProductForm}
              className="min-h-[40px] px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-[#4B2510] hover:bg-[#3B1B0B] rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Mahsulot Qo&apos;shish</span>
              <span className="sm:hidden">Mahsulot</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto p-3.5 sm:p-8 pb-24 lg:pb-8 space-y-6">
          {/* Persistent OTP Connection Reminder Banner */}
          {!restaurant.partnerOtpEnabled && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <KeyRound className="w-4 h-4" />
                </div>
                <div className="space-y-0.5">
                  <div className="font-bold text-indigo-950">
                    Kabinetda 2FA OTP Himoyasi Ulanmagan!
                  </div>
                  <p className="text-indigo-800">
                    Har safar kirishda Telegram Bot OTP yoki Google Authenticator kodini so&apos;rash
                    uchun 2FA ni faollashtiring.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {restaurant.hasTelegramLinked && (
                  <button
                    type="button"
                    disabled={isUpdatingOtpConfig}
                    onClick={async () => {
                      setIsUpdatingOtpConfig(true);
                      try {
                        const res = await partnerFetch("/api/partner/portal/security/otp/config", {
                          method: "POST",
                          body: JSON.stringify({ enabled: true, method: "telegram" }),
                        });
                        if (res.restaurant) setRestaurant(res.restaurant);
                        setOtpConnectPromptDismissed(true);
                        showToast("Telegram Bot OTP himoyasi yoqildi!");
                      } catch (err: any) {
                        showToast(err.message);
                      } finally {
                        setIsUpdatingOtpConfig(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Telegram OTP Yoqish</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSection("profile")}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>2FA Ulash</span>
                </button>
              </div>
            </div>
          )}

          {/* 1. OVERVIEW, STOREFRONT PREVIEW & BRAND/LOGO/BANNER APPLICATION */}
          {section === "overview" && (
            <div className="space-y-6">
              {/* Storefront Cover Banner & Brand Identity Preview Card */}
              <div className="bg-white border border-[#E6DFD6] rounded-2xl overflow-hidden">
                <div className="h-32 sm:h-40 w-full bg-[#3D1C07] relative overflow-hidden">
                  {restaurant.bannerImageUrl || brandForm.bannerImageUrl ? (
                    <img
                      src={brandForm.bannerImageUrl || restaurant.bannerImageUrl}
                      alt={restaurant.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-85"
                    />
                  ) : (
                    <img
                      src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
                      alt={restaurant.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover opacity-55"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-[#23140B]/75 via-[#23140B]/20 to-transparent pointer-events-none" />
                  <div className="absolute bottom-3 right-4 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(portalUrl);
                        showToast("Do'kon kabinet havolasi nusxalandi!");
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white/95 hover:bg-white text-[#23140B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Havolani nusxalash</span>
                    </button>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 flex flex-wrap items-end justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <div className="-mt-12 relative z-10 w-20 h-20 rounded-2xl border-4 border-white bg-[#FAF8F5] overflow-hidden shadow-sm shrink-0">
                      {restaurant.logoUrl ? (
                        <img
                          src={restaurant.logoUrl}
                          alt={restaurant.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full bg-[#4B2510] text-white flex items-center justify-center font-bold text-lg">
                          {String(restaurant.name || "R").slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h2 className="text-lg font-bold text-[#23140B] truncate">
                          {restaurant.name}
                        </h2>
                        {restaurant.isVerified && (
                          <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[#6E5647] truncate">
                        {restaurant.address || "Manzil kiritilmagan"} · {restaurant.workingHours || "09:00 – 22:00"}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5 text-xs">
                    <button
                      type="button"
                      onClick={toggleQuickCustomAiCakes}
                      className={`px-3 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                        restaurant.acceptsCustomAiCakes !== false
                          ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                          : "bg-stone-100 border-stone-200 text-stone-700 hover:bg-stone-200"
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>
                        AI Maxsus Tort:{" "}
                        {restaurant.acceptsCustomAiCakes !== false ? "YONIQ" : "O'CHIQ"}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSection("systems")}
                      className={`px-3 py-1.5 rounded-lg border font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                        restaurant.latitude != null && restaurant.longitude != null
                          ? "bg-sky-50 border-sky-200 text-sky-800 hover:bg-sky-100"
                          : "bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100"
                      }`}
                    >
                      <MapPin className="w-3.5 h-3.5" />
                      <span>
                        {restaurant.latitude != null && restaurant.longitude != null
                          ? "Xarita ulangan ✓"
                          : "Xarita belgilash"}
                      </span>
                    </button>

                    {adminStandard.pickupBonusAmount > 0 && (
                      <div className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold tabular-nums">
                        Olib ketish bonusi: +{adminStandard.pickupBonusAmount.toLocaleString()} so&apos;m
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Completeness & Security Readiness Callout */}
              {(!restaurant.stirInn || !restaurant.hasTelegramLinked || !restaurant.partnerOtpEnabled) && (
                <div className="bg-amber-50/90 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-3 min-w-0">
                    <Shield className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#23140B]">
                        Rasmiy cheklar va xavfsizlikni to&apos;liq yoqing
                      </div>
                      <p className="text-[#5D473A]">
                        {!restaurant.stirInn
                          ? "PDF cheklarda yuridik nom va STIR chiqishi uchun rekvizitlarni to'ldiring. "
                          : ""}
                        {!restaurant.hasTelegramLinked
                          ? "Login/parolni tiklash va tezkor kirish uchun Telegram hisobingizni ulang. "
                          : ""}
                        {!restaurant.partnerOtpEnabled
                          ? "Kabinetni 2FA OTP bilan himoyalang."
                          : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection("profile")}
                    className="px-3.5 py-2 rounded-lg bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Profil &amp; Xavfsizlikka o&apos;tish
                  </button>
                </div>
              )}

              {/* 4 KPI Cards (Strictly Real Data) */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {[
                  {
                    label: "Jami Savdo",
                    val: `${Number(stats.totalRevenue || 0).toLocaleString()} so'm`,
                    sub:
                      Number(stats.pendingPayoutBalance || 0) > 0
                        ? `Balansda: ${Number(stats.pendingPayoutBalance || 0).toLocaleString()} so'm`
                        : avgOrderAmount > 0
                        ? `O'rtacha chek: ${avgOrderAmount.toLocaleString()} so'm`
                        : `${stats.totalOrders || 0} ta buyurtma`,
                    target: "finance" as PartnerSection,
                  },
                  {
                    label: "Faol Zakazlar",
                    val: String(stats.activeOrders || 0),
                    sub: `${orders.filter((o) => o.deliverySpeed === "pickup").length} ta olib ketish · ${orders.filter((o) => o.deliverySpeed === "scheduled").length} ta vaqtli`,
                    target: "orders" as PartnerSection,
                  },
                  {
                    label: "AI Tort Arizalari",
                    val: String(stats.pendingQuotes || 0),
                    sub: `Jami ${quotes.length} ta ariza`,
                    target: "quotes" as PartnerSection,
                  },
                  {
                    label: "Baho va Sharhlar",
                    val: `${Number(stats.avgRating || restaurant.rating || 4.9).toFixed(1)} ★`,
                    sub: `${Number(stats.reviewsCount || partnerReviews.length)} ta sharh · ${lowStockCount} kam qoldi`,
                    target: "reviews" as PartnerSection,
                  },
                ].map((k) => (
                  <button
                    key={k.label}
                    type="button"
                    onClick={() => setSection(k.target)}
                    className="bg-white border border-[#E6DFD6] hover:border-[#C59D62] rounded-xl p-3.5 sm:p-4 text-left transition cursor-pointer"
                  >
                    <p className="text-[11px] sm:text-xs font-medium text-[#6E5647]">{k.label}</p>
                    <p className="text-base sm:text-lg font-bold text-[#23140B] mt-1 sm:mt-1.5 tabular-nums truncate">
                      {k.val}
                    </p>
                    <p className="text-[10.5px] sm:text-[11px] text-[#8A6D5B] mt-1 tabular-nums truncate">{k.sub}</p>
                  </button>
                ))}
              </div>

              {/* Recent Orders & Top Catalog Split */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#23140B]">So&apos;nggi Zakazlar</h3>
                    <button
                      type="button"
                      onClick={() => setSection("orders")}
                      className="text-xs font-semibold text-[#4B2510] hover:underline cursor-pointer"
                    >
                      Barchasi ({orders.length})
                    </button>
                  </div>
                  {orders.length === 0 ? (
                    <p className="text-xs text-[#8A6D5B] py-6 text-center">Hozircha buyurtmalar yo&apos;q.</p>
                  ) : (
                    <div className="divide-y divide-[#F0EAE2] text-xs">
                      {orders.slice(0, 5).map((ord) => {
                        const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                        return (
                          <button
                            key={ord.id}
                            type="button"
                            onClick={() => {
                              setSelectedOrder(ord);
                              setOrderCourierInput(ord.courierName || "");
                              setOrderStatusInput(ord.status || "pending");
                            }}
                            className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#FAF8F5] px-2 -mx-2 rounded-lg transition cursor-pointer"
                          >
                            <div className="min-w-0">
                              <div className="font-mono font-bold text-[#23140B]">
                                {ord.orderNumber} · <span className="font-sans font-semibold">{ord.customerName}</span>
                              </div>
                              <div className="text-[11px] text-[#6E5647] truncate">
                                {ord.scheduledDeliveryAt
                                  ? `Vaqt: ${ord.scheduledDeliveryAt}`
                                  : DELIVERY_SPEED_LABELS[ord.deliverySpeed] || "Standart"}
                              </div>
                            </div>
                            <div className="text-right shrink-0 space-y-0.5">
                              <div className="font-mono font-bold text-[#23140B] tabular-nums">
                                {Number(ord.totalAmount).toLocaleString()} so&apos;m
                              </div>
                              <span className={`inline-block px-2 py-0.5 rounded border text-[10px] font-semibold ${st.colorClass}`}>
                                {st.label}
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#23140B]">Katalog va Ombor Holati</h3>
                    <button
                      type="button"
                      onClick={() => setSection("products")}
                      className="text-xs font-semibold text-[#4B2510] hover:underline cursor-pointer"
                    >
                      Boshqarish ({products.length})
                    </button>
                  </div>
                  {products.length === 0 ? (
                    <p className="text-xs text-[#8A6D5B] py-6 text-center">Mahsulot qo&apos;shing.</p>
                  ) : (
                    <div className="divide-y divide-[#F0EAE2] text-xs">
                      {products.slice(0, 5).map((p) => (
                        <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <img
                              src={p.imageUrl}
                              alt={p.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-semibold text-[#23140B] truncate">{p.name}</div>
                              <div className="text-[11px] text-[#8A6D5B]">{p.category} · {p.weight}</div>
                            </div>
                          </div>
                          <div className="text-right shrink-0 tabular-nums">
                            <div className="font-mono font-bold text-[#23140B]">
                              {Number(p.price).toLocaleString()} so&apos;m
                            </div>
                            <div className={`text-[11px] font-semibold ${Number(p.stock) <= 3 ? "text-rose-600" : "text-emerald-700"}`}>
                              Ombor: {p.stock} ta
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Brand, Logo & Banner Verification Application */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#F0EAE2] pb-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-bold text-[#23140B]">
                        Restoran Brendi, Logotipi va Muqova Banneri
                      </h2>
                      {restaurant.isVerified && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700">
                          <BadgeCheck className="w-4 h-4" />
                          <span>Tasdiqlangan ✓</span>
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-[#6E5647]">
                      Brend nomi, logotip va do&apos;kon bannerini yuboring — administrator tasdiqlashi bilan
                      do&apos;konda rasmiy galochka (✓) belgisi chiqadi.
                    </p>
                  </div>

                  <div className="text-xs text-right space-y-1 tabular-nums">
                    <div
                      className={`inline-block px-2.5 py-1 rounded-md border font-semibold ${
                        restaurant.brandStatus === "approved"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : restaurant.brandStatus === "pending"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : restaurant.brandStatus === "rejected"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-[#FAF8F5] text-[#6E5647] border-[#E6DFD6]"
                      }`}
                    >
                      {restaurant.brandStatus === "approved"
                        ? "Tasdiqlangan ✓"
                        : restaurant.brandStatus === "pending"
                        ? "Tasdiq Kutilmoqda"
                        : restaurant.brandStatus === "rejected"
                        ? "Qayta yuborish kerak"
                        : "Ariza yuborilmagan"}
                    </div>
                    {restaurant.brandSubmittedAt && (
                      <div className="text-[11px] text-[#6E5647]">
                        Yuborilgan: {new Date(restaurant.brandSubmittedAt).toLocaleString("uz-UZ")}
                      </div>
                    )}
                    {restaurant.brandReviewedAt && (
                      <div className="text-[11px] text-emerald-700">
                        Tasdiqlangan: {new Date(restaurant.brandReviewedAt).toLocaleString("uz-UZ")}
                      </div>
                    )}
                  </div>
                </div>

                {restaurant.brandReviewNote && (
                  <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] text-xs text-[#3B1B0B]">
                    <span className="font-semibold">Admin izohi:</span> {restaurant.brandReviewNote}
                  </div>
                )}

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setIsSubmittingBrand(true);
                    try {
                      await partnerFetch("/api/partner/portal/brand", {
                        method: "POST",
                        body: JSON.stringify(brandForm),
                      });
                      showToast("Brend, logotip va banner arizasi Admin panelga yuborildi!");
                      await refreshWorkspace(true);
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setIsSubmittingBrand(false);
                    }
                  }}
                  className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs"
                >
                  <div className="lg:col-span-4 space-y-4">
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1.5">Restoran Logotipi</label>
                      <div className="border border-[#E6DFD6] rounded-xl p-4 bg-[#FAF8F5] flex flex-col items-center justify-center gap-3 text-center">
                        {brandForm.logoUrl ? (
                          <img
                            src={brandForm.logoUrl}
                            alt={brandForm.brandName || restaurant.name}
                            referrerPolicy="no-referrer"
                            className="w-24 h-24 rounded-2xl object-cover border border-[#E6DFD6]"
                          />
                        ) : (
                          <div className="w-24 h-24 rounded-2xl bg-white border border-dashed border-[#D8C9B8] flex items-center justify-center text-[#8A6D5B]">
                            <Store className="w-7 h-7" />
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => logoFileRef.current?.click()}
                          className="w-full py-2 px-3 bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] rounded-lg font-semibold text-[#23140B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{isUploadingImage ? "Yuklanmoqda..." : "Logotip Yuklash"}</span>
                        </button>
                        <input
                          type="text"
                          value={brandForm.logoUrl}
                          onChange={(e) => setBrandForm((p) => ({ ...p, logoUrl: e.target.value }))}
                          placeholder="Yoki rasm havolasi (https://...)"
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E6DFD6] rounded-md text-[11px]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1.5">Muqova Banneri (Cover)</label>
                      <div className="border border-[#E6DFD6] rounded-xl p-3 bg-[#FAF8F5] space-y-2">
                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => bannerFileRef.current?.click()}
                          className="w-full py-2 px-3 bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] rounded-lg font-semibold text-[#23140B] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{isUploadingImage ? "Yuklanmoqda..." : "Banner Rasmi Yuklash"}</span>
                        </button>
                        <input
                          type="text"
                          value={brandForm.bannerImageUrl}
                          onChange={(e) => setBrandForm((p) => ({ ...p, bannerImageUrl: e.target.value }))}
                          placeholder="Yoki banner havolasi (https://...)"
                          className="w-full px-2.5 py-1.5 bg-white border border-[#E6DFD6] rounded-md text-[11px]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-8 space-y-3.5">
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Rasmiy Brend Nomi
                      </label>
                      <input
                        required
                        value={brandForm.brandName}
                        onChange={(e) => setBrandForm((p) => ({ ...p, brandName: e.target.value }))}
                        placeholder="Masalan: Asalli Tortlar Studio"
                        className="w-full px-3.5 py-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Brend Tavsifi
                      </label>
                      <textarea
                        rows={3}
                        value={brandForm.description}
                        onChange={(e) =>
                          setBrandForm((p) => ({ ...p, description: e.target.value }))
                        }
                        placeholder="Qandolatxonangiz tarixi, tabiiy mahsulotlar va ustunliklar..."
                        className="w-full px-3.5 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-[#3B1B0B] mb-1">Telefon</label>
                        <input
                          value={brandForm.phone}
                          onChange={(e) => setBrandForm((p) => ({ ...p, phone: e.target.value }))}
                          placeholder="+998 90 123 45 67"
                          className="w-full px-3.5 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold text-[#3B1B0B] mb-1">Manzil</label>
                        <input
                          value={brandForm.address}
                          onChange={(e) => setBrandForm((p) => ({ ...p, address: e.target.value }))}
                          placeholder="Toshkent sh., ..."
                          className="w-full px-3.5 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                        />
                      </div>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={isSubmittingBrand || isUploadingImage}
                        className="px-5 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                      >
                        {isSubmittingBrand
                          ? "Yuborilmoqda..."
                          : "Brend va Logotipni Tasdiqlashga Yuborish"}
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          )}

          {/* 2. PRODUCTS & CATEGORIES MANAGEMENT */}
          {section === "products" && (
            <div className="space-y-5">
              {/* Inline Category Addition */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#3B1B0B]">Kategoriyalar:</span>
                  <button
                    type="button"
                    onClick={() => setProductCatFilter("Barchasi")}
                    className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                      productCatFilter === "Barchasi"
                        ? "bg-[#23140B] text-white border-[#23140B]"
                        : "bg-[#FAF8F5] text-[#5D473A] border-[#E6DFD6]"
                    }`}
                  >
                    Barchasi
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setProductCatFilter(cat.name)}
                      className={`px-2.5 py-1 rounded-md border text-xs font-medium cursor-pointer ${
                        productCatFilter === cat.name
                          ? "bg-[#4B2510] text-white border-[#4B2510]"
                          : "bg-[#FAF8F5] text-[#5D473A] border-[#E6DFD6]"
                      }`}
                    >
                      {cat.name}
                    </button>
                  ))}
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!newCategoryName.trim()) return;
                    try {
                      await partnerFetch("/api/partner/portal/categories", {
                        method: "POST",
                        body: JSON.stringify({ name: newCategoryName.trim() }),
                      });
                      setNewCategoryName("");
                      showToast("Kategoriya qo'shildi!");
                      await refreshWorkspace(true);
                    } catch (err: any) {
                      showToast(err.message);
                    }
                  }}
                  className="flex items-center gap-2 text-xs"
                >
                  <input
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                    placeholder="Yangi kategoriya..."
                    className="px-3 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                  <button
                    type="submit"
                    className="px-3 py-1.5 bg-[#23140B] text-white font-semibold rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    + Kategoriya
                  </button>
                </form>
              </div>

              {/* Search, Status Filters, View Switcher & Add Button */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Search className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      placeholder="Mahsulot qidirish..."
                      className="w-full pl-9 pr-3 py-2 text-xs bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex items-center p-1 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <button
                        type="button"
                        onClick={() => setProductViewMode("table")}
                        className={`p-1.5 rounded-md cursor-pointer ${
                          productViewMode === "table" ? "bg-white text-[#4B2510] shadow-xs" : "text-[#8A6D5B]"
                        }`}
                        aria-label="Jadval ko'rinishi"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setProductViewMode("grid")}
                        className={`p-1.5 rounded-md cursor-pointer ${
                          productViewMode === "grid" ? "bg-white text-[#4B2510] shadow-xs" : "text-[#8A6D5B]"
                        }`}
                        aria-label="Kartochka ko'rinishi"
                      >
                        <LayoutGrid className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        downloadProfessionalCsv({
                          filename: `${restaurant?.slug || "hamkor"}-mahsulotlar-${new Date().toISOString().slice(0, 10)}.csv`,
                          title: `${String(restaurant?.name || "HAMKOR").toUpperCase()} — MAHSULOTLAR KATALOGI`,
                          organization: restaurant?.name || "SweetMarket Hamkori",
                          filterSummary: `Kategoriya: ${productCatFilter}${
                            productSearch.trim() ? ` | Qidiruv: "${productSearch.trim()}"` : ""
                          }`,
                          columns: [
                            { header: "ID", type: "integer", value: (p) => p.id },
                            { header: "Mahsulot nomi", type: "text", value: (p) => p.name },
                            { header: "Kategoriya", type: "text", value: (p) => p.category },
                            { header: "Tannarx (so'm)", type: "currency", value: (p) => Number(p.partnerPrice ?? p.price ?? 0) },
                            { header: "Sotuv narxi (so'm)", type: "currency", value: (p) => Number(p.price || 0) },
                            { header: "Vazni", type: "text", value: (p) => p.weight || "-" },
                            { header: "Tayyorlash vaqti", type: "text", value: (p) => p.prepTime || "-" },
                            { header: "Ombor (ta)", type: "integer", sum: true, value: (p) => Number(p.stock || 0) },
                            {
                              header: "Sotilgan (ta)",
                              type: "integer",
                              sum: true,
                              value: (p) => Number(p.salesCount || 0),
                            },
                            { header: "Holat", type: "text", value: (p) => (p.isDraft ? "Qoralama" : p.isActive ? "Faol" : "Yashirin") },
                          ],
                          rows: filteredProducts,
                        });
                        showToast("Mahsulotlar katalogi CSV fayliga eksport qilindi!");
                      }}
                      className="px-3 py-2 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] text-[#4B2510] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>CSV</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        showInlineProductEditor ? setShowInlineProductEditor(false) : openNewProductForm()
                      }
                      className="px-4 py-2 bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                    >
                      {showInlineProductEditor ? <X className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                      <span>{showInlineProductEditor ? "Tahrirlagichni Yopish" : "Yangi Mahsulot Joylash"}</span>
                    </button>
                  </div>
                </div>

                {/* Status Filter Pills */}
                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                  {[
                    { id: "all", label: `Barchasi (${products.length})` },
                    {
                      id: "active",
                      label: `Faol (${products.filter((p) => !p.isDraft && p.isActive).length})`,
                    },
                    {
                      id: "draft",
                      label: `Qoralama (${products.filter((p) => p.isDraft).length})`,
                    },
                    {
                      id: "pending_review",
                      label: `Narx kutilmoqda (${products.filter((p) => p.pricingStatus === "pending_review").length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setProductStatusFilter(tab.id as any)}
                      className={`px-3 py-1 rounded-md border font-semibold cursor-pointer ${
                        productStatusFilter === tab.id
                          ? "bg-[#4B2510] text-white border-[#4B2510]"
                          : "bg-[#FAF8F5] text-[#5D473A] border-[#E6DFD6]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* INLINE PRODUCT EDITOR (NO POPUP) */}
              {showInlineProductEditor && (
                <form
                  ref={productEditorRef}
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setSavingProduct(true);
                    try {
                      const payload = {
                        name: prodForm.name,
                        category: prodForm.category,
                        partnerPrice: Number(prodForm.partnerPrice),
                        weight: prodForm.weight,
                        prepTime: prodForm.prepTime,
                        stock: Number(prodForm.stock),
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
                        await partnerFetch(`/api/partner/portal/products/${editingProduct.id}`, {
                          method: "PATCH",
                          body: JSON.stringify(payload),
                        });
                        showToast(
                          prodForm.isDraft
                            ? "Mahsulot qoralama sifatida saqlandi!"
                            : "Mahsulot yangilandi!"
                        );
                      } else {
                        await partnerFetch("/api/partner/portal/products", {
                          method: "POST",
                          body: JSON.stringify(payload),
                        });
                        showToast(
                          prodForm.isDraft
                            ? "Qoralama saqlandi! Tayyor bo'lganda chop etishingiz mumkin."
                            : "Yangi mahsulot yuborildi (Admin ustama tekshiruvidan so'ng narx yakunlanadi)!"
                        );
                      }
                      setShowInlineProductEditor(false);
                      setEditingProduct(null);
                      await refreshWorkspace(true);
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setSavingProduct(false);
                    }
                  }}
                  className="bg-white border-2 border-[#C59D62] rounded-2xl p-5 sm:p-6 space-y-4 text-xs shadow-sm"
                >
                  <div className="flex items-center justify-between border-b border-[#F0EAE2] pb-3 gap-3">
                    <div>
                      <h3 className="text-base font-bold text-[#23140B]">
                        {editingProduct
                          ? `Mahsulotni Tahrirlash: ${editingProduct.name}`
                          : "Yangi Mahsulot Joylash (Qoralama yoki Sotuv)"}
                      </h3>
                      <p className="text-[11px] text-[#6E5647]">
                        O&apos;z tannarxingizni (foydangiz bilan) kiriting — SweetMarket admini ustama yoki tannarxda sotish rejimini belgilaydi.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setShowInlineProductEditor(false);
                        setEditingProduct(null);
                      }}
                      className="p-2 rounded-lg bg-[#FAF8F5] text-[#6E5647] hover:bg-[#F4ECE2] cursor-pointer"
                      aria-label="Yopish"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#3B1B0B] mb-1">Nomi</label>
                      <input
                        required
                        value={prodForm.name}
                        onChange={(e) => setProdForm((p) => ({ ...p, name: e.target.value }))}
                        placeholder="Masalan: Pistali Medovik"
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">Kategoriya</label>
                      <select
                        value={prodForm.category}
                        onChange={(e) => setProdForm((p) => ({ ...p, category: e.target.value }))}
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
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
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        O&apos;z Tannarxingiz (so&apos;m)
                      </label>
                      <input
                        required
                        type="number"
                        min={1000}
                        value={prodForm.partnerPrice}
                        onChange={(e) => setProdForm((p) => ({ ...p, partnerPrice: e.target.value }))}
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#C59D62] rounded-lg font-mono font-bold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Read-only SweetMarket Pricing Preview Banner */}
                  <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="font-bold text-[#23140B] flex items-center gap-2">
                        <span>Katalog narxi hisob-kitobi</span>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                            prodForm.pricingStatus === "pending_review"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {prodForm.pricingStatus === "pending_review"
                            ? "Admin narx tekshiruvi kutilmoqda"
                            : "Admin tasdiqlagan"}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#6E5647]">
                        Admin rejimi:{" "}
                        <strong>
                          {prodForm.markupType === "fixed"
                            ? `+${Number(prodForm.markupValue || 0).toLocaleString()} so'm ustama`
                            : prodForm.markupType === "percent"
                            ? `+${Number(prodForm.markupValue || 0)}% ustama`
                            : "Ustamasiz (Tannarxda sotish)"}
                        </strong>
                        {" · "}Xizmat haqi va yetkazib berish alohida qo&apos;llaniladi.
                      </p>
                    </div>
                    <div className="text-right tabular-nums">
                      <div className="text-[10.5px] text-[#8A6D5B]">Mijoz ko&apos;radigan narx:</div>
                      <div className="text-base font-black text-[#4B2510] font-mono">
                        {prodFormPricingPreview.finalPrice.toLocaleString()} so&apos;m
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">Og&apos;irligi</label>
                      <input
                        value={prodForm.weight}
                        onChange={(e) => setProdForm((p) => ({ ...p, weight: e.target.value }))}
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">Tayyorlash</label>
                      <input
                        value={prodForm.prepTime}
                        onChange={(e) => setProdForm((p) => ({ ...p, prepTime: e.target.value }))}
                        placeholder="45 daqiqa"
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">Ombor (dona)</label>
                      <input
                        type="number"
                        value={prodForm.stock}
                        onChange={(e) => setProdForm((p) => ({ ...p, stock: e.target.value }))}
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Primary Cover Photo & Multi-Photo Gallery */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] space-y-2.5">
                      <label className="block font-bold text-[#3B1B0B]">
                        Asosiy Fon Rasmi (Cover Photo)
                      </label>
                      <div className="flex items-center gap-2">
                        {prodForm.imageUrl && (
                          <img
                            src={prodForm.imageUrl}
                            alt="Asosiy rasm"
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                          />
                        )}
                        <input
                          value={prodForm.imageUrl}
                          onChange={(e) => setProdForm((p) => ({ ...p, imageUrl: e.target.value }))}
                          placeholder="https://... yoki fayl yuklang"
                          className="flex-1 px-3 py-2 bg-white border border-[#E6DFD6] rounded-lg"
                        />
                        <button
                          type="button"
                          disabled={isUploadingImage}
                          onClick={() => productFileRef.current?.click()}
                          className="px-3 py-2 bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>{isUploadingImage ? "..." : "Yuklash"}</span>
                        </button>
                      </div>
                    </div>

                    <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="font-bold text-[#3B1B0B]">
                          Qo&apos;shimcha Rasmlar Galereyasi ({prodForm.galleryImages.length}/8)
                        </label>
                        <button
                          type="button"
                          disabled={isUploadingImage || prodForm.galleryImages.length >= 8}
                          onClick={() => productGalleryFileRef.current?.click()}
                          className="px-2.5 py-1.5 bg-[#4B2510] text-white font-semibold rounded-lg inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                          <span>+ Rasmlar Yuklash</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          value={prodForm.galleryUrlInput}
                          onChange={(e) =>
                            setProdForm((p) => ({ ...p, galleryUrlInput: e.target.value }))
                          }
                          placeholder="Qo'shimcha rasm URL manzili (https://...)"
                          className="flex-1 px-3 py-1.5 bg-white border border-[#E6DFD6] rounded-lg"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const url = prodForm.galleryUrlInput.trim();
                            if (!url) return;
                            setProdForm((p) => {
                              if (p.galleryImages.includes(url) || p.galleryImages.length >= 8) {
                                return { ...p, galleryUrlInput: "" };
                              }
                              return {
                                ...p,
                                galleryImages: [...p.galleryImages, url],
                                galleryUrlInput: "",
                              };
                            });
                          }}
                          className="px-3 py-1.5 bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold rounded-lg cursor-pointer"
                        >
                          Qo&apos;shish
                        </button>
                      </div>
                      {prodForm.galleryImages.length > 0 && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          {prodForm.galleryImages.map((imgUrl, idx) => (
                            <div
                              key={`${imgUrl}-${idx}`}
                              className="relative w-14 h-14 rounded-lg overflow-hidden border border-[#D8C9B8] bg-white group"
                            >
                              <img
                                src={imgUrl}
                                alt={`Galereya #${idx + 1}`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                onClick={() =>
                                  setProdForm((p) => ({
                                    ...p,
                                    galleryImages: p.galleryImages.filter((_, i) => i !== idx),
                                  }))
                                }
                                aria-label="Rasmni o'chirish"
                                className="absolute top-0.5 right-0.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center cursor-pointer shadow-xs"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Teglar (vergul bilan)
                      </label>
                      <input
                        value={prodForm.tagsText}
                        onChange={(e) => setProdForm((p) => ({ ...p, tagsText: e.target.value }))}
                        placeholder="Halol, Yangi pishirilgan"
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#3B1B0B] mb-1">
                        Kimlar uchun mo&apos;ljallangan (Jins)
                      </label>
                      <select
                        value={prodForm.targetGender}
                        onChange={(e) => setProdForm((p) => ({ ...p, targetGender: e.target.value }))}
                        className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                      >
                        {PRODUCT_GENDER_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6]">
                    <label className="block font-semibold text-[#3B1B0B] mb-1.5">
                      Sovg&apos;a oluvchi (kimlarga mos)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {GIFT_RECIPIENT_OPTIONS.map((opt) => {
                        const selected = prodForm.targetRecipients.includes(opt.id);
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setProdForm((p) => {
                                if (opt.id === "all") {
                                  return { ...p, targetRecipients: ["all"] };
                                }
                                const withoutAll = p.targetRecipients.filter((r) => r !== "all");
                                const exists = withoutAll.includes(opt.id);
                                const next = exists
                                  ? withoutAll.filter((r) => r !== opt.id)
                                  : [...withoutAll, opt.id];
                                return { ...p, targetRecipients: next.length > 0 ? next : ["all"] };
                              });
                            }}
                            className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                              selected
                                ? "bg-[#4B2510] text-white border-[#4B2510]"
                                : "bg-white text-[#5D473A] border-[#E6DFD6]"
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Tavsif</label>
                    <textarea
                      rows={2}
                      value={prodForm.description}
                      onChange={(e) => setProdForm((p) => ({ ...p, description: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    <div className="flex flex-wrap items-center gap-5">
                      <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-amber-800">
                        <input
                          type="checkbox"
                          checked={prodForm.isDraft}
                          onChange={(e) =>
                            setProdForm((p) => ({
                              ...p,
                              isDraft: e.target.checked,
                              isActive: e.target.checked ? false : true,
                            }))
                          }
                          className="accent-amber-600"
                        />
                        <span>Qoralama (Draft — vitrinaga chiqmasin)</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          disabled={prodForm.isDraft}
                          checked={!prodForm.isDraft && prodForm.isActive}
                          onChange={(e) => setProdForm((p) => ({ ...p, isActive: e.target.checked }))}
                          className="accent-[#4B2510]"
                        />
                        <span>Katalogda faol</span>
                      </label>
                      <label className="inline-flex items-center gap-2 cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={prodForm.isSpecialOffer}
                          onChange={(e) =>
                            setProdForm((p) => ({ ...p, isSpecialOffer: e.target.checked }))
                          }
                          className="accent-[#4B2510]"
                        />
                        <span>Maxsus taklif</span>
                      </label>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowInlineProductEditor(false);
                          setEditingProduct(null);
                        }}
                        className="px-4 py-2 font-semibold text-[#5D473A] bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                      <button
                        type="submit"
                        disabled={savingProduct}
                        className="px-5 py-2 font-semibold text-white bg-[#4B2510] hover:bg-[#3B1B0B] disabled:opacity-50 rounded-lg cursor-pointer"
                      >
                        {savingProduct
                          ? "Saqlanmoqda..."
                          : prodForm.isDraft
                          ? "Qoralama Sifatida Saqlash"
                          : "Mahsulotni Saqlash"}
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {productViewMode === "table" ? (
                <>
                  {/* Desktop Products Table */}
                  <div className="hidden md:block bg-white border border-[#E6DFD6] rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF8F5] border-b border-[#E6DFD6] text-[#6E5647] font-semibold">
                          <tr>
                            <th className="px-4 py-3">Mahsulot</th>
                            <th className="px-4 py-3">Kategoriya</th>
                            <th className="px-4 py-3 text-right">Tannarx / Sotuv</th>
                            <th className="px-4 py-3 text-center">Ombor</th>
                            <th className="px-4 py-3">Holat</th>
                            <th className="px-4 py-3 text-right">Amallar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EAE2]">
                          {filteredProducts.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-4 py-10 text-center text-[#8A6D5B]">
                                Hali mahsulot joylanmagan. &quot;Yangi Mahsulot Joylash&quot; tugmasini bosing.
                              </td>
                            </tr>
                          ) : (
                            filteredProducts.map((p) => (
                              <tr key={p.id} className="hover:bg-[#FAF8F5]">
                                <td className="px-4 py-3">
                                  <div className="flex items-center gap-3">
                                    <div className="relative shrink-0">
                                      <img
                                        src={p.imageUrl}
                                        alt={p.name}
                                        referrerPolicy="no-referrer"
                                        className="w-10 h-10 rounded-lg object-cover border border-[#E6DFD6]"
                                      />
                                      {Array.isArray(p.galleryImages) && p.galleryImages.length > 0 && (
                                        <span className="absolute -bottom-1 -right-1 px-1 rounded bg-[#23140B] text-white text-[9px] font-bold">
                                          +{p.galleryImages.length}
                                        </span>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[#23140B] truncate max-w-[240px]">
                                        {p.name}
                                      </div>
                                      <div className="text-[11px] text-[#8A6D5B]">
                                        {p.weight} · {p.prepTime}
                                        {p.targetGender && p.targetGender !== "unisex"
                                          ? ` · ${p.targetGender === "female" ? "Ayollar" : p.targetGender === "male" ? "Erkaklar" : "Bolalar"}`
                                          : ""}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="px-4 py-3 text-[#5D473A]">{p.category}</td>
                                <td className="px-4 py-3 text-right font-mono tabular-nums">
                                  <div className="font-bold text-[#23140B]">
                                    {Number(p.price).toLocaleString()} so&apos;m
                                  </div>
                                  <div className="text-[10.5px] text-[#8A6D5B]">
                                    Tannarx: {Number(p.partnerPrice ?? p.price).toLocaleString()} so&apos;m
                                  </div>
                                </td>
                                <td className="px-4 py-3">
                                  <div className="inline-flex items-center justify-center gap-1 mx-auto w-full">
                                    <button
                                      type="button"
                                      onClick={() => updateQuickStock(p, -1)}
                                      className="w-6 h-6 rounded border border-[#E6DFD6] bg-white hover:bg-[#F4ECE2] flex items-center justify-center cursor-pointer"
                                      aria-label="Kamaytirish"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="w-10 text-center font-mono font-bold tabular-nums">
                                      {p.stock}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => updateQuickStock(p, 1)}
                                      className="w-6 h-6 rounded border border-[#E6DFD6] bg-white hover:bg-[#F4ECE2] flex items-center justify-center cursor-pointer"
                                      aria-label="Ko'paytirish"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                </td>
                                <td className="px-4 py-3 space-y-1">
                                  {p.isDraft ? (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                          method: "PATCH",
                                          body: JSON.stringify({ isDraft: false, isActive: true }),
                                        });
                                        showToast("Qoralama chop etildi!");
                                        await refreshWorkspace(true);
                                      }}
                                      className="px-2 py-0.5 rounded border text-[11px] font-semibold bg-amber-50 text-amber-800 border-amber-200 cursor-pointer"
                                    >
                                      Qoralama (Chop etish)
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={async () => {
                                        await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                          method: "PATCH",
                                          body: JSON.stringify({ isActive: !p.isActive }),
                                        });
                                        await refreshWorkspace(true);
                                      }}
                                      className={`px-2 py-0.5 rounded border text-[11px] font-semibold cursor-pointer ${
                                        p.isActive
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                          : "bg-[#FAF8F5] text-[#8A6D5B] border-[#E6DFD6]"
                                      }`}
                                    >
                                      {p.isActive ? "Sotuvda" : "Yashirin"}
                                    </button>
                                  )}
                                  {p.pricingStatus === "pending_review" && (
                                    <div className="text-[10px] font-semibold text-amber-700">
                                      Narx tasdig&apos;i kutilmoqda
                                    </div>
                                  )}
                                </td>
                                <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                                  {confirmDeleteId === p.id ? (
                                    <span className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={async () => {
                                          try {
                                            await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                              method: "DELETE",
                                            });
                                            setConfirmDeleteId(null);
                                            showToast("Mahsulot o'chirildi");
                                            await refreshWorkspace(true);
                                          } catch (err: any) {
                                            showToast(err.message);
                                          }
                                        }}
                                        className="px-2.5 py-1 rounded-md bg-rose-600 text-white font-semibold cursor-pointer"
                                      >
                                        Tasdiqlash
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(null)}
                                        className="px-2 py-1 rounded-md bg-[#FAF8F5] border border-[#E6DFD6] text-[#5D473A] font-semibold cursor-pointer"
                                      >
                                        Yo&apos;q
                                      </button>
                                    </span>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => openEditProductForm(p)}
                                        className="p-1.5 rounded-lg border border-[#E6DFD6] text-[#5D473A] hover:bg-[#FAF6F0] cursor-pointer"
                                        aria-label="Tahrirlash"
                                      >
                                        <Edit3 className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteId(p.id)}
                                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                        <span>O&apos;chirish</span>
                                      </button>
                                    </>
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Mobile Products Card List */}
                  <div className="md:hidden space-y-3">
                    {filteredProducts.length === 0 ? (
                      <div className="bg-white border border-[#E6DFD6] rounded-xl p-8 text-center text-xs text-[#8A6D5B]">
                        Hali mahsulot joylanmagan. &quot;+ Mahsulot&quot; tugmasini bosing.
                      </div>
                    ) : (
                      filteredProducts.map((p) => (
                        <div
                          key={p.id}
                          className="bg-white border border-[#E6DFD6] rounded-xl p-3.5 space-y-3 text-xs"
                        >
                          <div className="flex items-start gap-3">
                            <div className="relative shrink-0">
                              <img
                                src={p.imageUrl}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-16 h-16 rounded-xl object-cover border border-[#E6DFD6]"
                              />
                              {Array.isArray(p.galleryImages) && p.galleryImages.length > 0 && (
                                <span className="absolute -bottom-1 -right-1 px-1.5 py-0.5 rounded bg-[#23140B] text-white text-[9px] font-bold">
                                  +{p.galleryImages.length}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-start justify-between gap-2">
                                <div className="font-bold text-[#23140B] text-sm truncate">{p.name}</div>
                                {p.isDraft ? (
                                  <span className="px-2 py-0.5 rounded border text-[10.5px] font-semibold shrink-0 bg-amber-50 text-amber-800 border-amber-200">
                                    Qoralama
                                  </span>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                        method: "PATCH",
                                        body: JSON.stringify({ isActive: !p.isActive }),
                                      });
                                      await refreshWorkspace(true);
                                    }}
                                    className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold shrink-0 cursor-pointer ${
                                      p.isActive
                                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                        : "bg-[#FAF8F5] text-[#8A6D5B] border-[#E6DFD6]"
                                    }`}
                                  >
                                    {p.isActive ? "Sotuvda" : "Yashirin"}
                                  </button>
                                )}
                              </div>
                              <div className="text-[11px] text-[#8A6D5B]">
                                {p.category} · {p.weight} · {p.prepTime}
                              </div>
                              <div className="font-mono font-bold text-[#4B2510] text-sm tabular-nums">
                                {Number(p.price).toLocaleString()} so&apos;m
                                <span className="text-[10.5px] text-[#8A6D5B] font-normal ml-2">
                                  (Tannarx: {Number(p.partnerPrice ?? p.price).toLocaleString()})
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="pt-2.5 border-t border-[#F0EAE2] flex items-center justify-between gap-2">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => updateQuickStock(p, -1)}
                                className="w-10 h-10 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] flex items-center justify-center cursor-pointer"
                                aria-label="Kamaytirish"
                              >
                                <Minus className="w-3.5 h-3.5" />
                              </button>
                              <span className="min-w-[44px] text-center font-mono font-bold tabular-nums">
                                {p.stock} ta
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQuickStock(p, 1)}
                                className="w-10 h-10 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] flex items-center justify-center cursor-pointer"
                                aria-label="Ko'paytirish"
                              >
                                <Plus className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => openEditProductForm(p)}
                                className="min-h-[40px] px-3 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] font-semibold text-[#3B1B0B] cursor-pointer whitespace-nowrap"
                              >
                                Tahrirlash
                              </button>
                              {confirmDeleteId === p.id ? (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                      method: "DELETE",
                                    });
                                    setConfirmDeleteId(null);
                                    showToast("Mahsulot o'chirildi");
                                    await refreshWorkspace(true);
                                  }}
                                  className="min-h-[40px] px-3 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer whitespace-nowrap"
                                >
                                  Tasdiq
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(p.id)}
                                  className="w-10 h-10 rounded-lg border border-rose-200 text-rose-600 flex items-center justify-center cursor-pointer"
                                  aria-label="O'chirish"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden flex flex-col justify-between text-xs"
                    >
                      <div>
                        <div className="h-40 bg-[#F4ECE2] relative">
                          <img
                            src={p.imageUrl}
                            alt={p.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                          {p.isDraft && (
                            <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">
                              Qoralama
                            </span>
                          )}
                          {Array.isArray(p.galleryImages) && p.galleryImages.length > 0 && (
                            <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-[#23140B]/85 text-white text-[10px] font-bold">
                              +{p.galleryImages.length} rasm
                            </span>
                          )}
                        </div>
                        <div className="p-4 space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="text-sm font-bold text-[#23140B]">{p.name}</h3>
                            <div className="text-right shrink-0">
                              <span className="font-mono font-bold text-[#4B2510] tabular-nums block">
                                {Number(p.price).toLocaleString()} so&apos;m
                              </span>
                              <span className="text-[10px] text-[#8A6D5B] tabular-nums">
                                Tannarx: {Number(p.partnerPrice ?? p.price).toLocaleString()}
                              </span>
                            </div>
                          </div>
                          <p className="text-[#6E5647]">
                            {p.category} · {p.weight} · {p.prepTime}
                          </p>
                        </div>
                      </div>
                      <div className="p-4 pt-2 border-t border-[#F0EAE2] flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => updateQuickStock(p, -1)}
                            className="w-7 h-7 rounded-md border border-[#E6DFD6] flex items-center justify-center cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="font-mono font-bold tabular-nums px-1">{p.stock} ta</span>
                          <button
                            type="button"
                            onClick={() => updateQuickStock(p, 1)}
                            className="w-7 h-7 rounded-md border border-[#E6DFD6] flex items-center justify-center cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditProductForm(p)}
                            className="px-2.5 py-1.5 rounded-lg border border-[#E6DFD6] hover:bg-[#FAF6F0] font-semibold cursor-pointer"
                          >
                            Tahrirlash
                          </button>
                          {confirmDeleteId === p.id ? (
                            <button
                              type="button"
                              onClick={async () => {
                                await partnerFetch(`/api/partner/portal/products/${p.id}`, {
                                  method: "DELETE",
                                });
                                setConfirmDeleteId(null);
                                showToast("Mahsulot o'chirildi");
                                await refreshWorkspace(true);
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-rose-600 text-white font-semibold cursor-pointer"
                            >
                              Tasdiq
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(p.id)}
                              className="p-1.5 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                              aria-label="O'chirish"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 3. AI CAKE QUOTES (ARIZALAR) */}
          {section === "quotes" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      id: "pending_quote",
                      label: `Kutilmoqda (${quotes.filter((q) => q.quoteStatus === "pending_quote").length})`,
                    },
                    {
                      id: "quoted",
                      label: `Narx berilgan (${quotes.filter((q) => q.quoteStatus === "quoted").length})`,
                    },
                    {
                      id: "rejected",
                      label: `Rad etilgan (${quotes.filter((q) => q.quoteStatus === "rejected").length})`,
                    },
                    { id: "all", label: `Barchasi (${quotes.length})` },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setQuoteFilter(tab.id as any)}
                      className={`px-3 py-1.5 rounded-lg font-semibold cursor-pointer ${
                        quoteFilter === tab.id
                          ? "bg-[#4B2510] text-white"
                          : "text-[#5D473A] hover:bg-[#FAF6F0]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    downloadProfessionalCsv({
                      filename: `${restaurant?.slug || "hamkor"}-ai-arizalar-${new Date().toISOString().slice(0, 10)}.csv`,
                      title: `${String(restaurant?.name || "HAMKOR").toUpperCase()} — AI TORT ARIZALARI`,
                      organization: restaurant?.name || "SweetMarket Hamkori",
                      filterSummary:
                        quoteFilter === "all" ? "Barchasi" : formatQuoteStatusUz(quoteFilter),
                      columns: [
                        { header: "Ariza ID", type: "integer", value: (q) => q.id },
                        { header: "Sana", type: "date", value: (q) => q.createdAt },
                        { header: "Mijoz", type: "text", value: (q) => q.creatorName || "Mijoz" },
                        { header: "Telefon", type: "phone", value: (q) => q.creatorPhone },
                        { header: "Ta'm", type: "text", value: (q) => q.flavor },
                        { header: "Hajm", type: "text", value: (q) => q.size },
                        { header: "Bezak", type: "text", value: (q) => q.topping },
                        { header: "Tadbir", type: "text", value: (q) => q.occasion },
                        {
                          header: "Min. taxmin (so'm)",
                          type: "currency",
                          value: (q) => Number(q.estimatedMinPrice || 0),
                        },
                        {
                          header: "Max. taxmin (so'm)",
                          type: "currency",
                          value: (q) => Number(q.estimatedMaxPrice || 0),
                        },
                        {
                          header: "Taklif etilgan narx (so'm)",
                          type: "currency",
                          sum: true,
                          value: (q) => Number(q.ownerQuotedPrice || 0),
                        },
                        { header: "Tayyorlash muddati", type: "text", value: (q) => q.ownerPrepTime || "-" },
                        {
                          header: "Holat",
                          type: "text",
                          value: (q) => formatQuoteStatusUz(q.quoteStatus),
                        },
                        { header: "Mijoz tavsifi", type: "text", value: (q) => q.prompt || "-" },
                      ],
                      rows: filteredQuotes,
                    });
                    showToast("AI tort arizalari CSV fayliga eksport qilindi!");
                  }}
                  className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] text-[#4B2510] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV Eksport</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filteredQuotes.length === 0 ? (
                  <div className="col-span-full bg-white border border-[#E6DFD6] rounded-xl p-10 text-center text-xs text-[#8A6D5B]">
                    Tanlangan bo&apos;limda AI tort arizalari yo&apos;q.
                  </div>
                ) : (
                  filteredQuotes.map((q) => {
                    const minEst = Number(q.estimatedMinPrice || 180000);
                    const maxEst = Number(q.estimatedMaxPrice || 260000);
                    const defaultMid = Math.round(((minEst + maxEst) / 2) / 1000) * 1000;
                    return (
                      <div
                        key={q.id}
                        className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden flex flex-col justify-between text-xs"
                      >
                        <div>
                          <div className="h-44 bg-[#F4ECE2] relative">
                            {q.imageUrl ? (
                              <img
                                src={q.imageUrl}
                                alt={q.flavor}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <div className="w-full h-full flex items-center justify-center text-[#8A6D5B]">
                                Rasm yo&apos;q
                              </div>
                            )}
                            <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-[#23140B]/85 text-white text-[10px] font-bold">
                              #{q.id} · {q.quoteStatus}
                            </span>
                          </div>
                          <div className="p-4 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="text-sm font-bold text-[#23140B]">
                                {q.flavor} · {q.size}
                              </h3>
                              <span className="font-mono text-[#4B2510] font-semibold tabular-nums">
                                ~{minEst.toLocaleString()}–{maxEst.toLocaleString()}
                              </span>
                            </div>
                            <p className="text-[#6E5647]">
                              {q.topping} · {q.occasion}
                            </p>
                            {q.prompt && <p className="text-[#3B1B0B]">{q.prompt}</p>}
                            {toSafeHref(q.referenceImageUrl) && (
                              <div className="p-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg flex items-center gap-2.5">
                                <img
                                  src={toSafeHref(q.referenceImageUrl)!}
                                  alt="Mijoz namunasi"
                                  referrerPolicy="no-referrer"
                                  className="w-11 h-11 rounded-md object-cover border border-[#E6DFD6] shrink-0"
                                />
                                <div className="min-w-0 flex-1">
                                  <div className="text-[11px] font-semibold text-[#23140B]">
                                    Mijoz yuklagan namuna
                                  </div>
                                  <a
                                    href={toSafeHref(q.referenceImageUrl)!}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B2510] hover:underline"
                                  >
                                    <span>To&apos;liq ochish</span>
                                    <ExternalLink className="w-3 h-3" />
                                  </a>
                                </div>
                              </div>
                            )}
                            <div className="text-[11px] text-[#8A6D5B]">
                              Mijoz: {q.creatorName} {q.creatorPhone ? `(${q.creatorPhone})` : ""}
                            </div>
                          </div>
                        </div>

                        <div className="p-4 pt-2 border-t border-[#F0EAE2] space-y-2.5">
                          {q.quoteStatus === "quoted" && q.ownerQuotedPrice ? (
                            <div className="p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg font-semibold text-emerald-800 flex items-center justify-between">
                              <span>Tasdiqlangan narx:</span>
                              <span className="font-mono tabular-nums">
                                {Number(q.ownerQuotedPrice).toLocaleString()} so&apos;m
                              </span>
                            </div>
                          ) : q.quoteStatus === "rejected" ? (
                            <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-lg text-rose-700 font-semibold">
                              Rad etilgan
                            </div>
                          ) : (
                            <>
                              <div className="flex flex-wrap gap-1.5">
                                {[
                                  { label: "Pastki", val: minEst },
                                  { label: "O'rtacha", val: defaultMid },
                                  { label: "Yuqori", val: maxEst },
                                ].map((preset) => (
                                  <button
                                    key={preset.label}
                                    type="button"
                                    onClick={() =>
                                      setQuotePrices((prev) => ({ ...prev, [q.id]: String(preset.val) }))
                                    }
                                    className="px-2 py-1 rounded border border-[#E6DFD6] bg-[#FAF8F5] hover:bg-[#F4ECE2] text-[10.5px] font-semibold tabular-nums cursor-pointer"
                                  >
                                    {preset.label}: {preset.val.toLocaleString()}
                                  </button>
                                ))}
                              </div>
                              <div className="grid grid-cols-2 gap-2">
                                <input
                                  type="number"
                                  value={quotePrices[q.id] ?? String(defaultMid)}
                                  onChange={(e) =>
                                    setQuotePrices((prev) => ({ ...prev, [q.id]: e.target.value }))
                                  }
                                  placeholder="Narx (so'm)"
                                  className="px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono font-bold"
                                />
                                <input
                                  type="text"
                                  value={quotePreps[q.id] ?? "3–4 soat"}
                                  onChange={(e) =>
                                    setQuotePreps((prev) => ({ ...prev, [q.id]: e.target.value }))
                                  }
                                  placeholder="Tayyorlash vaqti"
                                  className="px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                                />
                              </div>
                              <div className="flex flex-wrap gap-1">
                                {["3 soat", "4–6 soat", "1 kun", "2 kun"].map((t) => (
                                  <button
                                    key={t}
                                    type="button"
                                    onClick={() => setQuotePreps((prev) => ({ ...prev, [q.id]: t }))}
                                    className="px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E6DFD6] text-[10px] font-medium cursor-pointer"
                                  >
                                    {t}
                                  </button>
                                ))}
                              </div>
                              <input
                                type="text"
                                value={quoteNotes[q.id] ?? ""}
                                onChange={(e) =>
                                  setQuoteNotes((prev) => ({ ...prev, [q.id]: e.target.value }))
                                }
                                placeholder="Mijozga izoh..."
                                className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await partnerFetch(`/api/partner/portal/quotes/${q.id}/quote`, {
                                        method: "POST",
                                        body: JSON.stringify({
                                          action: "quote",
                                          quotedPrice: Number(quotePrices[q.id] ?? defaultMid),
                                          ownerPrepTime: quotePreps[q.id] ?? "3–4 soat",
                                          ownerNote: quoteNotes[q.id] || undefined,
                                        }),
                                      });
                                      showToast("Narx belgilandi va mijozga xabar yuborildi!");
                                      await refreshWorkspace(true);
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="flex-1 py-2 bg-emerald-700 hover:bg-emerald-800 text-white font-semibold rounded-lg cursor-pointer"
                                >
                                  Narxni Tasdiqlash
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    try {
                                      await partnerFetch(`/api/partner/portal/quotes/${q.id}/quote`, {
                                        method: "POST",
                                        body: JSON.stringify({
                                          action: "reject",
                                          ownerNote: quoteNotes[q.id] || undefined,
                                        }),
                                      });
                                      showToast("Ariza rad etildi");
                                      await refreshWorkspace(true);
                                    } catch (err: any) {
                                      showToast(err.message);
                                    }
                                  }}
                                  className="px-3 py-2 bg-rose-50 text-rose-700 font-semibold rounded-lg cursor-pointer"
                                >
                                  Rad
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 4. ORDERS (ZAKAZLAR) */}
          {section === "orders" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-1 p-1 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg overflow-x-auto no-scrollbar">
                  {[
                    { id: "all", label: `Barchasi (${orders.length})` },
                    {
                      id: "active",
                      label: `Faol (${orders.filter((o) => !["completed", "cancelled"].includes(o.status)).length})`,
                    },
                    {
                      id: "pickup",
                      label: `Olib ketish (${orders.filter((o) => o.deliverySpeed === "pickup").length})`,
                    },
                    {
                      id: "scheduled",
                      label: `Vaqtli (${orders.filter((o) => o.deliverySpeed === "scheduled").length})`,
                    },
                    {
                      id: "completed",
                      label: `Yetkazildi (${orders.filter((o) => o.status === "completed").length})`,
                    },
                    {
                      id: "cancelled",
                      label: `Bekor (${orders.filter((o) => o.status === "cancelled").length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setOrderFilter(tab.id as any)}
                      className={`px-3 py-1.5 font-semibold rounded-md cursor-pointer whitespace-nowrap shrink-0 ${
                        orderFilter === tab.id
                          ? "bg-white text-[#4B2510] shadow-xs"
                          : "text-[#6E5647] hover:text-[#23140B]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 sm:max-w-sm flex-1">
                  <div className="relative flex-1 min-w-[180px]">
                    <Search className="w-3.5 h-3.5 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      value={orderSearch}
                      onChange={(e) => setOrderSearch(e.target.value)}
                      placeholder="Buyurtma #, mijoz, telefon..."
                      className="w-full pl-8 pr-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const filterLabels: Record<string, string> = {
                        all: "Barchasi",
                        active: "Faol buyurtmalar",
                        pickup: "O'zim olib ketaman",
                        scheduled: "Vaqtli yetkazish",
                        completed: "Yetkazildi",
                        cancelled: "Bekor qilingan",
                      };
                      downloadProfessionalCsv({
                        filename: `${restaurant?.slug || "hamkor"}-buyurtmalar-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: `${String(restaurant?.name || "HAMKOR").toUpperCase()} — BUYURTMALAR REESTRI`,
                        organization: restaurant?.name || "SweetMarket Hamkori",
                        filterSummary: `Filtr: ${filterLabels[orderFilter] || orderFilter}${
                          orderSearch.trim() ? ` | Qidiruv: "${orderSearch.trim()}"` : ""
                        }`,
                        columns: [
                          { header: "Buyurtma №", type: "code", value: (o) => o.orderNumber },
                          { header: "Sana va vaqt", type: "date", value: (o) => o.createdAt },
                          { header: "Mijoz", type: "text", value: (o) => o.customerName },
                          { header: "Telefon", type: "phone", value: (o) => o.customerPhone || o.phone },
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
                          { header: "Manzil", type: "text", value: (o) => o.deliveryAddress || "-" },
                          { header: "Tortga yozuv", type: "text", value: (o) => o.cakeInscription || "-" },
                          { header: "Kuryer", type: "text", value: (o) => o.courierName || "-" },
                          {
                            header: "Mahsulot summasi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.subtotalAmount || 0),
                          },
                          {
                            header: "Hamkor sof ulushi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => {
                              const sub = Number(o.subtotalAmount || 0);
                              const extras = Number(o.birthdayExtrasTotal || 0);
                              const selfDel = o.deliverySpeed === "scheduled" ? Number(o.deliveryFee || 0) : 0;
                              const gross = sub + extras + selfDel;
                              return gross > 0
                                ? Math.min(Number(o.totalAmount || 0), gross)
                                : Math.max(0, Number(o.totalAmount || 0) - Number(o.serviceFee || 0));
                            },
                          },
                          {
                            header: "Jami chek summasi (so'm)",
                            type: "currency",
                            sum: true,
                            value: (o) => Number(o.totalAmount || 0),
                          },
                          { header: "To'lov usuli", type: "text", value: (o) => o.paymentMethod || "-" },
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
                      showToast("Buyurtmalar professional CSV fayliga eksport qilindi!");
                    }}
                    className="px-3 py-2 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] text-[#4B2510] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>CSV</span>
                  </button>
                </div>
              </div>

              {/* Desktop Orders Table */}
              <div className="hidden md:block bg-white border border-[#E6DFD6] rounded-xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF8F5] border-b border-[#E6DFD6] text-[#6E5647] font-semibold">
                      <tr>
                        <th className="px-4 py-3">Zakaz</th>
                        <th className="px-4 py-3">Mijoz &amp; Yetkazish</th>
                        <th className="px-4 py-3">Tarkibi</th>
                        <th className="px-4 py-3">Holat</th>
                        <th className="px-4 py-3 text-right">Summa</th>
                        <th className="px-4 py-3 text-right">Tezkor Boshqarish</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F0EAE2]">
                      {filteredOrders.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-10 text-center text-[#8A6D5B]">
                            Mos buyurtmalar topilmadi
                          </td>
                        </tr>
                      ) : (
                        filteredOrders.map((ord) => {
                          const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                          const quickAction =
                            ord.status === "pending"
                              ? { status: "preparing", label: "Tayyorlash" }
                              : ord.status === "preparing"
                              ? { status: "delivering", label: "Yo'lga chiqarish" }
                              : ord.status === "delivering"
                              ? { status: "completed", label: "Yetkazildi" }
                              : null;
                          return (
                            <tr key={ord.id} className="hover:bg-[#FAF8F5]">
                              <td className="px-4 py-3">
                                <div className="font-mono font-bold text-[#23140B]">
                                  {ord.orderNumber}
                                </div>
                                <div className="text-[11px] text-[#8A6D5B] tabular-nums">
                                  {new Date(ord.createdAt).toLocaleString("uz-UZ")}
                                </div>
                              </td>
                              <td className="px-4 py-3">
                                <div className="font-semibold text-[#23140B]">{ord.customerName}</div>
                                <div className="text-[11px] text-[#6E5647] truncate max-w-[220px]">
                                  {ord.customerPhone || ord.deliveryAddress}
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
                              <td className="px-4 py-3 max-w-[220px]">
                                <div className="truncate text-[#3B1B0B]">
                                  {(ord.itemsJson || [])
                                    .map((i: any) => `${i.name} ×${i.quantity}`)
                                    .join(", ")}
                                </div>
                                {ord.courierName && (
                                  <div className="text-[10.5px] text-[#8A6D5B] mt-0.5">
                                    Kuryer: {ord.courierName}
                                  </div>
                                )}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap ${st.colorClass}`}
                                >
                                  {st.label}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-[#23140B] tabular-nums whitespace-nowrap">
                                {Number(ord.totalAmount).toLocaleString()} so&apos;m
                              </td>
                              <td className="px-4 py-3 text-right space-x-1.5 whitespace-nowrap">
                                {quickAction && (
                                  <button
                                    type="button"
                                    disabled={updatingOrderId === ord.id}
                                    onClick={() => quickUpdateOrderStatus(ord.id, quickAction.status)}
                                    className="px-2.5 py-1.5 rounded-lg bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                  >
                                    <span>{updatingOrderId === ord.id ? "..." : quickAction.label}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  disabled={downloadingPdfOrderId === ord.id}
                                  onClick={() => handleDownloadOrderPdfReceipt(ord.id)}
                                  title="Rasmiy fiskal chek (PDF)"
                                  className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  <span>{downloadingPdfOrderId === ord.id ? "PDF..." : "PDF Chek"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => copyCourierDispatch(ord)}
                                  title="Kuryer uchun nusxalash"
                                  className="p-1.5 rounded-lg border border-[#E6DFD6] text-[#5D473A] hover:bg-[#F4ECE2] cursor-pointer inline-flex items-center"
                                >
                                  <Copy className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedOrder(ord);
                                    setOrderCourierInput(ord.courierName || "");
                                    setOrderStatusInput(ord.status || "pending");
                                  }}
                                  className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] rounded-lg text-xs font-semibold text-[#3B1B0B] cursor-pointer"
                                >
                                  Batafsil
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

              {/* Mobile Orders Card List */}
              <div className="md:hidden space-y-3">
                {filteredOrders.length === 0 ? (
                  <div className="bg-white border border-[#E6DFD6] rounded-xl p-8 text-center text-xs text-[#8A6D5B]">
                    Mos buyurtmalar topilmadi
                  </div>
                ) : (
                  filteredOrders.map((ord) => {
                    const st = ORDER_STATUS_META[ord.status] || ORDER_STATUS_META.pending;
                    const quickAction =
                      ord.status === "pending"
                        ? { status: "preparing", label: "Tayyorlashga olish" }
                        : ord.status === "preparing"
                        ? { status: "delivering", label: "Yo'lga chiqarish" }
                        : ord.status === "delivering"
                        ? { status: "completed", label: "Yetkazildi deb yakunlash" }
                        : null;
                    return (
                      <div
                        key={ord.id}
                        className="bg-white border border-[#E6DFD6] rounded-xl p-3.5 space-y-3 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-mono font-bold text-[#23140B] text-sm">
                              {ord.orderNumber}
                            </div>
                            <div className="text-[11px] text-[#8A6D5B] tabular-nums">
                              {new Date(ord.createdAt).toLocaleString("uz-UZ")}
                            </div>
                          </div>
                          <span className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold shrink-0 ${st.colorClass}`}>
                            {st.label}
                          </span>
                        </div>

                        <div className="space-y-1 text-[#3B1B0B]">
                          <div className="font-semibold">
                            {ord.customerName} · {ord.customerPhone || "Raqamsiz"}
                          </div>
                          <div className="text-[11px] text-[#6E5647] line-clamp-2">
                            {ord.deliverySpeed === "pickup"
                              ? `O'zim olib ketaman (${restaurant.pickupAddressNote || restaurant.address || "-"})`
                              : ord.deliveryAddress}
                          </div>
                          <div className="text-[11px] text-[#5D473A] line-clamp-2">
                            {(ord.itemsJson || [])
                              .map((i: any) => `${i.name} ×${i.quantity}`)
                              .join(", ")}
                          </div>
                        </div>

                        <div className="flex items-center justify-between border-t border-[#F0EAE2] pt-2.5">
                          <span className="font-mono font-bold text-sm text-[#23140B] tabular-nums">
                            {Number(ord.totalAmount).toLocaleString()} so&apos;m
                          </span>
                          <span className="text-[11px] text-[#8A6D5B]">
                            {ord.paymentMethod || "TolovGo"}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {quickAction && (
                            <button
                              type="button"
                              disabled={updatingOrderId === ord.id}
                              onClick={() => quickUpdateOrderStatus(ord.id, quickAction.status)}
                              className="flex-1 min-h-[44px] px-3 rounded-lg bg-[#4B2510] text-white font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {updatingOrderId === ord.id ? "Yangilanmoqda..." : quickAction.label}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownloadOrderPdfReceipt(ord.id)}
                            disabled={downloadingPdfOrderId === ord.id}
                            className="min-h-[44px] px-3 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-800 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                          >
                            <Download className="w-3.5 h-3.5" />
                            <span>Chek</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => copyCourierDispatch(ord)}
                            className="min-h-[44px] px-3 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] text-[#5D473A] inline-flex items-center justify-center cursor-pointer"
                            aria-label="Nusxalash"
                          >
                            <Copy className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedOrder(ord);
                              setOrderCourierInput(ord.courierName || "");
                              setOrderStatusInput(ord.status || "pending");
                            }}
                            className="min-h-[44px] px-3 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] text-[#3B1B0B] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            Batafsil
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* 5. FINANCE & PAYOUTS (MOLIYA VA TO'LOVLAR) */}
          {section === "finance" && (
            <div className="space-y-6 text-xs">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-4">
                  <p className="text-[#6E5647] font-medium">Jami Savdo (Brutto)</p>
                  <p className="text-base sm:text-lg font-bold text-[#23140B] mt-1 font-mono tabular-nums truncate">
                    {Number(financeData?.totalRevenue ?? stats.totalRevenue ?? 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-[#8A6D5B] mt-1 tabular-nums">
                    To&apos;langan zakazlar: {Number(financeData?.paidOrdersTotal ?? 0).toLocaleString()} so&apos;m
                  </p>
                </div>
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-4">
                  <p className="text-[#6E5647] font-medium">Hamkor Sof Ulushi</p>
                  <p className="text-base sm:text-lg font-bold text-emerald-700 mt-1 font-mono tabular-nums truncate">
                    {Number(financeData?.totalNetPayout ?? stats.totalNetPayout ?? 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-[#8A6D5B] mt-1 tabular-nums">
                    Platforma xizmat haqi: {Number(financeData?.platformCommissionPercent ?? 5)}%
                  </p>
                </div>
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-4">
                  <p className="text-[#6E5647] font-medium">Hisobga O&apos;tkazilgan</p>
                  <p className="text-base sm:text-lg font-bold text-[#4B2510] mt-1 font-mono tabular-nums truncate">
                    {Number(financeData?.totalPaidOut ?? stats.totalPaidOut ?? 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-[#8A6D5B] mt-1 tabular-nums">
                    Jami {payouts.length} ta to&apos;lov qaydnomasi
                  </p>
                </div>
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-4">
                  <p className="text-[#6E5647] font-medium">Kutilayotgan Balans</p>
                  <p className="text-base sm:text-lg font-bold text-amber-800 mt-1 font-mono tabular-nums truncate">
                    {Number(financeData?.pendingPayoutBalance ?? stats.pendingPayoutBalance ?? 0).toLocaleString()} so&apos;m
                  </p>
                  <p className="text-[11px] text-[#8A6D5B] mt-1">
                    {restaurant.bankAccount ? `H/R: ...${String(restaurant.bankAccount).slice(-6)}` : "Hisob raqam kiritilmagan"}
                  </p>
                </div>
              </div>

              {(!restaurant.stirInn || !restaurant.bankAccount) && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="font-bold text-[#23140B]">Bank hisob raqamingizni kiriting</div>
                    <p className="text-[#5D473A]">
                      To&apos;lovlarni o&apos;z vaqtida hisob raqamingizga o&apos;tkazish uchun STIR va H/R ma&apos;lumotlarini to&apos;ldiring.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection("profile")}
                    className="min-h-[40px] px-3.5 py-2 rounded-lg bg-[#4B2510] text-white font-semibold cursor-pointer whitespace-nowrap"
                  >
                    Rekvizitlarni Kiritish
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* 7-Day Daily Trend */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-[#23140B] flex items-center gap-2">
                      <BarChart3 className="w-4 h-4 text-[#4B2510]" />
                      <span>So&apos;nggi 7 Kunlik Savdo Dinamikasi</span>
                    </h2>
                  </div>
                  {(() => {
                    const trend = Array.isArray(financeData?.dailyTrend) ? financeData.dailyTrend : [];
                    const maxRev = Math.max(1, ...trend.map((d: any) => Number(d.revenue || 0)));
                    return trend.length === 0 ? (
                      <p className="text-[#8A6D5B] py-8 text-center">Ma&apos;lumot shakllanmoqda...</p>
                    ) : (
                      <div className="grid grid-cols-7 gap-2 items-end h-44 pt-4">
                        {trend.map((d: any) => {
                          const pct = Math.max(8, Math.round((Number(d.revenue || 0) / maxRev) * 100));
                          return (
                            <div key={d.dateKey} className="flex flex-col items-center gap-1.5 h-full justify-end">
                              <span className="text-[10px] font-mono text-[#6E5647] tabular-nums">
                                {d.orders > 0 ? `${d.orders}x` : ""}
                              </span>
                              <div className="w-full max-w-[34px] bg-[#FAF8F5] border border-[#E6DFD6] rounded-t-md h-28 flex items-end overflow-hidden">
                                <div
                                  style={{ height: `${d.revenue > 0 ? pct : 4}%` }}
                                  className={`w-full rounded-t-sm transition-all ${
                                    d.revenue > 0 ? "bg-[#4B2510]" : "bg-[#E6DFD6]"
                                  }`}
                                  title={`${d.label}: ${Number(d.revenue || 0).toLocaleString()} so'm (${d.orders} zakaz)`}
                                />
                              </div>
                              <span className="text-[10px] font-medium text-[#5D473A] tabular-nums">
                                {d.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>

                {/* Payment Method Breakdown */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                  <h2 className="text-sm font-bold text-[#23140B] flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-[#4B2510]" />
                    <span>To&apos;lov Tizimlari Bo&apos;yicha Taqsimot</span>
                  </h2>
                  {Array.isArray(financeData?.paymentBreakdown) && financeData.paymentBreakdown.length > 0 ? (
                    <div className="space-y-3">
                      {financeData.paymentBreakdown.map((pm: any) => (
                        <div
                          key={pm.method}
                          className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] flex items-center justify-between gap-3"
                        >
                          <div>
                            <div className="font-bold text-[#23140B]">{pm.method}</div>
                            <div className="text-[11px] text-[#8A6D5B] tabular-nums">
                              {pm.count} ta buyurtma
                            </div>
                          </div>
                          <div className="font-mono font-bold text-[#4B2510] tabular-nums">
                            {Number(pm.amount || 0).toLocaleString()} so&apos;m
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-[#8A6D5B] py-8 text-center">Hozircha to&apos;lovlar tarixi yo&apos;q.</p>
                  )}
                </div>
              </div>

              {/* Payout History */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-[#F0EAE2] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-[#23140B]">Hisob-Kitob va O&apos;tkazmalar Tarixi</h2>
                    <span className="text-[11px] text-[#8A6D5B] tabular-nums">{payouts.length} ta yozuv</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      downloadProfessionalCsv({
                        filename: `${restaurant?.slug || "hamkor"}-moliya-otkazmalar-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: `${String(restaurant?.name || "HAMKOR").toUpperCase()} — MOLIYAVIY HISOBOT VA O'TKAZMALAR`,
                        organization: restaurant?.legalName || restaurant?.name || "SweetMarket Hamkori",
                        metadata: [
                          {
                            label: "STIR (INN)",
                            value: restaurant?.stirInn || "Kiritilmagan",
                          },
                          {
                            label: "Hisob raqami (H/R)",
                            value: restaurant?.bankAccount || "Kiritilmagan",
                          },
                          {
                            label: "Jami Savdo (Brutto)",
                            value: `${Number(financeData?.totalRevenue ?? stats.totalRevenue ?? 0).toLocaleString()} so'm`,
                          },
                          {
                            label: "Hamkor Sof Ulushi",
                            value: `${Number(financeData?.totalNetPayout ?? stats.totalNetPayout ?? 0).toLocaleString()} so'm`,
                          },
                          {
                            label: "Hisobga o'tkazilgan",
                            value: `${Number(financeData?.totalPaidOut ?? stats.totalPaidOut ?? 0).toLocaleString()} so'm`,
                          },
                          {
                            label: "Kutilayotgan balans",
                            value: `${Number(financeData?.pendingPayoutBalance ?? stats.pendingPayoutBalance ?? 0).toLocaleString()} so'm`,
                          },
                        ],
                        columns: [
                          { header: "To'lov ID", type: "integer", value: (pay) => pay.id },
                          { header: "O'tkazma sanasi", type: "date", value: (pay) => pay.paidAt || pay.createdAt },
                          { header: "Hisob davri", type: "text", value: (pay) => pay.periodLabel || "-" },
                          { header: "To'lov usuli", type: "text", value: (pay) => pay.paymentMethod || "-" },
                          { header: "Hujjat №", type: "code", value: (pay) => pay.referenceNumber || "-" },
                          { header: "Izoh", type: "text", value: (pay) => pay.note || "-" },
                          {
                            header: "O'tkazilgan summa (so'm)",
                            type: "currency",
                            sum: true,
                            value: (pay) => Number(pay.amount || 0),
                          },
                        ],
                        rows: payouts,
                      });
                      showToast("Moliyaviy hisobot CSV fayliga eksport qilindi!");
                    }}
                    className="px-3 py-1.5 bg-[#FAF8F5] hover:bg-[#F4ECE2] border border-[#E6DFD6] text-[#4B2510] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Moliya CSV</span>
                  </button>
                </div>
                {payouts.length === 0 ? (
                  <div className="p-8 text-center text-[#8A6D5B]">
                    Hozircha platformadan chiqarilgan to&apos;lovlar tarixi mavjud emas.
                  </div>
                ) : (
                  <>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF8F5] border-b border-[#E6DFD6] text-[#6E5647] font-semibold">
                          <tr>
                            <th className="px-4 py-3">Davr</th>
                            <th className="px-4 py-3">Usul &amp; Hujjat</th>
                            <th className="px-4 py-3">Izoh</th>
                            <th className="px-4 py-3">Sana</th>
                            <th className="px-4 py-3 text-right">Summa</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#F0EAE2]">
                          {payouts.map((pay) => (
                            <tr key={pay.id}>
                              <td className="px-4 py-3 font-semibold text-[#23140B]">{pay.periodLabel}</td>
                              <td className="px-4 py-3 text-[#5D473A]">
                                {pay.paymentMethod} {pay.referenceNumber ? `· #${pay.referenceNumber}` : ""}
                              </td>
                              <td className="px-4 py-3 text-[#6E5647]">{pay.note || "-"}</td>
                              <td className="px-4 py-3 text-[#8A6D5B] tabular-nums">
                                {new Date(pay.paidAt || pay.createdAt).toLocaleDateString("uz-UZ")}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-emerald-700 tabular-nums">
                                +{Number(pay.amount || 0).toLocaleString()} so&apos;m
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="md:hidden divide-y divide-[#F0EAE2]">
                      {payouts.map((pay) => (
                        <div key={pay.id} className="p-3.5 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-[#23140B]">{pay.periodLabel}</span>
                            <span className="font-mono font-bold text-emerald-700 tabular-nums">
                              +{Number(pay.amount || 0).toLocaleString()} so&apos;m
                            </span>
                          </div>
                          <div className="text-[11px] text-[#6E5647]">
                            {pay.paymentMethod} · {new Date(pay.paidAt || pay.createdAt).toLocaleDateString("uz-UZ")}
                          </div>
                          {pay.note && <div className="text-[11px] text-[#8A6D5B]">{pay.note}</div>}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 6. CUSTOMER REVIEWS (MIJOZLAR SHARHLARI) */}
          {section === "reviews" && (
            <div className="space-y-6 text-xs">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 flex flex-col justify-center items-center text-center space-y-2">
                  <div className="text-3xl font-bold text-[#23140B] tabular-nums">
                    {Number(stats.avgRating || restaurant.rating || 4.9).toFixed(1)}
                  </div>
                  <div className="flex items-center gap-1 text-amber-500">
                    {[1, 2, 3, 4, 5].map((starNum) => (
                      <Star
                        key={starNum}
                        className={`w-4 h-4 ${
                          starNum <= Math.round(Number(stats.avgRating || restaurant.rating || 4.9))
                            ? "fill-amber-400 text-amber-500"
                            : "text-[#D8C9B8]"
                        }`}
                      />
                    ))}
                  </div>
                  <div className="text-[#6E5647] font-medium">
                    Jami {partnerReviews.length} ta tasdiqlangan mijoz sharhi
                  </div>
                </div>

                <div className="lg:col-span-2 bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-2.5">
                  <h2 className="text-sm font-bold text-[#23140B]">Baholar Taqsimoti</h2>
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = partnerReviews.filter((r) => Math.round(Number(r.rating || 5)) === star).length;
                    const pct = partnerReviews.length > 0 ? Math.round((count / partnerReviews.length) * 100) : 0;
                    return (
                      <div key={star} className="flex items-center gap-3">
                        <span className="w-8 font-bold text-[#3B1B0B] tabular-nums">{star} ★</span>
                        <div className="flex-1 h-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-full overflow-hidden">
                          <div
                            style={{ width: `${pct}%` }}
                            className="h-full bg-[#4B2510] rounded-full"
                          />
                        </div>
                        <span className="w-12 text-right font-mono text-[#6E5647] tabular-nums">
                          {count} ta
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="bg-white border border-[#E6DFD6] rounded-xl divide-y divide-[#F0EAE2]">
                <div className="px-4 sm:px-5 py-3.5 flex items-center justify-between gap-2 bg-[#FAF8F5]">
                  <h2 className="text-sm font-bold text-[#23140B]">
                    Mijozlar Sharhlari ({partnerReviews.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      downloadProfessionalCsv({
                        filename: `${restaurant?.slug || "hamkor"}-sharhlar-${new Date().toISOString().slice(0, 10)}.csv`,
                        title: `${String(restaurant?.name || "HAMKOR").toUpperCase()} — MIJOZLAR SHARHLARI VA BAHOLARI`,
                        organization: restaurant?.name || "SweetMarket Hamkori",
                        metadata: [
                          {
                            label: "O'rtacha reyting",
                            value: `${Number(stats.avgRating || restaurant?.rating || 4.9).toFixed(1)} / 5`,
                          },
                        ],
                        columns: [
                          { header: "Sana", type: "date", value: (rv) => rv.createdAt },
                          { header: "Mijoz", type: "text", value: (rv) => rv.reviewerName || "Mijoz" },
                          { header: "Mahsulot", type: "text", value: (rv) => rv.productName || "Umumiy xizmat" },
                          { header: "Baho (1-5)", type: "integer", value: (rv) => Number(rv.rating || 5) },
                          { header: "Sharh matni", type: "text", value: (rv) => rv.comment || "-" },
                        ],
                        rows: partnerReviews,
                      });
                      showToast("Sharhlar CSV fayliga eksport qilindi!");
                    }}
                    className="px-3 py-1.5 bg-white hover:bg-[#F4ECE2] border border-[#E6DFD6] text-[#4B2510] font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Sharhlar CSV</span>
                  </button>
                </div>
                {partnerReviews.length === 0 ? (
                  <div className="p-10 text-center text-[#8A6D5B]">
                    Hozircha mijozlardan sharh qoldirilmagan. Buyurtmalar &quot;Yetkazildi&quot; bo&apos;lgach mijozlar baho va izoh qoldirishi mumkin.
                  </div>
                ) : (
                  partnerReviews.map((rv) => (
                    <div key={rv.id} className="p-4 sm:p-5 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-[#23140B]">{rv.reviewerName || "Mijoz"}</span>
                          {rv.productName && (
                            <span className="px-2 py-0.5 rounded bg-[#FAF8F5] border border-[#E6DFD6] text-[10.5px] font-medium text-[#5D473A]">
                              {rv.productName}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="inline-flex items-center gap-0.5 text-amber-500 font-bold tabular-nums">
                            {Array.from({ length: Number(rv.rating || 5) }).map((_, i) => (
                              <Star key={i} className="w-3.5 h-3.5 fill-amber-400 text-amber-500" />
                            ))}
                          </span>
                          <span className="text-[11px] text-[#8A6D5B] tabular-nums">
                            {new Date(rv.createdAt).toLocaleDateString("uz-UZ")}
                          </span>
                        </div>
                      </div>
                      {rv.comment && <p className="text-[#3B1B0B] leading-relaxed">{rv.comment}</p>}
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 3.5 READY-MADE CAKE CUSTOMIZATION REQUESTS (TAYYOR TORT TAHRIRI) */}
          {section === "readyRequests" && (
            <div className="space-y-4">
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {[
                    {
                      id: "all",
                      label: `Barchasi (${readyCakeRequests.length})`,
                    },
                    {
                      id: "pending",
                      label: `Yangi (${readyCakeRequests.filter((r) => r.status === "pending").length})`,
                    },
                    {
                      id: "quoted",
                      label: `Narx berilgan (${readyCakeRequests.filter((r) => r.status === "quoted").length})`,
                    },
                    {
                      id: "accepted",
                      label: `Tasdiqlangan / Jarayonda (${readyCakeRequests.filter((r) =>
                        ["accepted", "preparing", "delivering", "completed"].includes(r.status)
                      ).length})`,
                    },
                    {
                      id: "rejected",
                      label: `Rad etilgan (${readyCakeRequests.filter((r) => r.status === "rejected").length})`,
                    },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setReadyReqFilter(tab.id as any)}
                      className={`px-3 py-1.5 rounded-lg font-semibold border cursor-pointer ${
                        readyReqFilter === tab.id
                          ? "bg-[#4B2510] text-white border-[#4B2510]"
                          : "bg-[#FAF8F5] text-[#5D473A] border-[#E6DFD6]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                <div className="text-[11px] text-[#6E5647]">
                  Mijozlar tayyor tortni kimga yasatish, yozuv va yetkazish so&apos;rovi yuborgan.
                </div>
              </div>

              {filteredReadyRequests.length === 0 ? (
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-10 text-center text-xs text-[#8A6D5B]">
                  Ushbu bo&apos;limda tayyor tort tahrirlash arizalari hozircha yo&apos;q.
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  {filteredReadyRequests.map((reqItem) => {
                    const priceVal =
                      readyReqPrices[reqItem.id] ??
                      String(reqItem.quotedPrice ?? reqItem.productBasePrice ?? 150000);
                    const prepVal =
                      readyReqPreps[reqItem.id] ?? reqItem.partnerPrepTime ?? "2–3 soat";
                    const noteVal = readyReqNotes[reqItem.id] ?? reqItem.partnerNote ?? "";
                    const isBusy = respondingReadyReqId === reqItem.id;

                    return (
                      <div
                        key={reqItem.id}
                        className="bg-white border border-[#E6DFD6] rounded-xl p-4 space-y-3"
                      >
                        <div className="flex items-start gap-3">
                          {reqItem.productImage && (
                            <img
                              src={reqItem.productImage}
                              alt={reqItem.productName || "Tort"}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-xl object-cover border border-[#E6DFD6] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] text-[#8A6D5B]">
                                Ariza #{reqItem.id}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded border text-[10.5px] font-bold ${
                                  reqItem.status === "pending"
                                    ? "bg-amber-50 text-amber-800 border-amber-200"
                                    : reqItem.status === "quoted"
                                    ? "bg-sky-50 text-sky-800 border-sky-200"
                                    : reqItem.status === "rejected"
                                    ? "bg-rose-50 text-rose-700 border-rose-200"
                                    : "bg-emerald-50 text-emerald-700 border-emerald-200"
                                }`}
                              >
                                {reqItem.status === "pending"
                                  ? "Yangi so'rov"
                                  : reqItem.status === "quoted"
                                  ? "Narx yuborilgan"
                                  : reqItem.status === "accepted"
                                  ? "Mijoz tasdiqlagan"
                                  : reqItem.status === "preparing"
                                  ? "Tayyorlanmoqda"
                                  : reqItem.status === "delivering"
                                  ? "Yo'lda"
                                  : reqItem.status === "completed"
                                  ? "Yakunlandi"
                                  : "Rad etilgan"}
                              </span>
                            </div>
                            <h4 className="font-bold text-[#23140B] text-sm truncate">
                              {reqItem.productName || `Mahsulot #${reqItem.productId}`}
                            </h4>
                            <div className="text-[#4B2510] font-semibold">
                              Kimga yasatiladi: {reqItem.recipientFor}
                            </div>
                          </div>
                        </div>

                        <div className="p-3 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] space-y-1.5 text-[11.5px]">
                          {reqItem.customInscription && (
                            <div>
                              <span className="font-semibold text-[#3B1B0B]">Tort ustiga yozuv:</span>{" "}
                              <span className="italic">{reqItem.customInscription}</span>
                            </div>
                          )}
                          {(reqItem.flavorNote || reqItem.sizeWeightNote) && (
                            <div className="text-[#5D473A]">
                              {reqItem.flavorNote ? `Ta'm: ${reqItem.flavorNote}` : ""}
                              {reqItem.flavorNote && reqItem.sizeWeightNote ? " · " : ""}
                              {reqItem.sizeWeightNote ? `Vazn/Hajm: ${reqItem.sizeWeightNote}` : ""}
                            </div>
                          )}
                          <div>
                            <span className="font-semibold text-[#3B1B0B]">Tahrir istagi:</span>{" "}
                            {reqItem.changesRequested}
                          </div>
                          <div className="pt-1 border-t border-[#E6DFD6] flex flex-wrap items-center justify-between gap-2">
                            <span>
                              {reqItem.deliveryRequested
                                ? `🚚 Yetkazish: ${reqItem.deliveryAddress || "-"} (${reqItem.deliveryPhone || "-"})`
                                : "🏪 Mijoz o'zi olib ketadi"}
                            </span>
                            {reqItem.latitude != null && reqItem.longitude != null && (
                              <a
                                href={`https://www.google.com/maps?q=${reqItem.latitude},${reqItem.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-bold text-[#4B2510] hover:underline"
                              >
                                <Navigation className="w-3 h-3" />
                                <span>Xarita</span>
                              </a>
                            )}
                          </div>
                        </div>

                        {/* Partner Pricing / Status Controls */}
                        {reqItem.status !== "rejected" && reqItem.status !== "completed" && (
                          <div className="space-y-2 pt-1">
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10.5px] font-semibold text-[#6E5647] mb-0.5">
                                  Yakuniy narx (so&apos;m)
                                </label>
                                <input
                                  type="number"
                                  min={1000}
                                  value={priceVal}
                                  onChange={(e) =>
                                    setReadyReqPrices((prev) => ({
                                      ...prev,
                                      [reqItem.id]: e.target.value,
                                    }))
                                  }
                                  className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono font-bold tabular-nums"
                                />
                              </div>
                              <div>
                                <label className="block text-[10.5px] font-semibold text-[#6E5647] mb-0.5">
                                  Tayyorlash vaqti
                                </label>
                                <input
                                  value={prepVal}
                                  onChange={(e) =>
                                    setReadyReqPreps((prev) => ({
                                      ...prev,
                                      [reqItem.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="2–3 soat"
                                  className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                                />
                              </div>
                            </div>
                            <input
                              value={noteVal}
                              onChange={(e) =>
                                setReadyReqNotes((prev) => ({
                                  ...prev,
                                  [reqItem.id]: e.target.value,
                                }))
                              }
                              placeholder="Mijozga izoh (ixtiyoriy)..."
                              className="w-full px-2.5 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                            />
                            <div className="flex flex-wrap items-center gap-1.5 pt-1">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRespondReadyCakeRequest(reqItem.id, "quote")}
                                className="px-3 py-1.5 rounded-lg bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Narx yuborish
                              </button>
                              {["accepted", "quoted", "preparing"].includes(reqItem.status) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRespondReadyCakeRequest(reqItem.id, "preparing")}
                                  className="px-2.5 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-800 font-semibold cursor-pointer"
                                >
                                  Tayyorlanmoqda
                                </button>
                              )}
                              {["accepted", "preparing"].includes(reqItem.status) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRespondReadyCakeRequest(reqItem.id, "delivering")}
                                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 font-semibold cursor-pointer"
                                >
                                  Yo&apos;lga chiqdi
                                </button>
                              )}
                              {["preparing", "delivering"].includes(reqItem.status) && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleRespondReadyCakeRequest(reqItem.id, "completed")}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold cursor-pointer"
                                >
                                  Yakunlandi ✓
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleRespondReadyCakeRequest(reqItem.id, "reject")}
                                className="px-2.5 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer ml-auto"
                              >
                                Rad etish
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 5. SYSTEMS, PICKUP POINT, AI CAKE TOGGLE & REAL MAP LOCATION (TIZIMLAR) */}
          {section === "systems" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await partnerFetch("/api/partner/portal/systems", {
                      method: "PATCH",
                      body: JSON.stringify({
                        workingHours: systemsForm.workingHours,
                        isAcceptingOrders: systemsForm.isAcceptingOrders,
                        acceptsCustomAiCakes: systemsForm.acceptsCustomAiCakes,
                        minOrderAmount: Number(systemsForm.minOrderAmount || 0),
                        prepCapacity: Number(systemsForm.prepCapacity || 15),
                        phone: systemsForm.phone,
                        address: systemsForm.address,
                        pickupAddressNote: systemsForm.pickupAddressNote,
                        latitude: systemsForm.latitude,
                        longitude: systemsForm.longitude,
                        selfDeliveryEnabled: systemsForm.selfDeliveryEnabled,
                        customDeliveryHoursMin: Number(systemsForm.customDeliveryHoursMin || 3),
                        specialties: systemsForm.specialtiesText
                          .split(",")
                          .map((s) => s.trim())
                          .filter(Boolean),
                      }),
                    });
                    showToast("Tizim, AI tort huquqi va xarita lokatsiyasi saqlandi!");
                    await refreshWorkspace(true);
                  } catch (err: any) {
                    showToast(err.message);
                  }
                }}
                className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4"
              >
                <h2 className="text-sm font-bold text-[#23140B]">
                  Do&apos;kon Ish Rejimi, AI Maxsus Tortlar va Xarita Manzili
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center justify-between p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer">
                    <div className="pr-2">
                      <div className="font-bold text-[#23140B]">Zakazlarni qabul qilish</div>
                      <div className="text-[10.5px] text-[#6E5647]">
                        Yopilganda zakaz to&apos;xtaydi
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={systemsForm.isAcceptingOrders}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, isAcceptingOrders: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#4B2510]"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 bg-emerald-50/70 border border-emerald-200 rounded-lg cursor-pointer">
                    <div className="pr-2">
                      <div className="font-bold text-emerald-950">AI Maxsus Tortlar</div>
                      <div className="text-[10.5px] text-emerald-800">
                        AI buyurtmalarni bajaramiz (On/Off)
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={systemsForm.acceptsCustomAiCakes}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, acceptsCustomAiCakes: e.target.checked }))
                      }
                      className="w-4 h-4 accent-emerald-700"
                    />
                  </label>

                  <label className="flex items-center justify-between p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer">
                    <div className="pr-2">
                      <div className="font-bold text-[#23140B]">O&apos;zimiz yetkazamiz</div>
                      <div className="text-[10.5px] text-[#6E5647]">
                        Vaqtli yetkazish xizmati
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={systemsForm.selfDeliveryEnabled}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, selfDeliveryEnabled: e.target.checked }))
                      }
                      className="w-4 h-4 accent-[#4B2510]"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Ish vaqti</label>
                    <input
                      value={systemsForm.workingHours}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, workingHours: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Minimal buyurtma (so&apos;m)
                    </label>
                    <input
                      type="number"
                      value={systemsForm.minOrderAmount}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, minOrderAmount: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Kunlik quvvat
                    </label>
                    <input
                      type="number"
                      value={systemsForm.prepCapacity}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, prepCapacity: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Min tayyorlash (soat)
                    </label>
                    <input
                      type="number"
                      min={adminStandard.selfDeliveryMinHours}
                      max={Math.max(24, adminStandard.selfDeliveryMaxDays * 24)}
                      value={systemsForm.customDeliveryHoursMin}
                      onChange={(e) =>
                        setSystemsForm((p) => ({ ...p, customDeliveryHoursMin: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Aloqa telefoni</label>
                    <input
                      value={systemsForm.phone}
                      onChange={(e) => setSystemsForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">
                    Do&apos;kon / Sex Rasmiy Manzili
                  </label>
                  <input
                    value={systemsForm.address}
                    onChange={(e) => setSystemsForm((p) => ({ ...p, address: e.target.value }))}
                    placeholder="Masalan: Toshkent sh., Chilonzor tumani, Bunyodkor 12"
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">
                    Manzil Izohi / Mo&apos;ljal (Olib ketish va kuryer uchun)
                  </label>
                  <input
                    value={systemsForm.pickupAddressNote}
                    onChange={(e) =>
                      setSystemsForm((p) => ({ ...p, pickupAddressNote: e.target.value }))
                    }
                    placeholder="Masalan: Chilonzor metro yonida, 1-qavat qandolatxona, ko'k eshik"
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>

                <div className="space-y-2 p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6]">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#3B1B0B] flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#4B2510]" />
                      <span>Haqiqiy Xarita Lokatsiyasi (Sayt orqali belgilash)</span>
                    </span>
                    <span className="text-[10.5px] font-mono text-[#6E5647]">
                      {systemsForm.latitude != null && systemsForm.longitude != null
                        ? `${systemsForm.latitude.toFixed(5)}, ${systemsForm.longitude.toFixed(5)}`
                        : "Hali nuqta qo'yilmagan"}
                    </span>
                  </div>
                  <RealInteractiveMap
                    mode="pick"
                    heightClass="h-[260px]"
                    latitude={systemsForm.latitude}
                    longitude={systemsForm.longitude}
                    label={restaurant?.name}
                    addressNote={systemsForm.pickupAddressNote || systemsForm.address}
                    onSelectLocation={({ latitude, longitude, address }) =>
                      setSystemsForm((p) => ({
                        ...p,
                        latitude,
                        longitude,
                        address: address && !p.address ? address : p.address,
                      }))
                    }
                  />
                  <p className="text-[10.5px] text-[#6E5647]">
                    💡 Telegram Botdagi <span className="font-mono font-semibold">/partner</span> bo&apos;limidan{" "}
                    <strong>&quot;Do&apos;kon lokatsiyasini ulash (Xarita)&quot;</strong> tugmasi orqali ham jonli GPS lokatsiyangizni yuborishingiz mumkin.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">
                    Ixtisoslik teglari (AI moslash uchun)
                  </label>
                  <input
                    value={systemsForm.specialtiesText}
                    onChange={(e) =>
                      setSystemsForm((p) => ({ ...p, specialtiesText: e.target.value }))
                    }
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>

                <button
                  type="submit"
                  className="px-5 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer"
                >
                  Sozlamalar va Lokatsiyani Saqlash
                </button>
              </form>

              <div className="space-y-6">
                {/* Admin Delivery Standard Card */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#4B2510]" />
                    <h2 className="text-sm font-bold text-[#23140B]">
                      Yetkazish va Olib Ketish Standarti (Admin tomonidan belgilangan)
                    </h2>
                  </div>
                  <div className="grid grid-cols-2 gap-3 tabular-nums">
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <div className="text-[11px] text-[#8A6D5B]">Tayyor tort / Maxsus AI tort</div>
                      <div className="font-bold text-[#23140B] mt-0.5">
                        {adminStandard.readyCakeMinMinutes ?? 45} daqiqa / {adminStandard.selfDeliveryMinHours}–{adminStandard.selfDeliveryStandardHoursMax} soat
                      </div>
                    </div>
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <div className="text-[11px] text-[#8A6D5B]">Oldindan zakaz (max)</div>
                      <div className="font-bold text-[#23140B] mt-0.5">
                        {adminStandard.selfDeliveryMaxDays} kungacha
                      </div>
                    </div>
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                      <div className="text-[11px] text-[#8A6D5B]">Vaqtli yetkazish tarifi</div>
                      <div className="font-bold text-[#23140B] mt-0.5">
                        {adminStandard.scheduledDeliveryFee.toLocaleString()} so&apos;m
                      </div>
                    </div>
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <div className="text-[11px] text-emerald-700">Mijozga olib ketish bonusi</div>
                      <div className="font-bold text-emerald-900 mt-0.5">
                        +{adminStandard.pickupBonusAmount.toLocaleString()} so&apos;m sovg&apos;a
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#6E5647]">
                    Faol vaqt oraliqlari:{" "}
                    <span className="font-semibold text-[#23140B] tabular-nums">
                      {adminStandard.selfDeliveryTimeSlots.join(" · ")}
                    </span>
                  </div>
                </div>

                {/* Session & Portal Link Card */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                  <h2 className="text-sm font-bold text-[#23140B]">
                    Kabinet Havolasi va Cookie Sessiyasi
                  </h2>
                  <div className="space-y-2.5 text-[#5D473A]">
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#8A6D5B]">Shaxsiy kabinet havolasi</div>
                        <div className="font-mono font-semibold text-[#23140B] truncate">
                          {portalUrl}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(portalUrl);
                          showToast("Kabinet havolasi nusxalandi!");
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>Nusxa</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                        <div className="text-[11px] text-[#8A6D5B]">Hamkor Login</div>
                        <div className="font-mono font-bold text-[#23140B] mt-0.5">
                          {restaurant.loginUsername || "-"}
                        </div>
                      </div>
                      <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg">
                        <div className="text-[11px] text-[#8A6D5B]">Oxirgi kirish vaqti</div>
                        <div className="font-mono text-[#23140B] mt-0.5 tabular-nums">
                          {restaurant.lastLoginAt
                            ? new Date(restaurant.lastLoginAt).toLocaleString("uz-UZ")
                            : "Hozir"}
                        </div>
                      </div>
                    </div>
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 flex items-center gap-2">
                      <Clock className="w-4 h-4 shrink-0" />
                      <span>
                        Kirish sessiyasi xavfsiz HttpOnly cookie orqali himoyalangan (14 kun saqlanadi).
                      </span>
                    </div>
                  </div>
                </div>

                {/* Custom Domain & Eskiz DNS Status Card */}
                <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Globe className="w-4 h-4 text-sky-700" />
                      <h2 className="text-sm font-bold text-[#23140B]">
                        Shaxsiy Domain (Eskiz DNS)
                      </h2>
                    </div>
                    {restaurant.customDomain && (
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10.5px] font-bold border ${
                          restaurant.customDomainStatus === "active"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : restaurant.customDomainStatus === "failed"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        {restaurant.customDomainStatus === "active"
                          ? "DNS Faol ✓"
                          : restaurant.customDomainStatus === "failed"
                          ? "DNS Xato"
                          : "DNS Kutilmoqda"}
                      </span>
                    )}
                  </div>

                  {restaurant.customDomain ? (
                    <div className="space-y-3 text-xs">
                      <div className="p-3 bg-sky-50/70 border border-sky-200 rounded-lg flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-[11px] text-sky-800 font-semibold">
                            Ulangan shaxsiy domen
                          </div>
                          <a
                            href={toSafeHref(`https://${restaurant.customDomain}`) || "#"}
                            target="_blank"
                            rel="noreferrer"
                            className="font-mono font-bold text-sm text-sky-950 hover:underline inline-flex items-center gap-1"
                          >
                            <span>https://{restaurant.customDomain}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        </div>
                        <button
                          type="button"
                          disabled={isVerifyingDomain}
                          onClick={async () => {
                            setIsVerifyingDomain(true);
                            try {
                              const res = await partnerFetch("/api/partner/portal/verify-domain", {
                                method: "POST",
                              });
                              if (res.restaurant) setRestaurant(res.restaurant);
                              setDomainCheckResult(res.verification || null);
                              showToast(res.verification?.diagnosticUz || "DNS tekshirildi");
                            } catch (err: any) {
                              showToast(err.message);
                            } finally {
                              setIsVerifyingDomain(false);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 ${isVerifyingDomain ? "animate-spin" : ""}`}
                          />
                          <span>DNS ni tekshirish</span>
                        </button>
                      </div>

                      <div className="space-y-1.5">
                        <div className="text-[11px] font-semibold text-[#6E5647]">
                          Asosiy sahifa (/) ochilish rejimi:
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          {[
                            {
                              id: "storefront",
                              label: "Mahsulot Vitrinasi (+ /kabinet)",
                            },
                            {
                              id: "cabinet",
                              label: "To'g'ridan-to'g'ri Kabinet",
                            },
                          ].map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={async () => {
                                try {
                                  const res = await partnerFetch("/api/partner/portal/systems", {
                                    method: "PATCH",
                                    body: JSON.stringify({ customDomainTargetMode: opt.id }),
                                  });
                                  if (res.restaurant) setRestaurant(res.restaurant);
                                  showToast("Domain ochilish rejimi yangilandi!");
                                } catch (err: any) {
                                  showToast(err.message);
                                }
                              }}
                              className={`py-2 px-3 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                (restaurant.customDomainTargetMode || "storefront") === opt.id
                                  ? "bg-[#4B2510] text-white border-[#4B2510]"
                                  : "bg-[#FAF8F5] text-[#3B1B0B] border-[#E6DFD6]"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {(domainCheckResult?.diagnosticUz || restaurant.customDomainLastError) && (
                        <div className="p-2.5 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] text-[11px] text-[#3B1B0B]">
                          {domainCheckResult?.diagnosticUz || restaurant.customDomainLastError}
                        </div>
                      )}

                      {Array.isArray(restaurant.customDomainDnsGuide?.records) && (
                        <div className="border border-[#E6DFD6] rounded-lg overflow-hidden">
                          <div className="bg-[#FAF8F5] px-3 py-2 text-[11px] font-bold text-[#3B1B0B] border-b border-[#E6DFD6]">
                            Eskiz.uz DNS jadvali
                          </div>
                          <div className="divide-y divide-[#EFE8DF]">
                            {restaurant.customDomainDnsGuide.records.map((rec: any, idx: number) => (
                              <div
                                key={idx}
                                className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="px-1.5 py-0.5 rounded bg-[#23140B] text-white font-mono font-bold text-[10px]">
                                    {rec.type}
                                  </span>
                                  <code className="font-mono font-bold text-[#23140B]">
                                    {rec.host}
                                  </code>
                                  <span className="text-[#8A6D5B]">→</span>
                                  <code className="font-mono text-sky-900 break-all">
                                    {rec.value}
                                  </code>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(rec.value);
                                    showToast(`Qiymat nusxalandi: ${rec.value}`);
                                  }}
                                  className="px-2 py-0.5 rounded bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] text-[10.5px] font-semibold cursor-pointer"
                                >
                                  Nusxa
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg text-[11.5px] text-[#6E5647]">
                      Hozircha shaxsiy domain (masalan: <span className="font-mono">shop.brendingiz.uz</span>) ulanmagan.
                      Admin panelda Hamkorlar bo&apos;limidan domeningizni biriktirib, Eskiz DNS yozuvlarini sozlash mumkin.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* 6. PARTNER PROFILE, LEGAL/TAX REQUISITES, TELEGRAM AUTH & 2FA OTP SECURITY */}
          {section === "profile" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
              {/* Card 1: Owner & Official Legal / Tax Details (for PDF Receipts) */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setIsSavingProfile(true);
                  try {
                    const res = await partnerFetch("/api/partner/portal/profile", {
                      method: "PATCH",
                      body: JSON.stringify({
                        ...profileForm,
                        vatRate: Number(profileForm.vatRate || 0),
                      }),
                    });
                    if (res.restaurant) setRestaurant(res.restaurant);
                    showToast("Hamkor profili va yuridik rekvizitlar saqlandi!");
                  } catch (err: any) {
                    showToast(err.message);
                  } finally {
                    setIsSavingProfile(false);
                  }
                }}
                className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE2] pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#23140B] flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-[#4B2510]" />
                      <span>Shaxsiy Profil va Yuridik Rekvizitlar</span>
                    </h2>
                    <p className="text-[11px] text-[#6E5647] mt-0.5">
                      Ushbu ma&apos;lumotlar qonuniy PDF fiskal cheklarda avtomatik chop etiladi.
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold shrink-0 ${
                      restaurant.stirInn && restaurant.legalName
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {restaurant.stirInn && restaurant.legalName ? "Chek uchun tayyor ✓" : "STIR kiritilmagan"}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Rahbar / Mas&apos;ul F.I.Sh.
                    </label>
                    <input
                      value={profileForm.ownerName}
                      onChange={(e) => setProfileForm((p) => ({ ...p, ownerName: e.target.value }))}
                      placeholder="Masalan: Karimov Dilshod"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Shaxsiy telefon</label>
                    <input
                      value={profileForm.ownerPhone}
                      onChange={(e) => setProfileForm((p) => ({ ...p, ownerPhone: e.target.value }))}
                      placeholder="+998 90 123 45 67"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">
                    Yuridik shaxs nomi (MChJ / YaTT)
                  </label>
                  <input
                    value={profileForm.legalName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, legalName: e.target.value }))}
                    placeholder='Masalan: "Zira Qandolat" MChJ yoki YaTT Aliyev'
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      STIR (INN) / JSHSHIR
                    </label>
                    <input
                      value={profileForm.stirInn}
                      onChange={(e) =>
                        setProfileForm((p) => ({
                          ...p,
                          stirInn: e.target.value.replace(/\D/g, "").slice(0, 14),
                        }))
                      }
                      placeholder="305123456"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Bank MFO (5 raqam)</label>
                    <input
                      value={profileForm.mfo}
                      onChange={(e) =>
                        setProfileForm((p) => ({
                          ...p,
                          mfo: e.target.value.replace(/\D/g, "").slice(0, 5),
                        }))
                      }
                      placeholder="00421"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">QQS Stavkasi</label>
                    <select
                      value={profileForm.vatRate}
                      onChange={(e) => setProfileForm((p) => ({ ...p, vatRate: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-medium"
                    >
                      <option value="0">0% (QQSsiz / YaTT)</option>
                      <option value="12">12% (QQS to&apos;lovchi)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Hisob raqami (H/R)
                    </label>
                    <input
                      value={profileForm.bankAccount}
                      onChange={(e) =>
                        setProfileForm((p) => ({
                          ...p,
                          bankAccount: e.target.value.replace(/\s+/g, "").slice(0, 28),
                        }))
                      }
                      placeholder="20208000..."
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Fiskal Kassa / Terminal ID
                    </label>
                    <input
                      value={profileForm.fiscalTerminalId}
                      onChange={(e) =>
                        setProfileForm((p) => ({ ...p, fiscalTerminalId: e.target.value }))
                      }
                      placeholder="UZ-OFD-00124"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Do&apos;kon telefoni</label>
                    <input
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">Yuridik manzil</label>
                    <input
                      value={profileForm.address}
                      onChange={(e) => setProfileForm((p) => ({ ...p, address: e.target.value }))}
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSavingProfile}
                  className="px-5 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isSavingProfile ? "Saqlanmoqda..." : "Profil va Rekvizitlarni Saqlash"}
                </button>
              </form>

              {/* Card 2: Login & Password Management */}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (credForm.newPassword && credForm.newPassword !== credForm.confirmPassword) {
                    showToast("Yangi parol va tasdiqlash bir xil emas!");
                    return;
                  }
                  setIsSavingCreds(true);
                  try {
                    const res = await partnerFetch("/api/partner/portal/security/credentials", {
                      method: "POST",
                      body: JSON.stringify({
                        loginUsername: credForm.loginUsername.trim(),
                        currentPassword: credForm.currentPassword || undefined,
                        newPassword: credForm.newPassword || undefined,
                      }),
                    });
                    if (res.restaurant) setRestaurant(res.restaurant);
                    setCredForm((p) => ({
                      ...p,
                      currentPassword: "",
                      newPassword: "",
                      confirmPassword: "",
                    }));
                    showToast("Hamkor login va paroli yangilandi!");
                  } catch (err: any) {
                    showToast(err.message);
                  } finally {
                    setIsSavingCreds(false);
                  }
                }}
                className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4"
              >
                <div className="border-b border-[#F0EAE2] pb-3">
                  <h2 className="text-sm font-bold text-[#23140B] flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-[#4B2510]" />
                    <span>Login va Parolni Boshqarish</span>
                  </h2>
                  <p className="text-[11px] text-[#6E5647] mt-0.5">
                    Admin parolisiz o&apos;zingizning shaxsiy loginingiz va parolingizni o&apos;rnating yoki yangilang.
                  </p>
                </div>

                <div>
                  <label className="block font-semibold text-[#3B1B0B] mb-1">Hamkor Login</label>
                  <input
                    required
                    minLength={3}
                    value={credForm.loginUsername}
                    onChange={(e) =>
                      setCredForm((p) => ({
                        ...p,
                        loginUsername: e.target.value.toLowerCase().replace(/[^a-z0-9_.-]/g, ""),
                      }))
                    }
                    placeholder="masalan: zira_qandolat"
                    className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-mono"
                  />
                </div>

                {restaurant.hasLoginCredentials && (
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Amaldagi parol (tasdiqlash uchun)
                    </label>
                    <input
                      required
                      type="password"
                      value={credForm.currentPassword}
                      onChange={(e) =>
                        setCredForm((p) => ({ ...p, currentPassword: e.target.value }))
                      }
                      placeholder="••••••••"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Yangi parol {!restaurant.hasLoginCredentials ? "(majburiy)" : "(ixtiyoriy)"}
                    </label>
                    <input
                      type="password"
                      minLength={8}
                      required={!restaurant.hasLoginCredentials}
                      value={credForm.newPassword}
                      onChange={(e) => setCredForm((p) => ({ ...p, newPassword: e.target.value }))}
                      placeholder="Kamida 8 belgi (harf + raqam)"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#3B1B0B] mb-1">
                      Yangi parolni tasdiqlang
                    </label>
                    <input
                      type="password"
                      minLength={8}
                      required={Boolean(credForm.newPassword)}
                      value={credForm.confirmPassword}
                      onChange={(e) =>
                        setCredForm((p) => ({ ...p, confirmPassword: e.target.value }))
                      }
                      placeholder="Parolni qayta kiriting"
                      className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                  </div>
                </div>

                <div className="p-3 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg text-[11px] text-[#5D473A] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[#4B2510] shrink-0" />
                  <span>
                    Parol serverda xavfsiz tuzlangan xesh ko&apos;rinishida saqlanadi. 5 marta xato kiritilsa,
                    hisob 15 daqiqa bloklanadi.
                  </span>
                </div>

                <button
                  type="submit"
                  disabled={isSavingCreds}
                  className="px-5 py-2.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isSavingCreds ? "Yangilanmoqda..." : "Login va Parolni Saqlash"}
                </button>
              </form>

              {/* Card 3: Telegram Bot & Telegram Auth Linking */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE2] pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#23140B] flex items-center gap-2">
                      <Send className="w-4 h-4 text-sky-600" />
                      <span>Telegram Bot va Telegram Auth</span>
                    </h2>
                    <p className="text-[11px] text-[#6E5647] mt-0.5">
                      Login esdan chiqsa tiklash, kirish OTP kodlari va parolsiz tezkor kirish uchun bog&apos;lang.
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold shrink-0 ${
                      restaurant.hasTelegramLinked
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-amber-50 text-amber-800 border-amber-200"
                    }`}
                  >
                    {restaurant.hasTelegramLinked ? "Ulangan ✓" : "Ulanmagan"}
                  </span>
                </div>

                {restaurant.hasTelegramLinked && !tgLinkSession && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-bold text-emerald-900">
                        Telegram hisob bog&apos;langan
                      </div>
                      <span className="font-mono text-[11px] text-emerald-800">
                        {restaurant.partnerTelegramUsername
                          ? `@${restaurant.partnerTelegramUsername}`
                          : `ID: ${restaurant.ownerTelegramId}`}
                      </span>
                    </div>
                    <p className="text-[11px] text-emerald-800">
                      Endi kirishda <b>Telegram Auth</b> orqali 1 bosishda kirishingiz, login/parolni
                      tiklashingiz va kirish OTP kodlarini botda olishingiz mumkin.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={isCreatingTgLink}
                        onClick={async () => {
                          setIsCreatingTgLink(true);
                          try {
                            const res = await partnerFetch(
                              "/api/partner/portal/security/telegram/link/create",
                              { method: "POST" }
                            );
                            setTgLinkSession(res);
                          } catch (err: any) {
                            showToast(err.message);
                          } finally {
                            setIsCreatingTgLink(false);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-semibold hover:bg-emerald-100 cursor-pointer"
                      >
                        Boshqa Telegramga o&apos;zgartirish
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await partnerFetch(
                              "/api/partner/portal/security/telegram/unlink",
                              { method: "POST" }
                            );
                            if (res.restaurant) setRestaurant(res.restaurant);
                            showToast("Telegram hisobi kabinetdan uzildi.");
                          } catch (err: any) {
                            showToast(err.message);
                          }
                        }}
                        className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer"
                      >
                        Telegram&apos;ni uzish
                      </button>
                    </div>
                  </div>
                )}

                {tgLinkSession ? (
                  <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] space-y-3 text-center">
                    <div className="text-[11px] font-semibold text-[#5D473A]">
                      Quyidagi tugma orqali botga kiring yoki kodni botga yuboring:
                    </div>
                    <div className="font-mono text-2xl font-bold tracking-[0.25em] text-[#4B2510]">
                      {tgLinkSession.code}
                    </div>
                    {tgLinkSession.deepLink && (
                      <a
                        href={tgLinkSession.deepLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Telegram Botda Bog&apos;lash</span>
                      </a>
                    )}
                    <p className="text-[11px] text-[#8A6D5B]">
                      Botda tasdiqlashingiz bilan avtomatik ulanadi...
                    </p>
                    <button
                      type="button"
                      onClick={() => setTgLinkSession(null)}
                      className="text-[11px] font-semibold text-[#5D473A] hover:underline cursor-pointer"
                    >
                      Bekor qilish
                    </button>
                  </div>
                ) : (
                  !restaurant.hasTelegramLinked && (
                    <button
                      type="button"
                      disabled={isCreatingTgLink}
                      onClick={async () => {
                        setIsCreatingTgLink(true);
                        try {
                          const res = await partnerFetch(
                            "/api/partner/portal/security/telegram/link/create",
                            { method: "POST" }
                          );
                          setTgLinkSession(res);
                        } catch (err: any) {
                          showToast(err.message);
                        } finally {
                          setIsCreatingTgLink(false);
                        }
                      }}
                      className="w-full py-2.5 px-4 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                      <span>
                        {isCreatingTgLink ? "Havola tayyorlanmoqda..." : "Telegram Hisobni Ulash"}
                      </span>
                    </button>
                  )
                )}
              </div>

              {/* Card 4: 2FA OTP Protection (Telegram Bot OTP & Authenticator TOTP) */}
              <div className="bg-white border border-[#E6DFD6] rounded-xl p-5 space-y-4">
                <div className="flex items-start justify-between gap-3 border-b border-[#F0EAE2] pb-3">
                  <div>
                    <h2 className="text-sm font-bold text-[#23140B] flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-[#4B2510]" />
                      <span>2FA / OTP Himoya Sozlamalari</span>
                    </h2>
                    <p className="text-[11px] text-[#6E5647] mt-0.5">
                      Login va parol terilgandan keyin Telegram bot yoki Authenticator ilovadan 6 xonali kod so&apos;raladi.
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold shrink-0 ${
                      restaurant.partnerOtpEnabled
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-[#FAF8F5] text-[#6E5647] border-[#E6DFD6]"
                    }`}
                  >
                    {restaurant.partnerOtpEnabled
                      ? `Faol (${restaurant.partnerOtpMethod || "telegram"})`
                      : "O'chirilgan"}
                  </span>
                </div>

                {/* OTP Method Controls */}
                <div className="space-y-2.5">
                  <div className="text-[11px] font-semibold text-[#3B1B0B]">
                    Tezkor OTP usulini tanlang:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {[
                      {
                        id: "telegram",
                        title: "Telegram Bot OTP",
                        desc: "Kirishda botga kod boradi",
                        disabled: !restaurant.hasTelegramLinked,
                      },
                      {
                        id: "totp",
                        title: "Authenticator",
                        desc: "Google Auth / Authy",
                        disabled: !restaurant.hasTotpConfigured,
                      },
                      {
                        id: "both",
                        title: "Ikkalasi ham",
                        desc: "Telegram yoki Ilova",
                        disabled: !restaurant.hasTelegramLinked || !restaurant.hasTotpConfigured,
                      },
                    ].map((opt) => {
                      const active =
                        restaurant.partnerOtpEnabled && restaurant.partnerOtpMethod === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isUpdatingOtpConfig || opt.disabled}
                          onClick={async () => {
                            setIsUpdatingOtpConfig(true);
                            try {
                              const res = await partnerFetch("/api/partner/portal/security/otp/config", {
                                method: "POST",
                                body: JSON.stringify({ enabled: true, method: opt.id }),
                              });
                              if (res.restaurant) setRestaurant(res.restaurant);
                              showToast(`2FA OTP (${opt.title}) yoqildi!`);
                            } catch (err: any) {
                              showToast(err.message);
                            } finally {
                              setIsUpdatingOtpConfig(false);
                            }
                          }}
                          className={`p-2.5 rounded-lg border text-left transition cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                            active
                              ? "bg-[#4B2510] text-white border-[#4B2510]"
                              : "bg-[#FAF8F5] text-[#23140B] border-[#E6DFD6] hover:bg-[#F4ECE2]"
                          }`}
                        >
                          <div className="font-bold">{opt.title}</div>
                          <div className={`text-[10px] ${active ? "text-amber-100" : "text-[#8A6D5B]"}`}>
                            {opt.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Authenticator TOTP QR Setup */}
                <div className="p-3.5 rounded-xl bg-[#FAF8F5] border border-[#E6DFD6] space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="font-bold text-[#23140B]">
                        Google Authenticator / Authy (TOTP)
                      </div>
                      <div className="text-[11px] text-[#6E5647]">
                        {restaurant.hasTotpConfigured
                          ? "Authenticator kaliti ulangan ✓"
                          : "QR kodni skanerlab ilova orqali himoya qo'shing."}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSettingUpTotp}
                      onClick={async () => {
                        setIsSettingUpTotp(true);
                        try {
                          const res = await partnerFetch(
                            "/api/partner/portal/security/otp/totp/setup",
                            {
                              method: "POST",
                              body: JSON.stringify({
                                sendToTelegram: Boolean(restaurant.hasTelegramLinked),
                              }),
                            }
                          );
                          setTotpSetupData(res);
                          setTotpVerifyCode("");
                          if (res.telegramSent) {
                            showToast("Maxfiy TOTP kaliti Telegram botga ham yuborildi!");
                          }
                        } catch (err: any) {
                          showToast(err.message);
                        } finally {
                          setIsSettingUpTotp(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-white border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold text-[#3B1B0B] cursor-pointer whitespace-nowrap"
                    >
                      {isSettingUpTotp
                        ? "..."
                        : restaurant.hasTotpConfigured
                        ? "QR Qayta Yaratish"
                        : "QR Kod Yaratish"}
                    </button>
                  </div>

                  {totpSetupData && (
                    <div className="pt-2 border-t border-[#E6DFD6] flex flex-col sm:flex-row gap-4 items-center">
                      {totpSetupData.qrDataUrl ? (
                        <img
                          src={totpSetupData.qrDataUrl}
                          alt="TOTP QR"
                          className="w-28 h-28 rounded-lg border border-[#E6DFD6] bg-white p-1 shrink-0"
                        />
                      ) : (
                        <div className="w-28 h-28 rounded-lg border border-dashed border-amber-300 bg-amber-50 p-2 shrink-0 flex flex-col items-center justify-center text-center gap-1 text-[10px] text-amber-800 font-medium">
                          <KeyRound className="w-5 h-5" />
                          <span>QR o&apos;rniga kalitni qo&apos;lda kiriting</span>
                        </div>
                      )}
                      <div className="flex-1 space-y-2 w-full">
                        <div className="text-[11px] text-[#5D473A]">
                          Ilovada QR skanerlang yoki maxfiy kalitni kiriting:
                        </div>
                        <div className="flex items-center gap-1.5">
                          <code className="flex-1 px-2 py-1 bg-white border border-[#E6DFD6] rounded font-mono text-[10.5px] break-all">
                            {totpSetupData.secret}
                          </code>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(totpSetupData.secret);
                              showToast("Maxfiy kalit nusxalandi!");
                            }}
                            className="p-1.5 rounded border border-[#E6DFD6] bg-white cursor-pointer"
                            aria-label="Nusxa"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <div className="flex gap-2">
                          <input
                            maxLength={6}
                            inputMode="numeric"
                            value={totpVerifyCode}
                            onChange={(e) =>
                              setTotpVerifyCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                            }
                            placeholder="6 xonali kod"
                            className="flex-1 px-3 py-1.5 bg-white border border-[#E6DFD6] rounded-lg font-mono text-center font-bold tracking-widest"
                          />
                          <button
                            type="button"
                            disabled={totpVerifyCode.length < 6}
                            onClick={async () => {
                              try {
                                const res = await partnerFetch(
                                  "/api/partner/portal/security/otp/totp/verify-enable",
                                  {
                                    method: "POST",
                                    body: JSON.stringify({ code: totpVerifyCode }),
                                  }
                                );
                                if (res.restaurant) setRestaurant(res.restaurant);
                                setTotpSetupData(null);
                                setTotpVerifyCode("");
                                showToast("Authenticator 2FA muvaffaqiyatli yoqildi!");
                              } catch (err: any) {
                                showToast(err.message);
                              }
                            }}
                            className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                          >
                            Tasdiqlash
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {restaurant.partnerOtpEnabled && (
                  <div className="pt-2 border-t border-[#F0EAE2] flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      value={otpDisablePassword}
                      onChange={(e) => setOtpDisablePassword(e.target.value)}
                      placeholder="O'chirish uchun amaldagi parol"
                      className="flex-1 min-w-[180px] px-3 py-1.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                    />
                    <button
                      type="button"
                      disabled={isUpdatingOtpConfig}
                      onClick={async () => {
                        setIsUpdatingOtpConfig(true);
                        try {
                          const res = await partnerFetch("/api/partner/portal/security/otp/config", {
                            method: "POST",
                            body: JSON.stringify({
                              enabled: false,
                              method: restaurant.partnerOtpMethod || "telegram",
                              currentPassword: otpDisablePassword,
                            }),
                          });
                          if (res.restaurant) setRestaurant(res.restaurant);
                          setOtpDisablePassword("");
                          showToast("2FA OTP himoyasi o'chirildi.");
                        } catch (err: any) {
                          showToast(err.message);
                        } finally {
                          setIsUpdatingOtpConfig(false);
                        }
                      }}
                      className="px-3 py-1.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 font-semibold hover:bg-rose-100 cursor-pointer whitespace-nowrap"
                    >
                      OTP Himoyani O&apos;chirish
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </main>

        {/* Compact Mobile Bottom Quick Navigation */}
        <nav
          aria-label="Hamkor mobil navigatsiyasi"
          className="lg:hidden fixed bottom-0 inset-x-0 z-20 h-16 bg-white border-t border-[#E6DFD6] grid grid-cols-6 px-1"
        >
          {[
            { id: "overview" as PartnerSection, label: "Asosiy", icon: LayoutDashboard, badge: 0 },
            {
              id: "orders" as PartnerSection,
              label: "Zakazlar",
              icon: ShoppingBag,
              badge: Number(stats.activeOrders || 0),
            },
            {
              id: "quotes" as PartnerSection,
              label: "AI Ariza",
              icon: Sparkles,
              badge: Number(stats.pendingQuotes || 0),
            },
            {
              id: "readyRequests" as PartnerSection,
              label: "Tahrir",
              icon: Wand2,
              badge: Number(stats.pendingReadyCakeRequests || 0),
            },
            { id: "products" as PartnerSection, label: "Tovarlar", icon: Package, badge: 0 },
            { id: "systems" as PartnerSection, label: "Xarita", icon: MapPin, badge: 0 },
          ].map((navItem) => {
            const Icon = navItem.icon;
            const active = section === navItem.id;
            return (
              <button
                key={navItem.id}
                type="button"
                onClick={() => setSection(navItem.id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                  active ? "text-[#4B2510]" : "text-[#8A6D5B]"
                }`}
              >
                <div className="relative">
                  <Icon className="w-4 h-4" />
                  {navItem.badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#4B2510] text-white text-[9px] font-bold flex items-center justify-center tabular-nums">
                      {navItem.badge}
                    </span>
                  )}
                </div>
                <span className="truncate max-w-full whitespace-nowrap">{navItem.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* ORDER DETAIL DRAWER / MODAL */}
      {selectedOrder && (
        <div className="fixed inset-0 z-50 bg-[#23140B]/50 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E6DFD6] rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto text-xs">
            <div className="flex items-start justify-between border-b border-[#F0EAE2] pb-3 gap-3">
              <div>
                <h3 className="text-base font-bold text-[#23140B] font-mono">
                  {selectedOrder.orderNumber}
                </h3>
                <p className="text-[#6E5647] mt-0.5">
                  {selectedOrder.customerName} ·{" "}
                  {selectedOrder.customerPhone && toSafeTelHref(selectedOrder.customerPhone) ? (
                    <a
                      href={toSafeTelHref(selectedOrder.customerPhone)!}
                      className="text-[#4B2510] font-semibold underline"
                    >
                      {selectedOrder.customerPhone}
                    </a>
                  ) : (
                    selectedOrder.customerPhone || "Telefon kiritilmagan"
                  )}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={downloadingPdfOrderId === selectedOrder.id}
                  onClick={() => handleDownloadOrderPdfReceipt(selectedOrder.id)}
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {downloadingPdfOrderId === selectedOrder.id
                      ? "PDF yuklanmoqda..."
                      : "Rasmiy Chek (PDF)"}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => copyCourierDispatch(selectedOrder)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#FAF8F5] border border-[#E6DFD6] hover:bg-[#F4ECE2] font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Kuryer matni</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  className="p-1.5 rounded-lg bg-[#FAF8F5] text-[#6E5647] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-[#3B1B0B]">
                <span className="font-semibold flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  {DELIVERY_SPEED_LABELS[selectedOrder.deliverySpeed] || "Standart yetkazish"}
                </span>
                <span className="font-mono font-bold tabular-nums">
                  {selectedOrder.paymentMethod || "Payme"} ·{" "}
                  {selectedOrder.paymentStatus === "paid" ? "To'langan ✓" : "Kutilmoqda"}
                </span>
              </div>
              {selectedOrder.scheduledDeliveryAt && (
                <div className="flex items-center gap-1.5 text-amber-800 font-semibold tabular-nums">
                  <Calendar className="w-3.5 h-3.5 shrink-0" />
                  <span>Belgilangan vaqt: {selectedOrder.scheduledDeliveryAt}</span>
                </div>
              )}
              {Number(selectedOrder.pickupBonusAwarded || 0) > 0 && (
                <div className="flex items-center gap-1.5 text-emerald-700 font-semibold tabular-nums">
                  <Gift className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    Mijozga &quot;O&apos;zim olib ketaman&quot; bonusi berildi: +
                    {Number(selectedOrder.pickupBonusAwarded).toLocaleString()} so&apos;m
                  </span>
                </div>
              )}
              <div className="flex items-start gap-1.5 text-[#5D473A]">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{selectedOrder.deliveryAddress}</span>
              </div>
              {(() => {
                const match = String(selectedOrder.deliveryAddress || "").match(
                  /\[(-?\d{1,3}\.\d+),\s*(-?\d{1,3}\.\d+)\]/
                );
                const lat =
                  selectedOrder.deliveryLatitude != null && Number.isFinite(Number(selectedOrder.deliveryLatitude))
                    ? Number(selectedOrder.deliveryLatitude)
                    : match
                    ? Number(match[1])
                    : null;
                const lon =
                  selectedOrder.deliveryLongitude != null && Number.isFinite(Number(selectedOrder.deliveryLongitude))
                    ? Number(selectedOrder.deliveryLongitude)
                    : match
                    ? Number(match[2])
                    : null;
                if (lat == null || lon == null || selectedOrder.deliverySpeed === "pickup") {
                  return null;
                }
                return (
                  <div className="space-y-2 pt-1">
                    <div className="flex flex-wrap gap-2">
                      <a
                        href={`https://www.google.com/maps?q=${lat.toFixed(6)},${lon.toFixed(6)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-emerald-800 font-semibold text-[11px] inline-flex items-center gap-1 hover:bg-emerald-50"
                      >
                        <MapPin className="w-3 h-3" />
                        <span>Google Maps</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                      <a
                        href={`https://yandex.com/maps/?pt=${lon.toFixed(6)},${lat.toFixed(6)}&z=16&l=map`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-white border border-amber-200 text-[#5B2E10] font-semibold text-[11px] inline-flex items-center gap-1 hover:bg-amber-50"
                      >
                        <span>Yandex Maps</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    </div>
                    <RealInteractiveMap
                      mode="view"
                      heightClass="h-[170px]"
                      latitude={lat}
                      longitude={lon}
                      title={`Mijoz manzili (${selectedOrder.orderNumber})`}
                      addressNote={selectedOrder.deliveryAddress}
                    />
                  </div>
                );
              })()}
              {selectedOrder.customerNote && (
                <div className="text-[#3B1B0B] bg-white border border-[#E6DFD6] rounded-lg px-2.5 py-1.5">
                  <span className="font-semibold">Mijoz izohi:</span> {selectedOrder.customerNote}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <p className="font-semibold text-[#3B1B0B]">Buyurtma tarkibi va Fiskal Hisob-kitob:</p>
              <div className="bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl p-3 space-y-1.5">
                {(selectedOrder.itemsJson || []).map((it: any, idx: number) => (
                  <div key={idx} className="flex justify-between">
                    <span>
                      {it.name} × {it.quantity}
                    </span>
                    <span className="font-mono font-semibold tabular-nums">
                      {(Number(it.unitPrice) * Number(it.quantity)).toLocaleString()} so&apos;m
                    </span>
                  </div>
                ))}
                {Number(selectedOrder.birthdayExtrasTotal || 0) > 0 && (
                  <div className="flex justify-between text-[#5D473A]">
                    <span>Bayram qo&apos;shimchalari</span>
                    <span className="font-mono tabular-nums">
                      {Number(selectedOrder.birthdayExtrasTotal).toLocaleString()} so&apos;m
                    </span>
                  </div>
                )}
                {Number(selectedOrder.deliveryFee || 0) > 0 && (
                  <div className="flex justify-between text-[#5D473A]">
                    <span>Yetkazib berish xizmati</span>
                    <span className="font-mono tabular-nums">
                      {Number(selectedOrder.deliveryFee).toLocaleString()} so&apos;m
                    </span>
                  </div>
                )}
                {Number(selectedOrder.serviceFee || 0) > 0 && (
                  <div className="flex justify-between text-[#5D473A]">
                    <span>Platforma xizmat haqi</span>
                    <span className="font-mono tabular-nums">
                      {Number(selectedOrder.serviceFee).toLocaleString()} so&apos;m
                    </span>
                  </div>
                )}
                {(Number(selectedOrder.promoDiscount || 0) > 0 ||
                  Number(selectedOrder.bonusUsed || 0) > 0) && (
                  <div className="flex justify-between text-emerald-700">
                    <span>Chegirma / Bonus</span>
                    <span className="font-mono tabular-nums">
                      -
                      {(
                        Number(selectedOrder.promoDiscount || 0) +
                        Number(selectedOrder.bonusUsed || 0)
                      ).toLocaleString()}{" "}
                      so&apos;m
                    </span>
                  </div>
                )}
                <div className="border-t border-[#E6DFD6] pt-2 flex justify-between font-bold text-[#23140B] text-sm">
                  <span>Jami mijoz cheki (QQS: {Number(restaurant?.vatRate || 0)}%)</span>
                  <span className="font-mono tabular-nums">
                    {Number(selectedOrder.totalAmount).toLocaleString()} so&apos;m
                  </span>
                </div>
                <div className="pt-1 flex justify-between text-[11px] font-semibold text-emerald-800">
                  <span>Adolatli hamkor tushumi (xizmat haqisiz):</span>
                  <span className="font-mono tabular-nums">
                    {Math.max(
                      0,
                      Number(selectedOrder.subtotalAmount || selectedOrder.totalAmount || 0) +
                        Number(selectedOrder.birthdayExtrasTotal || 0) +
                        (selectedOrder.deliverySpeed === "scheduled"
                          ? Number(selectedOrder.deliveryFee || 0)
                          : 0)
                    ).toLocaleString()}{" "}
                    so&apos;m
                  </span>
                </div>
              </div>
            </div>

            {Array.isArray(selectedOrder.attachmentsJson) &&
              selectedOrder.attachmentsJson.length > 0 && (
                <div className="space-y-1.5">
                  <p className="font-semibold text-[#3B1B0B]">
                    Mijoz biriktirgan fayllar ({selectedOrder.attachmentsJson.length}):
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
                          className="p-2.5 bg-[#FAF8F5] border border-[#E6DFD6] rounded-xl flex items-center gap-2.5"
                        >
                          {isPdf || !safeUrl ? (
                            <div className="w-11 h-11 rounded-lg bg-[#EFE4D6] text-[#4B2510] flex items-center justify-center shrink-0">
                              <FileText className="w-5 h-5" />
                            </div>
                          ) : (
                            <img
                              src={safeUrl}
                              alt={att?.fileName || "Biriktirilgan rasm"}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-cover border border-[#E6DFD6] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="font-semibold text-[#23140B] truncate">
                              {att?.fileName || `Fayl #${idx + 1}`}
                            </div>
                            <div className="text-[10px] text-[#8A6D5B]">
                              {att?.source === "ai_cake"
                                ? "AI tort dizayni"
                                : "Mijoz fayli"}
                            </div>
                            {safeUrl && (
                              <a
                                href={safeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#4B2510] hover:underline mt-0.5"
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

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Holatni o&apos;zgartirish</label>
                <select
                  value={orderStatusInput}
                  onChange={(e) => setOrderStatusInput(e.target.value)}
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg font-medium"
                >
                  {Object.entries(ORDER_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold text-[#3B1B0B] mb-1">Kuryer ismi / telefoni</label>
                <input
                  value={orderCourierInput}
                  onChange={(e) => setOrderCourierInput(e.target.value)}
                  placeholder="Masalan: Jasur (+99890...)"
                  className="w-full px-3 py-2 bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              {selectedOrder.customerPhone && toSafeTelHref(selectedOrder.customerPhone) && (
                <a
                  href={toSafeTelHref(selectedOrder.customerPhone)!}
                  className="px-3 py-2 rounded-lg border border-[#E6DFD6] bg-[#FAF8F5] text-[#3B1B0B] font-semibold inline-flex items-center gap-1.5 mr-auto"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>Qo&apos;ng&apos;iroq</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="px-4 py-2 font-semibold text-[#5D473A] bg-[#FAF8F5] border border-[#E6DFD6] rounded-lg cursor-pointer"
              >
                Yopish
              </button>
              <button
                type="button"
                disabled={savingOrderModal}
                onClick={async () => {
                  setSavingOrderModal(true);
                  try {
                    await partnerFetch(`/api/partner/portal/orders/${selectedOrder.id}/status`, {
                      method: "PATCH",
                      body: JSON.stringify({
                        status: orderStatusInput,
                        courierName: orderCourierInput.trim() || undefined,
                      }),
                    });
                    showToast("Buyurtma ma'lumoti yangilandi!");
                    setSelectedOrder(null);
                    await refreshWorkspace(true);
                  } catch (err: any) {
                    showToast(err.message);
                  } finally {
                    setSavingOrderModal(false);
                  }
                }}
                className="px-4 py-2 font-semibold text-white bg-[#4B2510] hover:bg-[#3B1B0B] rounded-lg cursor-pointer disabled:opacity-50"
              >
                {savingOrderModal ? "Saqlanmoqda..." : "Saqlash"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* POST-LOGIN OTP CONNECTION OFFER MODAL */}
      {authenticated && restaurant && !restaurant.partnerOtpEnabled && !otpConnectPromptDismissed && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white border border-[#E6DFD6] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl text-xs">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#23140B]">
                    Kabinet Xavfsizligi: OTP Himoyasini Ulang!
                  </h3>
                  <p className="text-[11px] text-[#6E5647] mt-0.5">
                    Kabinetga kirishda 2-bosqichli OTP kodi hali faollashtirilmagan.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOtpConnectPromptDismissed(true)}
                className="p-1.5 rounded-lg bg-[#FAF8F5] hover:bg-[#EFE4D6] text-[#5D473A] cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-indigo-50/70 border border-indigo-100 rounded-xl text-indigo-950 leading-relaxed">
              2FA OTP yoqilsa, do&apos;kon mablag&apos;lari va buyurtmalaringiz parol tarqalib ketgan taqdirda ham
              xavfsiz bo&apos;ladi.
            </div>

            <div className="space-y-2">
              {restaurant.hasTelegramLinked ? (
                <button
                  type="button"
                  disabled={isUpdatingOtpConfig}
                  onClick={async () => {
                    setIsUpdatingOtpConfig(true);
                    try {
                      const res = await partnerFetch("/api/partner/portal/security/otp/config", {
                        method: "POST",
                        body: JSON.stringify({ enabled: true, method: "telegram" }),
                      });
                      if (res.restaurant) setRestaurant(res.restaurant);
                      setOtpConnectPromptDismissed(true);
                      showToast("Telegram Bot OTP himoyasi muvaffaqiyatli yoqildi!");
                    } catch (err: any) {
                      showToast(err.message);
                    } finally {
                      setIsUpdatingOtpConfig(false);
                    }
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  <span>Telegram OTP ni Hoziroq Yoqish</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setOtpConnectPromptDismissed(true);
                    setSection("profile");
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                  <span>Telegram Hisobini Ulash</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setOtpConnectPromptDismissed(true);
                  setSection("profile");
                }}
                className="w-full py-2.5 px-4 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>Google Authenticator (QR) Ulash</span>
              </button>
              <button
                type="button"
                onClick={() => setOtpConnectPromptDismissed(true)}
                className="w-full py-2 rounded-lg text-[#6E5647] hover:text-[#23140B] font-semibold cursor-pointer"
              >
                Keyinroq eslatish
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
