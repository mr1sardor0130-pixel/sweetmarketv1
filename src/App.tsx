import React, { useEffect, useRef, useState } from "react";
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
} from "lucide-react";
import AdminPanel from "./components/AdminPanel";
import CakeDesignerPreview from "./components/CakeDesignerPreview";
import DesktopStorefront from "./components/DesktopStorefront";
import PartnerPortal from "./components/PartnerPortal";
import {
  AI_CAKE_CATEGORIES,
  AI_CAKE_SIZES,
  ALLOWED_ONLINE_PAYMENTS,
  BIRTHDAY_EXTRAS,
  BIRTHDAY_INSCRIPTION_PRESETS,
  CAKE_FILLINGS,
  CAKE_SHAPES,
  CAKE_SWEETNESS_LEVELS,
  computeBirthdayExtrasSummary,
  computeCakeVolumeAndWeight,
  DIMENSION_PRESETS,
  INSCRIPTION_COLORS,
  normalizeOnlinePaymentMethod,
  validateConfectioneryPrompt,
} from "./lib/cakeRules";
import { useAdaptiveViewport } from "./utils/useAdaptiveViewport";
import type {
  ActiveCheckoutPromo,
  AiCakeRecord,
  BannerItem,
  CartEntry,
  CategoryItem,
  MediaFileRecord,
  OrderEntry,
  PartnerRestaurant,
  Product,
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

const RESERVED_TOP_SLUGS = new Set([
  "admin",
  "api",
  "assets",
  "src",
  "public",
  "index.html",
  "favicon.ico",
  "robots.txt",
  "sitemap.xml",
]);

function getPartnerSlugFromLocation(): string | null {
  if (typeof window === "undefined") return null;
  if (isAdminLocation()) return null;
  const rawPath = window.location.pathname.replace(/\/+$/, "");
  if (!rawPath || rawPath === "/") return null;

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

export default function App() {
  const { isDesktop, isCompactHeight, isKeyboardOpen } = useAdaptiveViewport();
  const [isAdminMode, setIsAdminMode] = useState<boolean>(isAdminLocation);
  const [partnerSlug, setPartnerSlug] = useState<string | null>(getPartnerSlugFromLocation);
  const [activeTab, setActiveTab] = useState<string>("home");
  const [isBootstrapping, setIsBootstrapping] = useState<boolean>(true);
  const [dbConnected, setDbConnected] = useState<boolean>(true);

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
  });

  const [cartItemsList, setCartItemsList] = useState<CartEntry[]>([]);
  const [ordersList, setOrdersList] = useState<OrderEntry[]>([]);
  const [favorites, setFavorites] = useState<{ [key: string]: boolean }>({});
  const [favCategory, setFavCategory] = useState<string>("Barchasi");
  const [favSort, setFavSort] = useState<"default" | "price_asc" | "price_desc" | "rating">("default");
  const [favOccasionTags, setFavOccasionTags] = useState<{ [key: string]: string }>({});
  const [expandedFavId, setExpandedFavId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Barchasi");
  const [orderFilter, setOrderFilter] = useState<"all" | "active" | "done">("all");
  const [showAddressModal, setShowAddressModal] = useState<boolean>(false);
  const [showPromoModal, setShowPromoModal] = useState<boolean>(false);
  const [showTelegramAuthModal, setShowTelegramAuthModal] = useState<boolean>(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // Auth & Profile state (session token in React memory + HttpOnly signed sw_session cookie)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const authTokenRef = useRef<string | null>(null);
  const hasCookieSessionRef = useRef<boolean>(false);
  const guestSessionPromiseRef = useRef<Promise<string | null> | null>(null);

  const [isTelegramVerified, setIsTelegramVerified] = useState<boolean>(false);
  const [canAccessAdmin, setCanAccessAdmin] = useState<boolean>(false);
  const [isMasterAdmin, setIsMasterAdmin] = useState<boolean>(false);
  const [isRestaurantPartner, setIsRestaurantPartner] = useState<boolean>(false);
  const [telegramUsername, setTelegramUsername] = useState<string | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [telegramAuthSession, setTelegramAuthSession] = useState<TelegramAuthSessionUI | null>(null);
  const [telegramAuthPhoneInput, setTelegramAuthPhoneInput] = useState<string>("");
  const [isCreatingAuthCode, setIsCreatingAuthCode] = useState<boolean>(false);

  const [userName, setUserName] = useState<string>("Mehmon");
  const [userPhone, setUserPhone] = useState<string>("Kiritilmagan");
  const [userAddress, setUserAddress] = useState<string>("Toshkent sh., Amir Temur ko'chasi 15-uy");
  const [userBirthDate, setUserBirthDate] = useState<string>("");
  const [favoriteFlavor, setFavoriteFlavor] = useState<string>("Belgiya shokoladi");
  const [paymentMethod, setPaymentMethod] = useState<string>("TolovGo (Click · Payme · Uzum)");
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
  const [isPlacingOrder, setIsPlacingOrder] = useState<boolean>(false);
  const [userAvatar, setUserAvatar] = useState<string>(DEFAULT_FOOD_IMAGE);
  const [bonusCoins, setBonusCoins] = useState<number>(0);
  const [promoCodeInput, setPromoCodeInput] = useState<string>("");
  const [isRedeemingPromo, setIsRedeemingPromo] = useState<boolean>(false);
  const [activeCheckoutPromo, setActiveCheckoutPromo] = useState<ActiveCheckoutPromo | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);

  const [editNameInput, setEditNameInput] = useState<string>("");
  const [editPhoneInput, setEditPhoneInput] = useState<string>("");
  const [editAddressInput, setEditAddressInput] = useState<string>("");
  const [editBirthInput, setEditBirthInput] = useState<string>("");
  const [editFlavorInput, setEditFlavorInput] = useState<string>("");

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
  const [selectedQuoteRestaurantId, setSelectedQuoteRestaurantId] = useState<number | null>(null);
  const [quoteRequestNote, setQuoteRequestNote] = useState<string>("");
  const [isSubmittingQuoteId, setIsSubmittingQuoteId] = useState<number | null>(null);

  // Guides, Mobile Quick Product Customizer & Gemini AI Confectionery Advisor
  const [showHomeGuide, setShowHomeGuide] = useState<boolean>(false);
  const [showStudioGuide, setShowStudioGuide] = useState<boolean>(false);
  const [showCartGuide, setShowCartGuide] = useState<boolean>(false);
  const [selectedMobileProduct, setSelectedMobileProduct] = useState<Product | null>(null);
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

  useEffect(() => {
    authTokenRef.current = authToken;
  }, [authToken]);

  useEffect(() => {
    const onPopState = () => {
      setIsAdminMode(isAdminLocation());
      setPartnerSlug(getPartnerSlugFromLocation());
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const openAdminPanel = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/admin");
    }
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

  const exitPartnerPortal = () => {
    if (typeof window !== "undefined") {
      window.history.pushState({}, "", "/");
    }
    setPartnerSlug(null);
    fetchBootstrap(authTokenRef.current);
  };

  const hasCustomAiCakeInCart = cartItemsList.some((item) => Boolean(item.aiCakeId));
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
  const deliveryFee =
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
  const serviceFee =
    cartSubtotal === 0
      ? 0
      : Math.min(
          storeSettings.serviceFeeMax,
          Math.round((cartSubtotal * storeSettings.serviceFeePercent) / 100)
        );
  const appliedBonus = useBonusInCart ? Math.min(bonusCoins, Math.floor(cartSubtotal * 0.5)) : 0;
  const promoDiscountAmount =
    activeCheckoutPromo && cartSubtotal >= activeCheckoutPromo.minOrderAmount
      ? activeCheckoutPromo.discountType === "percent"
        ? Math.round((cartSubtotal * activeCheckoutPromo.value) / 100)
        : Math.min(cartSubtotal, activeCheckoutPromo.value)
      : 0;
  const discountedSubtotal = Math.max(0, cartSubtotal - appliedBonus - promoDiscountAmount);
  const cartTotal = discountedSubtotal + deliveryFee + serviceFee;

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
    if (user.firstName) setUserName(user.firstName);
    if (user.phone) setUserPhone(user.phone);
    else setUserPhone("Kiritilmagan");
    if (user.address) setUserAddress(user.address);
    if (user.birthDate) setUserBirthDate(user.birthDate);
    if (user.favoriteFlavor) setFavoriteFlavor(user.favoriteFlavor);
    if (user.preferredPayment) setPaymentMethod(normalizeOnlinePaymentMethod(user.preferredPayment));
    if (typeof user.notifyOrders === "boolean") setNotifyOrders(user.notifyOrders);
    if (typeof user.notifyPromos === "boolean") setNotifyPromos(user.notifyPromos);
    if (user.photoUrl) setUserAvatar(user.photoUrl);
    if (user.telegramUsername) setTelegramUsername(user.telegramUsername);
    if (typeof user.bonusCoins === "number") setBonusCoins(user.bonusCoins);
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
      const res = await fetch("/api/bootstrap", { headers, credentials: "include" });
      if (!res.ok) return;
      const data = await res.json();
      setDbConnected(Boolean(data.dbConnected));
      setCanAccessAdmin(Boolean(data.canAccessAdmin));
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

      const mappedProducts: Product[] = Array.isArray(data.products)
        ? data.products.map((p: any) => ({
            id: String(p.id),
            name: p.name,
            category: p.category,
            price: Number(p.price),
            rating: Number(p.rating || 4.9),
            image: p.imageUrl || CATEGORY_DEFAULT_IMAGES[p.category] || DEFAULT_FOOD_IMAGE,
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
        setAiCakesList(data.aiCakes);
      }

      if (Array.isArray(data.mediaFiles)) {
        setUploadedMediaFiles(data.mediaFiles);
        const validIds = new Set(data.mediaFiles.map((m: MediaFileRecord) => Number(m.id)));
        setOrderAttachmentIds((prev) => prev.filter((id) => validIds.has(id)));
      } else {
        setUploadedMediaFiles([]);
      }
    } catch {
      setDbConnected(false);
    } finally {
      setIsBootstrapping(false);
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

    const init = async () => {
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
            setIsMasterAdmin(Boolean(authData.isMasterAdmin));
            await fetchBootstrap(authData.token);
            return;
          }
        } catch {
          // Fall through to standard bootstrap
        }
      }
      await fetchBootstrap(null);
    };

    init();
  }, []);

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
        if (data.status === "verified" && data.token && data.user) {
          applyAuthenticatedUser(data.user, data.token);
          setCanAccessAdmin(Boolean(data.canAccessAdmin));
          setIsMasterAdmin(Boolean(data.isMasterAdmin));
          setShowTelegramAuthModal(false);
          setTelegramAuthSession(null);
          showToastMsg("Telegram orqali muvaffaqiyatli kirdingiz!");
          await fetchBootstrap(data.token);
        }
      } catch {
        // Retry on next interval
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [showTelegramAuthModal, telegramAuthSession]);

  const startTelegramAuthCode = async () => {
    setIsCreatingAuthCode(true);
    try {
      const res = await fetch("/api/auth/telegram-code/create", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Requested-With": "XMLHttpRequest" },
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
    extra?: { aiCakeId?: number; reorderOrderId?: number }
  ) => {
    const tempId = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const snapshotPrev = cartItemsList;
    setCartItemsList((prev) => {
      const idx = prev.findIndex((i) => i.name === productName);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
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
          quantity: 1,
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

  const openEditProfile = () => {
    setEditNameInput(userName);
    setEditPhoneInput(userPhone === "Kiritilmagan" ? "" : userPhone);
    setEditAddressInput(userAddress);
    setEditBirthInput(userBirthDate);
    setEditFlavorInput(favoriteFlavor);
    setShowEditProfileModal(true);
  };

  const patchProfileFields = async (patch: Record<string, unknown>) => {
    const token = await ensureSessionToken();
    if (!token) return;
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: buildAuthHeaders(token),
        credentials: "include",
        body: JSON.stringify(patch),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.user) applyAuthenticatedUser(data.user);
      }
    } catch {
      // Keep local update
    }
  };

  const saveProfileChanges = async () => {
    const nextName = editNameInput.trim() || userName;
    const nextPhone = editPhoneInput.trim() || "Kiritilmagan";
    const nextAddress = editAddressInput.trim() || userAddress;
    const nextBirth = editBirthInput.trim();
    const nextFlavor = editFlavorInput.trim();

    setUserName(nextName);
    setUserPhone(nextPhone);
    setUserAddress(nextAddress);
    setUserBirthDate(nextBirth);
    setFavoriteFlavor(nextFlavor);

    await patchProfileFields({
      firstName: nextName,
      phone: editPhoneInput.trim() || undefined,
      address: nextAddress,
      birthDate: nextBirth,
      favoriteFlavor: nextFlavor,
    });

    setShowEditProfileModal(false);
    showToastMsg("Profil ma'lumotlari Neon bazasiga saqlandi!");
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

      if (data.user?.bonusCoins !== undefined) {
        setBonusCoins(Number(data.user.bonusCoins));
      }

      if (data.addedBonus > 0) {
        showToastMsg(`Tabriklaymiz! +${Number(data.addedBonus).toLocaleString()} so'm bonus qo'shildi!`);
      } else if (data.promo) {
        setActiveCheckoutPromo({
          code: data.promo.code,
          title: data.promo.title,
          discountType: data.promo.discountType,
          value: Number(data.promo.value),
          minOrderAmount: Number(data.promo.minOrderAmount || 0),
        });
        showToastMsg(`"${data.promo.code}" chegirma kodi savatchaga biriktirildi!`);
      }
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
          prompt: customCakePrompt,
          inscriptionText: cakeInscription,
          birthdayExtras,
          model: selectedAiModel,
          referenceImageBase64: refImageBase64,
          referenceMimeType: refImageMime,
          referenceImageUrl: safeRefUrl,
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
      setSelectedQuoteRestaurantId(createdRecord.matchedRestaurantId ?? restaurantsList[0]?.id ?? null);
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

  const handleCheckTolovGoStatus = async (orderNumber: string) => {
    setCheckingPaymentOrder(orderNumber);
    try {
      const token = await ensureSessionToken();
      if (!token) return;
      const res = await fetch(
        `/api/payments/tolovgo/status/${encodeURIComponent(orderNumber)}`,
        { headers: buildAuthHeaders(token, false), credentials: "include" }
      );
      const data = await res.json();
      if (res.ok) {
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
        showToastMsg(
          data.paymentStatus === "paid"
            ? `${orderNumber} to'lovi TolovGo orqali tasdiqlandi!`
            : "To'lov hali tasdiqlanmadi. TolovGo havolasi orqali to'lang."
        );
      }
    } catch {
      showToastMsg("To'lov holatini tekshirib bo'lmadi.");
    } finally {
      setCheckingPaymentOrder(null);
    }
  };

  const handlePlaceOrder = async () => {
    if (!cartItemsList.length || isPlacingOrder) {
      if (!cartItemsList.length) showToastMsg("Savatcha bo'sh");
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
          phone: userPhone !== "Kiritilmagan" ? userPhone : "",
          paymentMethod: normalizeOnlinePaymentMethod(paymentMethod),
          deliverySpeed,
          scheduledDate: deliverySpeed === "scheduled" ? scheduledDate : undefined,
          scheduledTimeSlot: deliverySpeed === "scheduled" ? scheduledTimeSlot : undefined,
          useBonus: useBonusInCart,
          promoCode: activeCheckoutPromo?.code || undefined,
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

      if (data.order) {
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
            paymentMethod: data.order.paymentMethod || normalizeOnlinePaymentMethod(paymentMethod),
            paymentStatus: data.order.paymentStatus || "pending",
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
      }

      const giftAmt = Number(data.pickupBonusAwarded || 0);
      showToastMsg(
        data.payUrl
          ? "Buyurtma yaratildi! TolovGo orqali onlayn to'lovni yakunlang."
          : giftAmt > 0
          ? `Buyurtma qabul qilindi! O'zim olib ketaman bonusi: +${giftAmt.toLocaleString()} so'm sovg'a qo'shildi!`
          : "Buyurtma muvaffaqiyatli yaratildi!"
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
    } catch {
      showToastMsg("Buyurtma yuborishda tarmoq xatosi");
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const filteredProducts = productsList.filter((p) => {
    const matchesCat = selectedCategory === "Barchasi" || p.category === selectedCategory;
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.seller.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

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
    setCanAccessAdmin(false);
    setIsMasterAdmin(false);
    setIsRestaurantPartner(false);
    setTelegramUsername(null);
    setUserName("Mehmon");
    setUserPhone("Kiritilmagan");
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

  if (isAdminMode) {
    return <AdminPanel onExitAdmin={exitAdminPanel} initialStorefrontToken={authToken} />;
  }

  if (partnerSlug) {
    return <PartnerPortal slug={partnerSlug} onExitPortal={exitPartnerPortal} />;
  }

  return (
    <>
      {/* Shared Global Toast Notification */}
      {toast && (
        <div className="fixed top-5 left-1/2 -translate-x-1/2 z-[60] bg-[#5B2E10] text-white px-5 py-2.5 rounded-2xl shadow-xl text-xs font-bold flex items-center space-x-2 border border-white/20 backdrop-blur-md">
          <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* Shared Address Modal */}
      {showAddressModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-gray-900">Yetkazib berish manzili</h3>
              </div>
              <button
                onClick={() => setShowAddressModal(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">Manzilingizni kiriting</label>
                <input
                  type="text"
                  value={userAddress}
                  onChange={(e) => setUserAddress(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold"
                />
              </div>
              <button
                onClick={async () => {
                  await patchProfileFields({ address: userAddress });
                  setShowAddressModal(false);
                  showToastMsg("Manzil Neon bazasiga saqlandi!");
                }}
                className="w-full py-3 bg-[#6F3A17] text-white font-bold text-xs rounded-xl cursor-pointer"
              >
                Saqlash
              </button>
            </div>
          </div>
        </div>
      )}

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
                        {q.referenceImageUrl && (
                          <div className="mt-1.5 flex items-center gap-2">
                            <img
                              src={q.referenceImageUrl}
                              alt="Mijoz namunasi"
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover border border-amber-200"
                            />
                            <a
                              href={q.referenceImageUrl}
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
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100 max-h-[85vh] overflow-y-auto no-scrollbar">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#6F3A17] flex items-center justify-center border border-amber-200">
                  <Pencil className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-gray-900">Profilni tahrirlash</h3>
              </div>
              <button
                onClick={() => setShowEditProfileModal(false)}
                aria-label="Yopish"
                className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">To&apos;liq ism</label>
                <input
                  type="text"
                  value={editNameInput}
                  onChange={(e) => setEditNameInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Telefon raqam</label>
                <input
                  type="tel"
                  value={editPhoneInput}
                  onChange={(e) => setEditPhoneInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-gray-700 mb-1">Asosiy manzil</label>
                <input
                  type="text"
                  value={editAddressInput}
                  onChange={(e) => setEditAddressInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Tug&apos;ilgan kun</label>
                  <input
                    type="text"
                    value={editBirthInput}
                    onChange={(e) => setEditBirthInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Sevimli ta&apos;m</label>
                  <input
                    type="text"
                    value={editFlavorInput}
                    onChange={(e) => setEditFlavorInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={saveProfileChanges}
                className="w-full mt-2 py-3 bg-[#6F3A17] hover:bg-[#5B2E10] text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
              >
                O&apos;zgarishlarni saqlash
              </button>
            </div>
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
                  placeholder="Masalan: SWEET20 yoki VIP50"
                  value={promoCodeInput}
                  onChange={(e) => setPromoCodeInput(e.target.value)}
                  className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold uppercase"
                />
                <p className="text-[10.5px] text-gray-500 mt-1.5">
                  Mavjud kodlar bazada tekshiriladi (masalan: <span className="font-bold text-[#6F3A17]">VIP50</span>, <span className="font-bold text-[#6F3A17]">SWEET20</span>).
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

      {/* Shared Telegram Special Numeric Auth Modal */}
      {showTelegramAuthModal && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white w-full max-w-md rounded-[30px] p-5 shadow-2xl animate-slideUp border border-sky-100 max-h-[85vh] overflow-y-auto no-scrollbar">
            <div className="flex justify-between items-center mb-4">
              <div className="flex items-center space-x-2">
                <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center">
                  <Send className="w-4 h-4" />
                </div>
                <h3 className="text-base font-black text-gray-900">Telegram orqali kirish</h3>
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
                <p className="text-xs text-gray-600 leading-relaxed">
                  Telefon raqamingizni kiriting va maxsus 6 xonali Telegram tasdiqlash kodini oling.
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
                  className="w-full py-3.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-2xl shadow-md transition cursor-pointer disabled:opacity-60"
                >
                  {isCreatingAuthCode ? "Kod yaratilmoqda..." : "Maxsus 6 Xonali Kod Olish"}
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

                {telegramAuthSession.deepLink && (
                  <a
                    href={telegramAuthSession.deepLink}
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

      {/* Mobile Product Quick Customizer Modal (Ready Cake Inscription + Birthday Extras) */}
      {selectedMobileProduct && (
        <div
          onClick={() => setSelectedMobileProduct(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full max-w-md rounded-t-[28px] sm:rounded-[28px] shadow-2xl border border-[#EADBC9] max-h-[88vh] overflow-y-auto no-scrollbar animate-slideUp"
          >
            <div className="relative h-48 bg-[#FAF6F0]">
              <img
                src={selectedMobileProduct.image}
                alt={selectedMobileProduct.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedMobileProduct(null)}
                aria-label="Yopish"
                className="absolute top-3 right-3 w-8 h-8 rounded-full bg-white/90 text-[#3B1B0B] flex items-center justify-center shadow-sm cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] flex items-center gap-1">
                  <span>{selectedMobileProduct.category} · {selectedMobileProduct.seller}</span>
                  {selectedMobileProduct.sellerVerified && (
                    <BadgeCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  )}
                </p>
                <h3 className="text-lg font-black text-gray-900 mt-1">{selectedMobileProduct.name}</h3>
                <p className="text-xs text-gray-600 mt-1 tabular-nums">
                  {selectedMobileProduct.rating} ★ · {selectedMobileProduct.weight || "1.0 kg"} ·{" "}
                  {selectedMobileProduct.prepTime || `${storeSettings.readyCakeMinMinutes ?? 45} daqiqa`}
                </p>
                {selectedMobileProduct.description && (
                  <p className="text-xs text-gray-600 leading-relaxed mt-2">
                    {selectedMobileProduct.description}
                  </p>
                )}
              </div>

              <div className="bg-[#FAF8F5] border border-[#EADBC9] rounded-2xl p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-extrabold text-[#5B2E10]">
                    Tort ustiga ism / tabrik yozuvi (ixtiyoriy)
                  </label>
                  <span className="text-[10px] text-gray-500 tabular-nums">
                    {cakeInscription.length}/40
                  </span>
                </div>
                <input
                  type="text"
                  maxLength={40}
                  value={cakeInscription}
                  onChange={(e) => setCakeInscription(e.target.value)}
                  placeholder="Masalan: Aziza 25 yosh! yoki Tug'ilgan kuning bilan!"
                  className="w-full bg-white border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs font-medium"
                />
                <div className="flex flex-wrap gap-1.5">
                  {BIRTHDAY_INSCRIPTION_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCakeInscription(preset)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-semibold border transition cursor-pointer ${
                        cakeInscription === preset
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-white text-[#5B2E10] border-[#E7D5C3] hover:bg-amber-50"
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>

                <div className="pt-1 border-t border-[#EADBC9]">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10.5px] font-bold text-gray-700">
                      Bayram qo&apos;shimchalari (sham, otkritka...)
                    </span>
                    {birthdayExtrasSummary.totalAmount > 0 && (
                      <span className="text-[10.5px] font-extrabold text-[#6F3A17] tabular-nums">
                        +{birthdayExtrasSummary.totalAmount.toLocaleString()} so&apos;m
                      </span>
                    )}
                  </div>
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
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-gray-100 gap-3">
                <div>
                  <span className="block text-[10px] font-bold uppercase text-gray-400">Narxi</span>
                  <span className="text-base font-black text-[#5B2E10] tabular-nums">
                    {(
                      selectedMobileProduct.price +
                      (birthdayExtrasSummary.totalAmount > 0 ? birthdayExtrasSummary.totalAmount : 0)
                    ).toLocaleString()}{" "}
                    so&apos;m
                  </span>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (cakeInscription.trim() || birthdayExtras.length > 0) {
                      setShowCartBirthdayExtras(true);
                    }
                    await addToCart(
                      selectedMobileProduct.name,
                      selectedMobileProduct.price,
                      selectedMobileProduct.image,
                      selectedMobileProduct.id
                    );
                    setSelectedMobileProduct(null);
                  }}
                  className="flex-1 py-3 bg-[#5B2E10] hover:bg-[#4D2409] text-white text-xs font-extrabold rounded-2xl shadow-sm transition cursor-pointer flex items-center justify-center gap-2"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Savatga qo&apos;shish</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}


      {isDesktop ? (
        <DesktopStorefront
          activeTab={activeTab}
          setActiveTab={setActiveTab}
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
          canAccessAdmin={canAccessAdmin}
          isMasterAdmin={isMasterAdmin}
          isRestaurantPartner={isRestaurantPartner}
          telegramUsername={telegramUsername}
          botUsername={botUsername}
          userName={userName}
          userPhone={userPhone}
          userAddress={userAddress}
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
          openPartnerPortal={openPartnerPortal}
          openAdminPanel={openAdminPanel}
          onLogout={handleLogout}
          onRefreshBootstrap={() => fetchBootstrap(authTokenRef.current)}
          onRedeemBannerPromo={(code) => handleRedeemPromo(code)}
          showToastMsg={showToastMsg}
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
                  <MapPin className="w-3 h-3 text-[#F5C29A] shrink-0" />
                  <span className="text-[11px] font-semibold text-amber-100/90 truncate">
                    {userAddress}
                  </span>
                </button>
              </div>

              {/* Top Icons: Admin CRM (admin-only), Buyurtmalarim & Sevimlilar */}
              <div className="flex items-center space-x-1.5 shrink-0 pt-0.5">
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
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain no-scrollbar pb-5">

          {/* TAB CONTENT: HOME vs SEARCH vs AI CAKE vs PROFILE */}
          {activeTab === "home" && (
            <div className="px-5 pt-4 space-y-6">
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
                              if (banner.promoCode) {
                                handleRedeemPromo(banner.promoCode);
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
                <div className="flex justify-between items-center mb-3 px-0.5">
                  <h2 className="text-[17px] font-extrabold text-gray-900 tracking-tight">Saralangan Mahsulotlar</h2>
                  {selectedCategory !== "Barchasi" && (
                    <button
                      type="button"
                      onClick={() => setSelectedCategory("Barchasi")}
                      className="text-[11px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                    >
                      Barchasi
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
                    {filteredProducts.map((p, idx) => (
                      <article
                        key={p.id}
                        onClick={() => setSelectedMobileProduct(p)}
                        style={{ animationDelay: `${idx * 420}ms` }}
                        className="animate-droplet-live bg-[#3D1C07] p-3 min-h-[195px] relative overflow-hidden shadow-[0_12px_24px_-6px_rgba(77,36,9,0.4)] border-2 border-amber-200/50 ring-1 ring-white/25 flex flex-col justify-between group cursor-pointer"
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
                          <p className="text-[10.5px] text-amber-200/90 font-medium mt-0.5 inline-flex items-center gap-1 max-w-full">
                            <span className="truncate">{p.seller}</span>
                            {p.sellerVerified && <BadgeCheck className="w-3 h-3 text-sky-300 shrink-0" />}
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <span className="font-black text-amber-200 text-[13px] tabular-nums drop-shadow-xs">{p.price.toLocaleString()} so'm</span>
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
                    ))}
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
            </div>
          )}

          {activeTab === "search" && (
            <div className="px-5 pt-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black text-gray-900">Katalog va Qidiruv</h2>
                <span className="text-[11px] font-bold text-[#6F3A17] bg-amber-100/80 px-2.5 py-1 rounded-full tabular-nums">
                  {filteredProducts.length} ta mahsulot
                </span>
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
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-[#6F3A17] text-white shadow-xs"
                        : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredProducts.length > 0 ? (
                <div className="grid grid-cols-2 gap-3.5 pt-1">
                  {filteredProducts.map((p, idx) => (
                    <div
                      key={p.id}
                      onClick={() => setSelectedMobileProduct(p)}
                      style={{ animationDelay: `${idx * 380}ms` }}
                      className="animate-droplet-live bg-[#3D1C07] p-3 min-h-[180px] relative overflow-hidden border-2 border-amber-200/50 shadow-[0_10px_22px_-6px_rgba(77,36,9,0.38)] flex flex-col justify-between group cursor-pointer"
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
                        <p className="text-[10px] text-amber-200/85 font-medium inline-flex items-center gap-1 max-w-full">
                          <span className="truncate">{p.seller}</span>
                          {p.sellerVerified && <BadgeCheck className="w-3 h-3 text-sky-300 shrink-0" />}
                        </p>
                        <p className="text-xs font-black text-amber-200 mt-1 tabular-nums">{p.price.toLocaleString()} so'm</p>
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
                  ))}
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
            <div className="px-5 pt-5 space-y-5 pb-6">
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
                      <strong className="text-[#5B2E10]">3. AI rasm va restoran narxi:</strong>{" "}
                      Rasm yaratib, mos restoranga yuboring — usta yakuniy narxni tasdiqlaydi.
                    </li>
                  </ol>
                )}
              </div>

              <div className="space-y-3.5 bg-white p-5 rounded-3xl border border-[#EADBC9] shadow-xs">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1.5">AI Rasm Modeli</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedAiModel("black-forest-labs/FLUX.1-schnell")}
                      className={`p-2 rounded-2xl border text-left transition cursor-pointer ${
                        selectedAiModel === "black-forest-labs/FLUX.1-schnell"
                          ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                          : "bg-gray-50 text-gray-800 border-gray-200 hover:bg-amber-50"
                      }`}
                    >
                      <span className="block text-[10.5px] font-extrabold truncate">FLUX.1 Schnell</span>
                      <span className={`text-[9px] block truncate ${selectedAiModel === "black-forest-labs/FLUX.1-schnell" ? "text-amber-200" : "text-gray-500"}`}>
                        Tezkor Studio
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAiModel("black-forest-labs/FLUX.1-dev")}
                      className={`p-2 rounded-2xl border text-left transition cursor-pointer ${
                        selectedAiModel === "black-forest-labs/FLUX.1-dev"
                          ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                          : "bg-gray-50 text-gray-800 border-gray-200 hover:bg-amber-50"
                      }`}
                    >
                      <span className="block text-[10.5px] font-extrabold truncate">FLUX.1 Dev</span>
                      <span className={`text-[9px] block truncate ${selectedAiModel === "black-forest-labs/FLUX.1-dev" ? "text-amber-200" : "text-gray-500"}`}>
                        Pro Sifat
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedAiModel("gpt-image-2.5-flare")}
                      className={`p-2 rounded-2xl border text-left transition cursor-pointer ${
                        selectedAiModel === "gpt-image-2.5-flare"
                          ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                          : "bg-gray-50 text-gray-800 border-gray-200 hover:bg-amber-50"
                      }`}
                    >
                      <span className="block text-[10.5px] font-extrabold truncate">GPT Image 2.5</span>
                      <span className={`text-[9px] block truncate ${selectedAiModel === "gpt-image-2.5-flare" ? "text-amber-200" : "text-gray-500"}`}>
                        OpenAI HD
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1.5">Qandolat Turi</label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {AI_CAKE_CATEGORIES.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setCakeCategory(cat)}
                        className={`py-2 px-2 rounded-xl border text-[10.5px] font-bold transition cursor-pointer truncate ${
                          cakeCategory === cat
                            ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                            : "bg-gray-50 text-gray-800 border-gray-200 hover:bg-amber-50"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Single-Tier Dimensions (Height sm x Width sm) & Shape */}
                <div className="bg-[#FAF8F5] border border-[#EADBC9] rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-extrabold text-[#5B2E10]">
                      O&apos;lcham va shakl (Faqat 1 qatli)
                    </span>
                    <div className="inline-flex bg-white border border-[#E7D5C3] rounded-xl p-0.5">
                      <button
                        type="button"
                        onClick={() => setCakeSizeMode("custom")}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          cakeSizeMode === "custom" ? "bg-[#5B2E10] text-white" : "text-gray-600"
                        }`}
                      >
                        Aniq sm
                      </button>
                      <button
                        type="button"
                        onClick={() => setCakeSizeMode("preset")}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          cakeSizeMode === "preset" ? "bg-[#5B2E10] text-white" : "text-gray-600"
                        }`}
                      >
                        Vazn (kg)
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5">
                    {CAKE_SHAPES.map((shp) => (
                      <button
                        key={shp}
                        type="button"
                        onClick={() => setCakeShape(shp)}
                        className={`py-1.5 px-2 rounded-xl border text-[10.5px] font-bold cursor-pointer transition ${
                          cakeShape === shp
                            ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                            : "bg-white text-gray-700 border-[#E7D5C3]"
                        }`}
                      >
                        {shp}
                      </button>
                    ))}
                  </div>

                  {cakeSizeMode === "custom" ? (
                    <>
                      <div className="flex flex-wrap gap-1.5">
                        {DIMENSION_PRESETS.map((pr) => (
                          <button
                            key={pr.label}
                            type="button"
                            onClick={() => {
                              setCakeHeightCm(pr.heightCm);
                              setCakeWidthCm(pr.widthCm);
                              setCakeShape(pr.shape);
                            }}
                            className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer tabular-nums ${
                              cakeHeightCm === pr.heightCm && cakeWidthCm === pr.widthCm
                                ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                                : "bg-white text-[#5B2E10] border-[#E7D5C3]"
                            }`}
                          >
                            {pr.label}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label className="block text-[10px] font-bold text-gray-600 mb-1">
                            Balandlik (5–22 sm)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={5}
                              max={22}
                              value={cakeHeightCm}
                              onChange={(e) =>
                                setCakeHeightCm(Math.max(5, Math.min(22, Number(e.target.value) || 5)))
                              }
                              className="w-16 bg-white border border-[#E7D5C3] rounded-xl px-2 py-1.5 text-xs font-extrabold tabular-nums text-center"
                            />
                            <input
                              type="range"
                              min={5}
                              max={22}
                              value={cakeHeightCm}
                              onChange={(e) => setCakeHeightCm(Number(e.target.value))}
                              className="flex-1 accent-[#5B2E10]"
                            />
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-600 mb-1">
                            Kenglik (16–65 sm)
                          </label>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={16}
                              max={65}
                              value={cakeWidthCm}
                              onChange={(e) =>
                                setCakeWidthCm(Math.max(16, Math.min(65, Number(e.target.value) || 16)))
                              }
                              className="w-16 bg-white border border-[#E7D5C3] rounded-xl px-2 py-1.5 text-xs font-extrabold tabular-nums text-center"
                            />
                            <input
                              type="range"
                              min={16}
                              max={65}
                              value={cakeWidthCm}
                              onChange={(e) => setCakeWidthCm(Number(e.target.value))}
                              className="flex-1 accent-[#5B2E10]"
                            />
                          </div>
                        </div>
                      </div>
                      {(() => {
                        const calc = computeCakeVolumeAndWeight({
                          shape: cakeShape,
                          heightCm: cakeHeightCm,
                          widthCm: cakeWidthCm,
                        });
                        return (
                          <p className="text-[10.5px] font-semibold text-[#5B2E10] tabular-nums">
                            {calc.heightCm} × {calc.widthCm} sm · Taxminan {calc.estimatedKg} kg ({calc.minServings}–{calc.maxServings} kishiga)
                          </p>
                        );
                      })()}
                    </>
                  ) : (
                    <select
                      value={cakeSize}
                      onChange={(e) => setCakeSize(e.target.value)}
                      className="w-full bg-white border border-[#E7D5C3] rounded-xl p-2.5 text-xs font-semibold"
                    >
                      {AI_CAKE_SIZES.map((sz) => (
                        <option key={sz.value} value={sz.value}>
                          {sz.label}
                        </option>
                      ))}
                    </select>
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

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Asosiy Ta&apos;m</label>
                    <select
                      value={cakeFlavor}
                      onChange={(e) => setCakeFlavor(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                    >
                      <option value="Shokoladli">Shokoladli Truffle</option>
                      <option value="Vanilli">Vanilli Qaymoqli</option>
                      <option value="Mevali">Mevali Yogurt</option>
                      <option value="Asalli Medovik">Asalli Medovik</option>
                      <option value="Pistali">Xandon Pistali</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Ichki nachinka</label>
                    <select
                      value={cakeFilling}
                      onChange={(e) => setCakeFilling(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                    >
                      {CAKE_FILLINGS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Bezak (Topping)</label>
                    <select
                      value={cakeTopping}
                      onChange={(e) => setCakeTopping(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                    >
                      <option value="Mevali va Oltin">Mevalar va Oltin barg</option>
                      <option value="Makaron va Gullar">Makaron va Gullar</option>
                      <option value="Shokoladli Glazur">Qora shokolad glazur</option>
                      <option value="Velvet Krem">Qizil baxmal krem</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Shirinlik darajasi</label>
                    <select
                      value={cakeSweetness}
                      onChange={(e) => setCakeSweetness(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                    >
                      {CAKE_SWEETNESS_LEVELS.map((sw) => (
                        <option key={sw} value={sw}>
                          {sw}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Bayram / Tadbir</label>
                  <select
                    value={cakeOccasion}
                    onChange={(e) => setCakeOccasion(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  >
                    <option value="Tug'ilgan kun">Tug&apos;ilgan kun</option>
                    <option value="To'y va Marosim">To&apos;y va Marosim</option>
                    <option value="Bayramona tantana">Bayramona tantana</option>
                    <option value="VIP sovg'a">VIP sovg&apos;a</option>
                  </select>
                </div>

                <div className="bg-[#FAF8F5] border border-[#EADBC9] rounded-2xl p-3 space-y-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-[#5B2E10] mb-1">
                      Tort ustiga ism / tabrik yozuvi (ixtiyoriy)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={cakeInscription}
                      onChange={(e) => setCakeInscription(e.target.value)}
                      placeholder="Masalan: Aziza 25 yosh! yoki Tug'ilgan kuning bilan!"
                      className="w-full bg-white border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs font-medium"
                    />
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {BIRTHDAY_INSCRIPTION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCakeInscription(preset)}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer ${
                          cakeInscription === preset
                            ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                            : "bg-white text-[#5B2E10] border-[#E7D5C3]"
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[10.5px] font-bold text-gray-700">Yozuv rangi:</span>
                    <div className="flex items-center gap-1.5">
                      {INSCRIPTION_COLORS.map((clr) => (
                        <button
                          key={clr.id}
                          type="button"
                          onClick={() => setInscriptionColor(clr.id)}
                          className={`px-2 py-1 rounded-lg text-[10px] font-bold border cursor-pointer flex items-center gap-1 ${
                            inscriptionColor === clr.id
                              ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                              : "bg-white text-gray-700 border-[#E7D5C3]"
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-black/15"
                            style={{ backgroundColor: clr.hex }}
                          />
                          <span>{clr.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  {(cakeOccasion === "Tug'ilgan kun" || birthdayExtras.length > 0 || showCartBirthdayExtras) ? (
                    <div className="pt-1 border-t border-[#EADBC9]">
                      <div className="flex items-center justify-between mb-1.5">
                        <span className="text-[10.5px] font-bold text-gray-700">Bayram qo&apos;shimchalari</span>
                        {birthdayExtrasSummary.totalAmount > 0 && (
                          <span className="text-[10.5px] font-extrabold text-[#6F3A17] tabular-nums">
                            +{birthdayExtrasSummary.totalAmount.toLocaleString()} so&apos;m
                          </span>
                        )}
                      </div>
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
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowCartBirthdayExtras(true)}
                      className="text-[11px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                    >
                      + Sham, otkritka yoki lenta qo&apos;shish
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Qo&apos;shimcha dizayn tafsiloti (ixtiyoriy)</label>
                  <textarea
                    rows={2}
                    value={customCakePrompt}
                    onChange={(e) => setCustomCakePrompt(e.target.value)}
                    placeholder="Masalan: oq krem ustida oltin bezaklar, qulupnay va malinali qatlam..."
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-medium resize-none"
                  />
                </div>

                {/* Gemini AI Shirinlik Maslahatchisi */}
                <div className="bg-[#FAF8F5] border border-[#EADBC9] rounded-2xl p-3 space-y-2">
                  <label className="block text-[11px] font-extrabold text-[#5B2E10]">
                    AI Shirinlik Maslahatchisi (Ta&apos;m va porsiya tanlash)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={geminiAdvisorPrompt}
                      onChange={(e) => setGeminiAdvisorPrompt(e.target.value)}
                      placeholder="Masalan: 25 kishilik kam shakar tort tavsiya qil..."
                      className="flex-1 bg-white border border-[#E7D5C3] rounded-xl px-3 py-2 text-xs"
                    />
                    <button
                      type="button"
                      disabled={isAskingGemini}
                      onClick={handleAskGeminiAdvisor}
                      className="px-3 py-2 bg-[#5B2E10] text-white text-[11px] font-bold rounded-xl cursor-pointer disabled:opacity-60 shrink-0"
                    >
                      {isAskingGemini ? "..." : "So'rash"}
                    </button>
                  </div>
                  {geminiAdvisorReply && (
                    <p className="text-[11px] text-gray-700 leading-relaxed bg-white border border-[#EADBC9] rounded-xl p-2.5 whitespace-pre-line">
                      {geminiAdvisorReply}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">
                    Namuna rasm yuklash (ixtiyoriy · faqat sizga ko&apos;rinadi)
                  </label>
                  <input
                    ref={cakePhotoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleBlobFileUpload(f, "custom_cake");
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => cakePhotoInputRef.current?.click()}
                    className="w-full py-2.5 px-3 bg-amber-50/70 hover:bg-amber-100/70 border border-dashed border-amber-300 rounded-xl text-xs font-bold text-[#6F3A17] flex items-center justify-center gap-2 cursor-pointer transition"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>
                      {refImageBase64
                        ? "Namuna rasm biriktirildi (Almashtirish)"
                        : "O'z namunangizni yuklang"}
                    </span>
                  </button>
                  {(refImageBase64 || customCakeImageUrl) && (
                    <div className="mt-2 relative rounded-xl overflow-hidden border border-amber-200 h-24">
                      <img
                        src={refImageBase64 || customCakeImageUrl || ""}
                        alt="Tanlangan tort namunasi"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        disabled={customCakeMediaId !== null && deletingMediaId === customCakeMediaId}
                        onClick={handleClearRefPreview}
                        aria-label="Namuna rasmni o'chirish"
                        className="absolute top-1.5 right-1.5 px-2 py-1 rounded-lg bg-rose-600/90 hover:bg-rose-700 text-white text-[10px] font-bold inline-flex items-center gap-1 shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>O&apos;chirish</span>
                      </button>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={isGeneratingAiCake}
                  onClick={handleGenerateAiCake}
                  className="w-full py-3.5 bg-gradient-to-r from-[#5B2E10] to-[#8E4D20] text-white font-extrabold text-xs rounded-2xl shadow-md cursor-pointer disabled:opacity-65 flex items-center justify-center gap-2 transition"
                >
                  {isGeneratingAiCake ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>AI tort rasmini yaratmoqda...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>AI Tort Rasmini Yaratish</span>
                    </>
                  )}
                </button>

                {aiCakeError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2 text-xs text-rose-700 font-semibold">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{aiCakeError}</span>
                  </div>
                )}
              </div>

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
                        onClick={() => fetchBootstrap(authTokenRef.current)}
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
                      {restaurantsList.length > 0 && (
                        <div>
                          <label className="block text-[10.5px] font-bold text-gray-600 mb-1">
                            Restoranni tanlash (AI tavsiya qilganini o&apos;zgartirish mumkin)
                          </label>
                          <select
                            value={selectedQuoteRestaurantId ?? generatedCakeResult.matchedRestaurantId ?? ""}
                            onChange={(e) => setSelectedQuoteRestaurantId(Number(e.target.value))}
                            className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                          >
                            {restaurantsList.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name} ({r.rating}★)
                              </option>
                            ))}
                          </select>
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
                        disabled={!generatedCakeResult.id || isSubmittingQuoteId === generatedCakeResult.id}
                        onClick={() =>
                          generatedCakeResult.id &&
                          handleSubmitAiCakeQuote(
                            generatedCakeResult.id,
                            selectedQuoteRestaurantId ?? generatedCakeResult.matchedRestaurantId,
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
                      onClick={() => fetchBootstrap(authTokenRef.current)}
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
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                          <MapPin className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Yetkazib berish manzili</p>
                          <p className="text-xs font-bold text-gray-800 truncate">{userAddress}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAddressModal(true)}
                        className="text-[11px] font-extrabold text-[#6F3A17] bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-xl shrink-0 cursor-pointer transition"
                      >
                        O'zgartirish
                      </button>
                    </div>

                    <div className="border-t border-gray-100 pt-3 space-y-2.5">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                        Yetkazib berish va olib ketish usuli
                      </p>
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
                              onClick={() => setDeliverySpeed(tier.id)}
                              className={`p-2 rounded-xl border text-left transition cursor-pointer ${
                                active
                                  ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                                  : "bg-[#FAF8F5] text-gray-800 border-[#E7D5C3] hover:bg-amber-50"
                              }`}
                            >
                              <div className="flex items-center gap-1 font-extrabold text-[11px]">
                                <Icon className="w-3 h-3 shrink-0" />
                                <span>{tier.label}</span>
                              </div>
                              <p className={`text-[9.5px] mt-0.5 ${active ? "text-amber-100" : "text-gray-500"}`}>
                                {tier.eta}
                              </p>
                              <p
                                className={`text-[10px] font-bold mt-0.5 tabular-nums ${
                                  active ? "text-amber-300" : "text-[#6F3A17]"
                                }`}
                              >
                                {tier.priceLabel}
                              </p>
                            </button>
                          );
                        })}
                      </div>

                      {/* Scheduled Self-Delivery (3h - 10 days) & Pickup (+Bonus Gift) */}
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
                                ? `Tayyor tort: ${storeSettings.readyCakeMinMinutes ?? 45} daqiqadan – ${storeSettings.selfDeliveryMaxDays ?? 10} kungacha`
                                : `${storeSettings.selfDeliveryMinHours ?? 3} soatdan ${storeSettings.selfDeliveryStandardHoursMax ?? 24} soatgacha yoki ${storeSettings.selfDeliveryMaxDays ?? 10} kungacha`}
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
                          Onlayn to&apos;lov (TolovGo.uz)
                        </p>
                        <span className="text-[9.5px] font-semibold text-emerald-700">Xavfsiz to&apos;lov</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {ALLOWED_ONLINE_PAYMENTS.map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => {
                              setPaymentMethod(method);
                              patchProfileFields({ preferredPayment: method });
                            }}
                            className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                              paymentMethod === method
                                ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                                : "bg-[#FAF8F5] text-gray-700 border-[#E7D5C3] hover:bg-amber-50"
                            }`}
                          >
                            <CreditCard className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{method}</span>
                          </button>
                        ))}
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
                            {activeCheckoutPromo ? `Promokod: ${activeCheckoutPromo.code}` : "Promokod bormi?"}
                          </p>
                          <p className="text-[10px] text-gray-500 truncate">
                            {activeCheckoutPromo ? activeCheckoutPromo.title : "Chegirma yoki bonus oling"}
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
                        <span>Promokod ({activeCheckoutPromo?.code})</span>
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
                      <span>{isPlacingOrder ? "Saqlanmoqda..." : "Buyurtma Berish"}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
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

                          <div className="flex items-center justify-between pt-1 border-t border-gray-100 gap-2">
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
                            <button
                              type="button"
                              onClick={() => handleReorder(ord)}
                              className="px-3.5 py-2 rounded-xl bg-[#FAF4EE] hover:bg-amber-100 text-[#5B2E10] border border-[#E7D5C3] text-[11px] font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>Qayta buyurtma</span>
                            </button>
                          </div>

                          {ord.tolovgoPayUrl && ord.paymentStatus !== "paid" && (
                            <div className="flex items-center gap-2 pt-1">
                              <a
                                href={ord.tolovgoPayUrl}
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
                          )}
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

                      return (
                        <article
                          key={p.id}
                          className="bg-white rounded-[26px] p-4 border border-[#EADBC9] shadow-[0_8px_20px_-8px_rgba(77,36,9,0.16)] space-y-3"
                        >
                          <div className="flex items-start gap-3">
                            <div className="relative w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-amber-100 shadow-xs">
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
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="inline-block text-[9.5px] font-extrabold uppercase tracking-wide text-[#6F3A17] bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-full mb-1">
                                    {p.category}
                                  </span>
                                  <h3 className="font-black text-sm text-gray-900 leading-snug">{p.name}</h3>
                                </div>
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
                                <span className="inline-flex items-center gap-1">
                                  <ChefHat className="w-3 h-3 text-[#6F3A17]" />
                                  <span>{p.seller}</span>
                                  {p.sellerVerified && <BadgeCheck className="w-3 h-3 text-sky-600 shrink-0" />}
                                </span>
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
                      {recommendedItems.map((rec) => (
                        <div
                          key={rec.id}
                          className="bg-white rounded-[22px] p-3 border border-[#EADBC9] shadow-2xs flex flex-col justify-between space-y-2"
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
                              onClick={() => toggleFavorite(rec.id)}
                              aria-label="Saqlash"
                              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 text-[#6F3A17] flex items-center justify-center shadow-xs hover:bg-amber-100 transition cursor-pointer"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div>
                            <h4 className="font-extrabold text-xs text-gray-900 truncate">{rec.name}</h4>
                            <p className="text-[11px] font-black text-[#6F3A17] mt-0.5 tabular-nums">
                              {rec.price.toLocaleString()} so'm
                            </p>
                          </div>
                        </div>
                      ))}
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
                        <img src={userAvatar} alt={userName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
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
                        {telegramUsername ? `@${telegramUsername} · ` : ""}
                        {userPhone}
                      </p>
                      <span className="inline-flex items-center gap-1 mt-1 bg-white/25 text-[9px] font-bold px-2.5 py-0.5 rounded-full backdrop-blur-md">
                        <Crown className="w-3 h-3 text-amber-300" />
                        <span>{isTelegramVerified ? "Telegram Tasdiqlangan VIP" : "VIP Oltin Mijoz"}</span>
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={openEditProfile}
                    aria-label="Profilni tahrirlash"
                    className="w-9 h-9 rounded-2xl bg-white/20 hover:bg-white/30 text-white border border-white/25 flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Telegram Auth & Mini App Entry Card */}
              {!isTelegramVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setTelegramAuthSession(null);
                    setShowTelegramAuthModal(true);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md flex items-center justify-between cursor-pointer hover:brightness-105 active:scale-[0.99] transition"
                >
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold">Telegram orqali kirish</h4>
                      <p className="text-[10px] text-sky-100">Maxsus kod orqali tezkor ro'yxatdan o'ting</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold bg-white text-sky-700 px-3 py-1 rounded-full shrink-0">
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

              {/* Shaxsiy Ma'lumotlar Kartasi */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-gray-900">Shaxsiy ma'lumotlar</h4>
                  <button
                    type="button"
                    onClick={openEditProfile}
                    className="text-[11px] font-bold text-[#6F3A17] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Tahrirlash</span>
                  </button>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#6F3A17]" /> Ism:
                    </span>
                    <span className="font-bold text-gray-900">{userName}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#6F3A17]" /> Telefon:
                    </span>
                    <span className="font-bold text-gray-900 tabular-nums">{userPhone}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5 shrink-0">
                      <MapPin className="w-3.5 h-3.5 text-[#6F3A17]" /> Manzil:
                    </span>
                    <span className="font-bold text-gray-900 truncate max-w-[60%] text-right">{userAddress}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#6F3A17]" /> Tug'ilgan kun:
                    </span>
                    <span className="font-bold text-gray-900">{userBirthDate || "Kiritilmagan"}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#6F3A17]" /> Sevimli ta'm:
                    </span>
                    <span className="font-bold text-gray-900 truncate max-w-[58%] text-right">{favoriteFlavor || "Tanlanmagan"}</span>
                  </div>
                </div>
              </div>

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

              {/* To'lov usullari */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-2.5">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#6F3A17]" />
                  <h4 className="text-xs font-black text-gray-900">Asosiy to'lov usuli</h4>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {ALLOWED_ONLINE_PAYMENTS.map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(method);
                        patchProfileFields({ preferredPayment: method });
                        showToastMsg(`Asosiy to'lov usuli: ${method}`);
                      }}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                        paymentMethod === method
                          ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                          : "bg-[#FAF8F5] text-gray-700 border-[#E7D5C3] hover:bg-amber-50"
                      }`}
                    >
                      <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{method}</span>
                    </button>
                  ))}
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
            </div>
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
                onClick={() => setActiveTab("home")}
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
                onClick={() => setActiveTab("search")}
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
                onClick={() => setActiveTab("ai_cake")}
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
    </>
  );
}
