import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Bell,
  Bookmark,
  BrainCircuit,
  Calendar,
  Camera,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  FileText,
  Gift,
  Headphones,
  Home,
  ImagePlus,
  Layers,
  Loader2,
  LogOut,
  MapPin,
  Minus,
  Navigation,
  Package,
  PackageOpen,
  Paperclip,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Store,
  Tag,
  Ticket,
  Trash2,
  Truck,
  User,
  Wallet,
  Wand2,
  X,
  Zap,
  BadgeCheck,
  Megaphone,
} from "lucide-react";
import AdminPanel from "./components/AdminPanel";
import MarketingPanel from "./components/MarketingPanel";
import TeamPanel from "./components/TeamPanel";
import PublicFoundersPage from "./components/PublicFoundersPage";
import PublicPitchDeckPage from "./components/PublicPitchDeckPage";
import AiCakeStudioWizard from "./components/AiCakeStudioWizard";
import BirthdayRemindersCard from "./components/BirthdayRemindersCard";
import CakeDesignerPreview from "./components/CakeDesignerPreview";
import DeliveryAddressMapModal from "./components/DeliveryAddressMapModal";
import {
  loadSavedSiteLang,
  saveSiteLang,
  SITE_DICTIONARY,
  SITE_LANG_OPTIONS,
  type SiteLang,
} from "./lib/i18n";
import DesktopStorefront from "./components/DesktopStorefront";
import EcosystemMvpBanner from "./components/EcosystemMvpBanner";
import StorefrontAdvantageSection from "./components/StorefrontAdvantageSection";
import { WentricAuthPayload, WentricLoginButton } from "./components/WentricLoginButton";
import GiftAssistantChat, { GiftChatMessage } from "./components/GiftAssistantChat";
import LegalDocumentView, { LegalDocKind } from "./components/LegalDocumentView";
import OnboardingModal from "./components/OnboardingModal";
import PartnerApplyPage from "./components/PartnerApplyPage";
import PartnerPortal from "./components/PartnerPortal";
import ProductDetailView, {
  BrandNavigationTarget,
  ReadyCakeRequestSubmitPayload,
} from "./components/ProductDetailView";
import RestaurantPortfolioView from "./components/RestaurantPortfolioView";
import SecurityLockdownScreen from "./components/SecurityLockdownScreen";
import {
  SECURITY_LOCKDOWN_EVENT,
  SecurityIncidentClientPayload,
  triggerSecurityLockdown,
} from "./lib/securityLockdownClient";
import { downloadOfficialReceiptPdf } from "./lib/receiptPdf";
import { toSafeHref } from "./lib/safeUrl";
import {
  buildGoogleMapsUrl,
  buildYandexMapsUrl,
  extractCoordsFromAddress,
  isValidLatLng,
} from "./lib/locationGeo";
import {
  applyPageSeo,
  buildAiCakeStudioJsonLd,
  buildCatalogJsonLd,
  buildHomeJsonLd,
  buildPartnerStoreJsonLd,
  buildProductJsonLd,
  buildRestaurantsDirectoryJsonLd,
  buildViralCategoryKeywords,
  buildViralProductKeywords,
  buildViralStoreKeywords,
  clampSeoText,
  formatSeoPriceUzs,
  VIRAL_PAGE_KEYWORDS,
} from "./lib/seoClient";
import {
  BIRTHDAY_EXTRAS,
  BIRTHDAY_INSCRIPTION_PRESETS,
  computeBirthdayExtrasSummary,
  GIFT_GENDER_OPTIONS,
  GIFT_RECIPIENT_OPTIONS,
  matchesGiftAudience,
  normalizeOnlinePaymentMethod,
  TOLOVGO_GATEWAY_PROVIDERS,
  UNIFIED_PAYMENT_METHOD,
  validateConfectioneryPrompt,
} from "./lib/cakeRules";
import { useAdaptiveViewport } from "./utils/useAdaptiveViewport";
import type {
  ActiveCheckoutPromo,
  AiCakeDraftPayload,
  AiCakeDraftRecord,
  AiCakeRecord,
  BannerItem,
  BirthdayReminderRecord,
  CartEntry,
  CategoryItem,
  MediaFileRecord,
  OrderEntry,
  PartnerRestaurant,
  Product,
  ReadyCakeEditRequestRecord,
  ReviewRecord,
  StoreSettingsData,
} from "./types/storefront";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: {
          user?: {
            id?: number;
            first_name?: string;
            last_name?: string;
            username?: string;
            photo_url?: string;
          };
        };
        ready: () => void;
        expand: () => void;
        requestContact?: (callback?: (sent: boolean) => void) => void;
      };
    };
  }
}

interface TelegramAuthSessionUI {
  code: string;
  sessionToken: string;
  deepLink: string | null;
  botUsername: string | null;
}

const DEFAULT_FOOD_IMAGE = "/src/assets/images/product_cake_birthday_1796101392891.jpg";

const CATEGORY_DEFAULT_IMAGES: Record<string, string> = {
  Tortlar: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
  Shokolad: "/src/assets/images/product_chocolates_1796101392911.jpg",
  Milliy: "/src/assets/images/product_traditional_baklava_1796101393499.jpg",
  "Sovg'alar": "/src/assets/images/product_gift_basket_1796101393052.jpg",
};

function mapOrderStatusLabel(rawStatus: string): string {
  switch (rawStatus) {
    case "pending":
      return "Kutilmoqda";
    case "preparing":
      return "Tayyorlanmoqda";
    case "delivering":
      return "Yetkazilmoqda";
    case "completed":
    case "delivered":
      return "Yetkazildi";
    case "cancelled":
      return "Bekor qilingan";
    default:
      return rawStatus || "Kutilmoqda";
  }
}

function isAdminLocation(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.location.pathname.startsWith("/admin") ||
    new URLSearchParams(window.location.search).get("admin") === "1"
  );
}

function isMarketingLocation(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname.startsWith("/marketing");
}

function isTeamLocation(): boolean {
  if (typeof window === "undefined") return false;
  return window.location.pathname === "/team" || window.location.pathname.startsWith("/team/");
}

function isGroupLocation(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname;
  return (
    p === "/group" ||
    p.startsWith("/group/") ||
    p === "/about" ||
    p === "/biz-haqimizda"
  );
}

function isPitchLocation(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname.replace(/\/+$/, "").toLowerCase() || "/";
  return p === "/pitch" || p === "/pitch-deck";
}

function getGroupUsernameFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  const parts = window.location.pathname.split("/").filter(Boolean);
  if (parts[0] !== "group") return null;
  if (!parts[1]) return null;
  const decoded = decodeURIComponent(parts[1]).trim().toLowerCase();
  return /^[a-z0-9._-]{2,60}$/.test(decoded) ? decoded : null;
}

const RESERVED_TOP_SLUGS = new Set([
  "admin",
  "marketing",
  "team",
  "group",
  "about",
  "biz-haqimizda",
  "api",
  "assets",
  "src",
  "public",
  "index.html",
  "favicon.ico",
  "robots.txt",
  "robot.txt",
  "sitemap.xml",
  "llms.txt",
  "llms-full.txt",
  "hamkor-bolish",
  "become-partner",
  "privacy",
  "maxfiylik",
  "offer",
  "oferta",
  "katalog",
  "ai-tort",
  "restoranlar",
  "product",
  "partner-store",
  "courier",
  "partner",
  "kabinet",
  "login",
]);

function isKabinetLocation(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  return p === "/kabinet" || p === "/login";
}

function isDefaultSellerDomainRoot(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return host === "seller.sweetmarket.uz" && path === "/";
}

function isDefaultCabinetDomainRoot(): boolean {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname.toLowerCase();
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  return host === "my.sweetmarket.uz" && path === "/";
}

function isPartnerApplyLocation(): boolean {
  if (typeof window === "undefined") return false;
  const p = window.location.pathname.replace(/\/+$/, "");
  return p === "/hamkor-bolish" || p === "/become-partner";
}

function getLegalDocFromLocation(): LegalDocKind | null {
  if (typeof window === "undefined") return null;
  const p = window.location.pathname.replace(/\/+$/, "").toLowerCase();
  if (p === "/privacy" || p === "/maxfiylik") return "privacy";
  if (p === "/offer" || p === "/oferta") return "offer";
  return null;
}

function getPartnerSlugFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  if (isAdminLocation() || isMarketingLocation() || isTeamLocation() || isGroupLocation() || isPartnerApplyLocation() || getLegalDocFromLocation()) return null;
  const rawPath = window.location.pathname.replace(/\/+$/, "");
  if (!rawPath || rawPath === "/") {
    return isDefaultCabinetDomainRoot() ? "partner" : null;
  }

  if (rawPath.toLowerCase() === "/partner") {
    return "partner";
  }

  const partnerMatch = rawPath.match(/^\/partner\/([a-z0-9][a-z0-9_-]{1,78})$/i);
  if (partnerMatch) {
    return partnerMatch[1].toLowerCase();
  }

  const singleSegment = rawPath.match(/^\/([a-z0-9][a-z0-9_-]{1,78})$/i);
  if (singleSegment) {
    const candidate = singleSegment[1].toLowerCase();
    if (!RESERVED_TOP_SLUGS.has(candidate)) {
      return candidate;
    }
  }
  return null;
}

interface ParsedStorefrontRoute {
  tab: string;
  productLookup: string | null;
  storeLookup: string | null;
  categorySlug: string | null;
  searchQ: string;
}

function parseStorefrontRouteFromLocation(): ParsedStorefrontRoute {
  if (typeof window === "undefined") {
    return { tab: "home", productLookup: null, storeLookup: null, categorySlug: null, searchQ: "" };
  }
  const rawPath = window.location.pathname.replace(/\/+$/, "") || "/";
  const lower = rawPath.toLowerCase();
  const params = new URLSearchParams(window.location.search);
  const searchQ = (params.get("q") || "").trim();

  if (lower.startsWith("/product/")) {
    const lookup = decodeURIComponent(rawPath.slice("/product/".length)).split("/")[0] || null;
    return { tab: lookup ? "product_detail" : "home", productLookup: lookup, storeLookup: null, categorySlug: null, searchQ: "" };
  }
  if (lower.startsWith("/partner-store/")) {
    const lookup = decodeURIComponent(rawPath.slice("/partner-store/".length)).split("/")[0] || null;
    return { tab: lookup ? "store_portfolio" : "home", productLookup: null, storeLookup: lookup, categorySlug: null, searchQ: "" };
  }
  if (lower === "/katalog" || lower.startsWith("/katalog/")) {
    const catSlug = lower.startsWith("/katalog/")
      ? decodeURIComponent(rawPath.slice("/katalog/".length)).split("/")[0] || null
      : null;
    return { tab: "search", productLookup: null, storeLookup: null, categorySlug: catSlug, searchQ };
  }
  if (lower === "/ai-tort") {
    return { tab: "ai_cake", productLookup: null, storeLookup: null, categorySlug: null, searchQ: "" };
  }
  if (lower === "/restoranlar") {
    return { tab: "restaurants", productLookup: null, storeLookup: null, categorySlug: null, searchQ: "" };
  }
  return { tab: "home", productLookup: null, storeLookup: null, categorySlug: null, searchQ };
}

export default function App() {
  const initialStoreRouteRef = useRef<ParsedStorefrontRoute | null>(null);
  if (!initialStoreRouteRef.current) {
    initialStoreRouteRef.current = parseStorefrontRouteFromLocation();
  }
  const initialStoreRoute = initialStoreRouteRef.current;

  const { isDesktop, isCompactHeight, isKeyboardOpen } = useAdaptiveViewport();
  const [isAdminMode, setIsAdminMode] = useState<boolean>(isAdminLocation);
  const [isMarketingMode, setIsMarketingMode] = useState<boolean>(isMarketingLocation);
  const [isTeamMode, setIsTeamMode] = useState<boolean>(isTeamLocation);
  const [isGroupMode, setIsGroupMode] = useState<boolean>(isGroupLocation);
  const [isPitchMode, setIsPitchMode] = useState<boolean>(isPitchLocation);
  const [groupUsername, setGroupUsername] = useState<string | null>(getGroupUsernameFromLocation);
  const [isPartnerApplyRoute, setIsPartnerApplyRoute] = useState<boolean>(
    () => isPartnerApplyLocation() || isDefaultSellerDomainRoot()
  );
  const [legalRoute, setLegalRoute] = useState<LegalDocKind | null>(getLegalDocFromLocation);
  const [partnerSlug, setPartnerSlug] = useState<string | null>(getPartnerSlugFromLocation);
  const [activeTab, setActiveTab] = useState<string>(() =>
    initialStoreRoute.tab === "product_detail" || initialStoreRoute.tab === "store_portfolio"
      ? "home"
      : initialStoreRoute.tab
  );
  const [siteLang, setSiteLang] = useState<SiteLang>(() => loadSavedSiteLang());
  const handleChangeSiteLang = useCallback((nextLang: SiteLang) => {
    setSiteLang(nextLang);
    saveSiteLang(nextLang);
  }, []);
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = siteLang;
    }
  }, [siteLang]);
  const [detailProductId, setDetailProductId] = useState<string | null>(null);
  const [portfolioTarget, setPortfolioTarget] = useState<BrandNavigationTarget | null>(null);
  const pendingProductLookupRef = useRef<string | null>(initialStoreRoute.productLookup);
  const pendingStoreLookupRef = useRef<string | null>(initialStoreRoute.storeLookup);
  const pendingCategorySlugRef = useRef<string | null>(initialStoreRoute.categorySlug);
  const [viewHistory, setViewHistory] = useState<
    Array<{ tab: string; detailProductId: string | null; portfolioTarget: BrandNavigationTarget | null }>
  >([]);
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [dbConnected, setDbConnected] = useState<boolean>(true);
  const [lockdownIncident, setLockdownIncident] = useState<SecurityIncidentClientPayload | null>(null);
  const [sellerPortalDomain, setSellerPortalDomain] = useState<{
    domain: string;
    targetMode: string;
    status: string;
  } | null>(() =>
    typeof window !== "undefined" &&
    window.location.hostname.toLowerCase() === "seller.sweetmarket.uz"
      ? { domain: "seller.sweetmarket.uz", targetMode: "apply", status: "pending" }
      : null
  );
  const [cabinetPortalDomain, setCabinetPortalDomain] = useState<{
    domain: string;
    status: string;
  } | null>(() =>
    typeof window !== "undefined" &&
    window.location.hostname.toLowerCase() === "my.sweetmarket.uz"
      ? { domain: "my.sweetmarket.uz", status: "pending" }
      : null
  );
  const [customDomainTenant, setCustomDomainTenant] = useState<{
    id: number;
    slug: string;
    name: string;
    partnerCategory?: string | null;
    logoUrl?: string | null;
    bannerImageUrl?: string | null;
    customDomain: string;
    customDomainTargetMode: string;
    customDomainStatus: string;
    isVerified?: boolean;
  } | null>(null);

  const [productsList, setProductsList] = useState<Product[]>([]);
  const [categoriesList, setCategoriesList] = useState<CategoryItem[]>([]);
  const [bannersList, setBannersList] = useState<BannerItem[]>([]);
  const [restaurantsList, setRestaurantsList] = useState<PartnerRestaurant[]>([]);
  const [storeSettings, setStoreSettings] = useState<StoreSettingsData>({
    storeName: "SweetMarket",
    tagline: "Shirinliklar dunyosi",
    supportPhone: "+998 71 200 00 00",
    workingHours: "Har kuni 09:00 – 23:00",
    freeDeliveryThreshold: 200000,
    deliveryFee: 15000,
    expressDeliveryFee: 35000,
    standardDeliveryFee: 15000,
    slowDeliveryFee: 8000,
    scheduledDeliveryFee: 12000,
    pickupBonusAmount: 3400,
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
    serviceFeePercent: 5,
    serviceFeeMax: 35000,
    cashbackPercent: 5,
    aiImageModel: "black-forest-labs/FLUX.1-schnell",
    platformPaused: false,
    platformPauseMessage: null,
    platformPausedAt: null,
  });

  const [cartItemsList, setCartItemsList] = useState<CartEntry[]>([]);
  const [ordersList, setOrdersList] = useState<OrderEntry[]>([]);
  const [readyCakeRequestsList, setReadyCakeRequestsList] = useState<ReadyCakeEditRequestRecord[]>([]);
  const [favorites, setFavorites] = useState<{ [key: string]: boolean }>({});
  const [favCategory, setFavCategory] = useState<string>("Barchasi");
  const [favSort, setFavSort] = useState<"default" | "price_asc" | "price_desc" | "rating">("default");
  const [favOccasionTags, setFavOccasionTags] = useState<{ [key: string]: string }>({});
  const [expandedFavId, setExpandedFavId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>(initialStoreRoute.searchQ || "");
  const [selectedCategory, setSelectedCategory] = useState<string>("Barchasi");
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<number | null>(null);
  const [selectedGiftGender, setSelectedGiftGender] = useState<string>("all");
  const [selectedGiftRecipient, setSelectedGiftRecipient] = useState<string>("all");
  const [reviewsList, setReviewsList] = useState<ReviewRecord[]>([]);
  const [downloadingReceiptOrderId, setDownloadingReceiptOrderId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [reviewModalOrder, setReviewModalOrder] = useState<OrderEntry | null>(null);
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>("");
  const [isSubmittingReview, setIsSubmittingReview] = useState<boolean>(false);
  const [orderFilter, setOrderFilter] = useState<"all" | "active" | "done">("all");
  const [showAddressModal, setShowAddressModal] = useState<boolean>(false);
  const [showPromoModal, setShowPromoModal] = useState<boolean>(false);
  const [showTelegramAuthModal, setShowTelegramAuthModal] = useState<boolean>(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState<boolean>(false);
  const [isGiftChatOpen, setIsGiftChatOpen] = useState<boolean>(false);
  const [giftChatMessages, setGiftChatMessages] = useState<GiftChatMessage[]>([]);
  const [desktopCartSignal, setDesktopCartSignal] = useState<number>(0);
  const [toast, setToast] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState<boolean>(false);
  const [gmpQuotaDismissed, setGmpQuotaDismissed] = useState<boolean>(false);

  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener("gmp-quota-exceeded", onQuotaExceeded);
    return () => window.removeEventListener("gmp-quota-exceeded", onQuotaExceeded);
  }, []);

  // Auth & Profile state (session token in React memory + HttpOnly signed sw_session cookie)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const hasCookieSessionRef = useRef<boolean>(false);
  const guestSessionPromiseRef = useRef<Promise<string | null> | null>(null);

  const [isTelegramVerified, setIsTelegramVerified] = useState<boolean>(false);
  const [isWentricConnected, setIsWentricConnected] = useState<boolean>(false);
  const [wentricCode, setWentricCode] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string>("customer");
  const [canAccessAdmin, setCanAccessAdmin] = useState<boolean>(false);
  const [canAccessMarketing, setCanAccessMarketing] = useState<boolean>(false);
  const [isMasterAdmin, setIsMasterAdmin] = useState<boolean>(false);
  const [isRestaurantPartner, setIsRestaurantPartner] = useState<boolean>(false);
  const [telegramUsername, setTelegramUsername] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [telegramAuthSession, setTelegramAuthSession] = useState<TelegramAuthSessionUI | null>(null);
  const [telegramAuthPhoneInput, setTelegramAuthPhoneInput] = useState<string>("");
  const [isCreatingAuthCode, setIsCreatingAuthCode] = useState<boolean>(false);

  const [userName, setUserName] = useState<string>("Mehmon");
  const [userPhone, setUserPhone] = useState<string>("Kiritilmagan");
  const [deliveryPhone, setDeliveryPhone] = useState<string>("");
  const DEFAULT_PLACEHOLDER_ADDRESS = "Toshkent sh., Amir Temur ko'chasi 15-uy";
  const [userAddress, setUserAddress] = useState<string>(DEFAULT_PLACEHOLDER_ADDRESS);
  const [userLatitude, setUserLatitude] = useState<number | null>(null);
  const [userLongitude, setUserLongitude] = useState<number | null>(null);
  const [isDetectingGps, setIsDetectingGps] = useState<boolean>(false);
  const autoGpsAttemptedRef = useRef<boolean>(false);
  const gpsInFlightRef = useRef<boolean>(false);
  const [userBirthDate, setUserBirthDate] = useState<string>("");
  const [favoriteFlavor, setFavoriteFlavor] = useState<string>("Belgiya shokoladi");
  const [onboardingCompleted, setOnboardingCompleted] = useState<boolean>(false);
  const [showOnboardingModal, setShowOnboardingModal] = useState<boolean>(false);
  const onboardingPromptedRef = useRef<boolean>(false);
  const [birthdayReminders, setBirthdayReminders] = useState<BirthdayReminderRecord[]>([]);
  const [telegramContactSession, setTelegramContactSession] = useState<TelegramAuthSessionUI | null>(null);
  const [isCreatingContactLink, setIsCreatingContactLink] = useState<boolean>(false);
  const [paymentMethod, setPaymentMethod] = useState<string>(UNIFIED_PAYMENT_METHOD);
  const [deliverySpeed, setDeliverySpeed] = useState<
    "fast" | "medium" | "slow" | "scheduled" | "pickup"
  >("medium");
  const [scheduledDate, setScheduledDate] = useState<string>(() => {
    const d = new Date(Date.now() + 5 * 3600 * 1000);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [scheduledTimeSlot, setScheduledTimeSlot] = useState<string>("12:00 – 15:00");
  const [notifyOrders, setNotifyOrders] = useState<boolean>(true);
  const [notifyPromos, setNotifyPromos] = useState<boolean>(true);
  const [useBonusInCart, setUseBonusInCart] = useState<boolean>(false);
  const [customerNote, setCustomerNote] = useState<string>("");
  const [cakeInscription, setCakeInscription] = useState<string>("");
  const [birthdayExtras, setBirthdayExtras] = useState<string[]>([]);
  const [showCartBirthdayExtras, setShowCartBirthdayExtras] = useState<boolean>(false);
  const [tolovgoConfigured, setTolovgoConfigured] = useState<boolean>(false);
  const [checkingPaymentOrder, setCheckingPaymentOrder] = useState<string | null>(null);
  const [pendingTolovGoCheckout, setPendingTolovGoCheckout] = useState<{
    orderNumber: string;
    subtotalAmount: number;
    deliveryFee: number;
    serviceFee: number;
    totalAmount: number;
    payUrl: string;
  } | null>(null);
  const [verifyingTolovGoReturn, setVerifyingTolovGoReturn] = useState<boolean>(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState<boolean>(false);
  const [userAvatar, setUserAvatar] = useState<string>(DEFAULT_FOOD_IMAGE);
  const [bonusCoins, setBonusCoins] = useState<number>(0);
  const [promoCodeInput, setPromoCodeInput] = useState<string>("");
  const [isRedeemingPromo, setIsRedeemingPromo] = useState<boolean>(false);
  const [activeCheckoutPromo, setActiveCheckoutPromo] = useState<ActiveCheckoutPromo | null>(null);
  const [serverCheckoutPreview, setServerCheckoutPreview] = useState<{
    deliveryFee: number;
    serviceFee: number;
    promoDiscount: number;
    promoLabel: string | null;
    promoError: string | null;
    bonusUsed: number;
    totalAmount: number;
  } | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);

  const [editNameInput, setEditNameInput] = useState<string>("");
  const [editPhoneInput, setEditPhoneInput] = useState<string>("");
  const [editAddressInput, setEditAddressInput] = useState<string>("");
  const [editBirthInput, setEditBirthInput] = useState<string>("");
  const [editFlavorInput, setEditFlavorInput] = useState<string>("");
  const [isSavingProfile, setIsSavingProfile] = useState<boolean>(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const editNameInputRef = useRef<HTMLInputElement | null>(null);
  const editPhoneInputRef = useRef<HTMLInputElement | null>(null);
  const editAddressInputRef = useRef<HTMLInputElement | null>(null);
  const editBirthInputRef = useRef<HTMLInputElement | null>(null);
  const editFlavorInputRef = useRef<HTMLInputElement | null>(null);

  // AI Cake Builder state (Advisory range + AI restaurant matcher + Owner quote application)
  const [cakeCategory, setCakeCategory] = useState<string>("Tortlar");
  const [cakeFlavor, setCakeFlavor] = useState<string>("Shokoladli");
  const [cakeSize, setCakeSize] = useState<string>("1.5 kg");
  const [cakeSizeMode, setCakeSizeMode] = useState<"preset" | "custom">("custom");
  const [cakeHeightCm, setCakeHeightCm] = useState<number>(10);
  const [cakeWidthCm, setCakeWidthCm] = useState<number>(30);
  const [cakeShape, setCakeShape] = useState<string>("Dumaloq");
  const [cakeFilling, setCakeFilling] = useState<string>("Klassik biskvit va qaymoq");
  const [cakeSweetness, setCakeSweetness] = useState<string>("Me'yoriy");
  const [inscriptionColor, setInscriptionColor] = useState<string>("Oq krem");
  const [cakeTopping, setCakeTopping] = useState<string>("Mevali va Oltin");
  const [cakeOccasion, setCakeOccasion] = useState<string>("Tug'ilgan kun");
  const [aiTargetGender, setAiTargetGender] = useState<string>("unisex");
  const [aiTargetRecipient, setAiTargetRecipient] = useState<string>("all");
  const [customCakePrompt, setCustomCakePrompt] = useState<string>("");
  const [selectedAiModel, setSelectedAiModel] = useState<
    "black-forest-labs/FLUX.1-schnell" | "black-forest-labs/FLUX.1-dev" | "gpt-image-2.5-flare"
  >("black-forest-labs/FLUX.1-schnell");
  const [refImageBase64, setRefImageBase64] = useState<string | null>(null);
  const [refImageMime, setRefImageMime] = useState<string>("image/jpeg");
  const [customCakeImageUrl, setCustomCakeImageUrl] = useState<string | null>(null);
  const [customCakeMediaId, setCustomCakeMediaId] = useState<number | null>(null);
  const [uploadedMediaFiles, setUploadedMediaFiles] = useState<MediaFileRecord[]>([]);
  const [orderAttachmentIds, setOrderAttachmentIds] = useState<number[]>([]);
  const [deletingAiCakeId, setDeletingAiCakeId] = useState<number | null>(null);
  const [deletingMediaId, setDeletingMediaId] = useState<number | null>(null);
  const [isUploadingOrderFile, setIsUploadingOrderFile] = useState<boolean>(false);
  const [generatedCakeResult, setGeneratedCakeResult] = useState<AiCakeRecord | null>(null);
  const [aiCakesList, setAiCakesList] = useState<AiCakeRecord[]>([]);
  const [isGeneratingAiCake, setIsGeneratingAiCake] = useState<boolean>(false);
  const [aiCakeError, setAiCakeError] = useState<string | null>(null);
  const [preferredAiRestaurantId, setPreferredAiRestaurantId] = useState<number | null>(null);
  const [selectedQuoteRestaurantId, setSelectedQuoteRestaurantId] = useState<number | null>(null);
  const [quoteRequestNote, setQuoteRequestNote] = useState<string>("");
  const [isSubmittingQuoteId, setIsSubmittingQuoteId] = useState<number | null>(null);
  const [wizardStep, setWizardStep] = useState<number>(0);
  const [aiCakeDrafts, setAiCakeDrafts] = useState<AiCakeDraftRecord[]>([]);
  const [activeDraftId, setActiveDraftId] = useState<number | null>(null);
  const [isSavingDraft, setIsSavingDraft] = useState<boolean>(false);

  // Guides & Gemini AI Confectionery Advisor
  const [showHomeGuide, setShowHomeGuide] = useState<boolean>(false);
  const [showStudioGuide, setShowStudioGuide] = useState<boolean>(false);
  const [showCartGuide, setShowCartGuide] = useState<boolean>(false);
  const mobileScrollRef = useRef<HTMLDivElement | null>(null);
  const [geminiAdvisorPrompt, setGeminiAdvisorPrompt] = useState<string>("");
  const [geminiAdvisorReply, setGeminiAdvisorReply] = useState<string>("");
  const [isAskingGemini, setIsAskingGemini] = useState<boolean>(false);

  // Partner Restaurant Quotes Portal Modal
  const [showPartnerPortalModal, setShowPartnerPortalModal] = useState<boolean>(false);
  const [partnerQuotesList, setPartnerQuotesList] = useState<any[]>([]);
  const [loadingPartnerQuotes, setLoadingPartnerQuotes] = useState<boolean>(false);
  const [partnerPriceInputs, setPartnerPriceInputs] = useState<Record<number, string>>({});
  const [partnerPrepInputs, setPartnerPrepInputs] = useState<Record<number, string>>({});
  const [partnerNoteInputs, setPartnerNoteInputs] = useState<Record<number, string>>({});

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const cakePhotoInputRef = useRef<HTMLInputElement | null>(null);
  const orderAttachmentInputRef = useRef<HTMLInputElement | null>(null);
  const lastLiveSyncAtRef = useRef<number>(0);
  const prevAiCakesStatusRef = useRef<Map<number, string>>(new Map());

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    const onPopState = () => {
      const pathNow =
        typeof window !== "undefined"
          ? window.location.pathname.replace(/\/+$/, "").toLowerCase() || "/"
          : "/";
      const nextAdmin = isAdminLocation();
      const nextMarketing = isMarketingLocation();
      const nextTeam = isTeamLocation();
      const nextGroup = isGroupLocation();
      const nextPitch = isPitchLocation();
      const nextGroupUser = getGroupUsernameFromLocation();
      const nextPartnerApply =
        isPartnerApplyLocation() ||
        Boolean(sellerPortalDomain && sellerPortalDomain.targetMode !== "directory" && pathNow === "/");
      const nextLegal = getLegalDocFromLocation();
      const nextPartner = getPartnerSlugFromLocation();
      setIsAdminMode(nextAdmin);
      setIsMarketingMode(nextMarketing);
      setIsTeamMode(nextTeam);
      setIsGroupMode(nextGroup);
      setIsPitchMode(nextPitch);
      setGroupUsername(nextGroupUser);
      setIsPartnerApplyRoute(nextPartnerApply);
      setLegalRoute(nextLegal);
      const resolvedPartnerNow =
        customDomainTenant && isKabinetLocation()
          ? customDomainTenant.slug
          : sellerPortalDomain && sellerPortalDomain.targetMode === "directory" && pathNow === "/"
          ? "partner"
          : cabinetPortalDomain && pathNow === "/" && !nextAdmin && !nextMarketing && !nextTeam && !nextGroup && !nextPitch && !nextPartnerApply && !nextLegal
          ? "partner"
          : nextPartner;

      setPartnerSlug(resolvedPartnerNow);
      if (!nextAdmin && !nextMarketing && !nextTeam && !nextGroup && !nextPitch && !nextPartnerApply && !nextLegal && !resolvedPartnerNow) {
        const parsed = parseStorefrontRouteFromLocation();
        if (parsed.tab === "product_detail" && parsed.productLookup) {
          pendingProductLookupRef.current = parsed.productLookup;
          const matchedProd = productsList.find(
            (p) =>
              p.id === parsed.productLookup ||
              (p.slug && p.slug.toLowerCase() === parsed.productLookup!.toLowerCase())
          );
          if (matchedProd) {
            pendingProductLookupRef.current = null;
            setDetailProductId(matchedProd.id);
            setActiveTab("product_detail");
          }
        } else if (parsed.tab === "store_portfolio" && parsed.storeLookup) {
          pendingStoreLookupRef.current = parsed.storeLookup;
          const matchedRest = restaurantsList.find(
            (r) =>
              (r.slug && r.slug.toLowerCase() === parsed.storeLookup!.toLowerCase()) ||
              String(r.id) === parsed.storeLookup
          );
          if (matchedRest) {
            pendingStoreLookupRef.current = null;
            setPortfolioTarget({
              restaurantId: matchedRest.id,
              sellerName: matchedRest.name,
              sellerLogoUrl: matchedRest.logoUrl,
              sellerVerified: matchedRest.isVerified,
            });
            setActiveTab("store_portfolio");
          }
        } else {
          setDetailProductId(null);
          setPortfolioTarget(null);
          if (parsed.categorySlug) {
            pendingCategorySlugRef.current = parsed.categorySlug;
            const matchedCat = categoriesList.find(
              (c) => c.slug.toLowerCase() === parsed.categorySlug!.toLowerCase()
            );
            if (matchedCat) {
              pendingCategorySlugRef.current = null;
              setSelectedCategory(matchedCat.name);
            }
          }
          if (parsed.searchQ) setSearchQuery(parsed.searchQ);
          setActiveTab(parsed.tab);
        }
        if (productsList.length === 0) {
          void fetchBootstrap(authTokenRef.current);
        }
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [productsList, restaurantsList, categoriesList, customDomainTenant, sellerPortalDomain, cabinetPortalDomain]);

  const openAdminPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/admin");
    }
    setIsMarketingMode(false);
    setIsTeamMode(false);
    setIsAdminMode(true);
  };

  const exitAdminPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/");
    }
    setIsAdminMode(false);
    setPartnerSlug(null);
    fetchBootstrap(authTokenRef.current);
  };

  const openMarketingPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/marketing");
    }
    setIsAdminMode(false);
    setIsTeamMode(false);
    setIsGroupMode(false);
    setGroupUsername(null);
    setIsMarketingMode(true);
  };

  const exitMarketingPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/");
    }
    setIsMarketingMode(false);
    setPartnerSlug(null);
    fetchBootstrap(authTokenRef.current);
  };

  const openTeamPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/team");
    }
    setIsAdminMode(false);
    setIsMarketingMode(false);
    setIsGroupMode(false);
    setGroupUsername(null);
    setIsTeamMode(true);
  };

  const exitTeamPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/");
    }
    setIsTeamMode(false);
    setIsGroupMode(false);
    setGroupUsername(null);
    setPartnerSlug(null);
    fetchBootstrap(authTokenRef.current);
  };

  const openGroupPage = (username?: string | null) => {
    const cleanUsername = username ? String(username).trim().toLowerCase() : null;
    const nextPath = cleanUsername ? `/group/${encodeURIComponent(cleanUsername)}` : "/group";
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", nextPath);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setIsAdminMode(false);
    setIsMarketingMode(false);
    setIsTeamMode(false);
    setPartnerSlug(null);
    setIsPartnerApplyRoute(false);
    setLegalRoute(null);
    setGroupUsername(cleanUsername);
    setIsGroupMode(true);
  };

  const exitPartnerPortal = () => {
    if (
      typeof window !== "undefined" &&
      cabinetPortalDomain &&
      window.location.hostname.toLowerCase() === cabinetPortalDomain.domain.toLowerCase()
    ) {
      window.location.href = "https://www.sweetmarket.uz/";
      return;
    }
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/");
    }
    setPartnerSlug(null);
    fetchBootstrap(authTokenRef.current);
  };

  const openCustomDomainCabinet = () => {
    if (!customDomainTenant) return;
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/kabinet");
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setPartnerSlug(customDomainTenant.slug);
  };

  const exitSubPage = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/");
    }
    setIsPartnerApplyRoute(false);
    setLegalRoute(null);
    setPartnerSlug(null);
    fetchBootstrap(authTokenRef.current);
  };

  const openLegalDocPage = (doc: LegalDocKind, e?: React.MouseEvent) => {
    if (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
      e.preventDefault();
    }
    const nextPath = doc === "privacy" ? "/privacy" : "/offer";
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", nextPath);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    setLegalRoute(doc);
  };

  const scrollViewportToTop = () => {
    if (isDesktop && typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else if (mobileScrollRef.current) {
      mobileScrollRef.current.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  const resolveRestaurantForBrand = (target: BrandNavigationTarget): PartnerRestaurant => {
    if (target.restaurantId && Number(target.restaurantId) > 0) {
      const byId = restaurantsList.find((r) => Number(r.id) === Number(target.restaurantId));
      if (byId) return byId;
    }
    const norm = String(target.sellerName || "").trim().toLowerCase();
    const byName = restaurantsList.find((r) => r.name.trim().toLowerCase() === norm);
    if (byName) return byName;

    return {
      id: target.restaurantId && Number(target.restaurantId) > 0 ? Number(target.restaurantId) : -1,
      slug: "",
      name: target.sellerName || "Hamkor qandolatxona",
      partnerCategory: "Qandolatxona",
      description:
        "SweetMarket hamkor qandolatxona va mualliflik shirinliklar ustaxonasi. Har bir mahsulot sifat nazoratidan o'tgan.",
      address: "Toshkent shahri",
      phone: storeSettings.supportPhone,
      logoUrl: target.sellerLogoUrl ?? null,
      bannerImageUrl: null,
      isVerified: Boolean(target.sellerVerified),
      workingHours: storeSettings.workingHours,
      isAcceptingOrders: true,
      minOrderAmount: 0,
      pickupAddressNote: null,
      selfDeliveryEnabled: true,
      customDeliveryHoursMin: 3,
      acceptsCustomAiCakes: true,
      specialties: ["Tortlar", "Pishiriqlar", "Sovg'a to'plamlari"],
      rating: "4.9",
      isActive: true,
    };
  };

  const resolveBrandForProduct = (p: Product): BrandNavigationTarget => {
    const matched = p.restaurantId
      ? restaurantsList.find((r) => Number(r.id) === Number(p.restaurantId))
      : restaurantsList.find(
          (r) => r.name.trim().toLowerCase() === String(p.seller || "").trim().toLowerCase()
        );
    return {
      restaurantId: matched?.id ?? p.restaurantId ?? null,
      sellerName: matched?.name || p.seller || "Hamkor qandolatxona",
      sellerLogoUrl: p.sellerLogoUrl || matched?.logoUrl || null,
      sellerVerified: Boolean(matched?.isVerified ?? p.sellerVerified),
    };
  };

  const getBrandInitials = (name: string) => {
    const parts = String(name || "SM")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(name || "SM").slice(0, 2).toUpperCase();
  };

  const syncBrowserPathForTab = (tab: string, replace = false) => {
    if (typeof window === "undefined") return;
    if (isAdminMode || isMarketingMode || isTeamMode || isGroupMode || isPitchMode || isPartnerApplyRoute || partnerSlug || legalRoute) return;
    let nextPath = "/";
    if (tab === "search") {
      const matchedCat =
        selectedCategory && selectedCategory !== "Barchasi"
          ? categoriesList.find((c) => c.name.trim().toLowerCase() === selectedCategory.trim().toLowerCase())
          : null;
      nextPath = matchedCat?.slug ? `/katalog/${encodeURIComponent(matchedCat.slug)}` : "/katalog";
    } else if (tab === "ai_cake") {
      nextPath = "/ai-tort";
    } else if (tab === "restaurants") {
      nextPath = "/restoranlar";
    } else if (tab === "home") {
      nextPath = "/";
    } else {
      return;
    }
    if (window.location.pathname !== nextPath) {
      if (replace) {
        window.history.replaceState({}, "", nextPath);
      } else {
        window.history.pushState({}, "", nextPath);
      }
    }
  };

  const navigateStorefrontTab = (nextTab: string) => {
    setActiveTab(nextTab);
    syncBrowserPathForTab(nextTab);
  };

  const openProductPage = (product: Product) => {
    setViewHistory((prev) => [
      ...prev.slice(-9),
      { tab: activeTab, detailProductId, portfolioTarget },
    ]);
    setDetailProductId(product.id);
    setActiveTab("product_detail");
    if (typeof window !== "undefined") {
      const targetPath = `/product/${product.id}`;
      if (window.location.pathname !== targetPath) {
        window.history.pushState({}, "", targetPath);
      }
    }
    requestAnimationFrame(scrollViewportToTop);
  };

  const openRestaurantPortfolio = (target: BrandNavigationTarget) => {
    setViewHistory((prev) => [
      ...prev.slice(-9),
      { tab: activeTab, detailProductId, portfolioTarget },
    ]);
    setPortfolioTarget(target);
    setActiveTab("store_portfolio");
    if (typeof window !== "undefined") {
      const resolved = resolveRestaurantForBrand(target);
      const restIdentifier = resolved.slug || (resolved.id > 0 ? String(resolved.id) : null);
      if (restIdentifier) {
        const targetPath = `/partner-store/${encodeURIComponent(restIdentifier)}`;
        if (window.location.pathname !== targetPath) {
          window.history.pushState({}, "", targetPath);
        }
      }
    }
    requestAnimationFrame(scrollViewportToTop);
  };

  const handleNavigateBack = () => {
    setViewHistory((prev) => {
      if (prev.length === 0) {
        setDetailProductId(null);
        setPortfolioTarget(null);
        setActiveTab("home");
        syncBrowserPathForTab("home");
        return prev;
      }
      const last = prev[prev.length - 1];
      setDetailProductId(last.detailProductId);
      setPortfolioTarget(last.portfolioTarget);
      setActiveTab(last.tab);
      if (last.tab === "product_detail" && last.detailProductId && typeof window !== "undefined") {
        window.history.pushState({}, "", `/product/${last.detailProductId}`);
      } else if (last.tab === "store_portfolio" && last.portfolioTarget && typeof window !== "undefined") {
        const resolved = resolveRestaurantForBrand(last.portfolioTarget);
        const restIdentifier = resolved.slug || (resolved.id > 0 ? String(resolved.id) : null);
        if (restIdentifier) {
          window.history.pushState({}, "", `/partner-store/${encodeURIComponent(restIdentifier)}`);
        }
      } else {
        syncBrowserPathForTab(last.tab);
      }
      return prev.slice(0, -1);
    });
    requestAnimationFrame(scrollViewportToTop);
  };

  const handleOrderAiCakeAtStore = (restaurantId: number | null, restaurantName: string) => {
    if (restaurantId && restaurantId > 0) {
      setPreferredAiRestaurantId(restaurantId);
      setSelectedQuoteRestaurantId(restaurantId);
    }
    navigateStorefrontTab("ai_cake");
    showToastMsg(`${restaurantName} tanlandi — AI tort dizaynini yarating!`);
    requestAnimationFrame(scrollViewportToTop);
  };

  const activeDetailProduct = detailProductId
    ? productsList.find((p) => p.id === detailProductId) || null
    : null;
  const activeDetailRestaurant = activeDetailProduct
    ? resolveRestaurantForBrand(resolveBrandForProduct(activeDetailProduct))
    : null;
  const activePortfolioRestaurant = portfolioTarget
    ? resolveRestaurantForBrand(portfolioTarget)
    : null;

  const aiCakeEligibleRestaurants = restaurantsList.filter(
    (r) => r.isActive && r.isAcceptingOrders !== false && Boolean(r.acceptsCustomAiCakes)
  );
  const hasCustomAiCakeInCart = cartItemsList.some((item) => Boolean(item.aiCakeId));
  const readyCartPrepMinutes = (() => {
    const defaultMin = Number(storeSettings.readyCakeMinMinutes ?? 45);
    let maxMins = defaultMin;
    for (const item of cartItemsList) {
      if (!item.productId) continue;
      const prod = productsList.find((p) => Number(p.id) === Number(item.productId));
      const match = String(prod?.prepTime || "").match(/\d+/);
      if (match) {
        const parsed = Number(match[0]);
        if (Number.isFinite(parsed) && parsed > maxMins) {
          maxMins = Math.min(180, parsed);
        }
      }
    }
    return maxMins;
  })();
  const minCustomAiDeliveryMinutes =
    Math.max(3, Number(storeSettings.selfDeliveryMinHours ?? 3)) * 60 +
    Number(storeSettings.readyCakeMinMinutes ?? 45);

  useEffect(() => {
    if (hasCustomAiCakeInCart) {
      if (deliverySpeed === "fast" || deliverySpeed === "medium" || deliverySpeed === "slow") {
        setDeliverySpeed("scheduled");
      }
      if (scheduledTimeSlot.startsWith("Tezkor")) {
        const firstSlot = storeSettings.selfDeliveryTimeSlots?.[0] || "12:00 – 15:00";
        setScheduledTimeSlot(firstSlot);
      }
    }
  }, [hasCustomAiCakeInCart, deliverySpeed, scheduledTimeSlot, storeSettings.selfDeliveryTimeSlots]);
  const birthdayExtrasSummary = computeBirthdayExtrasSummary(birthdayExtras);
  const toggleBirthdayExtra = (extraId: string) => {
    setBirthdayExtras((prev) =>
      prev.includes(extraId) ? prev.filter((id) => id !== extraId) : [...prev, extraId]
    );
  };
  const cartCount = cartItemsList.reduce((acc, item) => acc + item.quantity, 0);
  const cartItemsSubtotal = cartItemsList.reduce(
    (acc, item) => acc + item.unitPrice * item.quantity,
    0
  );
  const cartSubtotal =
    cartItemsSubtotal + (cartItemsList.length > 0 ? birthdayExtrasSummary.totalAmount : 0);
  const fallbackDeliveryFee =
    cartSubtotal === 0 || deliverySpeed === "pickup"
      ? 0
      : deliverySpeed === "fast"
      ? storeSettings.expressDeliveryFee
      : deliverySpeed === "scheduled"
      ? cartSubtotal >= storeSettings.freeDeliveryThreshold
        ? 0
        : storeSettings.scheduledDeliveryFee ?? 12000
      : deliverySpeed === "slow"
      ? cartSubtotal >= storeSettings.freeDeliveryThreshold
        ? 0
        : storeSettings.slowDeliveryFee
      : cartSubtotal >= storeSettings.freeDeliveryThreshold
      ? 0
      : storeSettings.standardDeliveryFee;
  const fallbackServiceFee =
    cartSubtotal === 0
      ? 0
      : Math.min(
          storeSettings.serviceFeeMax,
          Math.round((cartSubtotal * storeSettings.serviceFeePercent) / 100)
        );
  const fallbackAppliedBonus = useBonusInCart ? Math.min(bonusCoins, Math.floor(cartSubtotal * 0.5)) : 0;

  const deliveryFee =
    cartItemsList.length > 0 && serverCheckoutPreview ? serverCheckoutPreview.deliveryFee : fallbackDeliveryFee;
  const serviceFee =
    cartItemsList.length > 0 && serverCheckoutPreview ? serverCheckoutPreview.serviceFee : fallbackServiceFee;
  const appliedBonus =
    cartItemsList.length > 0 && serverCheckoutPreview ? serverCheckoutPreview.bonusUsed : fallbackAppliedBonus;
  // All promo rules & calculations run strictly on the server via /api/checkout/preview
  const promoDiscountAmount =
    cartItemsList.length > 0 && serverCheckoutPreview ? serverCheckoutPreview.promoDiscount : 0;
  const cartTotal =
    cartItemsList.length > 0 && serverCheckoutPreview
      ? serverCheckoutPreview.totalAmount
      : Math.max(0, cartSubtotal - fallbackAppliedBonus) + fallbackDeliveryFee + fallbackServiceFee;

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2800);
  };

  const buildAuthHeaders = (
    token: string | null,
    includeJsonContentType = true
  ): Record<string, string> => {
    const headers: Record<string, string> = {
      "X-Requested-With": "XMLHttpRequest",
    };
    if (includeJsonContentType) {
      headers["Content-Type"] = "application/json";
    }
    if (token && token !== "cookie-session") {
      headers.Authorization = `Bearer ${token}`;
    }
    return headers;
  };

  const applyAuthenticatedUser = (user: any, token?: string) => {
    if (token) {
      authTokenRef.current = token;
      setAuthToken(token);
      hasCookieSessionRef.current = true;
    }
    if (!user) return;
    hasCookieSessionRef.current = true;
    setIsTelegramVerified(Boolean(user.telegramId));
    setIsWentricConnected(Boolean(user.wentricId));
    setWentricCode(
      typeof user.wentricCode === "string" && user.wentricCode.trim()
        ? user.wentricCode.trim()
        : null
    );
    if (typeof user.role === "string" && user.role) setUserRole(user.role);
    const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
    if (fullName) setUserName(fullName);
    setUserEmail(typeof user.email === "string" && user.email.trim() ? user.email.trim() : null);
    if (user.phone) {
      setUserPhone(user.phone);
      if (user.phone !== "Kiritilmagan") {
        setDeliveryPhone((prev) => (prev.trim() ? prev : String(user.phone)));
      }
    } else {
      setUserPhone("Kiritilmagan");
    }
    if (user.address) setUserAddress(user.address);
    if (typeof user.latitude === "number" && Number.isFinite(user.latitude)) {
      setUserLatitude(user.latitude);
    }
    if (typeof user.longitude === "number" && Number.isFinite(user.longitude)) {
      setUserLongitude(user.longitude);
    }
    if (user.birthDate) setUserBirthDate(user.birthDate);
    if (user.favoriteFlavor) setFavoriteFlavor(user.favoriteFlavor);
    if (typeof user.onboardingCompleted === "boolean") {
      setOnboardingCompleted(user.onboardingCompleted);
    }
    if (user.preferredPayment) setPaymentMethod(normalizeOnlinePaymentMethod(user.preferredPayment));
    if (typeof user.notifyOrders === "boolean") setNotifyOrders(user.notifyOrders);
    if (typeof user.notifyPromos === "boolean") setNotifyPromos(user.notifyPromos);
    if (user.photoUrl) setUserAvatar(user.photoUrl);
    if (user.telegramUsername) setTelegramUsername(user.telegramUsername);
    if (typeof user.bonusCoins === "number") setBonusCoins(user.bonusCoins);
  };

  const handleWentricAuthSuccess = async (payload: WentricAuthPayload) => {
    if (!payload?.user) return;
    applyAuthenticatedUser(payload.user);
    setCanAccessAdmin(Boolean(payload.canAccessAdmin));
    setCanAccessMarketing(Boolean(payload.canAccessMarketing || payload.canAccessAdmin));
    setIsMasterAdmin(Boolean(payload.isMasterAdmin));
    setShowTelegramAuthModal(false);
    setTelegramAuthSession(null);
    showToastMsg("Wentric ID orqali muvaffaqiyatli kirdingiz!");
    await fetchBootstrap();
  };

  const ensureSessionToken = async (): Promise<string | null> => {
    if (authTokenRef.current) return authTokenRef.current;
    if (hasCookieSessionRef.current) return "cookie-session";
    if (guestSessionPromiseRef.current) return guestSessionPromiseRef.current;

    guestSessionPromiseRef.current = (async () => {
      try {
        const res = await fetch("/api/auth/guest", {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
          credentials: "include",
          body: JSON.stringify({
            firstName: userName && userName !== "Mehmon" ? userName : "Mehmon",
            address: userAddress,
          }),
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data.token && data.user) {
          applyAuthenticatedUser(data.user, data.token);
          return data.token as string;
        }
        return null;
      } catch {
        return null;
      } finally {
        guestSessionPromiseRef.current = null;
      }
    })();

    return guestSessionPromiseRef.current;
  };

  const fetchBootstrap = async (tokenOverride?: string | null) => {
    try {
      const headers: Record<string, string> = {};
      const activeToken = tokenOverride ?? authTokenRef.current;
      if (activeToken) {
        headers.Authorization = `Bearer ${activeToken}`;
      }
      const res = await fetch("/api/bootstrap", {
        headers,
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setDbConnected(Boolean(data.dbConnected));
      setCanAccessAdmin(Boolean(data.canAccessAdmin));
      setCanAccessMarketing(Boolean(data.canAccessMarketing || data.canAccessAdmin));
      setIsMasterAdmin(Boolean(data.isMasterAdmin));
      setIsRestaurantPartner(Boolean(data.isRestaurantPartner));
      setTolovgoConfigured(Boolean(data.tolovgoConfigured));
      if (data.botUsername) setBotUsername(data.botUsername);

      if (data.storeSettings) {
        const nextSlots =
          Array.isArray(data.storeSettings.selfDeliveryTimeSlots) &&
          data.storeSettings.selfDeliveryTimeSlots.length > 0
            ? data.storeSettings.selfDeliveryTimeSlots.map((s: unknown) => String(s))
            : ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00", "21:00 – 23:00"];
        setStoreSettings({
          storeName: data.storeSettings.storeName || "SweetMarket",
          tagline: data.storeSettings.tagline || "Shirinliklar dunyosi",
          supportPhone: data.storeSettings.supportPhone || "+998 71 200 00 00",
          workingHours: data.storeSettings.workingHours || "Har kuni 09:00 – 23:00",
          freeDeliveryThreshold: Number(data.storeSettings.freeDeliveryThreshold ?? 200000),
          deliveryFee: Number(data.storeSettings.deliveryFee ?? 15000),
          expressDeliveryFee: Number(data.storeSettings.expressDeliveryFee ?? 35000),
          standardDeliveryFee: Number(
            data.storeSettings.standardDeliveryFee ?? data.storeSettings.deliveryFee ?? 15000
          ),
          slowDeliveryFee: Number(data.storeSettings.slowDeliveryFee ?? 8000),
          scheduledDeliveryFee: Number(data.storeSettings.scheduledDeliveryFee ?? 12000),
          pickupBonusAmount: Number(data.storeSettings.pickupBonusAmount ?? 3400),
          readyCakeMinMinutes: Number(data.storeSettings.readyCakeMinMinutes ?? 45),
          selfDeliveryMinHours: Number(data.storeSettings.selfDeliveryMinHours ?? 3),
          selfDeliveryStandardHoursMax: Number(data.storeSettings.selfDeliveryStandardHoursMax ?? 24),
          selfDeliveryMaxDays: Number(data.storeSettings.selfDeliveryMaxDays ?? 10),
          selfDeliveryTimeSlots: nextSlots,
          serviceFeePercent: Number(data.storeSettings.serviceFeePercent ?? 5),
          serviceFeeMax: Number(data.storeSettings.serviceFeeMax ?? 35000),
          cashbackPercent: Number(data.storeSettings.cashbackPercent ?? 5),
          aiImageModel: data.storeSettings.aiImageModel || "black-forest-labs/FLUX.1-schnell",
          platformPaused: Boolean(data.storeSettings.platformPaused),
          platformPauseMessage: data.storeSettings.platformPauseMessage || null,
          platformPausedAt: data.storeSettings.platformPausedAt || null,
        });
        setScheduledTimeSlot((prev) => (nextSlots.includes(prev) ? prev : nextSlots[0]));
        if (
          data.storeSettings.aiImageModel === "black-forest-labs/FLUX.1-dev" ||
          data.storeSettings.aiImageModel === "gpt-image-2.5-flare" ||
          data.storeSettings.aiImageModel === "black-forest-labs/FLUX.1-schnell"
        ) {
          setSelectedAiModel(data.storeSettings.aiImageModel);
        }
      }

      if (Array.isArray(data.categories)) {
        setCategoriesList(data.categories);
      }

      if (Array.isArray(data.banners)) {
        setBannersList(data.banners);
      }

      if (Array.isArray(data.restaurants)) {
        setRestaurantsList(data.restaurants);
      }

      const pathNow =
        typeof window !== "undefined"
          ? window.location.pathname.replace(/\/+$/, "").toLowerCase() || "/"
          : "/";
      const onReservedSellerRoute =
        isAdminLocation() ||
        isMarketingLocation() ||
        isTeamLocation() ||
        isGroupLocation() ||
        Boolean(getLegalDocFromLocation()) ||
        Boolean(getPartnerSlugFromLocation());

      if (data.sellerPortalConfig && data.sellerPortalConfig.domain) {
        setSellerPortalDomain(data.sellerPortalConfig);
        if (!onReservedSellerRoute && pathNow === "/") {
          if (data.sellerPortalConfig.targetMode === "directory") {
            setIsPartnerApplyRoute(false);
            setPartnerSlug("partner");
          } else {
            setIsPartnerApplyRoute(true);
          }
        }
      } else {
        setSellerPortalDomain(null);
        if (!isPartnerApplyLocation()) {
          setIsPartnerApplyRoute(false);
        }
      }

      if (data.cabinetPortalConfig && data.cabinetPortalConfig.domain) {
        setCabinetPortalDomain(data.cabinetPortalConfig);
        if (!onReservedSellerRoute && pathNow === "/") {
          setIsPartnerApplyRoute(false);
          setPartnerSlug((prev) => prev || "partner");
        }
      } else {
        setCabinetPortalDomain(null);
        if (isDefaultCabinetDomainRoot()) {
          setPartnerSlug(null);
        }
      }

      if (data.customDomainTenant && data.customDomainTenant.slug) {
        const tenant = data.customDomainTenant;
        setCustomDomainTenant(tenant);
        const onReservedRoute =
          onReservedSellerRoute || isPartnerApplyLocation();
        if (!onReservedRoute) {
          if (isKabinetLocation()) {
            setPartnerSlug(tenant.slug);
          } else if (tenant.customDomainTargetMode === "cabinet" && pathNow === "/") {
            setPartnerSlug(tenant.slug);
          } else if (pathNow === "/") {
            setPortfolioTarget({
              restaurantId: tenant.id,
              sellerName: tenant.name,
              sellerLogoUrl: tenant.logoUrl || null,
              sellerVerified: Boolean(tenant.isVerified),
            });
            setActiveTab("store_portfolio");
          }
        }
      } else {
        setCustomDomainTenant(null);
      }

      const mappedProducts: Product[] = Array.isArray(data.products)
        ? data.products.map((p: any) => ({
            id: String(p.id),
            name: p.name,
            category: p.category,
            price: Number(p.price),
            rating: Number(p.rating || 4.9),
            image: p.imageUrl || CATEGORY_DEFAULT_IMAGES[p.category] || DEFAULT_FOOD_IMAGE,
            galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
            seller: p.seller,
            weight: p.weight || "1.0 kg",
            prepTime: p.prepTime || "35 daqiqa",
            description: p.description || "",
            tags: Array.isArray(p.tags) ? p.tags : ["Halol", "Yangi"],
            stock: Number(p.stock ?? 20),
            restaurantId: p.restaurantId ?? null,
            sellerVerified: Boolean(p.sellerVerified),
            sellerLogoUrl: p.sellerLogoUrl ?? null,
            sellerSlug: p.sellerSlug ?? null,
            isSpecialOffer: Boolean(p.isSpecialOffer),
            targetGender: p.targetGender || "unisex",
            targetRecipients: Array.isArray(p.targetRecipients) ? p.targetRecipients : ["all"],
          }))
        : [];
      setProductsList(mappedProducts);

      if (data.user) {
        applyAuthenticatedUser(data.user);
      }

      if (Array.isArray(data.favoriteProductIds)) {
        const nextFavs: { [key: string]: boolean } = {};
        data.favoriteProductIds.forEach((pid: number) => {
          nextFavs[String(pid)] = true;
        });
        setFavorites(nextFavs);
        if (data.favoriteProductIds.length > 0) {
          setExpandedFavId(String(data.favoriteProductIds[0]));
        }
      }

      if (data.favoriteOccasions && typeof data.favoriteOccasions === "object") {
        setFavOccasionTags(data.favoriteOccasions);
      }

      if (Array.isArray(data.cartItems)) {
        setCartItemsList(
          data.cartItems.map((c: any) => {
            const matchedProduct = c.productId
              ? mappedProducts.find((p) => Number(p.id) === Number(c.productId))
              : undefined;
            return {
              id: String(c.id),
              productId: c.productId ? Number(c.productId) : null,
              aiCakeId: c.aiCakeId ? Number(c.aiCakeId) : null,
              name: c.customTitle || matchedProduct?.name || "Shirinlik",
              image: c.imageUrl || matchedProduct?.image || DEFAULT_FOOD_IMAGE,
              unitPrice: Number(c.unitPrice || matchedProduct?.price || 0),
              quantity: Number(c.quantity || 1),
            };
          })
        );
      }

      if (Array.isArray(data.orders)) {
        setOrdersList(
          data.orders.map((o: any) => {
            const parsedItems = Array.isArray(o.itemsJson) ? o.itemsJson : [];
            const rawStatus = String(o.status || "pending");
            return {
              id: String(o.id),
              orderNumber: o.orderNumber,
              restaurantId: o.restaurantId ? Number(o.restaurantId) : null,
              summary: parsedItems.length
                ? parsedItems.map((i: any) => `${i.name} (${i.quantity} dona)`).join(", ")
                : "Buyurtma",
              totalAmount: Number(o.totalAmount || 0),
              status: mapOrderStatusLabel(rawStatus),
              rawStatus,
              dateLabel: o.createdAt
                ? new Date(o.createdAt).toLocaleString("uz-UZ", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Bugun",
              image: parsedItems[0]?.image || DEFAULT_FOOD_IMAGE,
              deliveryAddress: o.deliveryAddress || userAddress,
              deliveryLatitude:
                typeof o.deliveryLatitude === "number" && Number.isFinite(o.deliveryLatitude)
                  ? o.deliveryLatitude
                  : null,
              deliveryLongitude:
                typeof o.deliveryLongitude === "number" && Number.isFinite(o.deliveryLongitude)
                  ? o.deliveryLongitude
                  : null,
              paymentMethod: normalizeOnlinePaymentMethod(o.paymentMethod),
              paymentStatus: o.paymentStatus || "pending",
              tolovgoOrderId: o.tolovgoOrderId || null,
              tolovgoPayUrl: o.tolovgoPayUrl || null,
              cakeInscription: o.cakeInscription || null,
              birthdayExtras: Array.isArray(o.birthdayExtrasJson) ? o.birthdayExtrasJson : [],
              birthdayExtrasTotal: Number(o.birthdayExtrasTotal || 0),
              deliverySpeed: o.deliverySpeed || "medium",
              scheduledDeliveryAt: o.scheduledDeliveryAt || null,
              pickupBonusAwarded: Number(o.pickupBonusAwarded || 0),
              items: parsedItems.map((i: any) => ({
                name: String(i.name || "Shirinlik"),
                quantity: Number(i.quantity || 1),
                unitPrice: Number(i.unitPrice || 0),
                image: i.image,
              })),
            };
          })
        );
      }

      if (Array.isArray(data.reviews)) {
        setReviewsList(data.reviews);
      }

      if (Array.isArray(data.aiCakes)) {
        setAiCakesList(data.aiCakes);
        const nextMap = new Map<number, string>();
        data.aiCakes.forEach((c: AiCakeRecord) => {
          if (c.id) nextMap.set(Number(c.id), String(c.quoteStatus || "generated"));
        });
        prevAiCakesStatusRef.current = nextMap;
      }

      if (Array.isArray(data.aiCakeDrafts)) {
        setAiCakeDrafts(data.aiCakeDrafts);
      }

      if (Array.isArray(data.birthdayReminders)) {
        setBirthdayReminders(data.birthdayReminders);
      }

      if (Array.isArray(data.readyCakeRequests)) {
        setReadyCakeRequestsList(data.readyCakeRequests);
      } else {
        setReadyCakeRequestsList([]);
      }

      if (Array.isArray(data.mediaFiles)) {
        setUploadedMediaFiles(data.mediaFiles);
        const validIds = new Set(data.mediaFiles.map((m: MediaFileRecord) => Number(m.id)));
        setOrderAttachmentIds((prev) => prev.filter((id) => validIds.has(id)));
      } else {
        setUploadedMediaFiles([]);
      }

      if (
        data.user &&
        !data.user.onboardingCompleted &&
        !onboardingPromptedRef.current &&
        !isAdminMode &&
        !isMarketingMode &&
        !isTeamMode &&
        !isGroupMode &&
        !isPitchMode &&
        !partnerSlug
      ) {
        const missingPhone =
          !data.user.phone ||
          data.user.phone === "Kiritilmagan" ||
          String(data.user.phone).replace(/\D/g, "").length < 7;
        const missingBirth = !data.user.birthDate;
        if (missingPhone || missingBirth) {
          onboardingPromptedRef.current = true;
          setShowOnboardingModal(true);
        }
      }
    } catch {
      setDbConnected(false);
    } finally {
      setIsBootstrapping(false);
    }
  };

  const silentLiveSync = async (manual = false) => {
    if (isAdminMode || isMarketingMode || isTeamMode || isGroupMode || isPitchMode || isPartnerApplyRoute || partnerSlug || legalRoute) return;
    const now = Date.now();
    if (!manual && now - lastLiveSyncAtRef.current < 2200) return;
    lastLiveSyncAtRef.current = now;

    try {
      const headers: Record<string, string> = {};
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch("/api/live-sync", {
        headers,
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      setDbConnected(Boolean(data.dbConnected));

      if (Array.isArray(data.restaurants)) {
        setRestaurantsList(data.restaurants);
      }

      let latestProducts: Product[] = productsList;
      if (Array.isArray(data.products)) {
        latestProducts = data.products.map((p: any) => ({
          id: String(p.id),
          name: p.name,
          category: p.category,
          price: Number(p.price),
          rating: Number(p.rating || 4.9),
          image: p.imageUrl || CATEGORY_DEFAULT_IMAGES[p.category] || DEFAULT_FOOD_IMAGE,
          galleryImages: Array.isArray(p.galleryImages) ? p.galleryImages : [],
          seller: p.seller,
          weight: p.weight || "1.0 kg",
          prepTime: p.prepTime || "35 daqiqa",
          description: p.description || "",
          tags: Array.isArray(p.tags) ? p.tags : ["Halol", "Yangi"],
          stock: Number(p.stock ?? 20),
          restaurantId: p.restaurantId ?? null,
          sellerVerified: Boolean(p.sellerVerified),
          sellerLogoUrl: p.sellerLogoUrl ?? null,
          sellerSlug: p.sellerSlug ?? null,
          isSpecialOffer: Boolean(p.isSpecialOffer),
          targetGender: p.targetGender || "unisex",
          targetRecipients: Array.isArray(p.targetRecipients) ? p.targetRecipients : ["all"],
        }));
        setProductsList(latestProducts);
      }

      if (Array.isArray(data.readyCakeRequests)) {
        setReadyCakeRequestsList(data.readyCakeRequests);
      }

      if (data.storeSettings) {
        const nextSlots =
          Array.isArray(data.storeSettings.selfDeliveryTimeSlots) &&
          data.storeSettings.selfDeliveryTimeSlots.length > 0
            ? data.storeSettings.selfDeliveryTimeSlots.map((s: unknown) => String(s))
            : ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00", "21:00 – 23:00"];
        setStoreSettings((prev) => ({
          ...prev,
          storeName: data.storeSettings.storeName || prev.storeName,
          tagline: data.storeSettings.tagline || prev.tagline,
          supportPhone: data.storeSettings.supportPhone || prev.supportPhone,
          workingHours: data.storeSettings.workingHours || prev.workingHours,
          freeDeliveryThreshold: Number(data.storeSettings.freeDeliveryThreshold ?? prev.freeDeliveryThreshold),
          deliveryFee: Number(data.storeSettings.deliveryFee ?? prev.deliveryFee),
          expressDeliveryFee: Number(data.storeSettings.expressDeliveryFee ?? prev.expressDeliveryFee),
          standardDeliveryFee: Number(
            data.storeSettings.standardDeliveryFee ?? data.storeSettings.deliveryFee ?? prev.standardDeliveryFee
          ),
          slowDeliveryFee: Number(data.storeSettings.slowDeliveryFee ?? prev.slowDeliveryFee),
          scheduledDeliveryFee: Number(data.storeSettings.scheduledDeliveryFee ?? prev.scheduledDeliveryFee),
          pickupBonusAmount: Number(data.storeSettings.pickupBonusAmount ?? prev.pickupBonusAmount),
          readyCakeMinMinutes: Number(data.storeSettings.readyCakeMinMinutes ?? prev.readyCakeMinMinutes),
          selfDeliveryMinHours: Number(data.storeSettings.selfDeliveryMinHours ?? prev.selfDeliveryMinHours),
          selfDeliveryStandardHoursMax: Number(
            data.storeSettings.selfDeliveryStandardHoursMax ?? prev.selfDeliveryStandardHoursMax
          ),
          selfDeliveryMaxDays: Number(data.storeSettings.selfDeliveryMaxDays ?? prev.selfDeliveryMaxDays),
          selfDeliveryTimeSlots: nextSlots,
          serviceFeePercent: Number(data.storeSettings.serviceFeePercent ?? prev.serviceFeePercent),
          serviceFeeMax: Number(data.storeSettings.serviceFeeMax ?? prev.serviceFeeMax),
          cashbackPercent: Number(data.storeSettings.cashbackPercent ?? prev.cashbackPercent),
          aiImageModel: data.storeSettings.aiImageModel || prev.aiImageModel,
          privacyPolicyText: data.storeSettings.privacyPolicyText ?? prev.privacyPolicyText,
          publicOfferText: data.storeSettings.publicOfferText ?? prev.publicOfferText,
          legalUpdatedAt: data.storeSettings.legalUpdatedAt ?? prev.legalUpdatedAt,
          platformPaused: Boolean(data.storeSettings.platformPaused),
          platformPauseMessage: data.storeSettings.platformPauseMessage ?? prev.platformPauseMessage,
          platformPausedAt: data.storeSettings.platformPausedAt ?? prev.platformPausedAt,
        }));
      }

      if (Array.isArray(data.cartItems)) {
        const refProds = latestProducts.length > 0 ? latestProducts : productsList;
        setCartItemsList(
          data.cartItems.map((c: any) => {
            const matchedProduct = c.productId
              ? refProds.find((p: Product) => Number(p.id) === Number(c.productId))
              : undefined;
            return {
              id: String(c.id),
              productId: c.productId ? Number(c.productId) : null,
              aiCakeId: c.aiCakeId ? Number(c.aiCakeId) : null,
              name: c.customTitle || matchedProduct?.name || "Shirinlik",
              image: c.imageUrl || matchedProduct?.image || DEFAULT_FOOD_IMAGE,
              unitPrice: Number(c.unitPrice || matchedProduct?.price || 0),
              quantity: Number(c.quantity || 1),
            };
          })
        );
      }

      if (Array.isArray(data.orders)) {
        setOrdersList(
          data.orders.map((o: any) => {
            const parsedItems = Array.isArray(o.itemsJson) ? o.itemsJson : [];
            const rawStatus = String(o.status || "pending");
            return {
              id: String(o.id),
              orderNumber: o.orderNumber,
              restaurantId: o.restaurantId ? Number(o.restaurantId) : null,
              summary: parsedItems.length
                ? parsedItems.map((i: any) => `${i.name} (${i.quantity} dona)`).join(", ")
                : "Buyurtma",
              totalAmount: Number(o.totalAmount || 0),
              status: mapOrderStatusLabel(rawStatus),
              rawStatus,
              dateLabel: o.createdAt
                ? new Date(o.createdAt).toLocaleString("uz-UZ", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "Bugun",
              image: parsedItems[0]?.image || DEFAULT_FOOD_IMAGE,
              deliveryAddress: o.deliveryAddress || userAddress,
              deliveryLatitude:
                typeof o.deliveryLatitude === "number" && Number.isFinite(o.deliveryLatitude)
                  ? o.deliveryLatitude
                  : null,
              deliveryLongitude:
                typeof o.deliveryLongitude === "number" && Number.isFinite(o.deliveryLongitude)
                  ? o.deliveryLongitude
                  : null,
              paymentMethod: normalizeOnlinePaymentMethod(o.paymentMethod),
              paymentStatus: o.paymentStatus || "pending",
              tolovgoOrderId: o.tolovgoOrderId || null,
              tolovgoPayUrl: o.tolovgoPayUrl || null,
              cakeInscription: o.cakeInscription || null,
              birthdayExtras: Array.isArray(o.birthdayExtrasJson) ? o.birthdayExtrasJson : [],
              birthdayExtrasTotal: Number(o.birthdayExtrasTotal || 0),
              deliverySpeed: o.deliverySpeed || "medium",
              scheduledDeliveryAt: o.scheduledDeliveryAt || null,
              pickupBonusAwarded: Number(o.pickupBonusAwarded || 0),
              items: parsedItems.map((i: any) => ({
                name: String(i.name || "Shirinlik"),
                quantity: Number(i.quantity || 1),
                unitPrice: Number(i.unitPrice || 0),
                image: i.image,
              })),
            };
          })
        );
      }

      if (Array.isArray(data.aiCakes)) {
        const nextCakes = data.aiCakes as AiCakeRecord[];
        let newlyQuoted = false;
        const nextStatusMap = new Map<number, string>();
        for (const cake of nextCakes) {
          if (!cake.id) continue;
          const status = String(cake.quoteStatus || "generated");
          nextStatusMap.set(Number(cake.id), status);
          const prevStatus = prevAiCakesStatusRef.current.get(Number(cake.id));
          if (prevStatus === "pending_quote" && status === "quoted") {
            newlyQuoted = true;
          }
        }
        prevAiCakesStatusRef.current = nextStatusMap;
        setAiCakesList(nextCakes);
        setGeneratedCakeResult((prev) => {
          if (!prev?.id) return prev;
          const updated = nextCakes.find((c) => Number(c.id) === Number(prev.id));
          return updated ? { ...prev, ...updated } : prev;
        });
        if (newlyQuoted) {
          showToastMsg("Hamkor AI tortingiz narxini tasdiqladi! Savatga qo'shishingiz mumkin.");
        }
      }

      if (manual) {
        showToastMsg("Ma'lumotlar yangilandi!");
      }
    } catch {
      if (manual) showToastMsg("Yangilashda xatolik yuz berdi");
    }
  };

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch {
        // Ignore non-Telegram environments
      }
    }

    const paidParam =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("paid")?.trim() || null
        : null;
    if (paidParam && typeof window !== "undefined") {
      try {
        window.history.replaceState({}, "", window.location.pathname || "/");
      } catch {
        // Ignore history restriction
      }
    }

    const verifyReturnedPayment = async (orderCode: string, activeToken: string | null) => {
      setVerifyingTolovGoReturn(true);
      try {
        const headers = buildAuthHeaders(activeToken || authTokenRef.current, false);
        const res = await fetch(
          `/api/payments/tolovgo/status/${encodeURIComponent(orderCode)}`,
          { headers, credentials: "include" }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.paid && data.saved) {
          setPendingTolovGoCheckout(null);
          setCartItemsList([]);
          setOrderAttachmentIds([]);
          setUseBonusInCart(false);
          setActiveCheckoutPromo(null);
          setCustomerNote("");
          setCakeInscription("");
          setBirthdayExtras([]);
          setShowCartBirthdayExtras(false);
          await fetchBootstrap(activeToken || authTokenRef.current);
          setActiveTab("orders");
          showToastMsg(
            `✅ To'lov tasdiqlandi! Buyurtma ${data.orderNumber || ""} saqlandi va tasdiqlandi.`
          );
        } else if (res.ok && !data.paid) {
          if (data.payUrl && toSafeHref(data.payUrl)) {
            setPendingTolovGoCheckout({
              orderNumber: data.orderNumber || orderCode,
              subtotalAmount: 0,
              deliveryFee: 0,
              serviceFee: 0,
              totalAmount: 0,
              payUrl: toSafeHref(data.payUrl)!,
            });
          }
          showToastMsg("⚠️ To'lov amalga oshirilmadi yoki bekor qilindi. Buyurtma saqlanmadi.");
        } else {
          showToastMsg(
            data.error || "To'lov tasdiqlanmadi. Buyurtma saqlanmadi."
          );
        }
      } catch {
        showToastMsg("To'lov holatini tekshirib bo'lmadi.");
      } finally {
        setVerifyingTolovGoReturn(false);
      }
    };

    const init = async () => {
      let resolvedToken: string | null = null;
      if (tg?.initData) {
        try {
          const authRes = await fetch("/api/auth/telegram-webapp", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
            credentials: "include",
            body: JSON.stringify({ initData: tg.initData }),
          });
          if (authRes.ok) {
            const authData = await authRes.json();
            applyAuthenticatedUser(authData.user, authData.token);
            setCanAccessAdmin(Boolean(authData.canAccessAdmin));
            setCanAccessMarketing(Boolean(authData.canAccessMarketing || authData.canAccessAdmin));
            setIsMasterAdmin(Boolean(authData.isMasterAdmin));
            resolvedToken = authData.token || null;
            await fetchBootstrap(resolvedToken);
            if (paidParam) {
              await verifyReturnedPayment(paidParam, resolvedToken);
            }
            return;
          } else {
            const errBody = await authRes.json().catch(() => null);
            if (errBody?.securityLockdown && errBody?.incident) {
              triggerSecurityLockdown(errBody.incident);
            }
          }
        } catch {
          // Fall through to standard bootstrap
        }
      }
      await fetchBootstrap(null);
      if (paidParam) {
        await verifyReturnedPayment(paidParam, authTokenRef.current);
      }
    };

    init();
  }, []);

  useEffect(() => {
    const onLockdown = (ev: Event) => {
      const detail = (ev as CustomEvent<SecurityIncidentClientPayload>).detail;
      if (detail) setLockdownIncident(detail);
    };
    window.addEventListener(SECURITY_LOCKDOWN_EVENT, onLockdown);

    let cancelled = false;
    const surfaceParam = isAdminMode ? "?surface=admin" : "";
    fetch(`/api/security/lockdown-status${surfaceParam}`, {
      credentials: "include",
      cache: "no-store",
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.locked && data?.incident) {
          setLockdownIncident(data.incident);
        } else if (!cancelled && data && data.locked === false) {
          setLockdownIncident(null);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener(SECURITY_LOCKDOWN_EVENT, onLockdown);
    };
  }, [isAdminMode]);

  useEffect(() => {
    if (!pendingTolovGoCheckout?.orderNumber) return;
    let cancelled = false;

    const pollPendingOrder = async () => {
      if (cancelled) return;
      try {
        const token = authTokenRef.current || (hasCookieSessionRef.current ? "cookie-session" : null);
        if (!token) return;
        const res = await fetch(
          `/api/payments/tolovgo/status/${encodeURIComponent(pendingTolovGoCheckout.orderNumber)}`,
          { headers: buildAuthHeaders(token, false), credentials: "include" }
        );
        if (!res.ok || cancelled) return;
        const data = await res.json().catch(() => ({}));
        if (data.paid && data.saved) {
          setPendingTolovGoCheckout(null);
          setCartItemsList([]);
          setOrderAttachmentIds([]);
          setUseBonusInCart(false);
          setActiveCheckoutPromo(null);
          setCustomerNote("");
          setCakeInscription("");
          setBirthdayExtras([]);
          setShowCartBirthdayExtras(false);
          await fetchBootstrap(authTokenRef.current);
          setActiveTab("orders");
          showToastMsg(
            `✅ To'lov tasdiqlandi! Buyurtma ${data.orderNumber || pendingTolovGoCheckout.orderNumber} avtomatik saqlandi!`
          );
        }
      } catch {
        // Ignore transient poll error
      }
    };

    const interval = setInterval(pollPendingOrder, 4500);
    const onFocus = () => {
      if (!document.hidden) void pollPendingOrder();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [pendingTolovGoCheckout?.orderNumber]);

  const hasPendingQuoteOrActiveOrder =
    aiCakesList.some((c) => c.quoteStatus === "pending_quote") ||
    ordersList.some(
      (o) => o.rawStatus === "pending" || o.rawStatus === "preparing" || o.rawStatus === "delivering"
    );

  useEffect(() => {
    if (isAdminMode || isMarketingMode || isTeamMode || isGroupMode || isPitchMode || isPartnerApplyRoute || partnerSlug || legalRoute) return;
    const intervalMs =
      activeTab === "ai_cake" ||
      activeTab === "orders" ||
      activeTab === "cart" ||
      hasPendingQuoteOrActiveOrder
        ? 6000
        : 15000;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      silentLiveSync(false);
    }, intervalMs);

    const handleVisibilityOrFocus = () => {
      if (typeof document !== "undefined" && document.hidden) return;
      silentLiveSync(false);
    };
    window.addEventListener("focus", handleVisibilityOrFocus);
    document.addEventListener("visibilitychange", handleVisibilityOrFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", handleVisibilityOrFocus);
      document.removeEventListener("visibilitychange", handleVisibilityOrFocus);
    };
  }, [isAdminMode, isMarketingMode, isTeamMode, isGroupMode, isPitchMode, isPartnerApplyRoute, partnerSlug, legalRoute, activeTab, hasPendingQuoteOrActiveOrder]);

  useEffect(() => {
    if (pendingProductLookupRef.current && productsList.length > 0) {
      const lookup = pendingProductLookupRef.current;
      const matched = productsList.find(
        (p) => p.id === lookup || (p.slug && p.slug.toLowerCase() === lookup.toLowerCase())
      );
      if (matched) {
        pendingProductLookupRef.current = null;
        setDetailProductId(matched.id);
        setActiveTab("product_detail");
      }
    }
  }, [productsList]);

  useEffect(() => {
    if (pendingStoreLookupRef.current && restaurantsList.length > 0) {
      const lookup = pendingStoreLookupRef.current;
      const matched = restaurantsList.find(
        (r) => (r.slug && r.slug.toLowerCase() === lookup.toLowerCase()) || String(r.id) === lookup
      );
      if (matched) {
        pendingStoreLookupRef.current = null;
        setPortfolioTarget({
          restaurantId: matched.id,
          sellerName: matched.name,
          sellerLogoUrl: matched.logoUrl,
          sellerVerified: matched.isVerified,
        });
        setActiveTab("store_portfolio");
      }
    }
  }, [restaurantsList]);

  useEffect(() => {
    if (pendingCategorySlugRef.current && categoriesList.length > 0) {
      const slug = pendingCategorySlugRef.current.toLowerCase();
      const matched = categoriesList.find((c) => c.slug.toLowerCase() === slug);
      if (matched) {
        pendingCategorySlugRef.current = null;
        setSelectedCategory(matched.name);
      }
    }
  }, [categoriesList]);

  // Dynamic Client-Side SEO Metadata & Schema.org JSON-LD Synchronization
  useEffect(() => {
    if (isPartnerApplyRoute || legalRoute || isGroupMode || isPitchMode) return;

    if (isAdminMode) {
      applyPageSeo({
        title: "Boshqaruv Paneli | SweetMarket",
        description: "SweetMarket administrator boshqaruv paneli.",
        canonicalPath: "/admin",
        noindex: true,
        jsonLd: null,
      });
      return;
    }

    if (isMarketingMode) {
      applyPageSeo({
        title: "Marketing & Growth Hub | SweetMarket",
        description: "SweetMarket marketing va mahsulot analitikasi boshqaruv paneli.",
        canonicalPath: "/marketing",
        noindex: true,
        jsonLd: null,
      });
      return;
    }

    if (isTeamMode) {
      applyPageSeo({
        title: "Wentric Group HQ | SweetMarket Boshqaruv Markazi",
        description: "Wentric bosh kompaniyasi va SweetMarket strategiya, maqsadlar hamda jamoa boshqaruv paneli.",
        canonicalPath: "/team",
        noindex: true,
        jsonLd: null,
      });
      return;
    }

    if (isGroupMode) {
      applyPageSeo({
        title: groupUsername
          ? `@${groupUsername} — Wentric`
          : "Wentric — SweetMarket",
        description: groupUsername
          ? `@${groupUsername} profili, ijtimoiy tarmoqlari, yangiliklari va izohlari.`
          : "Wentric bosh kompaniyasi, SweetMarket yo‘nalishi, jamoa, tariflar, yangiliklar va rasmiy aloqa sahifasi.",
        canonicalPath: groupUsername ? `/group/${encodeURIComponent(groupUsername)}` : "/group",
        jsonLd: null,
      });
      return;
    }

    if (partnerSlug) {
      applyPageSeo({
        title: "Hamkor Kabineti | SweetMarket",
        description: "SweetMarket hamkor qandolatxona va restoran kabineti.",
        canonicalPath: typeof window !== "undefined" ? window.location.pathname : `/partner/${partnerSlug}`,
        noindex: true,
        jsonLd: null,
      });
      return;
    }

    const storeName = storeSettings.storeName || "SweetMarket";

    if (activeTab === "product_detail" && activeDetailProduct) {
      const sellerName = activeDetailRestaurant?.name || activeDetailProduct.seller;
      const priceText = formatSeoPriceUzs(activeDetailProduct.price);
      applyPageSeo({
        title: clampSeoText(`${activeDetailProduct.name} – ${priceText} | ${storeName}`, 60),
        description: clampSeoText(
          `${activeDetailProduct.description || activeDetailProduct.name} — ${sellerName} (${activeDetailProduct.weight}, ${activeDetailProduct.prepTime}). ${storeName} orqali buyurtma bering!`,
          160
        ),
        canonicalPath: `/product/${activeDetailProduct.id}`,
        keywords: buildViralProductKeywords(activeDetailProduct, sellerName, storeName),
        ogType: "product",
        imageUrl: activeDetailProduct.image,
        jsonLd: buildProductJsonLd({
          product: activeDetailProduct,
          restaurant: activeDetailRestaurant,
          reviews: reviewsList,
          categories: categoriesList,
          storeSettings,
        }),
      });
      return;
    }

    if (activeTab === "store_portfolio" && activePortfolioRestaurant) {
      const storeIdentifier =
        activePortfolioRestaurant.slug ||
        (activePortfolioRestaurant.id > 0 ? String(activePortfolioRestaurant.id) : "");
      applyPageSeo({
        title: clampSeoText(
          `${activePortfolioRestaurant.name} – ${activePortfolioRestaurant.partnerCategory || "Qandolatxona"} | ${storeName}`,
          60
        ),
        description: clampSeoText(
          `${activePortfolioRestaurant.description || `${activePortfolioRestaurant.name} mualliflik tortlari va shirinliklar menyusi`}. Manzil: ${activePortfolioRestaurant.address}. Tezkor yetkazib berish!`,
          160
        ),
        canonicalPath: storeIdentifier ? `/partner-store/${storeIdentifier}` : "/",
        keywords: buildViralStoreKeywords(activePortfolioRestaurant, storeName),
        ogType: "website",
        imageUrl: activePortfolioRestaurant.bannerImageUrl || activePortfolioRestaurant.logoUrl,
        jsonLd: buildPartnerStoreJsonLd({
          restaurant: activePortfolioRestaurant,
          products: productsList,
          reviews: reviewsList,
          storeSettings,
        }),
      });
      return;
    }

    if (activeTab === "ai_cake") {
      applyPageSeo({
        title: clampSeoText(`AI Tort Konstruktori – Shaxsiy Dizayn | ${storeName}`, 60),
        description: clampSeoText(
          `Sun'iy intellekt yordamida orzuingizdagi tort dizaynini yarating, ta'm va bezak tanlang hamda qandolatxonalardan tezkor narx oling.`,
          160
        ),
        canonicalPath: "/ai-tort",
        keywords: VIRAL_PAGE_KEYWORDS.aiCake,
        jsonLd: buildAiCakeStudioJsonLd({ storeSettings }),
      });
      return;
    }

    if (activeTab === "restaurants") {
      applyPageSeo({
        title: clampSeoText(`Hamkor Qandolatxonalar va Restoranlar | ${storeName}`, 60),
        description: clampSeoText(
          `Toshkent va O'zbekistondagi tasdiqlangan pishiriqchilar, qandolat sexlari va mualliflik restoranlarining to'liq katalogi.`,
          160
        ),
        canonicalPath: "/restoranlar",
        keywords: VIRAL_PAGE_KEYWORDS.restaurants,
        jsonLd: buildRestaurantsDirectoryJsonLd({ restaurants: restaurantsList, storeSettings }),
      });
      return;
    }

    if (activeTab === "search") {
      const matchedCat =
        selectedCategory && selectedCategory !== "Barchasi"
          ? categoriesList.find(
              (c) => c.name.trim().toLowerCase() === selectedCategory.trim().toLowerCase()
            )
          : null;
      const canonicalPath = matchedCat?.slug ? `/katalog/${matchedCat.slug}` : "/katalog";
      const categoryName = matchedCat?.name || "Barcha Tort va Shirinliklar";
      applyPageSeo({
        title: clampSeoText(
          matchedCat
            ? `${matchedCat.name} – Katalog va Narxlar | ${storeName}`
            : `Tort va Shirinliklar Katalogi | ${storeName}`,
          60
        ),
        description: clampSeoText(
          matchedCat
            ? `${matchedCat.name} toifasidagi eng sara shirinliklar va tortlarni ${storeName} katalogidan tanlang va tezkor yetkazib berish bilan buyurtma qiling.`
            : `${storeName} katalogidan tug'ilgan kun tortlari, shokoladlar, milliy pishiriqlar va sovg'a savatlarini qulay narxlarda buyurtma qiling.`,
          160
        ),
        canonicalPath,
        keywords: buildViralCategoryKeywords(categoryName, storeName),
        imageUrl: productsList[0]?.image,
        jsonLd: buildCatalogJsonLd({
          categoryName,
          canonicalPath,
          products: productsList,
          storeSettings,
        }),
      });
      return;
    }

    if (activeTab === "cart" || activeTab === "orders" || activeTab === "favorites" || activeTab === "profile") {
      applyPageSeo({
        title: clampSeoText(`${storeName} – Pishiriqchilar, Restoranlar va AI Tortlar`, 60),
        description: clampSeoText(
          `O'zbekistondagi pishiriqchilar, restoranlar va qandolat sexlaridan AI tortlar va shirinliklarga buyurtma bering.`,
          160
        ),
        canonicalPath: "/",
        robots: "noindex, follow",
        jsonLd: null,
      });
      return;
    }

    // Default Homepage (/)
    applyPageSeo({
      title: clampSeoText(`${storeName} – Pishiriqchilar, Restoranlar va AI Tortlar`, 60),
      description: clampSeoText(
        `O'zbekistondagi pishiriqchilar, restoranlar va qandolat sexlaridan AI tortlar va shirinliklarga buyurtma bering. Tezkor yetkazib berish!`,
        160
      ),
      canonicalPath: "/",
      keywords: VIRAL_PAGE_KEYWORDS.home,
      jsonLd: buildHomeJsonLd({ products: productsList, storeSettings, lang: siteLang }),
    });
  }, [
    isAdminMode,
    isMarketingMode,
    isTeamMode,
    isGroupMode,
    groupUsername,
    isPartnerApplyRoute,
    partnerSlug,
    legalRoute,
    activeTab,
    activeDetailProduct,
    activeDetailRestaurant,
    activePortfolioRestaurant,
    selectedCategory,
    productsList,
    restaurantsList,
    categoriesList,
    reviewsList,
    storeSettings,
    siteLang,
  ]);

  useEffect(() => {
    if (!showTelegramAuthModal || !telegramAuthSession?.sessionToken) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/telegram-code/status?sessionToken=${encodeURIComponent(
            telegramAuthSession.sessionToken
          )}`,
          { credentials: "include" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "conflict") {
          setShowTelegramAuthModal(false);
          setTelegramAuthSession(null);
          showToastMsg(
            data.error ||
              "Bu Telegram akkaunti allaqachon boshqa SweetMarket hisobiga ulangan."
          );
          return;
        }
        if (data.status === "verified" && data.token && data.user) {
          applyAuthenticatedUser(data.user, data.token);
          setCanAccessAdmin(Boolean(data.canAccessAdmin));
          setCanAccessMarketing(Boolean(data.canAccessMarketing || data.canAccessAdmin));
          setIsMasterAdmin(Boolean(data.isMasterAdmin));
          setShowTelegramAuthModal(false);
          setTelegramAuthSession(null);
          showToastMsg(
            data.linked
              ? "Telegram akkauntingiz Wentric hisobingizga ulandi!"
              : "Telegram orqali muvaffaqiyatli kirdingiz!"
          );
          await fetchBootstrap(data.token);
        }
      } catch {
        // Retry on next interval
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [showTelegramAuthModal, telegramAuthSession]);

  useEffect(() => {
    if (!telegramContactSession?.sessionToken) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/telegram-code/status?sessionToken=${encodeURIComponent(
            telegramContactSession.sessionToken
          )}`,
          { credentials: "include" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "conflict") {
          setTelegramContactSession(null);
          showToastMsg(
            data.error ||
              "Bu Telegram akkaunti allaqachon boshqa SweetMarket hisobiga ulangan."
          );
          return;
        }
        if (data.status === "verified" && data.token && data.user) {
          applyAuthenticatedUser(data.user, data.token);
          setCanAccessAdmin(Boolean(data.canAccessAdmin));
          setCanAccessMarketing(Boolean(data.canAccessMarketing || data.canAccessAdmin));
          setIsMasterAdmin(Boolean(data.isMasterAdmin));
          setTelegramContactSession(null);
          showToastMsg("Telegram Contact orqali raqamingiz ulandi!");
          await fetchBootstrap(data.token);
        } else if (data.status === "expired") {
          setTelegramContactSession(null);
        }
      } catch {
        // Retry on next interval
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [telegramContactSession]);

  const startTelegramAuthCode = async () => {
    setIsCreatingAuthCode(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch("/api/auth/telegram-code/create", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ phone: telegramAuthPhoneInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Kod yaratish uchun Neon bazani ulang");
        return;
      }
      setTelegramAuthSession({
        code: data.code,
        sessionToken: data.sessionToken,
        deepLink: data.deepLink,
        botUsername: data.botUsername,
      });
    } catch {
      showToastMsg("Server bilan bog'lanishda xatolik");
    } finally {
      setIsCreatingAuthCode(false);
    }
  };

  const startTelegramContactLink = async () => {
    setIsCreatingContactLink(true);
    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
        "X-Requested-With": "XMLHttpRequest",
      };
      if (authTokenRef.current) {
        headers.Authorization = `Bearer ${authTokenRef.current}`;
      }
      const res = await fetch("/api/auth/telegram-code/create", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({ purpose: "contact" }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Telegram havolasini yaratib bo'lmadi");
        return;
      }
      setTelegramContactSession({
        code: data.code,
        sessionToken: data.sessionToken,
        deepLink: data.deepLink,
        botUsername: data.botUsername,
      });
    } catch {
      showToastMsg("Server bilan bog'lanishda xatolik");
    } finally {
      setIsCreatingContactLink(false);
    }
  };

  const requestWebAppTelegramContact = () => {
    const tg = window.Telegram?.WebApp;
    if (tg?.requestContact) {
      try {
        tg.requestContact((sent: boolean) => {
          if (sent) {
            showToastMsg("Kontakt qabul qilinmoqda...");
            setTimeout(() => {
              fetchBootstrap(authTokenRef.current);
            }, 1500);
          } else {
            showToastMsg("Kontakt ulashilmadi");
          }
        });
        return;
      } catch {
        // Fallback to bot link
      }
    }
    startTelegramContactLink();
  };

  const handleBlobFileUpload = async (
    file: File,
    purpose: "avatar" | "custom_cake" | "general"
  ) => {
    const isImage = file.type.startsWith("image/");
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");

    if (purpose === "avatar" && !isImage) {
      showToastMsg("Profil uchun faqat rasm fayli tanlang");
      return;
    }
    if (purpose !== "avatar" && !isImage && !isPdf) {
      showToastMsg("Faqat rasm (JPG, PNG, WEBP) yoki PDF fayl yuklang");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToastMsg("Fayl hajmi 5 MB dan oshmasligi kerak");
      return;
    }

    if (purpose === "avatar") setIsUploadingAvatar(true);
    if (purpose === "general") setIsUploadingOrderFile(true);

    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
        reader.readAsDataURL(file);
      });

      const resolvedContentType = file.type || (isPdf ? "application/pdf" : "image/jpeg");

      if (purpose === "custom_cake" && isImage) {
        setRefImageBase64(dataBase64);
        setRefImageMime(resolvedContentType);
      }

      const activeToken = await ensureSessionToken();
      if (!activeToken) {
        showToastMsg("Fayl yuklash uchun avval sessiyaga ulaning");
        return;
      }

      const res = await fetch("/api/blob/upload", {
        method: "POST",
        headers: buildAuthHeaders(activeToken),
        credentials: "include",
        body: JSON.stringify({
          dataBase64,
          contentType: resolvedContentType,
          originalName: file.name,
          purpose,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        showToastMsg(data.error || "Fayl yuklashda xatolik yuz berdi");
        return;
      }

      const createdMedia: MediaFileRecord | undefined = data.media
        ? {
            id: Number(data.media.id),
            userId: data.media.userId ?? null,
            fileName: data.media.fileName || file.name,
            contentType: data.media.contentType || resolvedContentType,
            sizeBytes: Number(data.media.sizeBytes || file.size),
            blobUrl: data.media.blobUrl || data.url,
            blobPathname: data.media.blobPathname || data.pathname || "",
            purpose: data.media.purpose || purpose,
            createdAt: data.media.createdAt,
          }
        : undefined;

      if (createdMedia) {
        setUploadedMediaFiles((prev) => [
          createdMedia,
          ...prev.filter((m) => m.id !== createdMedia.id),
        ]);
      }

      if (purpose === "avatar") {
        setUserAvatar(data.url);
        showToastMsg("Profil rasmi shaxsiy kabinetingizga saqlandi!");
      } else if (purpose === "custom_cake") {
        if (isImage) {
          setCustomCakeImageUrl(data.url);
          setCustomCakeMediaId(createdMedia?.id ?? null);
          showToastMsg("Namuna rasm yuklandi (faqat sizga ko'rinadi)!");
        } else if (createdMedia) {
          setOrderAttachmentIds((prev) =>
            prev.includes(createdMedia.id) ? prev : [...prev.slice(-9), createdMedia.id]
          );
          showToastMsg("PDF fayl shaxsiy ro'yxatingizga saqlandi!");
        }
      } else if (createdMedia) {
        setOrderAttachmentIds((prev) =>
          prev.includes(createdMedia.id) ? prev : [...prev.slice(-9), createdMedia.id]
        );
        showToastMsg("Fayl buyurtmaga biriktirildi (faqat Admin va Restoranga ko'rinadi)!");
      }
    } catch {
      showToastMsg("Fayl yuklashda xatolik yuz berdi");
    } finally {
      if (purpose === "avatar") setIsUploadingAvatar(false);
      if (purpose === "general") setIsUploadingOrderFile(false);
    }
  };

  const toggleOrderAttachment = (mediaId: number) => {
    setOrderAttachmentIds((prev) => {
      if (prev.includes(mediaId)) {
        return prev.filter((id) => id !== mediaId);
      }
      if (prev.length >= 10) {
        showToastMsg("Bitta buyurtmaga eng ko'pi 10 ta fayl biriktirish mumkin");
        return prev;
      }
      return [...prev, mediaId];
    });
  };

  const handleDeleteMediaFile = async (mediaId: number) => {
    setDeletingMediaId(mediaId);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("O'chirish uchun sessiya topilmadi");
        return;
      }
      const target = uploadedMediaFiles.find((m) => m.id === mediaId);
      const res = await fetch(`/api/blob/${mediaId}`, {
        method: "DELETE",
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToastMsg(data.error || "Faylni o'chirib bo'lmadi");
        return;
      }

      setUploadedMediaFiles((prev) => prev.filter((m) => m.id !== mediaId));
      setOrderAttachmentIds((prev) => prev.filter((id) => id !== mediaId));
      if (customCakeMediaId === mediaId || (target && customCakeImageUrl === target.blobUrl)) {
        setCustomCakeMediaId(null);
        setCustomCakeImageUrl(null);
        setRefImageBase64(null);
      }
      if (target && userAvatar === target.blobUrl) {
        setUserAvatar(DEFAULT_FOOD_IMAGE);
      }
      showToastMsg(
        data.softHidden
          ? "Fayl ro'yxatingizdan o'chirildi (buyurtma uchun Admin va Restoranda saqlandi)"
          : "Fayl butunlay o'chirildi!"
      );
    } catch {
      showToastMsg("Faylni o'chirishda tarmoq xatosi");
    } finally {
      setDeletingMediaId(null);
    }
  };

  const handleClearRefPreview = async () => {
    if (customCakeMediaId) {
      await handleDeleteMediaFile(customCakeMediaId);
      return;
    }
    setRefImageBase64(null);
    setCustomCakeImageUrl(null);
  };

  const handleDeleteAiCake = async (cakeId: number) => {
    setDeletingAiCakeId(cakeId);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("O'chirish uchun sessiya topilmadi");
        return;
      }
      const targetCake = aiCakesList.find((c) => c.id === cakeId) || generatedCakeResult;
      const res = await fetch(`/api/ai-cakes/${cakeId}`, {
        method: "DELETE",
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToastMsg(data.error || "AI tort dizaynini o'chirib bo'lmadi");
        return;
      }

      setAiCakesList((prev) => prev.filter((c) => c.id !== cakeId));
      setGeneratedCakeResult((prev) => (prev?.id === cakeId ? null : prev));
      setCartItemsList((prev) => prev.filter((item) => item.aiCakeId !== cakeId));
      if (targetCake?.imageUrl) {
        setUploadedMediaFiles((prev) =>
          prev.filter((m) => m.blobUrl !== targetCake.imageUrl)
        );
      }
      showToastMsg(
        data.softHidden
          ? "AI tort ro'yxatingizdan o'chirildi (buyurtma tarkibida saqlandi)"
          : "AI tort dizayni va rasmi o'chirildi!"
      );
    } catch {
      showToastMsg("AI tortni o'chirishda tarmoq xatosi");
    } finally {
      setDeletingAiCakeId(null);
    }
  };

  const toggleFavorite = async (id: string) => {
    const nextVal = !favorites[id];
    setFavorites((prev) => ({ ...prev, [id]: nextVal }));
    showToastMsg(nextVal ? "Sevimlilarga qo'shildi" : "Sevimlilardan olib tashlandi");

    if (/^\d+$/.test(id)) {
      const token = await ensureSessionToken();
      if (!token) return;
      try {
        await fetch("/api/favorites/toggle", {
          method: "POST",
          headers: buildAuthHeaders(token),
          credentials: "include",
          body: JSON.stringify({
            productId: Number(id),
            occasionTag: favOccasionTags[id] || "Tug'ilgan kun",
          }),
        });
      } catch {
        // Ignore network error after optimistic update
      }
    }
  };

  const updateFavoriteOccasion = async (productId: string, occasion: string) => {
    setFavOccasionTags((prev) => ({ ...prev, [productId]: occasion }));
    showToastMsg(`"${occasion}" tegi saqlandi`);
    if (/^\d+$/.test(productId)) {
      const token = await ensureSessionToken();
      if (!token) return;
      try {
        await fetch("/api/favorites/occasion", {
          method: "PATCH",
          headers: buildAuthHeaders(token),
          credentials: "include",
          body: JSON.stringify({
            productId: Number(productId),
            occasionTag: occasion,
          }),
        });
      } catch {
        // Ignore
      }
    }
  };

  const addToCart = async (
    productName: string,
    unitPrice = 145000,
    image = DEFAULT_FOOD_IMAGE,
    productId?: string,
    extra?: { aiCakeId?: number; reorderOrderId?: number; quantity?: number }
  ) => {
    const qtyToAdd = Number.isFinite(Number(extra?.quantity))
      ? Math.max(1, Math.min(20, Math.floor(Number(extra?.quantity))))
      : 1;
    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const snapshotPrev = cartItemsList;
    setCartItemsList((prev) => {
      const idx = prev.findIndex((i) => i.name === productName);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + qtyToAdd };
        return copy;
      }
      return [
        ...prev,
        {
          id: tempId,
          productId: productId && /^\d+$/.test(productId) ? Number(productId) : null,
          aiCakeId: extra?.aiCakeId ?? null,
          name: productName,
          image,
          unitPrice,
          quantity: qtyToAdd,
        },
      ];
    });

    const token = await ensureSessionToken();
    if (!token) {
      showToastMsg(`"${productName}" savatchaga qo'shildi!`);
      return;
    }
    try {
      const res = await fetch("/api/cart/add", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          productId: productId && /^\d+$/.test(productId) ? Number(productId) : null,
          aiCakeId: extra?.aiCakeId ?? null,
          reorderOrderId: extra?.reorderOrderId ?? null,
          customTitle: productName,
          imageUrl: image,
          quantity: qtyToAdd,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setCartItemsList(snapshotPrev);
        showToastMsg(data.error || "Savatchaga qo'shib bo'lmadi.");
        return;
      }
      showToastMsg(`"${productName}" savatchaga qo'shildi!`);
      if (data.item?.id) {
        setCartItemsList((prev) =>
          prev.map((entry) =>
            entry.name === productName
              ? {
                  ...entry,
                  id: String(data.item.id),
                  aiCakeId: data.item.aiCakeId ? Number(data.item.aiCakeId) : entry.aiCakeId,
                  unitPrice: Number(data.item.unitPrice || entry.unitPrice),
                  quantity: Number(data.item.quantity),
                }
              : entry
          )
        );
      }
    } catch {
      setCartItemsList(snapshotPrev);
      showToastMsg("Tarmoq xatosi: savatchaga qo'shib bo'lmadi.");
    }
  };

  const updateCartQuantity = async (itemId: string, delta: number) => {
    const target = cartItemsList.find((i) => i.id === itemId);
    if (!target) return;
    const nextQty = target.quantity + delta;

    setCartItemsList((prev) =>
      nextQty <= 0
        ? prev.filter((i) => i.id !== itemId)
        : prev.map((i) => (i.id === itemId ? { ...i, quantity: nextQty } : i))
    );

    if (nextQty <= 0) {
      showToastMsg(`"${target.name}" savatchadan olib tashlandi`);
    }

    const token = await ensureSessionToken();
    if (!token) return;
    try {
      await fetch("/api/cart/update", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          productId: target.productId ?? null,
          customTitle: target.name,
          quantity: Math.max(0, nextQty),
        }),
      });
    } catch {
      // Ignore
    }
  };

  const removeCartItem = async (itemId: string) => {
    const target = cartItemsList.find((i) => i.id === itemId);
    if (!target) return;
    await updateCartQuantity(itemId, -target.quantity);
  };

  const handleReorder = async (ord: OrderEntry) => {
    const numericOrderId = /^\d+$/.test(ord.id) ? Number(ord.id) : undefined;
    if (!ord.items || !ord.items.length) {
      await addToCart(ord.summary, ord.totalAmount, ord.image, undefined, {
        reorderOrderId: numericOrderId,
      });
      setActiveTab("cart");
      return;
    }
    for (const ordItem of ord.items) {
      await addToCart(ordItem.name, ordItem.unitPrice, ordItem.image || ord.image, undefined, {
        reorderOrderId: numericOrderId,
      });
    }
    showToastMsg(`${ord.orderNumber} mahsulotlari savatchaga qo'shildi!`);
    setActiveTab("cart");
  };

  const normalizeDateForInput = (raw: string): string => {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
    const dotMatch = trimmed.match(/^(\d{2})[./](\d{2})[./](\d{4})$/);
    if (dotMatch) return `${dotMatch[3]}-${dotMatch[2]}-${dotMatch[1]}`;
    return trimmed;
  };

  const openEditProfile = (
    focusField?: "name" | "phone" | "address" | "birth" | "flavor" | unknown
  ) => {
    setEditNameInput(userName);
    setEditPhoneInput(userPhone === "Kiritilmagan" ? "" : userPhone);
    setEditAddressInput(userAddress);
    setEditBirthInput(normalizeDateForInput(userBirthDate));
    setEditFlavorInput(favoriteFlavor);
    setProfileSaveError(null);
    setShowEditProfileModal(true);
    const target = typeof focusField === "string" ? focusField : null;
    if (target) {
      setTimeout(() => {
        const refMap: Record<string, React.RefObject<HTMLInputElement | null>> = {
          name: editNameInputRef,
          phone: editPhoneInputRef,
          address: editAddressInputRef,
          birth: editBirthInputRef,
          flavor: editFlavorInputRef,
        };
        refMap[target]?.current?.focus();
      }, 60);
    }
  };

  const patchProfileFields = async (
    patch: Record<string, unknown>
  ): Promise<{ ok: boolean; error?: string; user?: any }> => {
    const token = await ensureSessionToken();
    if (!token) {
      return {
        ok: false,
        error: "Sessiya ochib bo'lmadi. Iltimos sahifani yangilab qayta urinib ko'ring.",
      };
    }
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify(patch),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          ok: false,
          error: data.error || "Kontakt ma'lumotlarini saqlab bo'lmadi.",
        };
      }
      if (data.user) applyAuthenticatedUser(data.user);
      return { ok: true, user: data.user };
    } catch {
      return {
        ok: false,
        error: "Server bilan aloqa uzildi. Internet aloqasini tekshiring.",
      };
    }
  };

  const saveProfileChanges = async () => {
    if (isSavingProfile) return;
    const nextName = editNameInput.trim();
    if (!nextName) {
      setProfileSaveError("Ismingizni kiriting.");
      return;
    }
    const rawPhone = editPhoneInput.trim();
    if (rawPhone) {
      const digits = rawPhone.replace(/\D/g, "").length;
      if (digits < 7 || digits > 15) {
        setProfileSaveError(
          "Telefon raqami kamida 7 ta raqamdan iborat bo'lishi kerak (masalan: +998 90 123 45 67)."
        );
        return;
      }
    }
    const nextAddress = editAddressInput.trim() || userAddress;
    const nextBirth = editBirthInput.trim();
    const nextFlavor = editFlavorInput.trim();
    const prevPhone = userPhone;

    setProfileSaveError(null);
    setIsSavingProfile(true);
    try {
      const result = await patchProfileFields({
        firstName: nextName,
        phone: rawPhone,
        address: nextAddress,
        birthDate: nextBirth,
        favoriteFlavor: nextFlavor,
      });

      if (!result.ok) {
        setProfileSaveError(result.error || "Ma'lumotlarni saqlab bo'lmadi.");
        showToastMsg(result.error || "Ma'lumotlarni saqlab bo'lmadi.");
        return;
      }

      setUserName(nextName);
      setUserPhone(rawPhone || "Kiritilmagan");
      if (rawPhone && (!deliveryPhone.trim() || deliveryPhone.trim() === prevPhone)) {
        setDeliveryPhone(rawPhone);
      }
      setUserAddress(nextAddress);
      setUserBirthDate(nextBirth);
      setFavoriteFlavor(nextFlavor);
      setShowEditProfileModal(false);
      showToastMsg("Kontakt va profil ma'lumotlari saqlandi!");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const detectCurrentGpsLocation = async (options?: { silent?: boolean; force?: boolean }) => {
    const silent = Boolean(options?.silent);
    const force = Boolean(options?.force);
    if (gpsInFlightRef.current) return;
    if (!force && isValidLatLng(userLatitude, userLongitude)) return;
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      if (!silent) {
        showToastMsg("Brauzeringizda GPS aniqlash qo'llab-quvvatlanmaydi.");
      }
      return;
    }

    gpsInFlightRef.current = true;
    setIsDetectingGps(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        let nextAddr = `GPS (${lat.toFixed(5)}, ${lng.toFixed(5)})`;
        try {
          const resp = await fetch(`/api/location/reverse?lat=${lat}&lng=${lng}`);
          if (resp.ok) {
            const data = (await resp.json()) as { formattedAddress?: string };
            if (data.formattedAddress && data.formattedAddress.trim()) {
              nextAddr = data.formattedAddress.trim();
            }
          }
        } catch {
          // Keep compact GPS coordinate label cleanly
        }
        setUserLatitude(lat);
        setUserLongitude(lng);
        setUserAddress(nextAddr);
        setIsDetectingGps(false);
        gpsInFlightRef.current = false;

        if (authTokenRef.current || hasCookieSessionRef.current || !silent) {
          void patchProfileFields({
            address: nextAddr,
            latitude: lat,
            longitude: lng,
          });
        }
        if (!silent) {
          showToastMsg("GPS joylashuvingiz aniqlandi va saqlandi!");
        }
      },
      () => {
        setIsDetectingGps(false);
        gpsInFlightRef.current = false;
        if (!silent) {
          showToastMsg(
            "GPS ruxsati berilmadi. Brauzer ruxsatini yoqing yoki xaritadan nuqtani belgilang."
          );
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
    );
  };

  // Silently grab GPS on initial load ONLY if browser permission is already granted
  useEffect(() => {
    if (typeof navigator === "undefined" || !navigator.permissions?.query) return;
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((status) => {
        if (
          status.state === "granted" &&
          !isValidLatLng(userLatitude, userLongitude) &&
          !autoGpsAttemptedRef.current
        ) {
          autoGpsAttemptedRef.current = true;
          void detectCurrentGpsLocation({ silent: true });
        }
      })
      .catch(() => {});
  }, []);

  // Automatically request GPS when user opens the Cart / Checkout tab without coordinates
  useEffect(() => {
    if (
      activeTab === "cart" &&
      deliverySpeed !== "pickup" &&
      !isValidLatLng(userLatitude, userLongitude) &&
      !autoGpsAttemptedRef.current
    ) {
      autoGpsAttemptedRef.current = true;
      void detectCurrentGpsLocation({ silent: true });
    }
  }, [activeTab, deliverySpeed, userLatitude, userLongitude]);

  // Sync authoritative checkout preview (delivery, service, bonus, server promo) whenever cart/promo changes
  useEffect(() => {
    if (cartItemsList.length === 0) {
      setServerCheckoutPreview(null);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const token = authTokenRef.current || (await ensureSessionToken());
        if (!token || cancelled) return;
        const res = await fetch("/api/checkout/preview", {
          method: "POST",
          headers: buildAuthHeaders(token),
          credentials: "include",
          body: JSON.stringify({
            items: cartItemsList.map((i) => ({
              productId: i.productId ?? null,
              aiCakeId: i.aiCakeId ?? null,
              name: i.name,
              quantity: i.quantity,
            })),
            deliverySpeed,
            useBonus: useBonusInCart,
            promoToken: activeCheckoutPromo?.token ?? null,
            birthdayExtras,
          }),
        });
        if (!res.ok || cancelled) return;
        const preview = await res.json();
        if (!cancelled) {
          setServerCheckoutPreview(preview);
        }
      } catch {
        // Ignore transient preview sync errors
      }
    }, 160);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [cartItemsList, deliverySpeed, useBonusInCart, activeCheckoutPromo, birthdayExtras, bonusCoins]);

  const handleApplyPromoResponse = (data: any) => {
    if (data.user?.bonusCoins !== undefined) {
      setBonusCoins(Number(data.user.bonusCoins));
    }
    if (data.addedBonus > 0) {
      showToastMsg(data.message || `Tabriklaymiz! +${Number(data.addedBonus).toLocaleString()} so'm bonus qo'shildi!`);
    } else if (data.promoApplied?.token) {
      setActiveCheckoutPromo({
        token: String(data.promoApplied.token),
        label: String(data.promoApplied.label || "Maxsus chegirma"),
      });
      showToastMsg(data.message || "Chegirma savatingizga biriktirildi!");
    }
  };

  const handleApplyBannerPromo = async (bannerId: number) => {
    setIsRedeemingPromo(true);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Ma'lumotlar bazasiga ulanib bo'lmadi");
        return;
      }
      const res = await fetch(`/api/banners/${bannerId}/apply`, {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Aksiya faollashtirilmadi");
        return;
      }
      handleApplyPromoResponse(data);
    } catch {
      showToastMsg("Aksiyani tekshirishda xatolik");
    } finally {
      setIsRedeemingPromo(false);
    }
  };

  const handleRedeemPromo = async (codeOverride?: string) => {
    const code = (codeOverride ?? promoCodeInput).trim().toUpperCase();
    if (!code) {
      showToastMsg("Promokodni kiriting");
      return;
    }
    setIsRedeemingPromo(true);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Ma'lumotlar bazasiga ulanib bo'lmadi");
        return;
      }
      const res = await fetch("/api/profile/promo", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({ code }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Promokod yaroqsiz");
        return;
      }

      handleApplyPromoResponse(data);
      setPromoCodeInput("");
      setShowPromoModal(false);
    } catch {
      showToastMsg("Promokodni tekshirishda xatolik");
    } finally {
      setIsRedeemingPromo(false);
    }
  };

  const handleAskGeminiAdvisor = async () => {
    const q = geminiAdvisorPrompt.trim();
    if (!q) {
      showToastMsg("Savolingizni yozing (masalan: 25 kishilik tug'ilgan kun torti)");
      return;
    }
    setIsAskingGemini(true);
    try {
      const token = await ensureSessionToken();
      const res = await fetch("/api/gemini/recommend", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          prompt: `${q} (${cakeShape}, ${cakeHeightCm}×${cakeWidthCm} sm, ${cakeFilling})`,
          occasion: cakeOccasion,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Maslahatchidan javob olib bo'lmadi");
        return;
      }
      setGeminiAdvisorReply(String(data.recommendation || "").trim());
    } catch {
      showToastMsg("Maslahatchi bilan bog'lanishda xatolik");
    } finally {
      setIsAskingGemini(false);
    }
  };

  const handleGenerateAiCake = async () => {
    const check = validateConfectioneryPrompt({
      category: cakeCategory,
      size: cakeSize,
      customPrompt: customCakePrompt,
      inscriptionText: cakeInscription,
      heightCm: cakeSizeMode === "custom" ? cakeHeightCm : null,
      widthCm: cakeSizeMode === "custom" ? cakeWidthCm : null,
      cakeShape,
    });
    if (!check.ok) {
      setAiCakeError(check.error);
      return;
    }

    setIsGeneratingAiCake(true);
    setAiCakeError(null);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        setAiCakeError("AI tort yaratish uchun sessiya ochib bo'lmadi.");
        return;
      }
      const safeRefUrl =
        customCakeImageUrl && customCakeImageUrl.startsWith("https://")
          ? customCakeImageUrl
          : undefined;
      const res = await fetch("/api/ai-cakes/generate", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          flavor: cakeFlavor,
          size: check.cleanSize,
          heightCm: cakeSizeMode === "custom" ? cakeHeightCm : null,
          widthCm: cakeSizeMode === "custom" ? cakeWidthCm : null,
          cakeShape,
          filling: cakeFilling,
          sweetnessLevel: cakeSweetness,
          inscriptionColor,
          topping: cakeTopping,
          occasion: cakeOccasion,
          cakeCategory,
          targetGender: aiTargetGender,
          targetRecipient: aiTargetRecipient,
          prompt: customCakePrompt,
          inscriptionText: cakeInscription,
          birthdayExtras,
          model: selectedAiModel,
          referenceImageBase64: refImageBase64,
          referenceMimeType: refImageMime,
          referenceImageUrl: safeRefUrl,
          preferredRestaurantId: preferredAiRestaurantId ?? undefined,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        setAiCakeError(data.error || "AI tort rasmini yaratib bo'lmadi.");
        return;
      }

      const createdRecord: AiCakeRecord = {
        id: data.cake?.id,
        flavor: data.cake?.flavor || cakeFlavor,
        size: data.cake?.size || check.cleanSize,
        heightCm: data.cake?.heightCm ?? (cakeSizeMode === "custom" ? cakeHeightCm : null),
        widthCm: data.cake?.widthCm ?? (cakeSizeMode === "custom" ? cakeWidthCm : null),
        cakeShape: data.cake?.cakeShape || cakeShape,
        filling: data.cake?.filling || cakeFilling,
        sweetnessLevel: data.cake?.sweetnessLevel || cakeSweetness,
        inscriptionColor: data.cake?.inscriptionColor || inscriptionColor,
        topping: data.cake?.topping || cakeTopping,
        cakeCategory: data.cake?.cakeCategory || cakeCategory,
        occasion: data.cake?.occasion || cakeOccasion,
        prompt: data.cake?.prompt || customCakePrompt || null,
        inscriptionText: data.cake?.inscriptionText || cakeInscription || null,
        birthdayExtras: Array.isArray(data.cake?.birthdayExtrasJson)
          ? data.cake.birthdayExtrasJson
          : birthdayExtras,
        aiModel: data.modelUsed || selectedAiModel,
        aiDescription: data.cake?.aiDescription || "",
        imageUrl: data.imageUrl,
        referenceImageUrl: data.cake?.referenceImageUrl || safeRefUrl || null,
        price: Number(data.cake?.price || 0),
        estimatedMinPrice: Number(data.cake?.estimatedMinPrice || 0),
        estimatedMaxPrice: Number(data.cake?.estimatedMaxPrice || 0),
        matchedRestaurantId: data.cake?.matchedRestaurantId ?? data.matchedRestaurant?.id ?? null,
        matchedRestaurantName:
          data.cake?.matchedRestaurantName ?? data.matchedRestaurant?.name ?? null,
        aiMatchReason: data.cake?.aiMatchReason ?? null,
        ownerQuotedPrice: data.cake?.ownerQuotedPrice ? Number(data.cake.ownerQuotedPrice) : null,
        ownerPrepTime: data.cake?.ownerPrepTime || null,
        ownerNote: data.cake?.ownerNote || null,
        quoteStatus: data.cake?.quoteStatus || "generated",
      };

      setGeneratedCakeResult(createdRecord);
      setSelectedQuoteRestaurantId(
        createdRecord.matchedRestaurantId ?? aiCakeEligibleRestaurants[0]?.id ?? null
      );
      setQuoteRequestNote("");
      setAiCakesList((prev) => [createdRecord, ...prev]);
      showToastMsg("1 qatli AI dizayn yaratildi va faqat sizning galereyangizga saqlandi!");
      fetch("/api/blob/list", {
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((listData) => {
          if (listData && Array.isArray(listData.files)) {
            setUploadedMediaFiles(listData.files);
          }
        })
        .catch(() => {});
    } catch {
      setAiCakeError("Server bilan bog'lanishda xatolik yuz berdi.");
    } finally {
      setIsGeneratingAiCake(false);
    }
  };

  const buildCurrentDraftPayload = (): AiCakeDraftPayload => ({
    cakeCategory,
    cakeShape,
    cakeSizeMode,
    cakeHeightCm,
    cakeWidthCm,
    cakeSize,
    cakeFlavor,
    cakeFilling,
    cakeTopping,
    cakeSweetness,
    cakeOccasion,
    targetGender: aiTargetGender,
    targetRecipient: aiTargetRecipient,
    cakeInscription,
    inscriptionColor,
    birthdayExtras,
    customCakePrompt,
    selectedAiModel,
    customCakeImageUrl:
      customCakeImageUrl && customCakeImageUrl.startsWith("https://")
        ? customCakeImageUrl
        : null,
  });

  const handleSaveAiCakeDraft = async (customTitle?: string) => {
    setIsSavingDraft(true);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Qoralamani saqlash uchun sessiya ochib bo'lmadi");
        return;
      }
      const res = await fetch("/api/ai-cake-drafts", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          id: activeDraftId ?? undefined,
          title: customTitle,
          stepIndex: wizardStep,
          payloadJson: buildCurrentDraftPayload(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Qoralamani saqlab bo'lmadi");
        return;
      }
      if (data.draft) {
        const savedDraft = data.draft as AiCakeDraftRecord;
        setActiveDraftId(savedDraft.id);
        setAiCakeDrafts((prev) => [savedDraft, ...prev.filter((d) => d.id !== savedDraft.id)]);
        showToastMsg(`"${savedDraft.title}" qoralamaga saqlandi!`);
      }
    } catch {
      showToastMsg("Qoralamani saqlashda tarmoq xatosi");
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleLoadAiCakeDraft = (draft: AiCakeDraftRecord) => {
    const p = draft.payloadJson;
    if (p) {
      if (p.cakeCategory) setCakeCategory(p.cakeCategory);
      if (p.cakeShape) setCakeShape(p.cakeShape);
      if (p.cakeSizeMode) setCakeSizeMode(p.cakeSizeMode);
      if (typeof p.cakeHeightCm === "number") setCakeHeightCm(p.cakeHeightCm);
      if (typeof p.cakeWidthCm === "number") setCakeWidthCm(p.cakeWidthCm);
      if (p.cakeSize) setCakeSize(p.cakeSize);
      if (p.cakeFlavor) setCakeFlavor(p.cakeFlavor);
      if (p.cakeFilling) setCakeFilling(p.cakeFilling);
      if (p.cakeTopping) setCakeTopping(p.cakeTopping);
      if (p.cakeSweetness) setCakeSweetness(p.cakeSweetness);
      if (p.cakeOccasion) setCakeOccasion(p.cakeOccasion);
      if (p.targetGender) setAiTargetGender(p.targetGender);
      if (p.targetRecipient) setAiTargetRecipient(p.targetRecipient);
      setCakeInscription(p.cakeInscription || "");
      if (p.inscriptionColor) setInscriptionColor(p.inscriptionColor);
      setBirthdayExtras(Array.isArray(p.birthdayExtras) ? p.birthdayExtras : []);
      setCustomCakePrompt(p.customCakePrompt || "");
      if (p.selectedAiModel) setSelectedAiModel(p.selectedAiModel);
      if (p.customCakeImageUrl) setCustomCakeImageUrl(p.customCakeImageUrl);
    }
    setActiveDraftId(draft.id);
    setWizardStep(Math.max(0, Math.min(3, Number(draft.stepIndex ?? 0))));
    setGeneratedCakeResult(null);
    setAiCakeError(null);
    showToastMsg(`Qoralama "${draft.title}" ochildi`);
  };

  const handleDeleteAiCakeDraft = async (draftId: number) => {
    try {
      const token = await ensureSessionToken();
      if (!token) return;
      const res = await fetch(`/api/ai-cake-drafts/${draftId}`, {
        method: "DELETE",
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      });
      if (res.ok) {
        setAiCakeDrafts((prev) => prev.filter((d) => d.id !== draftId));
        if (activeDraftId === draftId) setActiveDraftId(null);
        showToastMsg("Qoralama o'chirildi");
      }
    } catch {
      showToastMsg("Qoralamani o'chirishda xatolik");
    }
  };

  const handleNewAiCakeDraft = () => {
    setActiveDraftId(null);
    setWizardStep(0);
    setGeneratedCakeResult(null);
    setAiCakeError(null);
  };

  const handleAddBirthdayReminder = async (input: {
    friendName: string;
    relation: string;
    birthDate: string;
    notifyDaysBefore: number;
    notes?: string;
  }): Promise<boolean> => {
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Eslatma saqlash uchun sessiyaga ulaning");
        return false;
      }
      const res = await fetch("/api/birthday-reminders", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify(input),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Eslatmani saqlab bo'lmadi");
        return false;
      }
      if (data.reminder) {
        setBirthdayReminders((prev) => [data.reminder, ...prev]);
        showToastMsg(`${data.reminder.friendName} uchun tug'ilgan kun eslatmasi saqlandi!`);
      }
      return true;
    } catch {
      showToastMsg("Tarmoq xatosi");
      return false;
    }
  };

  const handleDeleteBirthdayReminder = async (reminderId: number) => {
    try {
      const token = await ensureSessionToken();
      if (!token) return;
      const res = await fetch(`/api/birthday-reminders/${reminderId}`, {
        method: "DELETE",
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      });
      if (res.ok) {
        setBirthdayReminders((prev) => prev.filter((r) => r.id !== reminderId));
        showToastMsg("Eslatma o'chirildi");
      }
    } catch {
      showToastMsg("Eslatmani o'chirib bo'lmadi");
    }
  };

  const handleOrderCakeForFriend = (friendName: string) => {
    setCakeOccasion("Tug'ilgan kun");
    setCakeInscription(`${friendName}, tug'ilgan kuning bilan!`.slice(0, 40));
    setWizardStep(2);
    setActiveTab("ai_cake");
    showToastMsg(`${friendName} uchun tabrik yozuvi tayyorlandi!`);
  };

  const handleCompleteOnboarding = async () => {
    setOnboardingCompleted(true);
    setShowOnboardingModal(false);
    await patchProfileFields({ onboardingCompleted: true });
    showToastMsg("Profil sozlamalari saqlandi!");
  };

  const handleSubmitAiCakeQuote = async (
    cakeId: number,
    restaurantIdOverride?: number | null,
    noteOverride?: string
  ) => {
    setIsSubmittingQuoteId(cakeId);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Ariza yuborish uchun sessiya ochib bo'lmadi.");
        return;
      }
      const res = await fetch(`/api/ai-cakes/${cakeId}/submit-quote`, {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          restaurantId: restaurantIdOverride ?? undefined,
          note: noteOverride?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Ariza yuborishda xatolik yuz berdi.");
        return;
      }

      if (data.cake) {
        const updatedCake = {
          ...data.cake,
          imageUrl: data.cake.imageUrl || generatedCakeResult?.imageUrl,
        };
        if (generatedCakeResult?.id === cakeId) {
          setGeneratedCakeResult((prev) => (prev ? { ...prev, ...updatedCake } : prev));
        }
        setAiCakesList((prev) =>
          prev.map((c) => (c.id === cakeId ? { ...c, ...updatedCake } : c))
        );
      }
      setQuoteRequestNote("");
      showToastMsg(
        data.ownerNotified
          ? "Ariza restoran egasiga Telegram orqali yuborildi! Tez orada narx tasdiqlanadi."
          : "Ariza restoranga yuborildi! Restoran egasi narx qo'yishi kutilmoqda."
      );
    } catch {
      showToastMsg("Ariza yuborishda tarmoq xatosi.");
    } finally {
      setIsSubmittingQuoteId(null);
    }
  };

  const openPartnerPortal = async () => {
    setShowPartnerPortalModal(true);
    setLoadingPartnerQuotes(true);
    try {
      const token = await ensureSessionToken();
      const res = await fetch("/api/partner/quotes", {
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Arizalarni yuklab bo'lmadi.");
        return;
      }
      setPartnerQuotesList(data.quotes || []);
    } catch {
      showToastMsg("Hamkor kabinetiga ulanib bo'lmadi.");
    } finally {
      setLoadingPartnerQuotes(false);
    }
  };

  const handlePartnerQuoteAction = async (cakeId: number, action: "quote" | "reject") => {
    try {
      const token = await ensureSessionToken();
      const quotedPrice = Number(partnerPriceInputs[cakeId] || 0);
      if (action === "quote" && (!Number.isFinite(quotedPrice) || quotedPrice < 50000)) {
        showToastMsg("Kamida 50,000 so'm narx kiriting.");
        return;
      }
      const res = await fetch(`/api/partner/quotes/${cakeId}/quote`, {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          action,
          quotedPrice,
          ownerPrepTime: partnerPrepInputs[cakeId] || "2–3 soat",
          ownerNote: partnerNoteInputs[cakeId] || "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Saqlashda xatolik");
        return;
      }
      showToastMsg(
        action === "reject" ? "Ariza rad etildi" : "Yakuniy narx tasdiqlandi va mijozga yuborildi!"
      );
      await openPartnerPortal();
      await fetchBootstrap(authTokenRef.current);
    } catch {
      showToastMsg("Tarmoq xatosi yuz berdi.");
    }
  };

  const handleSubmitReadyCakeRequest = async (
    payload: ReadyCakeRequestSubmitPayload
  ): Promise<boolean> => {
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Sessiyani boshlab bo'lmadi. Qayta urinib ko'ring.");
        return false;
      }
      const res = await fetch("/api/ready-cake-requests", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToastMsg(data.error || "Arizani yuborib bo'lmadi.");
        return false;
      }
      if (data.request) {
        setReadyCakeRequestsList((prev) => [data.request, ...prev]);
      }
      showToastMsg("Tayyor tort tahrir arizasi yuborildi! Qandolatchi tezda narx tasdiqlaydi.");
      return true;
    } catch {
      showToastMsg("Tarmoq xatosi yuz berdi.");
      return false;
    }
  };

  const handleConfirmReadyCakeDelivery = async (requestId: number): Promise<void> => {
    try {
      const token = await ensureSessionToken();
      if (!token) return;
      const res = await fetch(`/api/ready-cake-requests/${requestId}/confirm-delivery`, {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToastMsg(data.error || "Yetkazish buyurtmasini yaratib bo'lmadi.");
        return;
      }
      await fetchBootstrap(authTokenRef.current);
      setActiveTab("orders");
      showToastMsg(
        data.order?.orderNumber
          ? `✅ Buyurtma ${data.order.orderNumber} rasmiylashtirildi!`
          : "✅ Maxsus tahrirlangan tort buyurtmasi yaratildi!"
      );
    } catch {
      showToastMsg("Tarmoq xatosi yuz berdi.");
    }
  };

  const handleCheckTolovGoStatus = async (orderNumber: string) => {
    setCheckingPaymentOrder(orderNumber);
    try {
      const token = await ensureSessionToken();
      if (!token) return;
      const res = await fetch(
        `/api/payments/tolovgo/status/${encodeURIComponent(orderNumber)}`,
        { headers: buildAuthHeaders(token, false), credentials: "include" }
      );
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        if (typeof data.bonusCoins === "number") {
          setBonusCoins(data.bonusCoins);
        }
        if (data.paid && data.saved) {
          setPendingTolovGoCheckout(null);
          setCartItemsList([]);
          setOrderAttachmentIds([]);
          setUseBonusInCart(false);
          setActiveCheckoutPromo(null);
          setCustomerNote("");
          setCakeInscription("");
          setBirthdayExtras([]);
          setShowCartBirthdayExtras(false);
          await fetchBootstrap(authTokenRef.current);
          setActiveTab("orders");
          showToastMsg(
            `✅ ${orderNumber} to'lovi TolovGo orqali tasdiqlandi! Buyurtma saqlandi va bonuslar hisobga tushdi.`
          );
          return;
        }
        setOrdersList((prev) =>
          prev.map((o) =>
            o.orderNumber === orderNumber
              ? {
                  ...o,
                  paymentStatus: data.paymentStatus || o.paymentStatus,
                  tolovgoPayUrl: data.payUrl || o.tolovgoPayUrl,
                }
              : o
          )
        );
        showToastMsg("To'lov hali tasdiqlanmadi. TolovGo orqali to'lanmasa buyurtma saqlanmaydi.");
      } else {
        showToastMsg(data.error || "To'lov holatini tekshirib bo'lmadi.");
      }
    } catch {
      showToastMsg("To'lov holatini tekshirib bo'lmadi.");
    } finally {
      setCheckingPaymentOrder(null);
    }
  };

  const handleCreateTolovGoLink = async (orderNumber: string) => {
    setCheckingPaymentOrder(orderNumber);
    try {
      const token = await ensureSessionToken();
      if (!token) return;
      const res = await fetch("/api/payments/tolovgo/create", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({ orderNumber }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "TolovGo havolasini yaratib bo'lmadi.");
        return;
      }
      if (data.payUrl) {
        setOrdersList((prev) =>
          prev.map((o) =>
            o.orderNumber === orderNumber
              ? {
                  ...o,
                  tolovgoOrderId: data.tolovgoOrderId || o.tolovgoOrderId,
                  tolovgoPayUrl: data.payUrl,
                }
              : o
          )
        );
        showToastMsg("TolovGo to'lov havolasi yaratildi! Endi 'TolovGo orqali to'lash' tugmasini bosing.");
      }
    } catch {
      showToastMsg("TolovGo serveriga ulanib bo'lmadi.");
    } finally {
      setCheckingPaymentOrder(null);
    }
  };

  const handlePlaceOrder = async () => {
    if (!cartItemsList.length || isPlacingOrder) {
      if (!cartItemsList.length) showToastMsg("Savatcha bo'sh");
      return;
    }

    const activePhone = deliveryPhone.trim();
    if (activePhone.replace(/\D/g, "").length < 9) {
      showToastMsg(
        "Yetkazib berishda kuryer qo'ng'iroq qilishi uchun ishlab turgan telefon raqamni kiriting (masalan: +998 90 123 45 67)."
      );
      return;
    }

    if (
      deliverySpeed !== "pickup" &&
      !isValidLatLng(userLatitude, userLongitude) &&
      (!userAddress.trim() || userAddress.trim() === DEFAULT_PLACEHOLDER_ADDRESS)
    ) {
      showToastMsg("Buyurtma uchun GPS joylashuvingizni aniqlang yoki xaritadan manzilni belgilang.");
      setShowAddressModal(true);
      return;
    }

    if (cakeInscription.trim()) {
      const check = validateConfectioneryPrompt({ inscriptionText: cakeInscription });
      if (!check.ok) {
        showToastMsg(check.error);
        return;
      }
    }

    setIsPlacingOrder(true);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Buyurtmani saqlash uchun ma'lumotlar bazasiga ulanib bo'lmadi");
        return;
      }

      const snapshotItems = cartItemsList.map((i) => ({
        productId: i.productId ?? null,
        aiCakeId: i.aiCakeId ?? null,
        name: i.name,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
        image: i.image,
      }));
      const leadImage = cartItemsList[0]?.image || DEFAULT_FOOD_IMAGE;

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          deliveryAddress: userAddress,
          deliveryLatitude: userLatitude,
          deliveryLongitude: userLongitude,
          phone: activePhone,
          paymentMethod: normalizeOnlinePaymentMethod(paymentMethod),
          deliverySpeed,
          scheduledDate: deliverySpeed === "scheduled" ? scheduledDate : undefined,
          scheduledTimeSlot: deliverySpeed === "scheduled" ? scheduledTimeSlot : undefined,
          useBonus: useBonusInCart,
          promoToken: activeCheckoutPromo?.token || undefined,
          customerNote: customerNote.trim() || undefined,
          cakeInscription: cakeInscription.trim() || undefined,
          birthdayExtras,
          attachmentMediaIds: orderAttachmentIds,
          items: snapshotItems,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Buyurtma yaratishda xatolik yuz berdi");
        return;
      }

      if (typeof data.bonusCoins === "number") {
        setBonusCoins(data.bonusCoins);
      }

      // Payment-First Flow: redirect straight to TolovGo; NEVER save order or clear cart until payment succeeds!
      if (data.requiresPaymentRedirect && data.payUrl) {
        const safePayUrl = toSafeHref(data.payUrl);
        if (!safePayUrl) {
          showToastMsg("TolovGo to'lov havolasi yaroqsiz. Buyurtma saqlanmadi.");
          return;
        }
        setPendingTolovGoCheckout({
          orderNumber: data.pendingOrder?.orderNumber || "",
          subtotalAmount: Number(data.pendingOrder?.subtotalAmount ?? cartSubtotal),
          deliveryFee: Number(data.pendingOrder?.deliveryFee ?? deliveryFee),
          serviceFee: Number(data.pendingOrder?.serviceFee ?? serviceFee),
          totalAmount: Number(data.pendingOrder?.totalAmount ?? cartTotal),
          payUrl: safePayUrl,
        });

        const tgWebApp = (window as any).Telegram?.WebApp;
        const isEmbeddedIframe = (() => {
          try {
            return window.self !== window.top;
          } catch {
            return true;
          }
        })();

        showToastMsg("TolovGo to'lov sahifasiga yo'naltirilmoqda...");
        if (tgWebApp && typeof tgWebApp.openLink === "function") {
          try {
            tgWebApp.openLink(safePayUrl);
          } catch {
            window.location.assign(safePayUrl);
          }
        } else if (!isEmbeddedIframe) {
          window.location.assign(safePayUrl);
        }
        return;
      }

      if (data.orderSaved && data.order) {
        const orderSummary = snapshotItems.map((i) => `${i.name} (${i.quantity} dona)`).join(", ");
        setOrdersList((prev) => [
          {
            id: String(data.order.id),
            orderNumber: data.order.orderNumber,
            summary: orderSummary,
            totalAmount: Number(data.order.totalAmount || cartTotal),
            status: mapOrderStatusLabel(String(data.order.status || "pending")),
            rawStatus: String(data.order.status || "pending"),
            dateLabel: "Hozirgina",
            image: leadImage,
            deliveryAddress: data.order.deliveryAddress || userAddress,
            deliveryLatitude:
              typeof data.order.deliveryLatitude === "number" &&
              Number.isFinite(data.order.deliveryLatitude)
                ? data.order.deliveryLatitude
                : userLatitude,
            deliveryLongitude:
              typeof data.order.deliveryLongitude === "number" &&
              Number.isFinite(data.order.deliveryLongitude)
                ? data.order.deliveryLongitude
                : userLongitude,
            paymentMethod: data.order.paymentMethod || normalizeOnlinePaymentMethod(paymentMethod),
            paymentStatus: data.order.paymentStatus || "paid",
            tolovgoOrderId: data.order.tolovgoOrderId || null,
            tolovgoPayUrl: data.payUrl || data.order.tolovgoPayUrl || null,
            cakeInscription: data.order.cakeInscription || cakeInscription.trim() || null,
            birthdayExtras: Array.isArray(data.order.birthdayExtrasJson)
              ? data.order.birthdayExtrasJson
              : birthdayExtras,
            birthdayExtrasTotal: Number(data.order.birthdayExtrasTotal || 0),
            deliverySpeed: data.order.deliverySpeed || deliverySpeed,
            scheduledDeliveryAt: data.order.scheduledDeliveryAt || null,
            pickupBonusAwarded: Number(data.order.pickupBonusAwarded ?? data.pickupBonusAwarded ?? 0),
            items: snapshotItems,
          },
          ...prev,
        ]);

        const giftAmt = Number(data.pickupBonusAwarded || 0);
        showToastMsg(
          giftAmt > 0
            ? `Buyurtma saqlandi! O'zim olib ketaman bonusi: +${giftAmt.toLocaleString()} so'm sovg'a qo'shildi!`
            : "Buyurtma tasdiqlandi va saqlandi!"
        );
        setCartItemsList([]);
        setOrderAttachmentIds([]);
        setUseBonusInCart(false);
        setActiveCheckoutPromo(null);
        setCustomerNote("");
        setCakeInscription("");
        setBirthdayExtras([]);
        setShowCartBirthdayExtras(false);
        setActiveTab("orders");
      }
    } catch {
      showToastMsg("Buyurtma yuborishda tarmoq xatosi");
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const launchAiGiftForCurrentFilter = () => {
    if (selectedGiftGender !== "all") {
      setAiTargetGender(selectedGiftGender);
    }
    if (selectedGiftRecipient !== "all") {
      setAiTargetRecipient(selectedGiftRecipient);
      const recMeta = GIFT_RECIPIENT_OPTIONS.find((r) => r.id === selectedGiftRecipient);
      if (recMeta) {
        if (recMeta.id === "lover") setCakeShape("Yurakcha");
        if (!cakeInscription.trim()) setCakeInscription(recMeta.sampleInscription);
      }
    }
    setWizardStep(0);
    setActiveTab("ai_cake");
  };

  const filteredProducts = productsList.filter((p) => {
    const matchesCat = selectedCategory === "Barchasi" || p.category === selectedCategory;
    const matchesRest = !selectedRestaurantId || p.restaurantId === selectedRestaurantId;
    const matchesGift = matchesGiftAudience(p, selectedGiftGender, selectedGiftRecipient);
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.seller.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesRest && matchesGift && matchesSearch;
  });

  const handleDownloadCustomerReceipt = async (orderId: string) => {
    setDownloadingReceiptOrderId(orderId);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Chek yuklash uchun tizimga kiring");
        return;
      }
      const res = await fetch(`/api/orders/${orderId}/receipt`, {
        headers: buildAuthHeaders(token, false),
        credentials: "include",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.receipt) {
        showToastMsg(data.error || "Fiskal chekni yuklab bo'lmadi");
        return;
      }
      await downloadOfficialReceiptPdf(data.receipt);
      showToastMsg("QR-kodli rasmiy PDF chek yuklab olindi!");
    } catch {
      showToastMsg("Chek yaratishda xatolik yuz berdi");
    } finally {
      setDownloadingReceiptOrderId(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setCancellingOrderId(orderId);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Buyurtmani bekor qilish uchun tizimga kiring");
        return;
      }
      const res = await fetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToastMsg(data.error || "Buyurtmani bekor qilib bo'lmadi");
        return;
      }
      setOrdersList((prev) =>
        prev.map((o) =>
          o.id === orderId ? { ...o, rawStatus: "cancelled", status: "Bekor qilingan" } : o
        )
      );
      if (typeof data.bonusCoins === "number") {
        setBonusCoins(data.bonusCoins);
      }
      showToastMsg("Buyurtma bekor qilindi!");
    } catch {
      showToastMsg("Buyurtmani bekor qilishda tarmoq xatosi");
    } finally {
      setCancellingOrderId(null);
    }
  };

  const handleSubmitOrderReview = async () => {
    if (!reviewModalOrder) return;
    setIsSubmittingReview(true);
    try {
      const token = await ensureSessionToken();
      if (!token) {
        showToastMsg("Baho berish uchun tizimga kiring");
        return;
      }
      const firstItemName = reviewModalOrder.items[0]?.name;
      const matchedProd = firstItemName
        ? productsList.find((p) => p.name === firstItemName)
        : undefined;
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify({
          orderId: Number(reviewModalOrder.id),
          productId: matchedProd ? Number(matchedProd.id) : null,
          restaurantId: reviewModalOrder.restaurantId ?? matchedProd?.restaurantId ?? null,
          rating: reviewRating,
          comment: reviewComment.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToastMsg(data.error || "Bahoni saqlab bo'lmadi");
        return;
      }
      if (data.review) {
        setReviewsList((prev) => [{ ...data.review, authorName: userName }, ...prev]);
      }
      setReviewModalOrder(null);
      setReviewRating(5);
      setReviewComment("");
      showToastMsg("Rahmat! Bahoingiz va sharhingiz saqlandi.");
      fetchBootstrap(token);
    } catch {
      showToastMsg("Sharh yuborishda tarmoq xatosi");
    } finally {
      setIsSubmittingReview(false);
    }
  };

  const handleAddAllFavoritesToCart = async (savedItems: Product[]) => {
    if (!savedItems.length) return;
    for (const p of savedItems) {
      await addToCart(p.name, p.price, p.image, p.id);
    }
    showToastMsg(`${savedItems.length} ta saqlangan shirinlik savatchaga qo'shildi!`);
    setActiveTab("cart");
  };

  const handleLogout = () => {
    fetch("/api/auth/logout", {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      credentials: "include",
    }).catch(() => {});
    authTokenRef.current = null;
    hasCookieSessionRef.current = false;
    setAuthToken(null);
    setIsTelegramVerified(false);
    setIsWentricConnected(false);
    setWentricCode(null);
    setUserRole("customer");
    setCanAccessAdmin(false);
    setIsMasterAdmin(false);
    setIsRestaurantPartner(false);
    setTelegramUsername(null);
    setUserEmail(null);
    setUserName("Mehmon");
    setUserAvatar(DEFAULT_FOOD_IMAGE);
    setUserPhone("Kiritilmagan");
    setDeliveryPhone("");
    setUserBirthDate("");
    setOnboardingCompleted(false);
    setBirthdayReminders([]);
    setAiCakeDrafts([]);
    setActiveDraftId(null);
    setTelegramContactSession(null);
    setBonusCoins(0);
    setCartItemsList([]);
    setOrdersList([]);
    setFavorites({});
    setAiCakesList([]);
    setGeneratedCakeResult(null);
    setUploadedMediaFiles([]);
    setOrderAttachmentIds([]);
    setCustomCakeMediaId(null);
    setCustomCakeImageUrl(null);
    setRefImageBase64(null);
    showToastMsg("Hisobdan chiqildi");
  };

  useEffect(() => {
    if (!isDesktop && activeTab === "restaurants") {
      setActiveTab("home");
    }
  }, [isDesktop, activeTab]);

  const gmpQuotaBanner =
    gmpQuotaExceeded && !gmpQuotaDismissed ? (
      <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm flex items-center justify-center gap-3">
        <span>
          Google Maps Platform quota reached. If you are the app owner, visit{" "}
          <a
            href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
            target="_blank"
            rel="noopener noreferrer"
            className="underline font-semibold text-amber-950 hover:text-amber-800"
          >
            maps developer site
          </a>{" "}
          for instructions to update your account.
        </span>
        <button
          type="button"
          onClick={() => setGmpQuotaDismissed(true)}
          aria-label="Yopish"
          className="p-1 rounded-md hover:bg-amber-200/60 text-amber-900 shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    ) : null;

  if (lockdownIncident) {
    return (
      <SecurityLockdownScreen
        incident={lockdownIncident}
        onUnlocked={() => setLockdownIncident(null)}
      />
    );
  }

  if (isAdminMode) {
    return (
      <>
        {gmpQuotaBanner}
        <AdminPanel
          onExitAdmin={exitAdminPanel}
          onOpenMarketing={openMarketingPanel}
          onOpenTeam={openTeamPanel}
          initialStorefrontToken={authToken}
        />
      </>
    );
  }

  if (isMarketingMode) {
    return (
      <>
        {gmpQuotaBanner}
        <MarketingPanel
          onExitMarketing={exitMarketingPanel}
          onOpenAdmin={canAccessAdmin ? openAdminPanel : undefined}
          initialStorefrontToken={authToken}
        />
      </>
    );
  }

  if (isPitchMode) {
    return (
      <PublicPitchDeckPage
        onBackToMarket={() => {
          setIsPitchMode(false);
          if (typeof window !== "undefined") {
            window.history.pushState({}, "", "/");
          }
        }}
      />
    );
  }

  if (isGroupMode) {
    return (
      <>
        {gmpQuotaBanner}
        <PublicFoundersPage
          username={groupUsername}
          onNavigateGroup={openGroupPage}
          onBackToMarket={exitTeamPanel}
          onOpenTeamPanel={openTeamPanel}
        />
      </>
    );
  }

  if (isTeamMode) {
    return (
      <>
        {gmpQuotaBanner}
        <TeamPanel
          onExitTeam={exitTeamPanel}
          onOpenAdmin={canAccessAdmin ? openAdminPanel : undefined}
          onOpenMarketing={canAccessAdmin ? openMarketingPanel : undefined}
          onOpenGroup={openGroupPage}
          initialStorefrontToken={authToken}
        />
      </>
    );
  }

  if (isPartnerApplyRoute) {
    return (
      <>
        {gmpQuotaBanner}
        <PartnerApplyPage
          sellerDomainMode={Boolean(sellerPortalDomain)}
          onBackToMarket={exitSubPage}
        />
      </>
    );
  }

  if (legalRoute) {
    return (
      <>
        {gmpQuotaBanner}
        <LegalDocumentView
          initialDoc={legalRoute}
          storeSettings={storeSettings}
          onBack={exitSubPage}
          onDocChange={(doc) => {
            setLegalRoute(doc);
            if (typeof window !== "undefined") {
              window.history.replaceState(null, "", doc === "privacy" ? "/privacy" : "/offer");
            }
          }}
        />
      </>
    );
  }

  if (partnerSlug) {
    return (
      <>
        {gmpQuotaBanner}
        <PartnerPortal
          slug={partnerSlug}
          onExitPortal={exitPartnerPortal}
          myDomainMode={Boolean(cabinetPortalDomain)}
          cabinetDomainName={cabinetPortalDomain?.domain}
        />
      </>
    );
  }

  if (storeSettings.platformPaused) {
    const cleanPhone = (storeSettings.supportPhone || "").replace(/[^\d+]/g, "");
    return (
      <div className="min-h-screen bg-[#FAF6F0] flex items-center justify-center p-6 text-slate-900">
        {gmpQuotaBanner}
        <div className="max-w-md w-full bg-white border border-amber-200 rounded-3xl shadow-sm p-8 text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-100 text-[#5B2E10] flex items-center justify-center">
            <Clock className="w-8 h-8" />
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-[#5B2E10]">
              {storeSettings.storeName || "SweetMarket"}
            </h1>
            <p className="text-sm font-semibold text-amber-800">
              Platforma faoliyati vaqtincha to&apos;xtatilgan
            </p>
            <p className="text-sm text-slate-600 leading-relaxed">
              {storeSettings.platformPauseMessage ||
                "Platformada texnik tanaffus (YaTT ga o'tish ishlari olib borilmoqda). Tez orada qaytamiz!"}
            </p>
          </div>
          <div className="pt-2 space-y-2.5 text-xs">
            {cleanPhone && (
              <a
                href={`tel:${cleanPhone}`}
                className="w-full py-2.5 px-4 rounded-xl bg-[#5B2E10] text-white font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#48230b]"
              >
                <span>Qo&apos;ng&apos;iroq qilish: {storeSettings.supportPhone}</span>
              </a>
            )}
            {botUsername && (
              <a
                href={`https://t.me/${botUsername}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-2.5 px-4 rounded-xl bg-sky-50 border border-sky-200 text-sky-800 font-semibold inline-flex items-center justify-center gap-2 hover:bg-sky-100"
              >
                <span>Telegram bot: @{botUsername}</span>
              </a>
            )}
          </div>
          <p className="text-[11px] text-slate-400">
            Admin kirish uchun: <span className="font-mono">/admin</span>
          </p>
        </div>
      </div>
    );
  }

  return (
    <>
      {gmpQuotaBanner}
      {/* Shared Global Toast Notification */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] bg-[#5B2E10] text-white px-5 py-2.5 rounded-2xl shadow-xl text-xs font-bold flex items-center space-x-2 border border-white/20 backdrop-blur-md">
          <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* New-User Onboarding & Friends Birthday Reminder Modal */}
      <OnboardingModal
        open={showOnboardingModal}
        onClose={() => {
          setShowOnboardingModal(false);
          patchProfileFields({ onboardingCompleted: true });
          setOnboardingCompleted(true);
        }}
        userName={userName}
        userPhone={userPhone}
        userBirthDate={userBirthDate}
        reminders={birthdayReminders}
        telegramContactDeepLink={telegramContactSession?.deepLink ?? null}
        telegramContactCode={telegramContactSession?.code ?? null}
        isCreatingContactLink={isCreatingContactLink}
        supportsWebAppContact={Boolean(window.Telegram?.WebApp?.requestContact)}
        onRequestWebAppContact={requestWebAppTelegramContact}
        onStartTelegramContactLink={startTelegramContactLink}
        onSaveContactPhone={async (phone) => {
          const prevPhone = userPhone;
          const res = await patchProfileFields({ phone });
          if (res.ok) {
            setUserPhone(phone);
            if (!deliveryPhone.trim() || deliveryPhone.trim() === prevPhone) {
              setDeliveryPhone(phone);
            }
            showToastMsg("Kontakt raqamingiz saqlandi!");
          }
          return res;
        }}
        onSaveOwnBirthday={async (birthDate) => {
          const res = await patchProfileFields({ birthDate });
          if (res.ok) {
            setUserBirthDate(birthDate);
            showToastMsg("Tug'ilgan kuningiz saqlandi!");
          } else {
            showToastMsg(res.error || "Tug'ilgan kunni saqlab bo'lmadi");
          }
        }}
        onAddReminder={handleAddBirthdayReminder}
        onDeleteReminder={handleDeleteBirthdayReminder}
        onCompleteOnboarding={handleCompleteOnboarding}
      />

      {/* Shared Interactive Map & GPS Address Modal */}
      <DeliveryAddressMapModal
        isOpen={showAddressModal}
        initialAddress={userAddress}
        initialLatitude={userLatitude}
        initialLongitude={userLongitude}
        botUsername={botUsername}
        onClose={() => setShowAddressModal(false)}
        onSave={async (formattedAddress, coords) => {
          setUserAddress(formattedAddress);
          if (coords) {
            setUserLatitude(coords.latitude);
            setUserLongitude(coords.longitude);
          }
          await patchProfileFields({
            address: formattedAddress,
            ...(coords ? { latitude: coords.latitude, longitude: coords.longitude } : {}),
          });
          showToastMsg("Manzil va xarita nuqtasi saqlandi!");
        }}
      />

      {/* Shared Partner Restaurant Owner Quotes Portal Modal */}
      {showPartnerPortalModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-xl rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100 max-h-[85vh] overflow-y-auto no-scrollbar space-y-4">
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-100 text-[#6F3A17] flex items-center justify-center">
                  <Store className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-gray-900">Restoran Arizalari</h3>
                  <p className="text-[10px] text-gray-500">AI tort dizaynlariga yakuniy narx belgilash</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPartnerPortalModal(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {loadingPartnerQuotes ? (
              <div className="py-10 text-center text-xs text-gray-500">Yuklanmoqda...</div>
            ) : partnerQuotesList.length === 0 ? (
              <div className="py-10 text-center text-xs text-gray-500">
                Hozircha restoraningizga AI tort arizalari kelib tushmagan.
              </div>
            ) : (
              <div className="space-y-3">
                {partnerQuotesList.map((q) => (
                  <div key={q.id} className="p-3 rounded-2xl bg-[#FAF8F5] border border-[#EADBC9] space-y-2.5 text-xs">
                    <div className="flex gap-3">
                      {q.imageUrl && (
                        <img
                          src={q.imageUrl}
                          alt={q.flavor}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-xl object-cover shrink-0 border border-amber-200"
                        />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-black text-gray-900 truncate">
                            #{q.id} · {q.flavor} ({q.size})
                          </span>
                          <span
                            className={`text-[10.5px] font-bold shrink-0 ${
                              q.quoteStatus === "pending_quote"
                                ? "text-amber-800"
                                : q.quoteStatus === "quoted"
                                ? "text-emerald-700"
                                : q.quoteStatus === "rejected"
                                ? "text-rose-700"
                                : "text-slate-600"
                            }`}
                          >
                            {q.quoteStatus === "pending_quote"
                              ? "Narx kutilmoqda"
                              : q.quoteStatus === "quoted"
                              ? "Tasdiqlangan"
                              : q.quoteStatus === "rejected"
                              ? "Rad etilgan"
                              : q.quoteStatus}
                          </span>
                        </div>
                        <p className="text-[10.5px] text-gray-600 mt-0.5">
                          Mijoz: {q.creatorName} {q.creatorPhone ? `(${q.creatorPhone})` : ""}
                        </p>
                        <p className="text-[10.5px] text-amber-800 font-semibold mt-0.5 tabular-nums">
                          AI taxminiy: ~{Number(q.estimatedMinPrice || 0).toLocaleString()} –{" "}
                          {Number(q.estimatedMaxPrice || 0).toLocaleString()} so&apos;m
                        </p>
                        {q.prompt && <p className="text-[10px] text-gray-500 mt-1">{q.prompt}</p>}
                        {toSafeHref(q.referenceImageUrl) && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <img
                              src={toSafeHref(q.referenceImageUrl)!}
                              alt="Mijoz namunasi"
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-amber-200"
                            />
                            <a
                              href={toSafeHref(q.referenceImageUrl)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[10px] font-bold text-[#6F3A17] hover:underline"
                            >
                              Mijoz namunasi (Ochish)
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        placeholder={String(q.ownerQuotedPrice || q.estimatedMaxPrice || 280000)}
                        value={partnerPriceInputs[q.id] ?? (q.ownerQuotedPrice ? String(q.ownerQuotedPrice) : "")}
                        onChange={(e) =>
                          setPartnerPriceInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className="bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs font-bold tabular-nums"
                      />
                      <input
                        type="text"
                        placeholder="Tayyorlash vaqti (3 soat)"
                        value={partnerPrepInputs[q.id] ?? q.ownerPrepTime ?? ""}
                        onChange={(e) =>
                          setPartnerPrepInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className="bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs"
                      />
                    </div>
                    <input
                      type="text"
                      placeholder="Mijoz uchun izoh (ixtiyoriy)"
                      value={partnerNoteInputs[q.id] ?? q.ownerNote ?? ""}
                      onChange={(e) =>
                        setPartnerNoteInputs((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      className="w-full bg-white border border-gray-200 rounded-xl px-2.5 py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handlePartnerQuoteAction(q.id, "quote")}
                        className="flex-1 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] rounded-xl cursor-pointer"
                      >
                        Narxni Tasdiqlash
                      </button>
                      <button
                        type="button"
                        onClick={() => handlePartnerQuoteAction(q.id, "reject")}
                        className="px-3 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-[11px] rounded-xl cursor-pointer"
                      >
                        Rad etish
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Shared Edit Profile Modal */}
      {showEditProfileModal && (
        <div
          onClick={() => setShowEditProfileModal(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100 max-h-[85vh] overflow-y-auto no-scrollbar"
          >
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#6F3A17] flex items-center justify-center border border-amber-200">
                  <Pencil className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-gray-900">Kontakt va profilni tahrirlash</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEditProfileModal(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                saveProfileChanges();
              }}
              className="space-y-3"
            >
              {profileSaveError && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{profileSaveError}</span>
                </div>
              )}
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">To&apos;liq ism</label>
                <input
                  ref={editNameInputRef}
                  type="text"
                  value={editNameInput}
                  onChange={(e) => setEditNameInput(e.target.value)}
                  placeholder="Ism va familiyangiz"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#6F3A17]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Telefon raqam</label>
                <input
                  ref={editPhoneInputRef}
                  type="tel"
                  value={editPhoneInput}
                  onChange={(e) => {
                    setEditPhoneInput(e.target.value);
                    if (profileSaveError) setProfileSaveError(null);
                  }}
                  placeholder="+998 90 123 45 67"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold tabular-nums focus:outline-none focus:border-[#6F3A17]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Asosiy manzil</label>
                <input
                  ref={editAddressInputRef}
                  type="text"
                  value={editAddressInput}
                  onChange={(e) => setEditAddressInput(e.target.value)}
                  placeholder="Shahar, tuman, ko'cha va uy raqami"
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#6F3A17]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Tug&apos;ilgan kun</label>
                  <input
                    ref={editBirthInputRef}
                    type="date"
                    value={editBirthInput}
                    onChange={(e) => setEditBirthInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold tabular-nums focus:outline-none focus:border-[#6F3A17]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Sevimli ta&apos;m</label>
                  <input
                    ref={editFlavorInputRef}
                    type="text"
                    value={editFlavorInput}
                    onChange={(e) => setEditFlavorInput(e.target.value)}
                    placeholder="Masalan: Shokoladli"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold focus:outline-none focus:border-[#6F3A17]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={isSavingProfile}
                className="w-full mt-2 min-h-[44px] py-3 bg-[#6F3A17] hover:bg-[#5B2E10] text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
              >
                {isSavingProfile && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isSavingProfile ? "Saqlanmoqda..." : "O'zgarishlarni saqlash"}</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Shared Promo Code Modal */}
      {showPromoModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                  <Ticket className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-gray-900">Promokod kiritish</h3>
              </div>
              <button
                onClick={() => setShowPromoModal(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Promokod</label>
                <input
                  type="text"
                  placeholder="Maxsus promokodingizni kiriting"
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold uppercase"
                />
                <p className="text-[10.5px] text-gray-500 mt-1.5">
                  Promokod serverda xavfsiz tekshiriladi va chegirma yoki bonus hisobingizga biriktiriladi.
                </p>
              </div>
              <button
                type="button"
                disabled={isRedeemingPromo}
                onClick={() => handleRedeemPromo()}
                className="w-full py-3 bg-gradient-to-r from-amber-500 to-rose-500 text-white font-bold text-xs rounded-xl cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {isRedeemingPromo && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isRedeemingPromo ? "Tekshirilmoqda..." : "Promokodni Faollashtirish"}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Shared Auth Modal — Wentric ID primary, Telegram secondary */}
      {showTelegramAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-[30px] p-5 shadow-2xl animate-slideUp border border-zinc-200 max-h-[85vh] overflow-y-auto no-scrollbar">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center space-x-2.5">
                {isWentricConnected ? (
                  <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </div>
                ) : (
                  <div className="w-8 h-8 rounded-xl bg-black overflow-hidden flex items-center justify-center ring-1 ring-black/10">
                    <img
                      src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg"
                      alt="Wentric"
                      className="w-full h-full object-cover scale-125"
                    />
                  </div>
                )}
                <h3 className="text-base font-black text-gray-900">
                  {isWentricConnected ? "Telegram hisobini ulash" : "Hisobga kirish"}
                </h3>
              </div>
              <button
                onClick={() => setShowTelegramAuthModal(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {!telegramAuthSession ? (
              <div className="space-y-4">
                {!isWentricConnected && (
                  <div className="space-y-2.5">
                    <p className="text-xs text-gray-600 leading-relaxed">
                      Asosiy kirish usuli — yagona Wentric ID hisobingiz orqali tezkor va xavfsiz kiring.
                    </p>
                    <WentricLoginButton
                      variant="modal-button"
                      onSuccess={handleWentricAuthSuccess}
                      onError={(msg) => showToastMsg(msg)}
                    />
                    <div className="flex items-center gap-3 pt-1">
                      <div className="flex-1 h-px bg-gray-100" />
                      <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                        yoki Telegram orqali
                      </span>
                      <div className="flex-1 h-px bg-gray-100" />
                    </div>
                  </div>
                )}
                <p className="text-xs text-gray-600 leading-relaxed">
                  {isWentricConnected
                    ? "Buyurtma bildirishnomalari uchun telefon raqamingizni kiriting va 6 xonali Telegram kodini oling."
                    : "Qo'shimcha usul: telefon raqamingizni kiriting va 6 xonali Telegram tasdiqlash kodini oling."}
                </p>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Telefon raqam</label>
                  <input
                    type="tel"
                    placeholder="+998 90 123 45 67"
                    value={telegramAuthPhoneInput}
                    onChange={(e) => setTelegramAuthPhoneInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold"
                  />
                </div>
                <button
                  onClick={startTelegramAuthCode}
                  disabled={isCreatingAuthCode}
                  className="w-full py-3 bg-white hover:bg-sky-50 border border-sky-200 text-sky-700 font-bold text-xs rounded-2xl transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {isCreatingAuthCode ? "Kod yaratilmoqda..." : "Telegram 6 Xonali Kod Olish"}
                  </span>
                </button>
              </div>
            ) : (
              <div className="space-y-4 text-center">
                <p className="text-xs text-gray-600">
                  Ushbu maxsus raqamni Telegram botga yuboring yoki pastdagi tugma orqali tasdiqlang:
                </p>
                <div className="flex items-center justify-center gap-2 bg-sky-50 border border-sky-200 rounded-2xl py-3.5 px-4">
                  <span className="text-2xl font-black tracking-[0.28em] text-sky-700 tabular-nums">
                    {telegramAuthSession.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(telegramAuthSession.code);
                      showToastMsg("Maxsus kod nusxalandi");
                    }}
                    aria-label="Kodni nusxalash"
                    className="w-8 h-8 rounded-xl bg-white text-sky-600 border border-sky-200 flex items-center justify-center cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                {toSafeHref(telegramAuthSession.deepLink) && (
                  <a
                    href={toSafeHref(telegramAuthSession.deepLink)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-3.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-2xl shadow-md flex items-center justify-center gap-2 transition"
                  >
                    <Send className="w-4 h-4" />
                    <span>Telegram Botda Tasdiqlash</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}

                <p className="text-[11px] text-gray-400">
                  Telegram botda tasdiqlashingiz bilan avtomatik kirilasiz...
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TolovGo Payment Verification / Checkout Redirect Modal */}
      {(verifyingTolovGoReturn || pendingTolovGoCheckout) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-[28px] p-6 shadow-2xl border border-emerald-200 space-y-4">
            {verifyingTolovGoReturn ? (
              <div className="py-6 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center mx-auto">
                  <Loader2 className="w-6 h-6 animate-spin" />
                </div>
                <h3 className="text-base font-black text-gray-900">
                  TolovGo to&apos;lovi tekshirilmoqda...
                </h3>
                <p className="text-xs text-gray-600">
                  To&apos;lov tasdiqlanishi bilan buyurtmangiz bazaga avtomatik saqlanadi.
                </p>
              </div>
            ) : (
              pendingTolovGoCheckout && (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-50 text-emerald-700 border border-emerald-200 flex items-center justify-center shrink-0">
                        <CreditCard className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="text-base font-black text-gray-900">
                          TolovGo orqali to&apos;lash
                        </h3>
                        <p className="text-[11px] font-bold text-emerald-700">
                          {pendingTolovGoCheckout.orderNumber} · Payme · Click · Uzum · Uzcard · Humo
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPendingTolovGoCheckout(null)}
                      aria-label="Yopish"
                      className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center text-gray-600 cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {pendingTolovGoCheckout.totalAmount > 0 && (
                    <div className="bg-[#FAF6F0] rounded-2xl p-3.5 border border-[#E7D5C3] space-y-1.5 text-xs">
                      <div className="flex justify-between text-gray-600">
                        <span>Mahsulotlar:</span>
                        <span className="font-bold text-gray-900 tabular-nums">
                          {pendingTolovGoCheckout.subtotalAmount.toLocaleString()} so&apos;m
                        </span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>Yetkazib berish:</span>
                        <span className="font-bold text-gray-900 tabular-nums">
                          {pendingTolovGoCheckout.deliveryFee === 0
                            ? "Bepul"
                            : `${pendingTolovGoCheckout.deliveryFee.toLocaleString()} so'm`}
                        </span>
                      </div>
                      <div className="flex justify-between text-gray-600">
                        <span>Xizmat haqi:</span>
                        <span className="font-bold text-gray-900 tabular-nums">
                          {pendingTolovGoCheckout.serviceFee.toLocaleString()} so&apos;m
                        </span>
                      </div>
                      <div className="pt-1.5 border-t border-dashed border-[#D8C5B0] flex justify-between items-center">
                        <span className="font-extrabold text-[#5B2E10]">Jami to&apos;lov:</span>
                        <span className="text-base font-black text-[#5B2E10] tabular-nums">
                          {pendingTolovGoCheckout.totalAmount.toLocaleString()} so&apos;m
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-[11px] text-amber-900 leading-relaxed">
                    <strong>Muhim qoida:</strong> Buyurtmangiz faqat TolovGo to&apos;lovi tasdiqlangandan so&apos;ng bazaga saqlanadi va tayyorlashga yuboriladi. To&apos;lov qilinmasa savatingiz o&apos;zgarmaydi va buyurtma yaratilmaydi.
                  </div>

                  <div className="space-y-2">
                    <a
                      href={pendingTolovGoCheckout.payUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 shadow-md transition"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>TolovGo to&apos;lov sahifasiga o&apos;tish</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={checkingPaymentOrder === pendingTolovGoCheckout.orderNumber}
                        onClick={() => handleCheckTolovGoStatus(pendingTolovGoCheckout.orderNumber)}
                        className="py-2.5 px-3 rounded-xl bg-amber-100 hover:bg-amber-200 text-[#5B2E10] text-xs font-extrabold cursor-pointer disabled:opacity-60"
                      >
                        {checkingPaymentOrder === pendingTolovGoCheckout.orderNumber
                          ? "Tekshirilmoqda..."
                          : "To'lovni tekshirish"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingTolovGoCheckout(null)}
                        className="py-2.5 px-3 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-bold cursor-pointer"
                      >
                        Bekor qilish
                      </button>
                    </div>
                  </div>
                </>
              )
            )}
          </div>
        </div>
      )}

      {isDesktop ? (
        <DesktopStorefront
          activeTab={activeTab}
          setActiveTab={navigateStorefrontTab}
          isBootstrapping={isBootstrapping}
          dbConnected={dbConnected}
          productsList={productsList}
          categoriesList={categoriesList}
          bannersList={bannersList}
          restaurantsList={restaurantsList}
          storeSettings={storeSettings}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          selectedCategory={selectedCategory}
          setSelectedCategory={setSelectedCategory}
          selectedRestaurantId={selectedRestaurantId}
          setSelectedRestaurantId={setSelectedRestaurantId}
          selectedGiftGender={selectedGiftGender}
          setSelectedGiftGender={setSelectedGiftGender}
          selectedGiftRecipient={selectedGiftRecipient}
          setSelectedGiftRecipient={setSelectedGiftRecipient}
          onLaunchAiGiftForFilter={launchAiGiftForCurrentFilter}
          reviewsList={reviewsList}
          filteredProducts={filteredProducts}
          favorites={favorites}
          toggleFavorite={toggleFavorite}
          favCategory={favCategory}
          setFavCategory={setFavCategory}
          favSort={favSort}
          setFavSort={setFavSort}
          favOccasionTags={favOccasionTags}
          updateFavoriteOccasion={updateFavoriteOccasion}
          expandedFavId={expandedFavId}
          setExpandedFavId={setExpandedFavId}
          onAddAllFavorites={handleAddAllFavoritesToCart}
          cartItemsList={cartItemsList}
          cartCount={cartCount}
          cartSubtotal={cartSubtotal}
          hasCustomAiCakeInCart={hasCustomAiCakeInCart}
          deliveryFee={deliveryFee}
          serviceFee={serviceFee}
          appliedBonus={appliedBonus}
          promoDiscountAmount={promoDiscountAmount}
          cartTotal={cartTotal}
          deliverySpeed={deliverySpeed}
          setDeliverySpeed={setDeliverySpeed}
          scheduledDate={scheduledDate}
          setScheduledDate={setScheduledDate}
          scheduledTimeSlot={scheduledTimeSlot}
          setScheduledTimeSlot={setScheduledTimeSlot}
          paymentMethod={paymentMethod}
          setPaymentMethod={setPaymentMethod}
          tolovgoConfigured={tolovgoConfigured}
          checkingPaymentOrder={checkingPaymentOrder}
          handleCheckTolovGoStatus={handleCheckTolovGoStatus}
          handleCreateTolovGoLink={handleCreateTolovGoLink}
          useBonusInCart={useBonusInCart}
          setUseBonusInCart={setUseBonusInCart}
          customerNote={customerNote}
          setCustomerNote={setCustomerNote}
          cakeInscription={cakeInscription}
          setCakeInscription={setCakeInscription}
          birthdayExtras={birthdayExtras}
          toggleBirthdayExtra={toggleBirthdayExtra}
          birthdayExtrasTotal={birthdayExtrasSummary.totalAmount}
          showCartBirthdayExtras={showCartBirthdayExtras}
          setShowCartBirthdayExtras={setShowCartBirthdayExtras}
          activeCheckoutPromo={activeCheckoutPromo}
          isPlacingOrder={isPlacingOrder}
          addToCart={addToCart}
          updateCartQuantity={updateCartQuantity}
          removeCartItem={removeCartItem}
          handlePlaceOrder={handlePlaceOrder}
          ordersList={ordersList}
          orderFilter={orderFilter}
          setOrderFilter={setOrderFilter}
          handleReorder={handleReorder}
          onDownloadReceipt={handleDownloadCustomerReceipt}
          downloadingReceiptOrderId={downloadingReceiptOrderId}
          onCancelOrder={handleCancelOrder}
          cancellingOrderId={cancellingOrderId}
          onOpenReviewModal={(ord) => {
            setReviewRating(5);
            setReviewComment("");
            setReviewModalOrder(ord);
          }}
          cakeCategory={cakeCategory}
          setCakeCategory={setCakeCategory}
          cakeFlavor={cakeFlavor}
          setCakeFlavor={setCakeFlavor}
          cakeSize={cakeSize}
          setCakeSize={setCakeSize}
          cakeSizeMode={cakeSizeMode}
          setCakeSizeMode={setCakeSizeMode}
          cakeHeightCm={cakeHeightCm}
          setCakeHeightCm={setCakeHeightCm}
          cakeWidthCm={cakeWidthCm}
          setCakeWidthCm={setCakeWidthCm}
          cakeShape={cakeShape}
          setCakeShape={setCakeShape}
          cakeFilling={cakeFilling}
          setCakeFilling={setCakeFilling}
          cakeSweetness={cakeSweetness}
          setCakeSweetness={setCakeSweetness}
          inscriptionColor={inscriptionColor}
          setInscriptionColor={setInscriptionColor}
          cakeTopping={cakeTopping}
          setCakeTopping={setCakeTopping}
          cakeOccasion={cakeOccasion}
          setCakeOccasion={setCakeOccasion}
          aiTargetGender={aiTargetGender}
          setAiTargetGender={setAiTargetGender}
          aiTargetRecipient={aiTargetRecipient}
          setAiTargetRecipient={setAiTargetRecipient}
          customCakePrompt={customCakePrompt}
          setCustomCakePrompt={setCustomCakePrompt}
          selectedAiModel={selectedAiModel}
          setSelectedAiModel={setSelectedAiModel}
          refImageBase64={refImageBase64}
          customCakeImageUrl={customCakeImageUrl}
          generatedCakeResult={generatedCakeResult}
          setGeneratedCakeResult={setGeneratedCakeResult}
          aiCakesList={aiCakesList}
          isGeneratingAiCake={isGeneratingAiCake}
          aiCakeError={aiCakeError}
          selectedQuoteRestaurantId={selectedQuoteRestaurantId}
          setSelectedQuoteRestaurantId={setSelectedQuoteRestaurantId}
          quoteRequestNote={quoteRequestNote}
          setQuoteRequestNote={setQuoteRequestNote}
          isSubmittingQuoteId={isSubmittingQuoteId}
          handleGenerateAiCake={handleGenerateAiCake}
          handleSubmitAiCakeQuote={handleSubmitAiCakeQuote}
          onUploadCakeRefImage={(file) => handleBlobFileUpload(file, "custom_cake")}
          onClearRefPreview={handleClearRefPreview}
          uploadedMediaFiles={uploadedMediaFiles}
          orderAttachmentIds={orderAttachmentIds}
          onToggleOrderAttachment={toggleOrderAttachment}
          onUploadOrderFile={(file) => handleBlobFileUpload(file, "general")}
          isUploadingOrderFile={isUploadingOrderFile}
          onDeleteAiCake={handleDeleteAiCake}
          deletingAiCakeId={deletingAiCakeId}
          onDeleteMediaFile={handleDeleteMediaFile}
          deletingMediaId={deletingMediaId}
          geminiAdvisorPrompt={geminiAdvisorPrompt}
          setGeminiAdvisorPrompt={setGeminiAdvisorPrompt}
          geminiAdvisorReply={geminiAdvisorReply}
          isAskingGemini={isAskingGemini}
          handleAskGeminiAdvisor={handleAskGeminiAdvisor}
          isTelegramVerified={isTelegramVerified}
          userRole={userRole}
          canAccessAdmin={canAccessAdmin}
          canAccessMarketing={canAccessMarketing}
          isMasterAdmin={isMasterAdmin}
          isRestaurantPartner={isRestaurantPartner}
          telegramUsername={telegramUsername}
          botUsername={botUsername}
          userName={userName}
          userPhone={userPhone}
          deliveryPhone={deliveryPhone}
          setDeliveryPhone={setDeliveryPhone}
          userAddress={userAddress}
          userLatitude={userLatitude}
          userLongitude={userLongitude}
          isDetectingGps={isDetectingGps}
          onDetectGps={(opts) => void detectCurrentGpsLocation(opts)}
          userBirthDate={userBirthDate}
          favoriteFlavor={favoriteFlavor}
          userAvatar={userAvatar}
          bonusCoins={bonusCoins}
          notifyOrders={notifyOrders}
          setNotifyOrders={setNotifyOrders}
          notifyPromos={notifyPromos}
          setNotifyPromos={setNotifyPromos}
          isUploadingAvatar={isUploadingAvatar}
          onUploadAvatar={(file) => handleBlobFileUpload(file, "avatar")}
          patchProfileFields={patchProfileFields}
          openEditProfile={openEditProfile}
          openAddressModal={() => setShowAddressModal(true)}
          openPromoModal={() => setShowPromoModal(true)}
          openTelegramAuthModal={() => {
            setTelegramAuthSession(null);
            setShowTelegramAuthModal(true);
          }}
          isWentricConnected={isWentricConnected}
          wentricCode={wentricCode}
          userEmail={userEmail}
          onWentricAuthSuccess={handleWentricAuthSuccess}
          onWentricAuthError={(msg) => showToastMsg(msg)}
          openOnboardingModal={() => setShowOnboardingModal(true)}
          onStartTelegramContactLink={startTelegramContactLink}
          telegramContactDeepLink={telegramContactSession?.deepLink ?? null}
          telegramContactCode={telegramContactSession?.code ?? null}
          isCreatingContactLink={isCreatingContactLink}
          wizardStep={wizardStep}
          setWizardStep={setWizardStep}
          aiCakeDrafts={aiCakeDrafts}
          activeDraftId={activeDraftId}
          isSavingDraft={isSavingDraft}
          onSaveDraft={handleSaveAiCakeDraft}
          onLoadDraft={handleLoadAiCakeDraft}
          onDeleteDraft={handleDeleteAiCakeDraft}
          onNewDraft={handleNewAiCakeDraft}
          birthdayReminders={birthdayReminders}
          onAddBirthdayReminder={handleAddBirthdayReminder}
          onDeleteBirthdayReminder={handleDeleteBirthdayReminder}
          onOrderCakeForFriend={handleOrderCakeForFriend}
          openPartnerPortal={openPartnerPortal}
          openAdminPanel={openAdminPanel}
          openMarketingPanel={openMarketingPanel}
          onLogout={handleLogout}
          onRefreshBootstrap={() => silentLiveSync(true)}
          onRedeemBannerPromo={(bannerId) => handleApplyBannerPromo(bannerId)}
          showToastMsg={showToastMsg}
          aiCakeEligibleRestaurants={aiCakeEligibleRestaurants}
          preferredAiRestaurantId={preferredAiRestaurantId}
          setPreferredAiRestaurantId={setPreferredAiRestaurantId}
          readyCartPrepMinutes={readyCartPrepMinutes}
          onOpenLegalDoc={openLegalDocPage}
          detailProduct={activeDetailProduct}
          detailRestaurant={activeDetailRestaurant}
          portfolioRestaurant={activePortfolioRestaurant}
          onOpenProductPage={openProductPage}
          onOpenRestaurantPortfolio={openRestaurantPortfolio}
          onNavigateBack={handleNavigateBack}
          onOrderAiCakeAtStore={handleOrderAiCakeAtStore}
          onOpenGiftChat={() => setIsGiftChatOpen(true)}
          openCartSignal={desktopCartSignal}
          readyCakeRequests={readyCakeRequestsList}
          defaultDeliveryPhone={deliveryPhone || userPhone}
          defaultDeliveryAddress={userAddress}
          onSubmitReadyCakeRequest={handleSubmitReadyCakeRequest}
          onConfirmReadyCakeDelivery={handleConfirmReadyCakeDelivery}
          customDomainMode={Boolean(
            customDomainTenant &&
              activePortfolioRestaurant &&
              Number(activePortfolioRestaurant.id) === Number(customDomainTenant.id)
          )}
          onOpenCustomCabinet={customDomainTenant ? openCustomDomainCabinet : undefined}
          lang={siteLang}
          onChangeLang={handleChangeSiteLang}
        />
      ) : (
        <div className="w-full h-[var(--app-vh)] overflow-hidden flex justify-center items-center sm:py-4 sm:px-4 text-gray-900 antialiased bg-radial-[at_50%_20%] from-[#EFE8E1] to-[#E3D9CF]">
          {/* Dedicated Mobile App & Telegram Mini App Shell */}
          <main className="w-full h-full max-w-[440px] sm:h-[min(915px,calc(var(--app-vh)-2rem))] bg-[#FAF8F5] sm:rounded-[36px] shadow-[0_30px_70px_-15px_rgba(40,20,10,0.4)] relative overflow-hidden flex flex-col border-0 sm:border sm:border-amber-200/80">
        <input
          ref={orderAttachmentInputRef}
          type="file"
          accept="image/*,.pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) handleBlobFileUpload(f, "general");
            e.target.value = "";
          }}
        />

        {/* Pinned Top Header Section (Always Fixed) */}
        <header
          className={`shrink-0 bg-[#5B2E10] text-white header-curve shadow-[0_12px_28px_-6px_rgba(77,36,9,0.35)] relative z-20 overflow-hidden ${
            isCompactHeight ? "pb-3.5" : "pb-4"
          }`}
        >
          <img
            src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#4D2409]/70 via-[#5B2E10]/65 to-[#4D2409]/85 pointer-events-none"></div>
          <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-amber-100/20 to-transparent pointer-events-none"></div>

          {/* Top Header Content Directly Over Cocoa Background */}
          <div className="relative z-10 px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex flex-col items-start">
                <button
                  type="button"
                  onClick={() => setActiveTab("home")}
                  aria-label="SweetMarket bosh sahifa"
                  className="active:scale-95 transition cursor-pointer shrink-0 flex items-center"
                >
                  <img
                    src="/assets/aistudio/sweetmarket_logo_navbar.png"
                    alt="SweetMarket - Shirinliklar dunyosi"
                    referrerPolicy="no-referrer"
                    className="h-9 sm:h-10 w-auto max-w-[185px] sm:max-w-[215px] object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddressModal(true)}
                  className="mt-1 inline-flex items-center gap-1 text-left hover:opacity-85 transition cursor-pointer max-w-full"
                >
                  {isDetectingGps ? (
                    <Loader2 className="w-3 h-3 text-amber-200 animate-spin shrink-0" />
                  ) : (
                    <MapPin
                      className={`w-3 h-3 shrink-0 ${
                        isValidLatLng(userLatitude, userLongitude)
                          ? "text-emerald-300"
                          : "text-[#F5C29A]"
                      }`}
                    />
                  )}
                  <span className="text-[11px] font-semibold text-amber-100/90 truncate">
                    {isDetectingGps
                      ? "GPS aniqlanmoqda..."
                      : isValidLatLng(userLatitude, userLongitude) ||
                        userAddress !== DEFAULT_PLACEHOLDER_ADDRESS
                      ? userAddress
                      : "GPS joylashuvni belgilash"}
                  </span>
                </button>
              </div>

              {/* Top Icons: Admin CRM (admin-only), Buyurtmalarim & Sevimlilar */}
              <div className="flex items-center space-x-1.5 shrink-0 pt-0.5">
                {canAccessMarketing && !canAccessAdmin && (
                  <button
                    type="button"
                    onClick={openMarketingPanel}
                    aria-label="Marketing Panel"
                    className="px-2.5 sm:px-3 h-9 rounded-2xl active:scale-95 transition flex items-center space-x-1.5 bg-amber-300 text-[#4D2409] border border-amber-100 shadow-sm hover:bg-amber-200 cursor-pointer shrink-0"
                  >
                    <Megaphone className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[11px] font-black whitespace-nowrap">Marketing</span>
                  </button>
                )}
                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={openAdminPanel}
                    aria-label="Admin Panel CRM"
                    className="px-2.5 sm:px-3 h-9 rounded-2xl active:scale-95 transition flex items-center space-x-1.5 bg-amber-300 text-[#4D2409] border border-amber-100 shadow-sm hover:bg-amber-200 cursor-pointer shrink-0"
                  >
                    <Shield className="w-3.5 h-3.5 shrink-0" />
                    <span className="text-[11px] font-black whitespace-nowrap">
                      {isMasterAdmin ? "Master CRM" : "Admin CRM"}
                    </span>
                  </button>
                )}
                <button
                  onClick={() => setActiveTab(activeTab === "orders" ? "home" : "orders")}
                  aria-label="Buyurtmalarim"
                  className={`px-2.5 sm:px-3 h-9 rounded-2xl active:scale-95 transition flex items-center space-x-1.5 backdrop-blur-md border shadow-xs cursor-pointer ${
                    activeTab === "orders"
                      ? "bg-white text-[#5B2E10] border-white"
                      : "bg-white/15 hover:bg-white/25 text-white border-white/15"
                  }`}
                >
                  <Package className={`w-3.5 h-3.5 shrink-0 ${activeTab === "orders" ? "text-[#5B2E10]" : "text-amber-200"}`} />
                  <span className="text-[11px] font-bold whitespace-nowrap">Buyurtmalar</span>
                  {ordersList.some((o) => o.status !== "Yetkazildi") && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  )}
                </button>
                <button
                  onClick={() => setActiveTab(activeTab === "favorites" ? "home" : "favorites")}
                  aria-label="Sevimlilar"
                  className={`relative w-9 h-9 rounded-2xl active:scale-95 transition flex items-center justify-center backdrop-blur-md border shadow-xs cursor-pointer shrink-0 ${
                    activeTab === "favorites"
                      ? "bg-white text-[#5B2E10] border-white"
                      : "bg-white/15 hover:bg-white/25 text-white border-white/15"
                  }`}
                >
                  <Bookmark
                    className={`w-4 h-4 ${
                      activeTab === "favorites" ? "fill-[#5B2E10] text-[#5B2E10]" : "fill-amber-200/90 text-amber-200"
                    }`}
                  />
                  {Object.values(favorites).filter(Boolean).length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-[#4D2409] text-[9px] font-black flex items-center justify-center shadow-xs tabular-nums">
                      {Object.values(favorites).filter(Boolean).length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Modern Search Bar Frame */}
            <div className="relative z-10 mt-2.5">
            <div className="w-full rounded-[22px] bg-white/95 backdrop-blur-xl p-1.5 pl-2 border border-white/75 shadow-[0_12px_28px_-6px_rgba(29,11,3,0.38)] ring-1 ring-amber-100/40 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-300/90 transition-all flex items-center gap-2">
              <div className="w-8 h-8 rounded-[15px] bg-gradient-to-br from-[#6F3A17] to-[#9A5628] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Search className="w-4 h-4" />
              </div>
              <input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab !== "search") setActiveTab("search");
                }}
                className="w-full min-w-0 bg-transparent border-none p-0 text-[13.5px] text-gray-900 placeholder-[#9D8F86] focus:ring-0 focus:outline-none font-medium"
                placeholder="Tortlar, shokolad, sovg'alar qidirish..."
                type="text"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Qidiruvni tozalash"
                  className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("search")}
                aria-label="Katalog va filtrlar"
                className="w-8 h-8 rounded-[15px] bg-[#FAF4EE] hover:bg-[#F3E7DA] text-[#6F3A17] border border-[#E9D7C5] flex items-center justify-center shrink-0 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>
          </div>
        </header>

        {/* Scrollable Middle Content Layer */}
        <div
          ref={mobileScrollRef}
          className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain no-scrollbar pb-5"
        >

          {/* TAB CONTENT: HOME vs SEARCH vs AI CAKE vs PROFILE */}
          {activeTab === "home" && (
            <div className="px-5 pt-4 space-y-6">
              {/* Compact Language Switcher & Offers Header */}
              <div className="flex items-center justify-between gap-3 px-0.5 -mb-3">
                <p className="text-[11px] font-medium text-[#6E5647] truncate">
                  {SITE_DICTIONARY[siteLang].hero.eyebrowCity}
                </p>
                <div
                  role="group"
                  aria-label={SITE_DICTIONARY[siteLang].utility.languageLabel}
                  className="inline-flex items-center gap-0.5 border border-[#E6DACB] rounded-lg p-0.5 bg-white shrink-0"
                >
                  {SITE_LANG_OPTIONS.map((opt) => {
                    const active = siteLang === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => handleChangeSiteLang(opt.code)}
                        aria-pressed={active}
                        className={`px-2 py-1 text-[10.5px] font-semibold rounded-md transition cursor-pointer whitespace-nowrap shrink-0 min-h-[28px] ${
                          active
                            ? "bg-[#4B2510] text-white"
                            : "text-[#6E5647] hover:text-[#23140B]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Special Offers Section - Live from Neon Banners */}
              <section>
                <div className="flex justify-between items-center mb-2 px-0.5">
                  <h2 className="text-[16px] font-extrabold text-gray-900 tracking-tight">Maxsus Takliflar</h2>
                  {bannersList.length > 1 && (
                    <span className="text-[10px] font-bold text-[#6F3A17] bg-amber-100 px-2 py-0.5 rounded-full">
                      {bannersList.length} ta aksiya
                    </span>
                  )}
                </div>

                {bannersList.length > 0 ? (
                  <div className="flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory">
                    {bannersList.map((banner) => (
                      <div
                        key={banner.id}
                        className="min-w-full snap-center animate-droplet-live bg-[#3D1C07] p-3.5 relative overflow-hidden shadow-[0_12px_26px_-6px_rgba(77,36,9,0.48)] border-2 border-amber-200/55 ring-1 ring-white/30 flex items-center justify-between group"
                      >
                        <img
                          src={banner.imageUrl || "/src/assets/images/product_chocolates_1796101392911.jpg"}
                          alt={banner.title}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-110 transition duration-500 pointer-events-none"
                        />
                        <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/78 to-[#3D1C07]/30 pointer-events-none"></div>
                        <div className="absolute inset-x-3 top-1 h-2.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                        <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none"></div>

                        <div className="relative z-10 max-w-[78%] flex flex-col items-start">
                          {banner.discountLabel && (
                            <span className="bg-amber-300/90 text-[#4D2409] text-[9px] font-extrabold px-2 py-0.5 rounded-full mb-1 shadow-xs">
                              {banner.discountLabel}
                            </span>
                          )}
                          <h3 className="text-xs font-black text-white drop-shadow-xs">{banner.title}</h3>
                          {banner.subtitle && (
                            <p className="text-[10px] text-amber-100/90 mb-2 line-clamp-2">{banner.subtitle}</p>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (banner.hasPromo) {
                                handleApplyBannerPromo(banner.id);
                              } else {
                                setActiveTab("search");
                              }
                            }}
                            className="bg-white text-[#5B2E10] text-[10px] font-extrabold px-3.5 py-1.5 rounded-full shadow-sm hover:bg-amber-50 active:scale-95 transition cursor-pointer"
                          >
                            {banner.ctaText || "Ko'rish"}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="bg-white/70 rounded-[24px] p-4 border border-[#EADBC9] text-xs text-gray-500 text-center">
                    Hozircha faol aksiyalar yo'q
                  </div>
                )}
              </section>

              {/* Concise Collapsible Customer Guide (Ko'rsatma) */}
              <section className="bg-white rounded-2xl border border-[#EADBC9] px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowHomeGuide((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                >
                  <span className="text-xs font-extrabold text-[#5B2E10]">
                    Qanday buyurtma beriladi? (Qisqa ko&apos;rsatma)
                  </span>
                  <span className="text-[11px] font-bold text-[#6F3A17]">
                    {showHomeGuide ? "Yopish" : "O'qish"}
                  </span>
                </button>
                {showHomeGuide && (
                  <div className="mt-3 pt-3 border-t border-[#F2E8DC] space-y-2 text-[11px] text-gray-700 leading-relaxed">
                    <p>
                      <strong className="text-[#5B2E10]">1. Tayyor tortlar ({storeSettings.readyCakeMinMinutes ?? 45}+ daq):</strong>{" "}
                      Katalogdagi tort ustiga bosing — tort ustiga ism yozdiring va shamlar qo&apos;shing.
                    </p>
                    <p>
                      <strong className="text-[#5B2E10]">2. 1 qatli AI tort (sm o&apos;lcham):</strong>{" "}
                      Balandlik va kenglikni (masalan, 10 × 45 sm) tanlang — ustalar aniq narx tasdiqlaydi.
                    </p>
                    <p>
                      <strong className="text-[#5B2E10]">3. Yetkazish yoki olib ketish:</strong>{" "}
                      O&apos;zimiz 3 soatdan 10 kungacha yetkazamiz; o&apos;zingiz olib ketsangiz{" "}
                      <strong className="tabular-nums">+{(storeSettings.pickupBonusAmount ?? 3400).toLocaleString()} so&apos;m</strong>{" "}
                      sovg&apos;a olasiz.
                    </p>
                  </div>
                )}
              </section>

              {/* Categories Section - Live from Neon Categories */}
              <section>
                <div className="flex justify-between items-center mb-3 px-0.5">
                  <h2 className="text-[17px] font-extrabold text-gray-900 tracking-tight">Kategoriyalar</h2>
                </div>

                <div className="grid grid-cols-4 gap-2.5">
                  {(categoriesList.length > 0
                    ? categoriesList.slice(0, 8).map((c) => {
                        const firstProdInCat = productsList.find((p) => p.category === c.name);
                        return {
                          name: c.name,
                          img:
                            CATEGORY_DEFAULT_IMAGES[c.name] ||
                            firstProdInCat?.image ||
                            DEFAULT_FOOD_IMAGE,
                        };
                      })
                    : Object.entries(CATEGORY_DEFAULT_IMAGES).map(([name, img]) => ({ name, img }))
                  ).map((cat, idx) => (
                    <button
                      key={cat.name}
                      onClick={() => {
                        setSelectedCategory(selectedCategory === cat.name ? "Barchasi" : cat.name);
                        showToastMsg(`${cat.name} kategoriyasi tanlandi`);
                      }}
                      className={`flex flex-col items-center group focus:outline-none cursor-pointer min-w-0 ${
                        selectedCategory === cat.name ? "scale-105" : ""
                      }`}
                    >
                      <div
                        className={`relative w-full aspect-square max-w-[72px] overflow-hidden shadow-md rounded-[28px] group-hover:shadow-lg transition-all transform group-active:scale-90 border-2 ${
                          selectedCategory === cat.name ? "border-[#6F3A17] ring-2 ring-[#6F3A17]/30" : "border-white/90"
                        }`}
                      >
                        <img src={cat.img} alt={cat.name} referrerPolicy="no-referrer" className="w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-300" />
                        <div className="absolute inset-x-2 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/45 to-transparent pointer-events-none"></div>
                      </div>
                      <span className="mt-1.5 text-[11px] font-bold text-gray-800 tracking-tight truncate w-full text-center">{cat.name}</span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Featured Products Section - Live from Neon */}
              <section>
                {restaurantsList.length > 0 && (
                  <div className="mb-5">
                    <div className="flex items-center justify-between gap-2 mb-2.5 px-0.5">
                      <div>
                        <h2 className="text-[15px] font-extrabold text-[#23140B] tracking-tight">
                          Hamkor do&apos;konlar va brendlar
                        </h2>
                        <p className="text-[11px] text-[#6E5647]">
                          Profilini ko&apos;ring yoki mahsulotlarini tanlang
                        </p>
                      </div>
                      {selectedRestaurantId !== null && (
                        <button
                          type="button"
                          onClick={() => setSelectedRestaurantId(null)}
                          className="min-h-[36px] px-3 py-1 rounded-xl bg-[#FAF6F0] border border-[#E7D5C3] text-[11px] font-bold text-[#5B2E10] cursor-pointer shrink-0"
                        >
                          Barchasi
                        </button>
                      )}
                    </div>
                    <div className="flex items-stretch gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory pb-1.5">
                      {restaurantsList.map((r, rIdx) => {
                        const isSelected = selectedRestaurantId === r.id;
                        const storeProdCount = productsList.filter((p) => p.restaurantId === r.id).length;
                        const fallbackCovers = [
                          "/src/assets/images/hero_partner_bakery_1796641045470.jpg",
                          "/src/assets/images/hero_sweets_market_1796101392976.jpg",
                          "/src/assets/images/product_cake_birthday_1796101392891.jpg",
                          "/src/assets/images/product_chocolates_1796101392911.jpg",
                        ];
                        const coverSrc = r.bannerImageUrl || fallbackCovers[rIdx % fallbackCovers.length];
                        return (
                          <div
                            key={r.id}
                            className={`w-[224px] shrink-0 snap-start rounded-[22px] overflow-hidden bg-white border transition flex flex-col ${
                              isSelected
                                ? "border-[#5B2E10] ring-2 ring-[#5B2E10]/20 shadow-md"
                                : "border-[#E7D5C3] shadow-2xs"
                            }`}
                          >
                            <div
                              onClick={() => setSelectedRestaurantId(isSelected ? null : r.id)}
                              className="relative h-24 w-full overflow-hidden bg-[#2E1508] cursor-pointer"
                            >
                              <img
                                src={coverSrc}
                                alt={r.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover object-center"
                              />
                              <div className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
                              <span className="absolute bottom-2 right-2.5 text-[11px] font-bold text-white inline-flex items-center gap-1 tabular-nums">
                                <Star className="w-3 h-3 text-amber-400 fill-amber-400" />
                                {r.rating || "4.9"}
                              </span>
                            </div>

                            <div className="px-3 pb-3 flex-1 flex flex-col justify-between">
                              <div>
                                <div className="flex items-end justify-between gap-2 -mt-6 mb-1.5 relative z-10">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      openRestaurantPortfolio({
                                        restaurantId: r.id,
                                        sellerName: r.name,
                                        sellerLogoUrl: r.logoUrl,
                                        sellerVerified: r.isVerified,
                                      })
                                    }
                                    aria-label={`${r.name} profili`}
                                    className="w-12 h-12 rounded-2xl bg-white p-0.5 shadow-md border-2 border-white overflow-hidden shrink-0 cursor-pointer"
                                  >
                                    {r.logoUrl ? (
                                      <img
                                        src={r.logoUrl}
                                        alt={r.name}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-cover rounded-[12px]"
                                      />
                                    ) : (
                                      <span className="w-full h-full rounded-[12px] bg-[#5B2E10] text-amber-200 text-xs font-black flex items-center justify-center">
                                        {getBrandInitials(r.name)}
                                      </span>
                                    )}
                                  </button>
                                  {r.isVerified && (
                                    <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-sky-700 pb-0.5">
                                      <BadgeCheck className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                                      <span>Tasdiqlangan</span>
                                    </span>
                                  )}
                                </div>

                                <button
                                  type="button"
                                  onClick={() =>
                                    openRestaurantPortfolio({
                                      restaurantId: r.id,
                                      sellerName: r.name,
                                      sellerLogoUrl: r.logoUrl,
                                      sellerVerified: r.isVerified,
                                    })
                                  }
                                  className="text-left w-full cursor-pointer"
                                >
                                  <h3 className="text-[13.5px] font-extrabold text-[#23140B] truncate">
                                    {r.name}
                                  </h3>
                                </button>

                                <p className="text-[11px] text-[#6E5647] truncate mt-0.5">
                                  {r.partnerCategory || "Qandolat uyi"} · {storeProdCount} ta mahsulot
                                </p>
                                <p className="text-[10.5px] text-[#8A6D5B] truncate mt-0.5">
                                  {r.workingHours || "09:00 – 22:00"}
                                </p>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 pt-2.5">
                                <button
                                  type="button"
                                  onClick={() => setSelectedRestaurantId(isSelected ? null : r.id)}
                                  className={`min-h-[38px] px-2 py-1.5 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                                    isSelected
                                      ? "bg-[#5B2E10] text-white"
                                      : "bg-[#FAF6F0] text-[#3B1B0B] border border-[#E7D5C3]"
                                  }`}
                                >
                                  {isSelected ? "Tanlangan ✓" : "Tanlash"}
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    openRestaurantPortfolio({
                                      restaurantId: r.id,
                                      sellerName: r.name,
                                      sellerLogoUrl: r.logoUrl,
                                      sellerVerified: r.isVerified,
                                    })
                                  }
                                  className="min-h-[38px] px-2 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#5B2E10] border border-[#D8C9B8] text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <span>Profil</span>
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Mobile Gift Audience Quick Filter (Gender & Recipient) */}
                <div className="mb-4 bg-white rounded-[22px] p-3 border border-[#E7D5C3] space-y-2.5 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Gift className="w-3.5 h-3.5 text-[#6F3A17] shrink-0" />
                      <h2 className="text-[12.5px] font-extrabold text-gray-900 truncate">
                        Jins va yaqinlar uchun sovg&apos;alar
                      </h2>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsGiftChatOpen(true)}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-[#5B2E10] text-white text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Gift className="w-3 h-3 text-amber-200" />
                        <span>AI Chat</span>
                      </button>
                      <button
                        type="button"
                        onClick={launchAiGiftForCurrentFilter}
                        className="min-h-[34px] px-2.5 py-1 rounded-xl bg-amber-50 border border-amber-200 text-[#6F3A17] text-[10.5px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>AI yasash</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {GIFT_GENDER_OPTIONS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setSelectedGiftGender(selectedGiftGender === g.id ? "all" : g.id)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                          selectedGiftGender === g.id
                            ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                            : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E7D5C3]"
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {GIFT_RECIPIENT_OPTIONS.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() =>
                          setSelectedGiftRecipient(selectedGiftRecipient === rec.id ? "all" : rec.id)
                        }
                        className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                          selectedGiftRecipient === rec.id
                            ? "bg-[#6F3A17] text-white border-[#6F3A17]"
                            : "bg-white text-gray-700 border-[#E7D5C3]"
                        }`}
                      >
                        {rec.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex justify-between items-center mb-3 px-0.5">
                  <h2 className="text-[17px] font-extrabold text-gray-900 tracking-tight">Saralangan Mahsulotlar</h2>
                  {(selectedCategory !== "Barchasi" ||
                    selectedRestaurantId !== null ||
                    selectedGiftGender !== "all" ||
                    selectedGiftRecipient !== "all") && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory("Barchasi");
                        setSelectedRestaurantId(null);
                        setSelectedGiftGender("all");
                        setSelectedGiftRecipient("all");
                      }}
                      className="text-[11px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                    >
                      Tozalash
                    </button>
                  )}
                </div>

                {isBootstrapping ? (
                  <div className="grid grid-cols-2 gap-3.5">
                    {[1, 2, 3, 4].map((skeleton) => (
                      <div
                        key={skeleton}
                        className="h-[195px] rounded-[26px] bg-amber-100/60 border border-[#EADBC9] animate-pulse"
                      />
                    ))}
                  </div>
                ) : filteredProducts.length > 0 ? (
                  <div className="grid grid-cols-2 gap-3.5">
                    {filteredProducts.map((p, idx) => {
                      const brandTarget = resolveBrandForProduct(p);
                      return (
                      <article
                        key={p.id}
                        onClick={() => openProductPage(p)}
                        style={{ animationDelay: `${idx * 420}ms` }}
                        className="animate-droplet-live bg-[#3D1C07] p-3 min-h-[202px] relative overflow-hidden shadow-[0_12px_24px_-6px_rgba(77,36,9,0.4)] border-2 border-amber-200/50 ring-1 ring-white/25 flex flex-col justify-between group cursor-pointer"
                      >
                        <img
                          src={p.image}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none"
                        />
                        <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-[#3D1C07]/45 to-[#240F03]/92 pointer-events-none"></div>
                        <div className="absolute inset-x-3 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                        <div
                          style={{ animationDelay: `${idx * 600}ms` }}
                          className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"
                        ></div>

                        <div className="relative z-10 flex items-center justify-between">
                          <div className="bg-white/85 backdrop-blur-md px-2 py-0.5 rounded-full flex items-center space-x-1 shadow-xs">
                            <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                            <span className="text-[11px] font-bold text-gray-900 tabular-nums">{p.rating}</span>
                          </div>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(p.id);
                            }}
                            aria-label="Sevimlilarga qo'shish"
                            className={`w-7 h-7 rounded-full backdrop-blur-md flex items-center justify-center shadow-xs cursor-pointer transition-colors ${
                              favorites[p.id]
                                ? "bg-amber-300 text-[#4D2409]"
                                : "bg-white/85 text-gray-600 hover:text-[#6F3A17]"
                            }`}
                          >
                            <Bookmark className={`w-3.5 h-3.5 ${favorites[p.id] ? "fill-[#4D2409]" : ""}`} />
                          </button>
                        </div>

                        <div className="relative z-10 pt-8">
                          <h3 className="font-extrabold text-white text-[13.5px] leading-tight truncate drop-shadow-xs">{p.name}</h3>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openRestaurantPortfolio(brandTarget);
                            }}
                            className="mt-1 inline-flex items-center gap-1.5 max-w-full text-left hover:underline cursor-pointer group/brand"
                          >
                            {brandTarget.sellerLogoUrl ? (
                              <img
                                src={brandTarget.sellerLogoUrl}
                                alt={brandTarget.sellerName}
                                referrerPolicy="no-referrer"
                                className="w-4 h-4 rounded-full object-cover border border-amber-200/70 shrink-0 bg-white"
                              />
                            ) : (
                              <span className="w-4 h-4 rounded-full bg-amber-200 text-[#4D2409] text-[8px] font-black flex items-center justify-center shrink-0">
                                {getBrandInitials(brandTarget.sellerName)}
                              </span>
                            )}
                            <span className="text-[10.5px] text-amber-200/95 font-semibold truncate">
                              {brandTarget.sellerName}
                            </span>
                            {brandTarget.sellerVerified && (
                              <BadgeCheck className="w-3 h-3 text-sky-300 shrink-0" />
                            )}
                          </button>
                          <div className="flex items-center justify-between mt-2">
                            <span className="font-black text-amber-200 text-[13px] tabular-nums drop-shadow-xs">{p.price.toLocaleString()} so&apos;m</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                addToCart(p.name, p.price, p.image, p.id);
                              }}
                              aria-label="Savatga qo'shish"
                              className="w-7 h-7 rounded-full bg-white text-[#5B2E10] flex items-center justify-center hover:bg-amber-50 active:scale-85 transition cursor-pointer shadow-sm"
                            >
                              <Plus className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-white rounded-[26px] p-6 border border-[#EADBC9] text-center space-y-2.5">
                    <p className="text-xs font-bold text-gray-800">
                      {dbConnected
                        ? "Tanlangan kategoriyada hozircha mahsulot yo'q"
                        : "Neon PostgreSQL ma'lumotlar bazasiga ulanib bo'lmadi"}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedCategory("Barchasi");
                        fetchBootstrap(authToken);
                      }}
                      className="px-4 py-2 bg-[#6F3A17] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      Yangilash
                    </button>
                  </div>
                )}
              </section>

              <StorefrontAdvantageSection
                lang={siteLang}
                variant="mobile"
                onOpenCatalog={(query) => {
                  setSelectedCategory("Barchasi");
                  setSearchQuery(query || "");
                  setActiveTab("search");
                  mobileScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                }}
                onOpenAiStudio={() => {
                  setActiveTab("ai_cake");
                  mobileScrollRef.current?.scrollTo({ top: 0, behavior: "smooth" });
                }}
              />

              <EcosystemMvpBanner variant="mobile" />
            </div>
          )}

          {activeTab === "search" && (
            <div className="px-5 pt-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl font-black text-gray-900">Katalog va Qidiruv</h2>
                  <p className="text-[11px] text-[#6E5647] tabular-nums">
                    {filteredProducts.length} ta mahsulot mavjud
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGiftChatOpen(true)}
                  className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#5B2E10] text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Gift className="w-3.5 h-3.5 text-amber-200" />
                  <span>AI Sovg&apos;a Chat</span>
                </button>
              </div>

              <div className="w-full rounded-[22px] bg-white p-1.5 pl-2 border border-[#E7D5C3] shadow-[0_10px_24px_-6px_rgba(91,46,16,0.14)] focus-within:border-[#6F3A17] focus-within:ring-4 focus-within:ring-[#6F3A17]/10 transition-all flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-[16px] bg-gradient-to-br from-[#6F3A17] to-[#9A5628] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Search className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mahsulot nomi yoki sotuvchi bo'yicha izlash..."
                  className="w-full bg-transparent border-none p-0 text-sm text-gray-900 placeholder-[#9D8F86] focus:ring-0 focus:outline-none font-medium"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Tozalash"
                    className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {["Barchasi", ...(categoriesList.length > 0 ? categoriesList.map((c) => c.name) : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"])].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer shrink-0 ${
                      selectedCategory === cat
                        ? "bg-[#6F3A17] text-white shadow-xs"
                        : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {GIFT_GENDER_OPTIONS.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setSelectedGiftGender(g.id)}
                    className={`min-h-[36px] px-3 py-1 rounded-xl text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer transition ${
                      selectedGiftGender === g.id
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-white text-[#3B1B0B] border-[#E7D5C3]"
                    }`}
                  >
                    {g.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {GIFT_RECIPIENT_OPTIONS.map((rec) => (
                  <button
                    key={rec.id}
                    type="button"
                    onClick={() => setSelectedGiftRecipient(rec.id)}
                    className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-bold border whitespace-nowrap shrink-0 cursor-pointer transition ${
                      selectedGiftRecipient === rec.id
                        ? "bg-[#6F3A17] text-white border-[#6F3A17]"
                        : "bg-[#FAF6F0] text-gray-700 border-[#E7D5C3]"
                    }`}
                  >
                    {rec.label}
                  </button>
                ))}
              </div>

              {filteredProducts.length > 0 ? (
                <div className="grid grid-cols-2 gap-3.5 pt-1">
                  {filteredProducts.map((p, idx) => {
                    const brandTarget = resolveBrandForProduct(p);
                    return (
                    <div
                      key={p.id}
                      onClick={() => openProductPage(p)}
                      style={{ animationDelay: `${idx * 380}ms` }}
                      className="animate-droplet-live bg-[#3D1C07] p-3 min-h-[190px] relative overflow-hidden border-2 border-amber-200/50 shadow-[0_10px_22px_-6px_rgba(77,36,9,0.38)] flex flex-col justify-between group cursor-pointer"
                    >
                      <img
                        src={p.image}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-[#3D1C07]/55 to-[#240F03]/92 pointer-events-none"></div>
                      <div className="absolute inset-x-3 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                      <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                      <div className="relative z-10 flex justify-between items-center">
                        <span className="text-[10px] font-bold bg-white/85 text-[#5B2E10] px-2 py-0.5 rounded-full shadow-xs">{p.category}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(p.id);
                          }}
                          aria-label="Sevimlilarga qo'shish"
                          className={`w-7 h-7 rounded-full backdrop-blur-md flex items-center justify-center shadow-xs cursor-pointer transition-colors ${
                            favorites[p.id]
                              ? "bg-amber-300 text-[#4D2409]"
                              : "bg-white/85 text-gray-600 hover:text-[#6F3A17]"
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${favorites[p.id] ? "fill-[#4D2409]" : ""}`} />
                        </button>
                      </div>

                      <div className="relative z-10 pt-8">
                        <h4 className="font-extrabold text-xs truncate text-white">{p.name}</h4>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            openRestaurantPortfolio(brandTarget);
                          }}
                          className="mt-1 inline-flex items-center gap-1.5 max-w-full text-left hover:underline cursor-pointer"
                        >
                          {brandTarget.sellerLogoUrl ? (
                            <img
                              src={brandTarget.sellerLogoUrl}
                              alt={brandTarget.sellerName}
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-full object-cover border border-amber-200/70 shrink-0 bg-white"
                            />
                          ) : (
                            <span className="w-4 h-4 rounded-full bg-amber-200 text-[#4D2409] text-[8px] font-black flex items-center justify-center shrink-0">
                              {getBrandInitials(brandTarget.sellerName)}
                            </span>
                          )}
                          <span className="text-[10px] text-amber-200/95 font-semibold truncate">
                            {brandTarget.sellerName}
                          </span>
                          {brandTarget.sellerVerified && (
                            <BadgeCheck className="w-3 h-3 text-sky-300 shrink-0" />
                          )}
                        </button>
                        <p className="text-xs font-black text-amber-200 mt-1 tabular-nums">{p.price.toLocaleString()} so&apos;m</p>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            addToCart(p.name, p.price, p.image, p.id);
                          }}
                          className="w-full mt-2 py-1.5 bg-white hover:bg-amber-50 text-[#5B2E10] text-xs font-extrabold rounded-xl transition cursor-pointer shadow-sm"
                        >
                          Savatga qo&apos;shish
                        </button>
                      </div>
                    </div>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-6 text-center border border-[#EFEAE2] shadow-xs">
                  <p className="text-sm font-bold text-gray-800">Mos shirinlik topilmadi</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("Barchasi");
                    }}
                    className="mt-3 px-4 py-2 bg-[#6F3A17] text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Filtrlarni tozalash
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "ai_cake" && (
            <div className="px-4 sm:px-5 pt-5 space-y-5 pb-6 overflow-x-hidden min-w-0">
              <div className="animate-droplet-live relative overflow-hidden text-center bg-[#3D1C07] p-5 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.45)] group">
                <img
                  src="/src/assets/images/product_cake_birthday_1796101392891.jpg"
                  alt="AI Tort Studiyasi"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#291204]/78 via-[#4A220A]/78 to-[#291204]/90 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"></div>
                <div className="relative z-10">
                  <div className="w-12 h-12 rounded-2xl bg-white/90 backdrop-blur-md border border-amber-200/80 shadow-xs flex items-center justify-center mx-auto mb-2.5">
                    <Wand2 className="w-6 h-6 text-[#6F3A17]" />
                  </div>
                  <h2 className="text-lg font-black text-white">AI Tort Studiyasi</h2>
                  <p className="text-xs text-amber-100/90 mt-1">
                    FLUX.1 va GPT Image modellari yordamida orzuingizdagi tort fotoko'rinishini yarating.
                  </p>
                </div>
              </div>

              {/* Collapsible 3-Step Studio Guide */}
              <div className="bg-white rounded-2xl border border-[#EADBC9] px-4 py-3">
                <button
                  type="button"
                  onClick={() => setShowStudioGuide((v) => !v)}
                  className="w-full flex items-center justify-between gap-2 cursor-pointer text-left"
                >
                  <span className="text-xs font-extrabold text-[#5B2E10]">
                    Ko&apos;rsatma: 1 qatli tort qanday yaratiladi?
                  </span>
                  <span className="text-[11px] font-bold text-[#6F3A17]">
                    {showStudioGuide ? "Yopish" : "3 qadam"}
                  </span>
                </button>
                {showStudioGuide && (
                  <ol className="mt-2.5 pt-2.5 border-t border-[#F2E8DC] space-y-1.5 text-[11px] text-gray-700 leading-relaxed">
                    <li>
                      <strong className="text-[#5B2E10]">1. O&apos;lcham (sm) va shakl:</strong>{" "}
                      Balandlik (5–22 sm) va kenglik (16–65 sm, masalan 10 × 45 sm) ni kiriting — tort doim 1 qatli bo&apos;ladi.
                    </li>
                    <li>
                      <strong className="text-[#5B2E10]">2. Ustiga yozuv va maket:</strong>{" "}
                      Tabrik matnini yozing va jonli maketda darhol ko&apos;ring.
                    </li>
                    <li>
                      <strong className="text-[#5B2E10]">3. AI rasm va restoran tasdiqlashi:</strong>{" "}
                      Rasm yaratib, AI tort rejimi yoqilgan restoranga yuboring — tayyorlash kamida 3+ soat davom etadi.
                    </li>
                  </ol>
                )}
              </div>

              {/* Live 1-Tier & Birthday Inscription Interactive Preview */}
              <CakeDesignerPreview
                flavor={cakeFlavor}
                shape={cakeShape}
                heightCm={cakeHeightCm}
                widthCm={cakeWidthCm}
                inscriptionText={cakeInscription}
                inscriptionColor={inscriptionColor}
                sizeMode={cakeSizeMode}
                presetSize={cakeSize}
                compact
              />

              {/* Guided 4-Step Questionnaire + Drafts */}
              <AiCakeStudioWizard
                variant="mobile"
                wizardStep={wizardStep}
                setWizardStep={setWizardStep}
                cakeCategory={cakeCategory}
                setCakeCategory={setCakeCategory}
                cakeFlavor={cakeFlavor}
                setCakeFlavor={setCakeFlavor}
                cakeSize={cakeSize}
                setCakeSize={setCakeSize}
                cakeSizeMode={cakeSizeMode}
                setCakeSizeMode={setCakeSizeMode}
                cakeHeightCm={cakeHeightCm}
                setCakeHeightCm={setCakeHeightCm}
                cakeWidthCm={cakeWidthCm}
                setCakeWidthCm={setCakeWidthCm}
                cakeShape={cakeShape}
                setCakeShape={setCakeShape}
                cakeFilling={cakeFilling}
                setCakeFilling={setCakeFilling}
                cakeSweetness={cakeSweetness}
                setCakeSweetness={setCakeSweetness}
                inscriptionColor={inscriptionColor}
                setInscriptionColor={setInscriptionColor}
                cakeTopping={cakeTopping}
                setCakeTopping={setCakeTopping}
                cakeOccasion={cakeOccasion}
                setCakeOccasion={setCakeOccasion}
                targetGender={aiTargetGender}
                setTargetGender={setAiTargetGender}
                targetRecipient={aiTargetRecipient}
                setTargetRecipient={setAiTargetRecipient}
                cakeInscription={cakeInscription}
                setCakeInscription={setCakeInscription}
                birthdayExtras={birthdayExtras}
                toggleBirthdayExtra={toggleBirthdayExtra}
                customCakePrompt={customCakePrompt}
                setCustomCakePrompt={setCustomCakePrompt}
                selectedAiModel={selectedAiModel}
                setSelectedAiModel={setSelectedAiModel}
                refImageBase64={refImageBase64}
                customCakeImageUrl={customCakeImageUrl}
                onUploadCakeRefImage={(file) => handleBlobFileUpload(file, "custom_cake")}
                onClearRefPreview={handleClearRefPreview}
                isGeneratingAiCake={isGeneratingAiCake}
                aiCakeError={aiCakeError}
                handleGenerateAiCake={handleGenerateAiCake}
                geminiAdvisorPrompt={geminiAdvisorPrompt}
                setGeminiAdvisorPrompt={setGeminiAdvisorPrompt}
                geminiAdvisorReply={geminiAdvisorReply}
                isAskingGemini={isAskingGemini}
                handleAskGeminiAdvisor={handleAskGeminiAdvisor}
                drafts={aiCakeDrafts}
                activeDraftId={activeDraftId}
                isSavingDraft={isSavingDraft}
                onSaveDraft={handleSaveAiCakeDraft}
                onLoadDraft={handleLoadAiCakeDraft}
                onDeleteDraft={handleDeleteAiCakeDraft}
                onNewDraft={handleNewAiCakeDraft}
                birthdayReminders={birthdayReminders}
                aiCakeEligibleRestaurants={aiCakeEligibleRestaurants}
                preferredRestaurantId={preferredAiRestaurantId}
                setPreferredRestaurantId={setPreferredAiRestaurantId}
              />

              {generatedCakeResult && generatedCakeResult.imageUrl && (
                <div className="bg-white rounded-[26px] p-4 border-2 border-amber-200 shadow-md space-y-3 animate-fadeIn">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-emerald-700 inline-flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>AI Tort Dizayni Tayyor!</span>
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold bg-amber-100 text-[#6F3A17] px-2.5 py-0.5 rounded-full">
                        {generatedCakeResult.aiModel === "black-forest-labs/FLUX.1-dev"
                          ? "FLUX.1 Dev"
                          : generatedCakeResult.aiModel === "gpt-image-2.5-flare"
                          ? "GPT Image 2.5"
                          : "FLUX.1 Schnell"}
                      </span>
                      {generatedCakeResult.id && (
                        <button
                          type="button"
                          disabled={deletingAiCakeId === generatedCakeResult.id}
                          onClick={() =>
                            generatedCakeResult.id && handleDeleteAiCake(generatedCakeResult.id)
                          }
                          aria-label="AI tortni o'chirish"
                          className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="rounded-2xl overflow-hidden border border-[#EADBC9] aspect-square bg-[#FAF8F5]">
                    <img
                      src={generatedCakeResult.imageUrl}
                      alt={`${generatedCakeResult.flavor} AI Tort`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div>
                    <h3 className="text-sm font-black text-gray-900">
                      {generatedCakeResult.flavor} · {generatedCakeResult.size}
                    </h3>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      {generatedCakeResult.topping} · {generatedCakeResult.occasion}
                    </p>
                  </div>

                  {/* AI Advisory Price & Restaurant Match Card */}
                  <div className="bg-[#FAF4EE] border border-[#E7D5C3] rounded-2xl p-3 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10.5px] font-bold text-gray-600">AI taxminiy baho:</span>
                      <span className="font-black text-[#5B2E10] tabular-nums">
                        ~{Number(generatedCakeResult.estimatedMinPrice || 180000).toLocaleString()} –{" "}
                        {Number(generatedCakeResult.estimatedMaxPrice || 260000).toLocaleString()} so&apos;m
                      </span>
                    </div>
                    <p className="text-[10px] text-amber-800">
                      * Bu faqat bozor taxmini. Aniq yakuniy narxni restoran egasi tasdiqlaydi.
                    </p>

                    <div className="border-t border-[#E7D5C3] pt-2 space-y-1">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#5B2E10]">
                        <Store className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          AI Mos Restorani: {generatedCakeResult.matchedRestaurantName || "Tanlanmoqda"}
                        </span>
                      </div>
                      {generatedCakeResult.aiMatchReason && (
                        <p className="text-[10.5px] text-gray-600 leading-snug">
                          {generatedCakeResult.aiMatchReason}
                        </p>
                      )}
                    </div>
                  </div>

                  {generatedCakeResult.quoteStatus === "quoted" && generatedCakeResult.ownerQuotedPrice ? (
                    <div className="space-y-2.5">
                      <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between font-extrabold text-emerald-800">
                          <span>Tasdiqlangan narx:</span>
                          <span className="text-sm tabular-nums">
                            {Number(generatedCakeResult.ownerQuotedPrice).toLocaleString()} so&apos;m
                          </span>
                        </div>
                        {generatedCakeResult.ownerPrepTime && (
                          <p className="text-[10.5px] text-emerald-700">
                            Tayyorlash vaqti: {generatedCakeResult.ownerPrepTime}
                          </p>
                        )}
                        {generatedCakeResult.ownerNote && (
                          <p className="text-[10.5px] text-emerald-700">Izoh: {generatedCakeResult.ownerNote}</p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(
                            `AI Tort (Tasdiqlangan): ${generatedCakeResult.flavor} (${generatedCakeResult.size})`,
                            Number(generatedCakeResult.ownerQuotedPrice),
                            generatedCakeResult.imageUrl || DEFAULT_FOOD_IMAGE,
                            undefined,
                            { aiCakeId: generatedCakeResult.id }
                          )
                        }
                        className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold rounded-2xl shadow-sm transition cursor-pointer flex items-center justify-center gap-2"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>
                          Tasdiqlangan Narxda Savatga ({Number(generatedCakeResult.ownerQuotedPrice).toLocaleString()} so&apos;m)
                        </span>
                      </button>
                    </div>
                  ) : generatedCakeResult.quoteStatus === "pending_quote" ? (
                    <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2 text-xs">
                      <div className="flex items-center gap-2 font-bold text-amber-800">
                        <Clock className="w-4 h-4 shrink-0" />
                        <span>Ariza restoranga yuborilgan. Narx kutilmoqda...</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => silentLiveSync(true)}
                        className="w-full py-2 bg-white border border-amber-300 text-[#5B2E10] text-[11px] font-bold rounded-xl cursor-pointer hover:bg-amber-100/60"
                      >
                        Holatni Yangilash
                      </button>
                    </div>
                  ) : generatedCakeResult.quoteStatus === "ordered" ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 text-center text-xs font-bold text-emerald-700">
                      Ushbu tort buyurtma qilingan!
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {generatedCakeResult.quoteStatus === "rejected" && generatedCakeResult.ownerNote && (
                        <div className="bg-rose-50 border border-rose-200 rounded-xl p-2.5 text-[11px] text-rose-700 font-semibold">
                          Avvalgi ariza rad etildi: {generatedCakeResult.ownerNote}
                        </div>
                      )}
                      {aiCakeEligibleRestaurants.length > 0 ? (
                        <div>
                          <label className="block text-[10.5px] font-bold text-gray-600 mb-1">
                            AI tort tayyorlaydigan do&apos;konni tanlang ({aiCakeEligibleRestaurants.length} ta tayyor)
                          </label>
                          <select
                            value={
                              selectedQuoteRestaurantId ??
                              generatedCakeResult.matchedRestaurantId ??
                              aiCakeEligibleRestaurants[0]?.id ??
                              ""
                            }
                            onChange={(e) => setSelectedQuoteRestaurantId(Number(e.target.value))}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                          >
                            {aiCakeEligibleRestaurants.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} · {r.partnerCategory || "Qandolatxona"} ({r.rating}★)
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] font-semibold text-amber-800">
                          Hozircha AI tort buyurtmasini yoqqan hamkor do&apos;kon mavjud emas.
                        </div>
                      )}
                      <input
                        type="text"
                        value={quoteRequestNote}
                        onChange={(e) => setQuoteRequestNote(e.target.value)}
                        placeholder="Restoran uchun qo'shimcha talab (masalan: shirinligi kamroq...)"
                        className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs"
                      />
                      <button
                        type="button"
                        disabled={
                          !generatedCakeResult.id ||
                          aiCakeEligibleRestaurants.length === 0 ||
                          isSubmittingQuoteId === generatedCakeResult.id
                        }
                        onClick={() =>
                          generatedCakeResult.id &&
                          handleSubmitAiCakeQuote(
                            generatedCakeResult.id,
                            selectedQuoteRestaurantId ??
                              generatedCakeResult.matchedRestaurantId ??
                              aiCakeEligibleRestaurants[0]?.id,
                            quoteRequestNote
                          )
                        }
                        className="w-full py-3 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-extrabold rounded-2xl shadow-sm transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
                      >
                        <Send className="w-4 h-4" />
                        <span>
                          {isSubmittingQuoteId === generatedCakeResult.id
                            ? "Ariza yuborilmoqda..."
                            : "Restoranga Ariza Yuborish (Narx So'rash)"}
                        </span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {aiCakesList.length > 0 && (
                <section className="space-y-2.5">
                  <div className="flex items-center justify-between px-0.5">
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wide">
                      AI Tortlarim va Arizalarim
                    </h3>
                    <button
                      type="button"
                      onClick={() => silentLiveSync(true)}
                      className="text-[10.5px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                    >
                      Yangilash
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    {aiCakesList.slice(0, 6).map((cake, i) => {
                      const qStatus = cake.quoteStatus || "generated";
                      return (
                        <div
                          key={cake.id || i}
                          className="bg-white rounded-[22px] p-2.5 border border-[#EADBC9] shadow-2xs space-y-2 flex flex-col justify-between"
                        >
                          <div className="space-y-1.5">
                            <div className="relative h-24 rounded-xl overflow-hidden bg-amber-50">
                              <img
                                src={cake.imageUrl || DEFAULT_FOOD_IMAGE}
                                alt={cake.flavor}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <span
                                className={`absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full text-[9px] font-bold shadow-xs ${
                                  qStatus === "quoted"
                                    ? "bg-emerald-600 text-white"
                                    : qStatus === "pending_quote"
                                    ? "bg-amber-500 text-white"
                                    : qStatus === "rejected"
                                    ? "bg-rose-600 text-white"
                                    : qStatus === "ordered"
                                    ? "bg-sky-600 text-white"
                                    : "bg-white/90 text-[#5B2E10]"
                                }`}
                              >
                                {qStatus === "quoted"
                                  ? "Narx tayyor"
                                  : qStatus === "pending_quote"
                                  ? "Kutilmoqda"
                                  : qStatus === "rejected"
                                  ? "Rad etildi"
                                  : qStatus === "ordered"
                                  ? "Buyurtma"
                                  : "Ariza yo'q"}
                              </span>
                              {cake.id && (
                                <button
                                  type="button"
                                  disabled={deletingAiCakeId === cake.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (cake.id) handleDeleteAiCake(cake.id);
                                  }}
                                  aria-label="Dizaynni o'chirish"
                                  className="absolute top-1.5 right-1.5 w-6 h-6 rounded-lg bg-white/90 hover:bg-rose-600 text-rose-600 hover:text-white flex items-center justify-center shadow-xs transition cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                            <div>
                              <p className="text-xs font-extrabold text-gray-900 truncate">{cake.flavor}</p>
                              <p className="text-[10px] text-gray-500 truncate">{cake.size} · {cake.topping}</p>
                              {cake.matchedRestaurantName && (
                                <p className="text-[9.5px] font-semibold text-[#6F3A17] truncate">
                                  {cake.matchedRestaurantName}
                                </p>
                              )}
                            </div>
                          </div>

                          {qStatus === "quoted" && cake.ownerQuotedPrice ? (
                            <button
                              type="button"
                              onClick={() =>
                                addToCart(
                                  `AI Tort (Tasdiqlangan): ${cake.flavor} (${cake.size})`,
                                  Number(cake.ownerQuotedPrice),
                                  cake.imageUrl || DEFAULT_FOOD_IMAGE,
                                  undefined,
                                  { aiCakeId: cake.id }
                                )
                              }
                              className="w-full py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold rounded-xl transition cursor-pointer tabular-nums"
                            >
                              {Number(cake.ownerQuotedPrice).toLocaleString()} so&apos;m · Savatga
                            </button>
                          ) : qStatus === "pending_quote" ? (
                            <div className="w-full py-1.5 bg-amber-50 text-amber-800 text-[10px] font-bold rounded-xl text-center">
                              Restoran ko&apos;rmoqda
                            </div>
                          ) : qStatus === "ordered" ? (
                            <div className="w-full py-1.5 bg-sky-50 text-sky-700 text-[10px] font-bold rounded-xl text-center">
                              Buyurtma qilingan
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={!cake.id || isSubmittingQuoteId === cake.id}
                              onClick={() =>
                                cake.id && handleSubmitAiCakeQuote(cake.id, cake.matchedRestaurantId)
                              }
                              className="w-full py-1.5 bg-[#FAF4EE] hover:bg-amber-100 text-[#5B2E10] text-[10px] font-extrabold rounded-xl transition cursor-pointer"
                            >
                              {isSubmittingQuoteId === cake.id
                                ? "Yuborilmoqda..."
                                : `Ariza yuborish (~${Math.round(Number(cake.estimatedMinPrice || 180000) / 1000)}k)`}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Private User Uploaded Files Gallery */}
              <section className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-2xs space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-black text-gray-900 uppercase tracking-wide">
                      Mening yuklagan fayllarim
                    </h3>
                    <p className="text-[10.5px] text-gray-500 mt-0.5 leading-snug">
                      Faqat sizga ko&apos;rinadi. Buyurtmaga biriktirsangiz, faqat Admin va Restoran ko&apos;radi.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isUploadingOrderFile}
                    onClick={() => orderAttachmentInputRef.current?.click()}
                    className="px-2.5 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10.5px] font-extrabold text-[#5B2E10] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <Paperclip className="w-3 h-3" />
                    <span>{isUploadingOrderFile ? "..." : "+ Fayl"}</span>
                  </button>
                </div>

                {uploadedMediaFiles.length === 0 ? (
                  <p className="text-[11px] text-gray-400 text-center py-3 bg-[#FAF8F5] rounded-xl border border-[#F2E8DC]">
                    Hozircha yuklangan shaxsiy fayllar yo&apos;q.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {uploadedMediaFiles.map((file) => {
                      const isPdf =
                        file.contentType === "application/pdf" ||
                        file.blobUrl.toLowerCase().endsWith(".pdf");
                      const isAttached = orderAttachmentIds.includes(file.id);
                      const purposeLabel =
                        file.purpose === "ai_cake"
                          ? "AI tort"
                          : file.purpose === "custom_cake"
                          ? "Namuna"
                          : file.purpose === "avatar"
                          ? "Profil"
                          : "Buyurtma fayli";
                      return (
                        <div
                          key={file.id}
                          className="p-2 rounded-xl bg-[#FAF8F5] border border-[#EADBC9] flex items-center gap-2.5"
                        >
                          {isPdf ? (
                            <div className="w-10 h-10 rounded-lg bg-amber-100 text-[#5B2E10] flex items-center justify-center shrink-0">
                              <FileText className="w-4 h-4" />
                            </div>
                          ) : (
                            <img
                              src={file.blobUrl}
                              alt={file.fileName}
                              referrerPolicy="no-referrer"
                              className="w-10 h-10 rounded-lg object-cover border border-[#EADBC9] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-bold text-gray-900 truncate">
                              {file.fileName}
                            </p>
                            <p className="text-[9.5px] text-gray-500 tabular-nums">
                              {purposeLabel} · {Math.max(1, Math.round(file.sizeBytes / 1024))} KB
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => toggleOrderAttachment(file.id)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border transition cursor-pointer shrink-0 ${
                              isAttached
                                ? "bg-emerald-600 text-white border-emerald-600"
                                : "bg-white text-[#5B2E10] border-[#E7D5C3]"
                            }`}
                          >
                            {isAttached ? "Savatda" : "Biriktir"}
                          </button>
                          <button
                            type="button"
                            disabled={deletingMediaId === file.id}
                            onClick={() => handleDeleteMediaFile(file.id)}
                            aria-label="Faylni o'chirish"
                            className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          {activeTab === "cart" && (
            <div className="px-4 sm:px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Cocoa Glass Savat Hero Banner */}
              <div className="animate-droplet-live relative overflow-hidden bg-[#3D1C07] p-4 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.42)] flex items-center justify-between">
                <img
                  src="/src/assets/images/product_gift_basket_1796101393052.jpg"
                  alt="Savatcha"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/80 to-[#3D1C07]/55 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                <div className="relative z-10 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/95 text-[#5B2E10] flex items-center justify-center shadow-sm shrink-0">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-white leading-tight">Savatchangiz</h2>
                    <p className="text-[11px] text-amber-200/90 font-medium">
                      {cartCount > 0 ? `${cartCount} ta shirinlik tanlangan` : "Hozircha bo'sh"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab("search")}
                  className="relative z-10 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold border border-white/25 backdrop-blur-md transition cursor-pointer shrink-0"
                >
                  + Qo'shish
                </button>
              </div>

              {cartItemsList.length > 0 ? (
                <>
                  {/* Cart Item Cards */}
                  <div className="space-y-3">
                    {cartItemsList.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white rounded-[24px] p-3 border border-[#EADBC9] shadow-[0_6px_18px_-6px_rgba(77,36,9,0.12)] flex items-center gap-3"
                      >
                        <img
                          src={item.image}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-amber-100"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-extrabold text-xs text-gray-900 leading-snug truncate">
                              {item.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.id)}
                              aria-label="O'chirish"
                              className="w-7 h-7 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-[11px] text-gray-500 font-medium mt-0.5 tabular-nums">
                            {item.unitPrice.toLocaleString()} so'm / dona
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <div className="inline-flex items-center bg-[#FAF4EE] border border-[#E7D5C3] rounded-xl p-0.5">
                              <button
                                type="button"
                                onClick={() => updateCartQuantity(item.id, -1)}
                                aria-label="Kamaytirish"
                                className="w-6 h-6 rounded-lg bg-white text-[#5B2E10] flex items-center justify-center shadow-2xs hover:bg-amber-50 transition cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2.5 text-xs font-extrabold text-[#5B2E10] tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQuantity(item.id, 1)}
                                aria-label="Ko'paytirish"
                                className="w-6 h-6 rounded-lg bg-[#6F3A17] text-white flex items-center justify-center shadow-2xs hover:bg-[#5B2E10] transition cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="font-black text-xs text-[#5B2E10] tabular-nums">
                              {(item.unitPrice * item.quantity).toLocaleString()} so'm
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Checkout Customer Guide (Ko'rsatma) */}
                  <div className="bg-white rounded-2xl border border-[#EADBC9] px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setShowCartGuide((v) => !v)}
                      className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
                    >
                      <span className="text-xs font-extrabold text-[#5B2E10]">
                        Yetkazish va to&apos;lov ko&apos;rsatmasi
                      </span>
                      <span className="text-[11px] font-bold text-[#6F3A17]">
                        {showCartGuide ? "Yopish" : "Ko'rish"}
                      </span>
                    </button>
                    {showCartGuide && (
                      <div className="mt-2.5 pt-2.5 border-t border-[#F2E8DC] space-y-1.5 text-[11px] text-gray-700 leading-relaxed">
                        <p>
                          <strong>Tayyor tort:</strong> minimal {storeSettings.readyCakeMinMinutes ?? 45} daqiqa.{" "}
                          <strong>Maxsus AI tort:</strong> 3 soat – 10 kun.
                        </p>
                        <p>
                          <strong>O&apos;zim olib ketaman:</strong> 0 so&apos;m yetkazish + hisobingizga{" "}
                          <strong>+{(storeSettings.pickupBonusAmount ?? 3400).toLocaleString()} so&apos;m</strong>{" "}
                          sovg&apos;a qo&apos;shiladi.
                        </p>
                        <p>
                          <strong>To&apos;lov:</strong> xavfsiz onlayn TolovGo.uz orqali (naqd to&apos;lov mavjud emas).
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Delivery Address & Payment Quick Card */}
                  <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3">
                    {(() => {
                      const hasGps = isValidLatLng(userLatitude, userLongitude);
                      return (
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0 flex-1">
                              <div
                                className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                                  hasGps
                                    ? "bg-emerald-50 text-emerald-600"
                                    : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {isDetectingGps ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <MapPin className="w-4 h-4" />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                                    Yetkazib berish manzili
                                  </p>
                                  {isDetectingGps ? (
                                    <span className="text-[9px] font-extrabold text-amber-700">
                                      GPS aniqlanmoqda...
                                    </span>
                                  ) : hasGps ? (
                                    <span className="text-[9px] font-extrabold text-emerald-700 inline-flex items-center gap-0.5">
                                      <CheckCircle2 className="w-2.5 h-2.5" />
                                      <span>GPS aniqlandi</span>
                                    </span>
                                  ) : (
                                    <span className="text-[9px] font-extrabold text-amber-700">
                                      GPS kutilmoqda
                                    </span>
                                  )}
                                </div>
                                <p className="text-xs font-bold text-gray-800 truncate mt-0.5">
                                  {hasGps || userAddress !== DEFAULT_PLACEHOLDER_ADDRESS
                                    ? userAddress
                                    : "Joylashuv hali belgilanmagan"}
                                </p>
                                {hasGps && (
                                  <div className="flex flex-wrap items-center gap-2 mt-1 text-[10px] font-bold">
                                    <span className="font-mono text-gray-500 tabular-nums">
                                      {Number(userLatitude).toFixed(5)},{" "}
                                      {Number(userLongitude).toFixed(5)}
                                    </span>
                                    <a
                                      href={buildGoogleMapsUrl(
                                        Number(userLatitude),
                                        Number(userLongitude)
                                      )}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <span>Google</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                    <a
                                      href={buildYandexMapsUrl(
                                        Number(userLatitude),
                                        Number(userLongitude)
                                      )}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-indigo-700 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <span>Yandex</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  </div>
                                )}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setShowAddressModal(true)}
                              className="text-[11px] font-extrabold text-[#6F3A17] bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-xl shrink-0 cursor-pointer transition"
                            >
                              Xarita
                            </button>
                          </div>
                          <button
                            type="button"
                            disabled={isDetectingGps}
                            onClick={() => void detectCurrentGpsLocation({ force: true })}
                            className="w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
                          >
                            {isDetectingGps ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Navigation className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {isDetectingGps
                                ? "GPS aniqlanmoqda..."
                                : hasGps
                                ? "GPS joylashuvni yangilash"
                                : "Hozirgi GPS joylashuvni aniqlash"}
                            </span>
                          </button>
                        </div>
                      );
                    })()}

                    {/* Working Delivery Phone Number (Required at Checkout) */}
                    <div className="border-t border-gray-100 pt-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-bold uppercase tracking-wide text-[#5B2E10]">
                          Yetkazib berishda ishlab turgan telefon raqam *
                        </label>
                        {userPhone &&
                          userPhone !== "Kiritilmagan" &&
                          deliveryPhone.trim() !== userPhone.trim() && (
                            <button
                              type="button"
                              onClick={() => setDeliveryPhone(userPhone)}
                              className="text-[10px] font-bold text-[#6F3A17] hover:underline cursor-pointer whitespace-nowrap"
                            >
                              Profil raqamini qo&apos;yish
                            </button>
                          )}
                      </div>
                      <input
                        type="tel"
                        required
                        value={deliveryPhone}
                        onChange={(e) => setDeliveryPhone(e.target.value)}
                        placeholder="+998 90 123 45 67"
                        className="w-full bg-[#FAF8F5] border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs font-bold tabular-nums focus:outline-none focus:border-[#5B2E10]"
                      />
                      <p className="text-[10px] text-gray-500">
                        Kuryer yetib borganda bog&apos;lanishi uchun hozir ishlab turgan raqamingizni yozing.
                      </p>
                    </div>

                    <div className="border-t border-gray-100 pt-3 space-y-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                        Yetkazib berish va olib ketish usuli
                      </p>
                      {hasCustomAiCakeInCart && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[10.5px] font-semibold text-amber-900 leading-snug">
                          Maxsus AI tort tayyorlash kamida {Math.max(3, storeSettings.selfDeliveryMinHours ?? 3)} soat + kuryer (~{storeSettings.readyCakeMinMinutes ?? 45} daq) = jami{" "}
                          <strong>kamida {Math.floor(minCustomAiDeliveryMinutes / 60)} soat {minCustomAiDeliveryMinutes % 60} daq</strong> vaqt talab qiladi. Tezkor kuryer o&apos;rniga Vaqtli yetkazish yoki Olib ketish tanlanadi.
                        </div>
                      )}
                      {!hasCustomAiCakeInCart && (
                        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[10.5px] font-semibold text-emerald-900">
                          Tayyor mahsulotlar: taxminan {readyCartPrepMinutes} daqiqada tayyorlanib yetkaziladi.
                        </div>
                      )}
                      <div className="grid grid-cols-3 gap-1.5">
                        {[
                          {
                            id: "fast" as const,
                            label: "Tez",
                            eta: "30–45 daq",
                            priceLabel: `${storeSettings.expressDeliveryFee.toLocaleString()} so'm`,
                            icon: Zap,
                          },
                          {
                            id: "medium" as const,
                            label: "O'rtacha",
                            eta: "60–90 daq",
                            priceLabel:
                              cartSubtotal >= storeSettings.freeDeliveryThreshold
                                ? "Bepul"
                                : `${storeSettings.standardDeliveryFee.toLocaleString()} so'm`,
                            icon: Truck,
                          },
                          {
                            id: "slow" as const,
                            label: "Loob",
                            eta: "2–3 soat",
                            priceLabel:
                              cartSubtotal >= storeSettings.freeDeliveryThreshold
                                ? "Bepul"
                                : `${storeSettings.slowDeliveryFee.toLocaleString()} so'm`,
                            icon: Clock,
                          },
                        ].map((tier) => {
                          const Icon = tier.icon;
                          const active = deliverySpeed === tier.id;
                          return (
                            <button
                              key={tier.id}
                              type="button"
                              disabled={hasCustomAiCakeInCart}
                              onClick={() => !hasCustomAiCakeInCart && setDeliverySpeed(tier.id)}
                              className={`p-2 rounded-xl border text-left transition ${
                                hasCustomAiCakeInCart
                                  ? "bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60"
                                  : active
                                  ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs cursor-pointer"
                                  : "bg-[#FAF8F5] text-gray-800 border-[#E7D5C3] hover:bg-amber-50 cursor-pointer"
                              }`}
                            >
                              <div className="flex items-center gap-1 font-extrabold text-[11px]">
                                <Icon className="w-3 h-3 shrink-0" />
                                <span>{tier.label}</span>
                              </div>
                              <p className={`text-[9.5px] mt-0.5 ${hasCustomAiCakeInCart ? "text-gray-400" : active ? "text-amber-100" : "text-gray-500"}`}>
                                {tier.eta}
                              </p>
                              <p
                                className={`text-[10px] font-bold mt-0.5 tabular-nums ${
                                  hasCustomAiCakeInCart ? "text-gray-400" : active ? "text-amber-300" : "text-[#6F3A17]"
                                }`}
                              >
                                {hasCustomAiCakeInCart ? "AI tortga yopiq" : tier.priceLabel}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {/* Scheduled Self-Delivery (3+ hours for AI cake) & Pickup (+Bonus Gift) */}
                      <div className="grid grid-cols-1 gap-2">
                        <button
                          type="button"
                          onClick={() => setDeliverySpeed("scheduled")}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            deliverySpeed === "scheduled"
                              ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                              : "bg-[#FAF8F5] text-gray-800 border-[#E7D5C3] hover:bg-amber-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-extrabold text-[11.5px]">
                              <Calendar className="w-3.5 h-3.5 shrink-0" />
                              <span>O&apos;zimiz yetkazamiz (Vaqt belgilash)</span>
                            </div>
                            <p className={`text-[10px] mt-0.5 ${deliverySpeed === "scheduled" ? "text-amber-100" : "text-gray-500"}`}>
                              {!hasCustomAiCakeInCart
                                ? `Tayyor tort: ${readyCartPrepMinutes} daqiqadan – ${storeSettings.selfDeliveryMaxDays ?? 10} kungacha`
                                : `Tayyorlash (${storeSettings.selfDeliveryMinHours ?? 3} soat) + yetkazish (~${storeSettings.readyCakeMinMinutes ?? 45} daq) = Kamida ${Math.floor(minCustomAiDeliveryMinutes / 60)}s ${minCustomAiDeliveryMinutes % 60}d`}
                            </p>
                          </div>
                          <span className={`text-[11px] font-extrabold shrink-0 tabular-nums ${deliverySpeed === "scheduled" ? "text-amber-300" : "text-[#6F3A17]"}`}>
                            {cartSubtotal >= storeSettings.freeDeliveryThreshold
                              ? "Bepul"
                              : `${(storeSettings.scheduledDeliveryFee ?? 12000).toLocaleString()} so'm`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setDeliverySpeed("pickup")}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-2 ${
                            deliverySpeed === "pickup"
                              ? "bg-emerald-700 text-white border-emerald-700 shadow-xs"
                              : "bg-emerald-50/70 text-emerald-950 border-emerald-200 hover:bg-emerald-50"
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 font-extrabold text-[11.5px]">
                              <Store className="w-3.5 h-3.5 shrink-0" />
                              <span>O&apos;zim olib ketaman · 0 so&apos;m</span>
                            </div>
                            <p className={`text-[10px] mt-0.5 font-semibold ${deliverySpeed === "pickup" ? "text-emerald-100" : "text-emerald-700"}`}>
                              {(storeSettings.pickupBonusAmount ?? 3400) > 0
                                ? `Sizga +${(storeSettings.pickupBonusAmount ?? 3400).toLocaleString()} so'm bonus sovg'a beramiz!`
                                : "Do'kon punktidan o'zingiz bepul olib ketasiz"}
                            </p>
                          </div>
                          {(storeSettings.pickupBonusAmount ?? 3400) > 0 && (
                            <span className={`px-2 py-1 rounded-lg text-[10px] font-black shrink-0 tabular-nums ${
                              deliverySpeed === "pickup"
                                ? "bg-white text-emerald-800"
                                : "bg-emerald-600 text-white"
                            }`}>
                              +{(storeSettings.pickupBonusAmount ?? 3400).toLocaleString()} sovg&apos;a
                            </span>
                          )}
                        </button>
                      </div>

                      {deliverySpeed === "scheduled" && (
                        <div className="bg-[#FAF8F5] border border-[#E7D5C3] rounded-2xl p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-[#5B2E10]">
                              Yetkazib berish sanasi va vaqti
                            </span>
                            <span className="text-[10px] text-gray-500 font-semibold">
                              {!hasCustomAiCakeInCart
                                ? `Min ${storeSettings.readyCakeMinMinutes ?? 45} daq`
                                : `Min ${storeSettings.selfDeliveryMinHours ?? 3} soat`} · Max {storeSettings.selfDeliveryMaxDays ?? 10} kun
                            </span>
                          </div>
                          <input
                            type="date"
                            value={scheduledDate}
                            min={new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)}
                            max={(() => {
                              const d = new Date(Date.now() + 5 * 3600 * 1000);
                              d.setUTCDate(d.getUTCDate() + Number(storeSettings.selfDeliveryMaxDays ?? 10));
                              return d.toISOString().slice(0, 10);
                            })()}
                            onChange={(e) => setScheduledDate(e.target.value)}
                            className="w-full bg-white border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs font-bold text-gray-800"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {!hasCustomAiCakeInCart && (() => {
                              const quickSlot = `Tezkor (${storeSettings.readyCakeMinMinutes ?? 45} daq)`;
                              return (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const todayStr = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
                                    setScheduledDate(todayStr);
                                    setScheduledTimeSlot(quickSlot);
                                  }}
                                  className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold border transition cursor-pointer tabular-nums ${
                                    scheduledTimeSlot === quickSlot
                                      ? "bg-emerald-700 text-white border-emerald-700"
                                      : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                                  }`}
                                >
                                  {quickSlot}
                                </button>
                              );
                            })()}
                            {(storeSettings.selfDeliveryTimeSlots?.length
                              ? storeSettings.selfDeliveryTimeSlots
                              : ["09:00 – 12:00", "12:00 – 15:00", "15:00 – 18:00", "18:00 – 21:00"]
                            ).map((slot) => (
                              <button
                                key={slot}
                                type="button"
                                onClick={() => setScheduledTimeSlot(slot)}
                                className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-bold border transition cursor-pointer tabular-nums ${
                                  scheduledTimeSlot === slot
                                    ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                                    : "bg-white text-gray-700 border-[#E7D5C3] hover:bg-amber-50"
                                }`}
                              >
                                {slot}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {deliverySpeed === "pickup" && (storeSettings.pickupBonusAmount ?? 3400) > 0 && (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3 flex items-start gap-2.5 text-emerald-900">
                          <Gift className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <p className="text-[11px] leading-snug font-medium">
                            Buyurtma tasdiqlanganda hisobingizga{" "}
                            <strong className="tabular-nums">
                              +{(storeSettings.pickupBonusAmount ?? 3400).toLocaleString()} so&apos;m
                            </strong>{" "}
                            bonus sovg&apos;a qo&apos;shiladi (bu to&apos;lov emas — biz sizga beramiz!).
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-gray-100 pt-3">
                      <div className="flex items-center justify-between mb-2">
                        <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                          Yagona onlayn to&apos;lov tizimi
                        </p>
                        <span className="text-[9.5px] font-semibold text-emerald-700">
                          {tolovgoConfigured ? "TolovGo faol" : "Xavfsiz onlayn to'lov"}
                        </span>
                      </div>
                      <div className="p-3 rounded-2xl bg-[#5B2E10] text-white border border-[#5B2E10] shadow-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <CreditCard className="w-4 h-4 shrink-0 text-amber-200" />
                            <span className="text-xs font-extrabold">{UNIFIED_PAYMENT_METHOD}</span>
                          </div>
                          <span className="text-[10px] font-semibold text-amber-100">
                            Tanlangan
                          </span>
                        </div>
                        <p className="text-[10.5px] text-amber-100/90 leading-snug">
                          To&apos;lov oynasi ichida istalgan usulni tanlaysiz:{" "}
                          <strong className="text-white">
                            {TOLOVGO_GATEWAY_PROVIDERS.join(" · ")}
                          </strong>
                        </p>
                      </div>
                    </div>

                    <div className="border-t border-gray-100 pt-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setShowCartBirthdayExtras((prev) => !prev)}
                          className="text-[11.5px] font-extrabold text-[#6F3A17] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Gift className="w-3.5 h-3.5" />
                          <span>
                            Tortga yozuv va bayram qo&apos;shimchalari
                            {birthdayExtrasSummary.totalAmount > 0
                              ? ` (+${birthdayExtrasSummary.totalAmount.toLocaleString()} so'm)`
                              : ""}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowCartBirthdayExtras((prev) => !prev)}
                          className="text-[10.5px] font-bold text-gray-500 cursor-pointer"
                        >
                          {showCartBirthdayExtras ? "Yopish" : "Tanlash"}
                        </button>
                      </div>

                      {(showCartBirthdayExtras || cakeInscription.trim().length > 0 || birthdayExtras.length > 0) && (
                        <div className="bg-[#FAF8F5] border border-[#E7D5C3] rounded-2xl p-3 space-y-2.5">
                          <input
                            type="text"
                            maxLength={40}
                            value={cakeInscription}
                            onChange={(e) => setCakeInscription(e.target.value)}
                            placeholder="Tort ustiga ism / tabrik yozuvi (max 40 belgi)..."
                            className="w-full bg-white border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs font-medium"
                          />
                          <div className="flex flex-wrap gap-1.5">
                            {BIRTHDAY_EXTRAS.map((extra) => {
                              const selected = birthdayExtras.includes(extra.id);
                              return (
                                <button
                                  key={extra.id}
                                  type="button"
                                  onClick={() => toggleBirthdayExtra(extra.id)}
                                  className={`px-2.5 py-1 rounded-xl text-[10.5px] font-bold border transition cursor-pointer tabular-nums ${
                                    selected
                                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                                      : "bg-white text-gray-700 border-[#E7D5C3] hover:bg-amber-50"
                                  }`}
                                >
                                  {extra.shortLabel} · +{(extra.price / 1000).toFixed(0)}k
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-gray-100 pt-3 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                            Buyurtmaga fayl / namuna biriktirish
                          </p>
                          <p className="text-[10px] text-gray-500">
                            Faqat Admin va Restoranga ko&apos;rinadi ({orderAttachmentIds.length} ta tanlandi)
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={isUploadingOrderFile}
                          onClick={() => orderAttachmentInputRef.current?.click()}
                          className="px-2.5 py-1 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[10.5px] font-extrabold text-[#5B2E10] inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <Paperclip className="w-3 h-3" />
                          <span>{isUploadingOrderFile ? "Yuklanmoqda..." : "+ Fayl yuklash"}</span>
                        </button>
                      </div>
                      {uploadedMediaFiles.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {uploadedMediaFiles.slice(0, 8).map((file) => {
                            const selected = orderAttachmentIds.includes(file.id);
                            return (
                              <div
                                key={file.id}
                                className={`inline-flex items-center gap-1.5 pl-2 pr-1 py-1 rounded-xl border text-[10.5px] font-semibold ${
                                  selected
                                    ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                                    : "bg-[#FAF8F5] text-gray-700 border-[#E7D5C3]"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => toggleOrderAttachment(file.id)}
                                  className="max-w-[140px] truncate cursor-pointer text-left"
                                >
                                  {selected ? "✓ " : "+ "}
                                  {file.fileName}
                                </button>
                                <button
                                  type="button"
                                  disabled={deletingMediaId === file.id}
                                  onClick={() => handleDeleteMediaFile(file.id)}
                                  aria-label="Faylni o'chirish"
                                  className={`p-1 rounded-lg cursor-pointer ${
                                    selected
                                      ? "hover:bg-white/20 text-amber-200"
                                      : "hover:bg-rose-100 text-rose-600"
                                  }`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="border-t border-gray-100 pt-3">
                      <label className="block text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1.5">
                        Kuryer uchun izoh (ixtiyoriy)
                      </label>
                      <input
                        type="text"
                        value={customerNote}
                        onChange={(e) => setCustomerNote(e.target.value)}
                        placeholder="Masalan: Domofon kodi 45, eshik oldida..."
                        className="w-full bg-[#FAF8F5] border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs font-medium"
                      />
                    </div>

                    <div className="border-t border-gray-100 pt-3 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                          <Ticket className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-gray-800 truncate">
                            {activeCheckoutPromo ? "Aksiya chegirmasi faol" : "Promokod bormi?"}
                          </p>
                          <p className="text-[10px] text-gray-500 truncate">
                            {activeCheckoutPromo ? activeCheckoutPromo.label : "Chegirma yoki bonus oling"}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPromoModal(true)}
                        className="text-[11px] font-extrabold text-[#6F3A17] bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-xl shrink-0 cursor-pointer transition"
                      >
                        {activeCheckoutPromo ? "O'zgartirish" : "Kiritish"}
                      </button>
                    </div>

                    {bonusCoins > 0 && (
                      <div className="border-t border-gray-100 pt-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                            <Gift className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-gray-800">Bonuslardan foydalanish</p>
                            <p className="text-[10px] text-gray-500 tabular-nums">
                              Mavjud: {bonusCoins.toLocaleString()} so'm
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUseBonusInCart((v) => !v)}
                          aria-label="Bonusdan foydalanish"
                          className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                            useBonusInCart ? "bg-[#6F3A17]" : "bg-gray-200"
                          }`}
                        >
                          <div
                            className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                              useBonusInCart ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Checkout Breakdown Card */}
                  <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-sm space-y-2.5">
                    <div className="flex justify-between text-xs text-gray-600 font-medium">
                      <span>Mahsulotlar ({cartCount} dona)</span>
                      <span className="font-bold text-gray-900 tabular-nums">{cartItemsSubtotal.toLocaleString()} so'm</span>
                    </div>
                    {birthdayExtrasSummary.totalAmount > 0 && (
                      <div className="flex justify-between text-xs text-gray-600 font-medium">
                        <span>Bayram qo&apos;shimchalari ({birthdayExtrasSummary.ids.length} ta)</span>
                        <span className="font-bold text-[#6F3A17] tabular-nums">
                          +{birthdayExtrasSummary.totalAmount.toLocaleString()} so&apos;m
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs text-gray-600 font-medium">
                      <span>
                        {deliverySpeed === "pickup"
                          ? "O'zim olib ketaman"
                          : `Yetkazib berish (${
                              deliverySpeed === "fast"
                                ? "Tez"
                                : deliverySpeed === "scheduled"
                                ? "Vaqtli"
                                : deliverySpeed === "slow"
                                ? "Loob"
                                : "O'rtacha"
                            })`}
                      </span>
                      <span className={`font-bold tabular-nums ${deliveryFee === 0 ? "text-emerald-600" : "text-gray-900"}`}>
                        {deliveryFee === 0 ? "0 so'm (Bepul)" : `${deliveryFee.toLocaleString()} so'm`}
                      </span>
                    </div>
                    {deliverySpeed === "pickup" && (storeSettings.pickupBonusAmount ?? 3400) > 0 && (
                      <div className="flex justify-between text-xs text-emerald-700 font-bold">
                        <span>O&apos;zim olib ketaman bonusi (sovg&apos;a)</span>
                        <span className="tabular-nums">+{(storeSettings.pickupBonusAmount ?? 3400).toLocaleString()} so&apos;m</span>
                      </div>
                    )}
                    <div className="flex justify-between text-xs text-gray-600 font-medium">
                      <span>Xizmat haqi ({storeSettings.serviceFeePercent}%)</span>
                      <span className="font-bold text-gray-900 tabular-nums">
                        {serviceFee.toLocaleString()} so'm
                      </span>
                    </div>
                    {promoDiscountAmount > 0 && (
                      <div className="flex justify-between text-xs text-indigo-700 font-semibold">
                        <span>Chegirma ({activeCheckoutPromo?.label || "Aksiya"})</span>
                        <span className="tabular-nums">-{promoDiscountAmount.toLocaleString()} so'm</span>
                      </div>
                    )}
                    {appliedBonus > 0 && (
                      <div className="flex justify-between text-xs text-amber-700 font-semibold">
                        <span>Bonus chegirmasi</span>
                        <span className="tabular-nums">-{appliedBonus.toLocaleString()} so'm</span>
                      </div>
                    )}
                    <div className="border-t border-dashed border-gray-200 pt-2.5 flex justify-between items-center">
                      <span className="text-sm font-extrabold text-gray-900">Jami to'lov:</span>
                      <span className="text-lg font-black text-[#5B2E10] tabular-nums">{cartTotal.toLocaleString()} so'm</span>
                    </div>

                    <button
                      type="button"
                      disabled={isPlacingOrder}
                      onClick={handlePlaceOrder}
                      className="w-full mt-2 bg-gradient-to-r from-[#5B2E10] to-[#7B4018] text-white py-3.5 rounded-2xl font-extrabold text-xs shadow-lg hover:brightness-105 active:scale-[0.99] transition cursor-pointer disabled:opacity-65 flex items-center justify-center gap-2"
                    >
                      {isPlacingOrder ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <ShoppingBag className="w-4 h-4" />
                      )}
                      <span>{isPlacingOrder ? "TolovGo yaratilmoqda..." : "TolovGo orqali to'lash"}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <p className="text-[10px] text-center text-gray-500 pt-1 leading-relaxed">
                      Buyurtma berish orqali{" "}
                      <a
                        href="/offer"
                        onClick={(e) => openLegalDocPage("offer", e)}
                        className="font-bold text-[#5B2E10] underline cursor-pointer"
                      >
                        Ommaviy oferta
                      </a>{" "}
                      va{" "}
                      <a
                        href="/privacy"
                        onClick={(e) => openLegalDocPage("privacy", e)}
                        className="font-bold text-[#5B2E10] underline cursor-pointer"
                      >
                        Maxfiylik siyosati
                      </a>{" "}
                      shartlariga rozilik bildirasiz.
                    </p>
                  </div>
                </>
              ) : (
                <div className="bg-white rounded-[28px] p-7 border border-[#EADBC9] text-center shadow-xs space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 text-[#6F3A17] flex items-center justify-center mx-auto border border-amber-200">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <h3 className="text-sm font-black text-gray-900">Savatchangiz hozircha bo'sh</h3>
                  <p className="text-xs text-gray-500 leading-relaxed">
                    Katalogdan mazali tortlar, shokoladlar yoki sovg'a to'plamlarini tanlang.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("search")}
                    className="px-5 py-2.5 bg-[#6F3A17] text-white text-xs font-bold rounded-2xl shadow-sm hover:bg-[#5B2E10] transition cursor-pointer inline-flex items-center gap-2"
                  >
                    <span>Katalogga o'tish</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "orders" && (
            <div className="px-4 sm:px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Cocoa Glass Orders Hero Banner */}
              <div className="animate-droplet-live relative overflow-hidden bg-[#3D1C07] p-4 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.42)] flex items-center justify-between">
                <img
                  src="/src/assets/images/product_cake_birthday_1796101392891.jpg"
                  alt="Buyurtmalarim"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/80 to-[#3D1C07]/55 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                <div className="relative z-10 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/95 text-[#5B2E10] flex items-center justify-center shadow-sm shrink-0">
                    <Package className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-white leading-tight">Buyurtmalarim</h2>
                    <p className="text-[11px] text-amber-200/90 font-medium">
                      Jami {ordersList.length} ta · {ordersList.filter((o) => o.status !== "Yetkazildi").length} ta faol
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab("home")}
                  className="relative z-10 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold border border-white/25 backdrop-blur-md transition cursor-pointer inline-flex items-center gap-1 shrink-0"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Asosiy</span>
                </button>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-2">
                {[
                  { id: "all", label: "Barchasi" },
                  { id: "active", label: "Faol" },
                  { id: "done", label: "Yetkazilgan" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderFilter(tab.id as "all" | "active" | "done")}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                      orderFilter === tab.id
                        ? "bg-[#5B2E10] text-white shadow-xs"
                        : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Orders List */}
              {ordersList.filter((ord) => {
                if (orderFilter === "active") return ord.rawStatus !== "completed" && ord.rawStatus !== "delivered" && ord.rawStatus !== "cancelled";
                if (orderFilter === "done") return ord.rawStatus === "completed" || ord.rawStatus === "delivered";
                return true;
              }).length > 0 ? (
                <div className="space-y-3.5">
                  {ordersList
                    .filter((ord) => {
                      if (orderFilter === "active") return ord.rawStatus !== "completed" && ord.rawStatus !== "delivered" && ord.rawStatus !== "cancelled";
                      if (orderFilter === "done") return ord.rawStatus === "completed" || ord.rawStatus === "delivered";
                      return true;
                    })
                    .map((ord) => {
                      const isDone = ord.rawStatus === "completed" || ord.rawStatus === "delivered";
                      const isCancelled = ord.rawStatus === "cancelled";
                      const stageIndex = isDone ? 3 : ord.rawStatus === "delivering" ? 2 : ord.rawStatus === "preparing" ? 1 : 0;
                      return (
                        <div
                          key={ord.id}
                          className="bg-white rounded-[26px] p-4 border border-[#EADBC9] shadow-[0_8px_20px_-8px_rgba(77,36,9,0.16)] space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="font-black text-sm text-[#5B2E10] tabular-nums">{ord.orderNumber}</span>
                              <span className="text-[11px] text-gray-400 font-medium">{ord.dateLabel}</span>
                            </div>
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full ${
                                isDone
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : isCancelled
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : "bg-amber-50 text-amber-800 border border-amber-200"
                              }`}
                            >
                              {isDone ? <CheckCircle2 className="w-3 h-3" /> : <Truck className="w-3 h-3" />}
                              <span>{ord.status}</span>
                            </span>
                          </div>

                          <div className="flex items-center gap-3">
                            <img
                              src={ord.image}
                              alt={ord.orderNumber}
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-amber-100"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-xs font-bold text-gray-900 leading-snug">{ord.summary}</p>
                              <p className="text-[10px] text-gray-500 mt-1 flex items-center gap-1 truncate">
                                <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                                <span className="truncate">{ord.deliveryAddress}</span>
                              </p>
                              {(() => {
                                const ordCoords = isValidLatLng(
                                  ord.deliveryLatitude,
                                  ord.deliveryLongitude
                                )
                                  ? {
                                      latitude: Number(ord.deliveryLatitude),
                                      longitude: Number(ord.deliveryLongitude),
                                    }
                                  : extractCoordsFromAddress(ord.deliveryAddress);
                                if (!ordCoords) return null;
                                return (
                                  <div className="flex flex-wrap items-center gap-2 mt-0.5 text-[10px] font-bold">
                                    <span className="font-mono text-gray-500 tabular-nums">
                                      {ordCoords.latitude.toFixed(5)}, {ordCoords.longitude.toFixed(5)}
                                    </span>
                                    <a
                                      href={buildGoogleMapsUrl(
                                        ordCoords.latitude,
                                        ordCoords.longitude
                                      )}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <span>Google Maps</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                    <a
                                      href={buildYandexMapsUrl(
                                        ordCoords.latitude,
                                        ordCoords.longitude
                                      )}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-indigo-700 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <span>Yandex</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                  </div>
                                );
                              })()}
                              {ord.scheduledDeliveryAt && (
                                <p className="text-[10px] text-amber-800 font-semibold mt-0.5 flex items-center gap-1">
                                  <Calendar className="w-3 h-3 shrink-0" />
                                  <span>{ord.scheduledDeliveryAt}</span>
                                </p>
                              )}
                              {Number(ord.pickupBonusAwarded || 0) > 0 && (
                                <p className="text-[10px] text-emerald-700 font-bold mt-0.5 flex items-center gap-1 tabular-nums">
                                  <Gift className="w-3 h-3 shrink-0" />
                                  <span>O&apos;zim olib ketaman bonusi: +{Number(ord.pickupBonusAwarded).toLocaleString()} so&apos;m</span>
                                </p>
                              )}
                              {ord.cakeInscription && (
                                <p className="text-[10px] text-[#6F3A17] font-semibold mt-0.5 truncate">
                                  Yozuv: &ldquo;{ord.cakeInscription}&rdquo;
                                </p>
                              )}
                            </div>
                          </div>

                          {/* Live Delivery Stepper */}
                          {!isCancelled && (
                            <div className="bg-[#FAF8F5] rounded-2xl p-2.5 border border-[#EFEAE2]">
                              <div className="grid grid-cols-3 gap-1.5 text-center">
                                {[
                                  { label: "Qabul qilindi" },
                                  { label: "Tayyorlanmoqda" },
                                  { label: isDone ? "Yetkazildi" : "Yo'lda" },
                                ].map((step, idx) => (
                                  <div key={step.label} className="space-y-1">
                                    <div
                                      className={`h-1.5 rounded-full ${
                                        isDone
                                          ? "bg-emerald-500"
                                          : idx < stageIndex
                                          ? "bg-[#6F3A17]"
                                          : idx === stageIndex
                                          ? "bg-amber-400 animate-pulse"
                                          : "bg-gray-200"
                                      }`}
                                    />
                                    <span className="block text-[9.5px] font-bold text-gray-700">{step.label}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between pt-1 border-t border-gray-100 gap-2">
                            <div>
                              <span className="text-[10px] text-gray-500 font-semibold block">
                                {ord.paymentMethod} ·{" "}
                                <strong className={ord.paymentStatus === "paid" ? "text-emerald-700" : "text-amber-700"}>
                                  {ord.paymentStatus === "paid" ? "To'langan" : "To'lov kutilmoqda"}
                                </strong>
                              </span>
                              <span className="text-sm font-black text-[#5B2E10] tabular-nums">
                                {ord.totalAmount.toLocaleString()} so'm
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              {!isCancelled && (
                                <button
                                  type="button"
                                  disabled={downloadingReceiptOrderId === ord.id}
                                  onClick={() => handleDownloadCustomerReceipt(ord.id)}
                                  className="px-3 py-2 rounded-xl bg-white hover:bg-amber-50 text-[#5B2E10] border border-[#E7D5C3] text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>{downloadingReceiptOrderId === ord.id ? "..." : "PDF Chek"}</span>
                                </button>
                              )}
                              {ord.rawStatus === "pending" && ord.paymentStatus !== "paid" && (
                                <button
                                  type="button"
                                  disabled={cancellingOrderId === ord.id}
                                  onClick={() => handleCancelOrder(ord.id)}
                                  className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  <span>{cancellingOrderId === ord.id ? "..." : "Bekor qilish"}</span>
                                </button>
                              )}
                              {(isDone || ord.paymentStatus === "paid") &&
                                !isCancelled &&
                                !reviewsList.some((r) => Number(r.orderId) === Number(ord.id)) && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReviewRating(5);
                                      setReviewComment("");
                                      setReviewModalOrder(ord);
                                    }}
                                    className="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-[#5B2E10] border border-amber-300 text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                                  >
                                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-600" />
                                    <span>Baho berish</span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => handleReorder(ord)}
                                className="px-3 py-2 rounded-xl bg-[#FAF4EE] hover:bg-amber-100 text-[#5B2E10] border border-[#E7D5C3] text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Qayta</span>
                              </button>
                            </div>
                          </div>

                          {ord.paymentStatus !== "paid" &&
                            !isCancelled &&
                            ord.totalAmount > 0 &&
                            (toSafeHref(ord.tolovgoPayUrl) ? (
                              <div className="flex items-center gap-2 pt-1">
                                <a
                                  href={toSafeHref(ord.tolovgoPayUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>TolovGo orqali to&apos;lash</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                                <button
                                  type="button"
                                  disabled={checkingPaymentOrder === ord.orderNumber}
                                  onClick={() => handleCheckTolovGoStatus(ord.orderNumber)}
                                  className="px-3 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-[#5B2E10] border border-amber-200 text-[11px] font-bold cursor-pointer disabled:opacity-60"
                                >
                                  {checkingPaymentOrder === ord.orderNumber ? "..." : "Tekshirish"}
                                </button>
                              </div>
                            ) : tolovgoConfigured ? (
                              <div className="flex items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={checkingPaymentOrder === ord.orderNumber}
                                  onClick={() => handleCreateTolovGoLink(ord.orderNumber)}
                                  className="flex-1 py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                                >
                                  <CreditCard className="w-3.5 h-3.5" />
                                  <span>
                                    {checkingPaymentOrder === ord.orderNumber
                                      ? "Tayyorlanmoqda..."
                                      : "TolovGo to'lov havolasini yaratish"}
                                  </span>
                                </button>
                              </div>
                            ) : null)}
                        </div>
                      );
                    })}
                </div>
              ) : (
                <div className="bg-white rounded-[28px] p-7 border border-[#EADBC9] text-center shadow-xs space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 text-[#6F3A17] flex items-center justify-center mx-auto border border-amber-200">
                    <Package className="w-7 h-7" />
                  </div>
                  <h3 className="text-sm font-black text-gray-900">Hozircha buyurtmalar yo'q</h3>
                  <p className="text-xs text-gray-500 leading-relaxed">
                    Birinchi buyurtmangizni bering — holatini bu yerda va Telegram orqali jonli kuzatib borasiz.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("search")}
                    className="px-5 py-2.5 bg-[#6F3A17] text-white text-xs font-bold rounded-2xl shadow-sm hover:bg-[#5B2E10] transition cursor-pointer inline-flex items-center gap-2"
                  >
                    <span>Katalogga o'tish</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "favorites" && (() => {
            const savedItems = productsList.filter((p) => favorites[p.id]);
            const recommendedItems = productsList.filter((p) => !favorites[p.id]);
            const filteredSaved = savedItems
              .filter((p) => favCategory === "Barchasi" || p.category === favCategory)
              .sort((a, b) => {
                if (favSort === "price_asc") return a.price - b.price;
                if (favSort === "price_desc") return b.price - a.price;
                if (favSort === "rating") return b.rating - a.rating;
                return 0;
              });
            const totalSavedValue = savedItems.reduce((sum, p) => sum + p.price, 0);
            const avgSavedRating = savedItems.length
              ? (savedItems.reduce((sum, p) => sum + p.rating, 0) / savedItems.length).toFixed(1)
              : "5.0";

            const addAllFavoritesToCart = () => {
              if (!savedItems.length) return;
              savedItems.forEach((p) => {
                setCartItemsList((prev) => {
                  const idx = prev.findIndex((i) => i.name === p.name);
                  if (idx >= 0) {
                    const copy = [...prev];
                    copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
                    return copy;
                  }
                  return [
                    ...prev,
                    {
                      id: `${Date.now()}-${p.id}-${Math.random().toString(36).slice(2, 5)}`,
                      productId: /^\d+$/.test(p.id) ? Number(p.id) : null,
                      name: p.name,
                      image: p.image,
                      unitPrice: p.price,
                      quantity: 1,
                    },
                  ];
                });
              });
              showToastMsg(`${savedItems.length} ta saqlangan shirinlik savatchaga qo'shildi!`);
              setActiveTab("cart");
            };

            const sortCycleLabels: Record<typeof favSort, string> = {
              default: "Saralash",
              price_asc: "Arzonroq",
              price_desc: "Qimmatroq",
              rating: "Top reyting",
            };

            const nextSort = () => {
              const order: Array<typeof favSort> = ["default", "rating", "price_asc", "price_desc"];
              const idx = order.indexOf(favSort);
              setFavSort(order[(idx + 1) % order.length]);
            };

            return (
              <div className="px-4 sm:px-5 pt-4 space-y-4 animate-fadeIn pb-6">
                {/* Cocoa Glass Favorites Hero Banner */}
                <div className="animate-droplet-live relative overflow-hidden bg-[#3D1C07] p-4 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.42)] flex items-center justify-between gap-2">
                  <img
                    src="/src/assets/images/product_chocolates_1796101392911.jpg"
                    alt="Saqlangan shirinliklar"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/80 to-[#3D1C07]/55 pointer-events-none"></div>
                  <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                  <div className="relative z-10 flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-amber-300 text-[#4D2409] flex items-center justify-center shadow-sm shrink-0 border border-white/60">
                      <Bookmark className="w-5 h-5 fill-[#4D2409]" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-black text-white leading-tight truncate">Tanlanganlar To'plami</h2>
                      <p className="text-[11px] text-amber-200/90 font-medium truncate">
                        {savedItems.length} ta sara shirinlik · {totalSavedValue.toLocaleString()} so'm
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab("home")}
                    className="relative z-10 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold border border-white/25 backdrop-blur-md transition cursor-pointer inline-flex items-center gap-1 shrink-0"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Asosiy</span>
                  </button>
                </div>

                {/* 3-Column Analytics Strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-white rounded-2xl p-2.5 border border-[#EADBC9] shadow-2xs text-center">
                    <span className="block text-sm font-black text-[#5B2E10] tabular-nums">{savedItems.length} ta</span>
                    <span className="text-[10px] font-semibold text-gray-500">Saqlangan</span>
                  </div>
                  <div className="bg-white rounded-2xl p-2.5 border border-[#EADBC9] shadow-2xs text-center">
                    <span className="block text-sm font-black text-amber-600 tabular-nums">{avgSavedRating} ★</span>
                    <span className="text-[10px] font-semibold text-gray-500">O'rtacha baho</span>
                  </div>
                  <div className="bg-white rounded-2xl p-2.5 border border-[#EADBC9] shadow-2xs text-center">
                    <span className="block text-sm font-black text-emerald-700 tabular-nums">
                      {Math.round(totalSavedValue / 1000)}k
                    </span>
                    <span className="text-[10px] font-semibold text-gray-500">Jami so'm</span>
                  </div>
                </div>

                {/* Category Filter & Sort + Add All Toolbar */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={nextSort}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#E7D5C3] text-[#5B2E10] text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs hover:bg-amber-50 transition cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>{sortCycleLabels[favSort]}</span>
                    </button>

                    {savedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={addAllFavoritesToCart}
                        className="px-3.5 py-1.5 rounded-xl bg-[#5B2E10] hover:bg-[#4D2409] text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Barchasini savatga ({savedItems.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {["Barchasi", ...(categoriesList.length > 0 ? categoriesList.map((c) => c.name) : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"])].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFavCategory(cat)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                          favCategory === cat
                            ? "bg-[#6F3A17] text-white shadow-xs"
                            : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Detailed Saved Product Cards */}
                {filteredSaved.length > 0 ? (
                  <div className="space-y-3.5">
                    {filteredSaved.map((p) => {
                      const isExpanded = expandedFavId === p.id;
                      const activeOccasion = favOccasionTags[p.id] || "Tug'ilgan kun";
                      const prodDesc =
                        p.description ||
                        "Ustalarimiz tomonidan yangi va tabiiy masalliqlardan tayyorlangan mualliflik shirinligi.";
                      const prodWeight = p.weight || "1.0 kg";
                      const prodPrep = p.prepTime || "35 daqiqa";
                      const prodTags = p.tags || ["Halol", "Yangi", "Premium"];

                      const brandTarget = resolveBrandForProduct(p);
                      return (
                        <article
                          key={p.id}
                          className="bg-white rounded-[26px] p-4 border border-[#EADBC9] shadow-[0_8px_20px_-8px_rgba(77,36,9,0.16)] space-y-3"
                        >
                          <div className="flex items-start gap-3">
                            <button
                              type="button"
                              onClick={() => openProductPage(p)}
                              className="relative w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-amber-100 shadow-xs cursor-pointer"
                            >
                              <img
                                src={p.image}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute top-1 left-1 bg-white/90 backdrop-blur-xs px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-2xs">
                                <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-500" />
                                <span className="text-[9.5px] font-black text-gray-900 tabular-nums">{p.rating}</span>
                              </div>
                            </button>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => openProductPage(p)}
                                  className="min-w-0 text-left cursor-pointer"
                                >
                                  <span className="inline-block text-[9.5px] font-extrabold uppercase tracking-wide text-[#6F3A17] bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-full mb-1">
                                    {p.category}
                                  </span>
                                  <h3 className="font-black text-sm text-gray-900 leading-snug hover:underline">{p.name}</h3>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleFavorite(p.id)}
                                  aria-label="Saqlanganlardan o'chirish"
                                  className="w-7 h-7 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[10.5px] text-gray-500 font-semibold">
                                <button
                                  type="button"
                                  onClick={() => openRestaurantPortfolio(brandTarget)}
                                  className="inline-flex items-center gap-1.5 text-[#5B2E10] font-bold hover:underline cursor-pointer"
                                >
                                  {brandTarget.sellerLogoUrl ? (
                                    <img
                                      src={brandTarget.sellerLogoUrl}
                                      alt={brandTarget.sellerName}
                                      referrerPolicy="no-referrer"
                                      className="w-4 h-4 rounded-full object-cover border border-[#E7D5C3] shrink-0"
                                    />
                                  ) : (
                                    <span className="w-4 h-4 rounded-full bg-[#5B2E10] text-amber-100 text-[8px] font-black flex items-center justify-center shrink-0">
                                      {getBrandInitials(brandTarget.sellerName)}
                                    </span>
                                  )}
                                  <span>{brandTarget.sellerName}</span>
                                  {brandTarget.sellerVerified && <BadgeCheck className="w-3 h-3 text-sky-600 shrink-0" />}
                                </button>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-emerald-600" />
                                  {prodPrep}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Layers className="w-3 h-3 text-amber-600" />
                                  {prodWeight}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Expandable Composition & Occasion Tagging */}
                          <div className="bg-[#FAF8F5] rounded-2xl p-3 border border-[#EFEAE2] space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-extrabold text-[#5B2E10] inline-flex items-center gap-1.5">
                                <Tag className="w-3 h-3" />
                                <span>Saqlash maqsadi: {activeOccasion}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedFavId(isExpanded ? null : p.id)}
                                className="text-[10px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                              >
                                {isExpanded ? "Yopish" : "Batafsil"}
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="space-y-2.5 pt-1 border-t border-amber-100/80 animate-fadeIn">
                                <p className="text-[11px] text-gray-600 leading-relaxed">{prodDesc}</p>

                                <div className="flex flex-wrap gap-1.5">
                                  {prodTags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#E7D5C3] text-gray-700"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>

                                <div>
                                  <span className="block text-[9.5px] font-bold text-gray-400 uppercase mb-1">
                                    Vaziyatni belgilang:
                                  </span>
                                  <div className="flex flex-wrap gap-1.5">
                                    {["Tug'ilgan kun", "VIP sovg'a", "Mehmondorchilik", "Oila uchun"].map((occ) => (
                                      <button
                                        key={occ}
                                        type="button"
                                        onClick={() => updateFavoriteOccasion(p.id, occ)}
                                        className={`px-2.5 py-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${
                                          activeOccasion === occ
                                            ? "bg-[#5B2E10] text-white"
                                            : "bg-white text-gray-600 border border-gray-200 hover:bg-amber-50"
                                        }`}
                                      >
                                        {occ}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <div>
                              <span className="block text-[9.5px] font-semibold text-gray-400">Narxi</span>
                              <span className="text-base font-black text-[#5B2E10] tabular-nums">
                                {p.price.toLocaleString()} so'm
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => addToCart(p.name, p.price, p.image, p.id)}
                              className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#5B2E10] to-[#7B4018] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm hover:brightness-105 active:scale-95 transition cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Savatga qo'shish</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-white rounded-[26px] p-6 border border-[#EADBC9] text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#6F3A17] flex items-center justify-center mx-auto border border-amber-200">
                      <Bookmark className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-black text-gray-900">
                      {savedItems.length === 0
                        ? "Tanlanganlar ro'yxati bo'sh"
                        : "Bu kategoriyada saqlanganlar topilmadi"}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {savedItems.length === 0
                        ? "Pastdagi tavsiyalardan yoki katalogdan yoqqan shirinliklarni saqlang."
                        : "Boshqa kategoriyani tanlab ko'ring."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (savedItems.length === 0) setActiveTab("search");
                        else setFavCategory("Barchasi");
                      }}
                      className="px-4 py-2 bg-[#6F3A17] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {savedItems.length === 0 ? "Katalogga o'tish" : "Barchasini ko'rsatish"}
                    </button>
                  </div>
                )}

                {/* Recommended Items to Bookmark */}
                {recommendedItems.length > 0 && (
                  <section className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between px-0.5">
                      <h3 className="text-xs font-black text-gray-900 uppercase tracking-wide">
                        Sizga ham yoqishi mumkin
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab("search")}
                        className="text-[11px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                      >
                        Barchasi
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {recommendedItems.map((rec) => {
                        const recBrand = resolveBrandForProduct(rec);
                        return (
                        <div
                          key={rec.id}
                          onClick={() => openProductPage(rec)}
                          className="bg-white rounded-[22px] p-3 border border-[#EADBC9] shadow-2xs flex flex-col justify-between space-y-2 cursor-pointer"
                        >
                          <div className="relative h-24 rounded-xl overflow-hidden">
                            <img
                              src={rec.image}
                              alt={rec.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleFavorite(rec.id);
                              }}
                              aria-label="Saqlash"
                              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 text-[#6F3A17] flex items-center justify-center shadow-xs hover:bg-amber-100 transition cursor-pointer"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div>
                            <h4 className="font-extrabold text-xs text-gray-900 truncate">{rec.name}</h4>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openRestaurantPortfolio(recBrand);
                              }}
                              className="mt-0.5 inline-flex items-center gap-1 max-w-full text-[10px] font-semibold text-[#6F3A17] hover:underline cursor-pointer"
                            >
                              {recBrand.sellerLogoUrl ? (
                                <img
                                  src={recBrand.sellerLogoUrl}
                                  alt={recBrand.sellerName}
                                  referrerPolicy="no-referrer"
                                  className="w-3.5 h-3.5 rounded-full object-cover shrink-0"
                                />
                              ) : (
                                <span className="w-3.5 h-3.5 rounded-full bg-[#5B2E10] text-amber-100 text-[7px] font-black flex items-center justify-center shrink-0">
                                  {getBrandInitials(recBrand.sellerName)}
                                </span>
                              )}
                              <span className="truncate">{recBrand.sellerName}</span>
                            </button>
                            <p className="text-[11px] font-black text-[#6F3A17] mt-0.5 tabular-nums">
                              {rec.price.toLocaleString()} so&apos;m
                            </p>
                          </div>
                        </div>
                        );
                      })}
                    </div>
                  </section>
                )}
              </div>
            );
          })()}

          {activeTab === "profile" && (
            <div className="px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Hidden File Input for Avatar Upload to Vercel Blob */}
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleBlobFileUpload(f, "avatar");
                  e.target.value = "";
                }}
              />

              {/* Profile Image Banner & Avatar */}
              <div className="animate-droplet-live relative overflow-hidden shadow-lg border-2 border-amber-200/55 bg-[#5B2E10] text-white p-5">
                <img src="/src/assets/images/hero_sweets_market_1796101392976.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/90 via-[#4A220A]/75 to-[#3D1C07]/55 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"></div>
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-3.5 min-w-0">
                    <div className="relative w-16 h-16 shrink-0">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-md">
                        <img
                          src={userAvatar}
                          alt={userName}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.dataset.fallbackApplied) {
                              img.dataset.fallbackApplied = "1";
                              img.src = DEFAULT_FOOD_IMAGE;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={isUploadingAvatar}
                        aria-label="Profil rasmini yuklash"
                        className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white text-[#5B2E10] shadow-md border border-amber-200 flex items-center justify-center cursor-pointer hover:bg-amber-50 transition"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-base tracking-tight text-white truncate">{userName}</h3>
                      <p className="text-[11px] text-amber-200 truncate">
                        {(() => {
                          const hasPhone = Boolean(userPhone && userPhone !== "Kiritilmagan");
                          const primaryContact = userEmail || (telegramUsername ? `@${telegramUsername}` : null);
                          if (primaryContact && hasPhone) return `${primaryContact} · ${userPhone}`;
                          if (primaryContact) return primaryContact;
                          return userPhone || "Kiritilmagan";
                        })()}
                      </p>
                      <span className="inline-flex items-center gap-1 mt-1 bg-white/25 text-[9px] font-bold px-2.5 py-0.5 rounded-full backdrop-blur-md">
                        <Crown className="w-3 h-3 text-amber-300" />
                        <span>
                          {isWentricConnected
                            ? "Wentric ID Tasdiqlangan"
                            : isTelegramVerified
                            ? "Telegram Tasdiqlangan VIP"
                            : "VIP Oltin Mijoz"}
                        </span>
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => openEditProfile("name")}
                    aria-label="Profilni tahrirlash"
                    className="w-9 h-9 rounded-2xl bg-white/20 hover:bg-white/30 text-white border border-white/25 flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>

                {isWentricConnected && wentricCode && (() => {
                  const digits = String(wentricCode).replace(/\D/g, "");
                  const label =
                    digits.length === 9
                      ? `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`
                      : digits;
                  if (!label) return null;
                  return (
                    <div className="relative z-10 mt-3 pt-3 border-t border-white/15 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div className="w-6 h-6 rounded-md bg-black ring-1 ring-white/20 overflow-hidden shrink-0">
                          <img
                            src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg"
                            alt="Wentric"
                            className="w-full h-full object-cover scale-125"
                          />
                        </div>
                        <span className="text-[10px] font-semibold uppercase tracking-wider text-amber-200/90">
                          Wentric ID:
                        </span>
                        <span className="text-[12.5px] font-extrabold tracking-[0.08em] text-white tabular-nums truncate">
                          {label}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(digits);
                          showToastMsg("Wentric ID nusxalandi");
                        }}
                        aria-label="Wentric ID ni nusxalash"
                        className="px-2.5 py-1 rounded-lg bg-white/15 hover:bg-white/25 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0"
                      >
                        <Copy className="w-3 h-3" />
                        <span>Nusxalash</span>
                      </button>
                    </div>
                  );
                })()}
              </div>

              {/* Primary Auth: Wentric ID */}
              {!isWentricConnected && (
                <WentricLoginButton
                  variant="mobile-card"
                  onSuccess={handleWentricAuthSuccess}
                  onError={(msg) => showToastMsg(msg)}
                />
              )}

              {/* Secondary Auth: Telegram */}
              {!isTelegramVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setTelegramAuthSession(null);
                    setShowTelegramAuthModal(true);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl bg-white hover:bg-sky-50/70 border border-[#E6DACB] text-[#3B1B0B] flex items-center justify-between cursor-pointer active:scale-[0.99] transition"
                >
                  <div className="flex items-center gap-3 text-left min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-[#23140B] truncate">
                        {isWentricConnected ? "Telegram hisobini ulash" : "Telegram orqali kirish"}
                      </h4>
                      <p className="text-[10px] text-[#6E5647] truncate">
                        {isWentricConnected
                          ? "Ixtiyoriy · buyurtma bildirishnomalari uchun"
                          : "Qo'shimcha usul · 6 xonali maxsus kod orqali"}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200/70 px-2.5 py-1 rounded-full shrink-0">
                    Ulash
                  </span>
                </button>
              )}


              {/* Partner Restaurant Owner Portal Card */}
              {(isRestaurantPartner || canAccessAdmin) && (
                <button
                  type="button"
                  onClick={openPartnerPortal}
                  className="w-full p-3.5 rounded-[22px] bg-white border-2 border-amber-300 text-[#5B2E10] shadow-xs flex items-center justify-between gap-3 cursor-pointer hover:bg-amber-50 transition"
                >
                  <div className="flex items-center gap-3 text-left min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 text-[#6F3A17] flex items-center justify-center shrink-0">
                      <Store className="w-4.5 h-4.5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black truncate">Restoran Arizalari Kabineti</h4>
                      <p className="text-[10px] text-gray-500 truncate">
                        AI tort buyurtmalariga yakuniy narx qo&apos;yish
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-[#5B2E10] text-white px-3 py-1.5 rounded-xl shrink-0">
                    Arizalar
                  </span>
                </button>
              )}

              {canAccessMarketing && (
                <button
                  type="button"
                  onClick={openMarketingPanel}
                  className="w-full p-4 rounded-[24px] bg-slate-900 text-white shadow-lg border border-slate-700 flex items-center justify-between gap-3 cursor-pointer hover:bg-slate-800 active:scale-[0.99] transition"
                >
                  <div className="flex items-center gap-3 text-left min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-400 text-slate-950 flex items-center justify-center shrink-0">
                      <Megaphone className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-black truncate">Marketing &amp; Growth Hub</h4>
                      <p className="text-[10px] text-slate-300 truncate">
                        Mahsulot analitikasi, bannerlar, promokod va Telegram kampaniya paneli
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-amber-400 text-slate-950 px-3 py-1.5 rounded-xl shrink-0 inline-flex items-center gap-1">
                    <span>Ochish</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </button>
              )}

              {/* Admin-Only Web Brauzer CRM Launch Card (Hidden from normal customers & guests) */}
              {canAccessAdmin && (
                <button
                  type="button"
                  onClick={openAdminPanel}
                  className="w-full p-4 rounded-[24px] bg-gradient-to-r from-[#291204] via-[#5B2E10] to-[#7B4018] text-white shadow-lg border border-amber-300/40 flex items-center justify-between gap-3 cursor-pointer hover:brightness-105 active:scale-[0.99] transition"
                >
                  <div className="flex items-center gap-3 text-left min-w-0">
                    <div className="w-10 h-10 rounded-2xl bg-amber-300 text-[#3D1C07] flex items-center justify-center shrink-0 shadow-xs">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h4 className="text-xs font-black truncate">Web Brauzer Admin Panel CRM</h4>
                        {isMasterAdmin && (
                          <span className="px-2 py-0.5 text-[9px] font-black uppercase bg-amber-300 text-[#3D1C07] rounded-full shrink-0">
                            Master
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-amber-100/90 truncate">
                        Passcode orqali kengaytirilgan CRM boshqaruv tizimini ochish
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-black bg-white text-[#5B2E10] px-3 py-1.5 rounded-xl shrink-0 inline-flex items-center gap-1 shadow-xs">
                    <span>Ochish</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                </button>
              )}

              {botUsername && (
                <a
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 text-xs font-bold flex items-center justify-center gap-2 hover:bg-sky-100 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>@{botUsername} Telegram Botni Ochish</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div style={{ animationDelay: "150ms" }} className="animate-droplet-live bg-white p-3 border border-amber-200/80 shadow-sm text-center">
                  <span className="block text-base font-black text-[#6F3A17] tabular-nums">{ordersList.length}</span>
                  <span className="text-[10px] font-semibold text-gray-500">Buyurtmalar</span>
                </div>
                <div style={{ animationDelay: "500ms" }} className="animate-droplet-live bg-white p-3 border border-amber-200/80 shadow-sm text-center">
                  <span className="block text-base font-black text-amber-600 tabular-nums">{bonusCoins.toLocaleString()}</span>
                  <span className="text-[10px] font-semibold text-gray-500">Bonus so'm</span>
                </div>
                <div style={{ animationDelay: "850ms" }} className="animate-droplet-live bg-white p-3 border border-amber-200/80 shadow-sm text-center">
                  <span className="block text-base font-black text-rose-500 tabular-nums">
                    {Object.values(favorites).filter(Boolean).length}
                  </span>
                  <span className="text-[10px] font-semibold text-gray-500">Sevimlilar</span>
                </div>
              </div>

              {/* VIP Cashback & Loyalty Progress Card */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-gray-900">
                        Sodiqlik darajasi: {ordersList.length >= 10 ? "VIP Platina" : "VIP Oltin"}
                      </h4>
                      <p className="text-[10px] text-gray-500">
                        Har bir xariddan {storeSettings.cashbackPercent}% cashback hisoblanadi
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold bg-amber-100 text-[#6F3A17] px-2.5 py-1 rounded-full tabular-nums">
                    {Math.min(100, ordersList.length * 10)}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-amber-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#6F3A17] to-amber-500 transition-all"
                    style={{ width: `${Math.min(100, Math.max(10, ordersList.length * 10))}%` }}
                  />
                </div>
                <p className="text-[10px] text-gray-500">
                  {ordersList.length >= 10
                    ? "Siz eng yuqori Platina darajasidasiz!"
                    : `Platina maqomi uchun yana ${Math.max(1, 10 - ordersList.length)} ta buyurtma qoldi.`}
                </p>
              </div>

              {/* Telegram Contact & Birthday Reminder Onboarding Trigger */}
              {(!userPhone || userPhone === "Kiritilmagan" || !userBirthDate || !onboardingCompleted) && (
                <div className="w-full p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-[#5B2E10] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openEditProfile("phone")}
                    className="flex items-center gap-2.5 text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <Phone className="w-4 h-4 shrink-0 text-[#5B2E10]" />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold truncate">
                        {!userPhone || userPhone === "Kiritilmagan"
                          ? "Kontakt raqamingizni kiriting"
                          : "Tug'ilgan kun va do'stlar eslatmalarini sozlash"}
                      </p>
                      <p className="text-[10px] text-[#6E5647] truncate">
                        Qo&apos;lda kiriting yoki Telegram Contact ulang
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOnboardingModal(true)}
                    className="text-[10px] font-black bg-[#5B2E10] text-white px-2.5 py-1.5 rounded-xl shrink-0 cursor-pointer"
                  >
                    Sozlash
                  </button>
                </div>
              )}

              {/* Shaxsiy Ma'lumotlar Kartasi */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-gray-900">Shaxsiy va kontakt ma&apos;lumotlar</h4>
                  <button
                    type="button"
                    onClick={() => openEditProfile("phone")}
                    className="text-[11px] font-bold text-[#6F3A17] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Tahrirlash</span>
                  </button>
                </div>
                <div className="space-y-1 text-xs">
                  <button
                    type="button"
                    onClick={() => openEditProfile("name")}
                    className="w-full flex items-center justify-between py-2 border-b border-gray-100 text-left cursor-pointer hover:bg-[#FAF6F0] rounded-lg px-1.5 transition"
                  >
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#6F3A17]" /> Ism:
                    </span>
                    <span className="font-bold text-gray-900 inline-flex items-center gap-1.5">
                      <span>{userName}</span>
                      <Pencil className="w-3 h-3 text-[#8A6D5B]" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditProfile("phone")}
                    className="w-full flex items-center justify-between py-2 border-b border-gray-100 text-left cursor-pointer hover:bg-[#FAF6F0] rounded-lg px-1.5 transition"
                  >
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#6F3A17]" /> Telefon:
                    </span>
                    <span className="font-bold text-[#5B2E10] tabular-nums inline-flex items-center gap-1.5">
                      <span>{userPhone}</span>
                      <Pencil className="w-3 h-3 text-[#8A6D5B]" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowAddressModal(true)}
                    className="w-full flex items-center justify-between py-2 border-b border-gray-100 text-left cursor-pointer hover:bg-[#FAF6F0] rounded-lg px-1.5 transition gap-2"
                  >
                    <span className="text-gray-500 flex items-center gap-1.5 shrink-0">
                      <MapPin className="w-3.5 h-3.5 text-[#6F3A17]" /> Manzil:
                    </span>
                    <span className="font-bold text-gray-900 truncate max-w-[60%] text-right inline-flex items-center gap-1.5">
                      <span className="truncate">{userAddress}</span>
                      <Pencil className="w-3 h-3 text-[#8A6D5B] shrink-0" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditProfile("birth")}
                    className="w-full flex items-center justify-between py-2 border-b border-gray-100 text-left cursor-pointer hover:bg-[#FAF6F0] rounded-lg px-1.5 transition"
                  >
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#6F3A17]" /> Tug&apos;ilgan kun:
                    </span>
                    <span className="font-bold text-gray-900 tabular-nums inline-flex items-center gap-1.5">
                      <span>{userBirthDate || "Kiritilmagan"}</span>
                      <Pencil className="w-3 h-3 text-[#8A6D5B]" />
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditProfile("flavor")}
                    className="w-full flex items-center justify-between py-2 text-left cursor-pointer hover:bg-[#FAF6F0] rounded-lg px-1.5 transition"
                  >
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#6F3A17]" /> Sevimli ta&apos;m:
                    </span>
                    <span className="font-bold text-gray-900 truncate max-w-[58%] text-right inline-flex items-center gap-1.5">
                      <span className="truncate">{favoriteFlavor || "Tanlanmagan"}</span>
                      <Pencil className="w-3 h-3 text-[#8A6D5B] shrink-0" />
                    </span>
                  </button>
                </div>
              </div>

              {/* Friends & Family Birthday Reminders */}
              <BirthdayRemindersCard
                variant="mobile"
                reminders={birthdayReminders}
                onAddReminder={handleAddBirthdayReminder}
                onDeleteReminder={handleDeleteBirthdayReminder}
                onOrderCakeForFriend={handleOrderCakeForFriend}
              />

              {/* Visual Cards Grid with Full Background Photos & Live Droplet Animation */}
              <div className="grid grid-cols-2 gap-3">
                {/* Card 1: Mening buyurtmalarim */}
                <div
                  onClick={() => setActiveTab("orders")}
                  style={{ animationDelay: "200ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_cake_birthday_1796101392891.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-white/90 text-[#6F3A17] flex items-center justify-center mb-3 shadow-xs">
                    <PackageOpen className="w-4 h-4" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Buyurtmalar</h4>
                    <p className="text-[10px] text-amber-100/85">Faol va tarix</p>
                  </div>
                </div>

                {/* Card 2: Sevimlilar */}
                <div
                  onClick={() => setActiveTab("favorites")}
                  style={{ animationDelay: "550ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_chocolates_1796101392911.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-amber-300 text-[#4D2409] flex items-center justify-center mb-3 shadow-xs">
                    <Bookmark className="w-4 h-4 fill-[#4D2409]" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Sevimlilar</h4>
                    <p className="text-[10px] text-amber-100/85">Saqlanganlar</p>
                  </div>
                </div>

                {/* Card 3: Yetkazib berish manzili */}
                <div
                  onClick={() => setShowAddressModal(true)}
                  style={{ animationDelay: "900ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_traditional_baklava_1796101393499.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-white/90 text-emerald-600 flex items-center justify-center mb-3 shadow-xs">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Manzil</h4>
                    <p className="text-[10px] text-amber-100/85 truncate">{userAddress}</p>
                  </div>
                </div>

                {/* Card 4: Promokod va Bonuslar */}
                <div
                  onClick={() => setShowPromoModal(true)}
                  style={{ animationDelay: "1250ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_gift_basket_1796101393052.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-white/90 text-indigo-600 flex items-center justify-center mb-3 shadow-xs">
                    <Ticket className="w-4 h-4" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Promokod</h4>
                    <p className="text-[10px] text-amber-100/85">Bonus olish</p>
                  </div>
                </div>
              </div>

              {/* To'lov usuli */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Wallet className="w-4 h-4 text-[#6F3A17]" />
                    <h4 className="text-xs font-black text-gray-900">Yagona to&apos;lov tizimi</h4>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-700">
                    {tolovgoConfigured ? "Faol" : "Ulangan"}
                  </span>
                </div>
                <div className="p-3 rounded-2xl bg-[#5B2E10] text-white space-y-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <CreditCard className="w-4 h-4 text-amber-200" />
                      <span className="text-xs font-extrabold">{UNIFIED_PAYMENT_METHOD}</span>
                    </div>
                    <span className="text-[10px] font-semibold text-amber-100">Asosiy tizim</span>
                  </div>
                  <p className="text-[10.5px] text-amber-100/90 leading-snug">
                    Ichida Payme, Click, Uzum Bank, Uzcard va Humo mavjud.
                  </p>
                </div>
              </div>

              {/* Bildirishnomalar va Do'kon Ma'lumotlari */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3">
                <h4 className="text-xs font-black text-gray-900">Bildirishnomalar va Xizmat</h4>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-800">Buyurtma holati xabarlari</p>
                      <p className="text-[10px] text-gray-500">Telegram orqali jonli xabardor bo'ling</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !notifyOrders;
                      setNotifyOrders(next);
                      patchProfileFields({ notifyOrders: next });
                    }}
                    aria-label="Buyurtma xabarlari"
                    className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                      notifyOrders ? "bg-[#6F3A17]" : "bg-gray-200"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        notifyOrders ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Gift className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-800">Aksiya va chegirmalar</p>
                      <p className="text-[10px] text-gray-500">Bayramona takliflarni birinchi bo'lib oling</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !notifyPromos;
                      setNotifyPromos(next);
                      patchProfileFields({ notifyPromos: next });
                    }}
                    aria-label="Aksiya xabarlari"
                    className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                      notifyPromos ? "bg-[#6F3A17]" : "bg-gray-200"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        notifyPromos ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="border-t border-gray-100 pt-3 grid grid-cols-2 gap-2.5 text-[11px]">
                  <div className="bg-[#FAF8F5] rounded-2xl p-2.5 border border-[#EFEAE2]">
                    <div className="flex items-center gap-1.5 font-extrabold text-[#5B2E10] mb-0.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Ish vaqti</span>
                    </div>
                    <p className="text-gray-600 font-medium">{storeSettings.workingHours}</p>
                  </div>
                  <div className="bg-[#FAF8F5] rounded-2xl p-2.5 border border-[#EFEAE2]">
                    <div className="flex items-center gap-1.5 font-extrabold text-[#5B2E10] mb-0.5">
                      <Headphones className="w-3.5 h-3.5" />
                      <span>Aloqa markazi</span>
                    </div>
                    <p className="text-gray-600 font-medium tabular-nums">{storeSettings.supportPhone}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>
                    {storeSettings.freeDeliveryThreshold.toLocaleString()} so'mdan yuqori buyurtmalarda yetkazib berish bepul
                  </span>
                </div>

                <div className="bg-[#FFFDF9] rounded-2xl p-3 border border-[#EADBC9] flex flex-col items-center text-center">
                  <img
                    src="/assets/aistudio/sweetmarket_logo_trimmed.png"
                    alt="SweetMarket - Shirinliklar dunyosi"
                    referrerPolicy="no-referrer"
                    className="h-11 w-auto object-contain"
                  />
                  <span className="text-[10px] font-semibold text-[#6F3A17]/80 mt-1.5">
                    {storeSettings.tagline}
                  </span>
                </div>
              </div>

              {/* Logout button */}
              <button
                onClick={handleLogout}
                className="w-full py-3 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold rounded-2xl transition cursor-pointer flex items-center justify-center space-x-2 shadow-xs"
              >
                <LogOut className="w-4 h-4" />
                <span>Hisobdan chiqish</span>
              </button>

              {/* Quiet Partner Onboarding & Legal Links at bottom */}
              <div className="text-center pt-1 space-y-2">
                <div className="flex items-center justify-center flex-wrap gap-4 text-[11px]">
                  <a
                    href="/hamkor-bolish"
                    className="font-semibold text-[#6E5647] hover:text-[#5B2E10] underline underline-offset-2"
                  >
                    Hamkor bo&apos;ling (Qandolatxonalar uchun)
                  </a>
                  <a
                    href="/group"
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                      e.preventDefault();
                      openGroupPage(null);
                    }}
                    className="font-semibold text-[#6E5647] hover:text-[#5B2E10] underline underline-offset-2"
                  >
                    Jamoa (Wentric)
                  </a>
                </div>
                <div className="flex items-center justify-center gap-4 text-[11px]">
                  <a
                    href="/privacy"
                    onClick={(e) => openLegalDocPage("privacy", e)}
                    className="font-semibold text-[#6E5647] hover:text-[#5B2E10] underline underline-offset-2 cursor-pointer"
                  >
                    Maxfiylik siyosati
                  </a>
                  <a
                    href="/offer"
                    onClick={(e) => openLegalDocPage("offer", e)}
                    className="font-semibold text-[#6E5647] hover:text-[#5B2E10] underline underline-offset-2 cursor-pointer"
                  >
                    Ommaviy oferta
                  </a>
                </div>
              </div>
            </div>
          )}

          {activeTab === "product_detail" && activeDetailProduct && (
            <ProductDetailView
              product={activeDetailProduct}
              restaurant={activeDetailRestaurant}
              allProducts={productsList}
              reviewsList={reviewsList}
              storeSettings={storeSettings}
              readyCakeRequests={readyCakeRequestsList}
              defaultPhone={deliveryPhone || userPhone}
              defaultAddress={userAddress}
              onSubmitReadyCakeRequest={handleSubmitReadyCakeRequest}
              onConfirmReadyCakeDelivery={handleConfirmReadyCakeDelivery}
              isDesktop={false}
              isFavorite={Boolean(favorites[activeDetailProduct.id])}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              cakeInscription={cakeInscription}
              setCakeInscription={setCakeInscription}
              birthdayExtras={birthdayExtras}
              toggleBirthdayExtra={toggleBirthdayExtra}
              birthdayExtrasTotal={birthdayExtrasSummary.totalAmount}
              onAddToCart={async (prod, qty) => {
                if (cakeInscription.trim() || birthdayExtras.length > 0) {
                  setShowCartBirthdayExtras(true);
                }
                await addToCart(prod.name, prod.price, prod.image, prod.id, { quantity: qty });
              }}
              onBack={handleNavigateBack}
              onOpenRestaurantPortfolio={openRestaurantPortfolio}
              onSelectProduct={openProductPage}
            />
          )}

          {activeTab === "store_portfolio" && activePortfolioRestaurant && (
            <RestaurantPortfolioView
              restaurant={activePortfolioRestaurant}
              productsList={productsList}
              reviewsList={reviewsList}
              categoriesList={categoriesList}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              onSelectProduct={openProductPage}
              onAddToCart={async (prod) => {
                await addToCart(prod.name, prod.price, prod.image, prod.id);
              }}
              onOrderAiCakeHere={handleOrderAiCakeAtStore}
              onBack={handleNavigateBack}
              isDesktop={false}
              customDomainMode={Boolean(
                customDomainTenant &&
                  activePortfolioRestaurant &&
                  Number(activePortfolioRestaurant.id) === Number(customDomainTenant.id)
              )}
              onOpenPartnerCabinet={customDomainTenant ? openCustomDomainCabinet : undefined}
            />
          )}
        </div>

        {/* Pinned Bottom Navigation: Bosh sahifa | Search | Tort yaratish (AI) | Savat | Profil */}
        {!isKeyboardOpen && (
          <div className="shrink-0 relative z-30 px-3 sm:px-4 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-5 bg-gradient-to-t from-[#FAF8F5] via-[#FAF8F5]/95 to-transparent">
            <nav className="relative z-10 overflow-hidden bg-[#4D2409] px-1.5 sm:px-2 pt-1.5 pb-1.5 sm:pb-2 rounded-[30px] border border-amber-200/55 ring-1 ring-white/25 shadow-[0_14px_35px_rgba(61,28,7,0.45)] flex flex-col gap-1.5">
              {/* Navbar Background Image, Frosted Cocoa Overlay & Stationary Glossy Sheen */}
              <img
                src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-65 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#3D1C07]/80 via-[#5B2E10]/65 to-[#3D1C07]/80 backdrop-blur-[2px] pointer-events-none"></div>
              <div className="absolute inset-x-5 top-0.5 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
              <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-amber-100/40 to-transparent pointer-events-none"></div>

              {/* Trimmed Transparent Brand Mark Directly Over Glossy Cocoa Background */}
              <button
                type="button"
                onClick={() => setActiveTab("home")}
                aria-label="SweetMarket bosh sahifa"
                className="relative z-10 mx-auto pt-0.5 flex items-center justify-center active:scale-95 transition cursor-pointer"
              >
                <img
                  src="/assets/aistudio/sweetmarket_logo_navbar.png"
                  alt="SweetMarket"
                  referrerPolicy="no-referrer"
                  className="h-4.5 w-auto object-contain opacity-95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)]"
                />
              </button>

              <div className="relative z-10 grid grid-cols-5 items-center gap-1 sm:gap-1.5">

              {/* 1. Bosh sahifa */}
              <button
                onClick={() => navigateStorefrontTab("home")}
                aria-label="Asosiy"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "home"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <Home className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Asosiy</span>
              </button>

              {/* 2. Search */}
              <button
                onClick={() => navigateStorefrontTab("search")}
                aria-label="Qidirish"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "search"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Qidirish</span>
              </button>

              {/* 3. Tort yaratish (AI) */}
              <button
                onClick={() => navigateStorefrontTab("ai_cake")}
                aria-label="AI Tort"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "ai_cake"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <BrainCircuit className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">AI Tort</span>
              </button>

              {/* 4. Savat */}
              <button
                onClick={() => setActiveTab("cart")}
                aria-label="Savatcha"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "cart"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <div className="relative inline-flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  {cartCount > 0 && (
                    <span className="w-4 h-4 bg-rose-500 text-white rounded-full text-[9px] font-bold flex items-center justify-center absolute -top-1.5 -right-2.5 shadow-xs tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Savat</span>
              </button>

              {/* 5. Profil */}
              <button
                onClick={() => setActiveTab("profile")}
                aria-label="Profil"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "profile"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <User className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Profil</span>
              </button>
              </div>
            </nav>
          </div>
        )}

        {/* Mobile Frame Home Indicator Line */}
        <div className="hidden sm:block absolute bottom-1.5 left-1/2 -translate-x-1/2 w-36 h-[4.5px] bg-black/85 rounded-full z-40 pointer-events-none"></div>
      </main>
    </div>
      )}

      {/* Shared Verified Customer Order Review Modal */}
      {reviewModalOrder && (
        <div
          onClick={() => setReviewModalOrder(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-[28px] p-5 shadow-2xl border border-[#EADBC9] space-y-4 animate-slideUp"
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-black text-gray-900">
                  Buyurtmani baholash
                </h3>
                <p className="text-xs text-gray-500 font-mono">{reviewModalOrder.orderNumber}</p>
              </div>
              <button
                type="button"
                onClick={() => setReviewModalOrder(null)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-center gap-2 py-2">
              {[1, 2, 3, 4, 5].map((starVal) => (
                <button
                  key={starVal}
                  type="button"
                  onClick={() => setReviewRating(starVal)}
                  className="p-1.5 rounded-xl hover:bg-amber-50 cursor-pointer transition"
                  aria-label={`${starVal} yulduz`}
                >
                  <Star
                    className={`w-7 h-7 ${
                      starVal <= reviewRating
                        ? "text-amber-500 fill-amber-500"
                        : "text-gray-300"
                    }`}
                  />
                </button>
              ))}
            </div>

            <div>
              <label className="block text-xs font-bold text-gray-700 mb-1">
                Taassurot va izohingiz (ixtiyoriy)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Ta'mi, bezagi va yetkazib berish haqida yozing..."
                className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs"
              />
            </div>

            <button
              type="button"
              disabled={isSubmittingReview}
              onClick={handleSubmitOrderReview}
              className="w-full py-3 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-60"
            >
              {isSubmittingReview ? "Saqlanmoqda..." : "Bahoni Yuborish"}
            </button>
          </div>
        </div>
      )}

      {/* Conversational AI Gift Shopping Assistant */}
      <GiftAssistantChat
        isOpen={isGiftChatOpen}
        onClose={() => setIsGiftChatOpen(false)}
        messages={giftChatMessages}
        setMessages={setGiftChatMessages}
        isDesktop={isDesktop}
        cartCount={cartCount}
        cartSubtotal={cartSubtotal}
        authToken={authToken}
        onOpenProduct={(product) => {
          setIsGiftChatOpen(false);
          openProductPage(product);
        }}
        onAddToCart={async (product) => {
          await addToCart(product.name, product.price, product.image, product.id);
        }}
        onGoToCheckout={() => {
          setIsGiftChatOpen(false);
          if (isDesktop) {
            setDesktopCartSignal((v) => v + 1);
          } else {
            setActiveTab("cart");
          }
        }}
        onOpenAiCakeStudio={(prefill) => {
          setIsGiftChatOpen(false);
          if (prefill?.occasion) setCakeOccasion(prefill.occasion);
          if (prefill?.recipient) setAiTargetRecipient(prefill.recipient);
          if (prefill?.gender) setAiTargetGender(prefill.gender);
          setActiveTab("ai_cake");
        }}
      />
    </>
  );
}
