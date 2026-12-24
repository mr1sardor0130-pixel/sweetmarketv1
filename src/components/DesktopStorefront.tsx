import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ArrowUpDown,
  BadgeCheck,
  Bell,
  Bookmark,
  BrainCircuit,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  FileText,
  Gift,
  Headphones,
  Layers,
  Loader2,
  LogOut,
  MapPin,
  Megaphone,
  Minus,
  Navigation,
  Package,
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
} from "lucide-react";
import {
  BIRTHDAY_EXTRAS,
  GIFT_GENDER_OPTIONS,
  GIFT_RECIPIENT_OPTIONS,
  TOLOVGO_GATEWAY_PROVIDERS,
  UNIFIED_PAYMENT_METHOD,
} from "../lib/cakeRules";
import { toSafeHref } from "../lib/safeUrl";
import {
  buildGoogleMapsUrl,
  buildYandexMapsUrl,
  extractCoordsFromAddress,
  isValidLatLng,
} from "../lib/locationGeo";
import AiCakeStudioWizard from "./AiCakeStudioWizard";
import BirthdayRemindersCard from "./BirthdayRemindersCard";
import CakeDesignerPreview from "./CakeDesignerPreview";
import { SITE_DICTIONARY, SITE_LANG_OPTIONS, type SiteLang } from "../lib/i18n";
import EcosystemMvpBanner from "./EcosystemMvpBanner";
import StorefrontAdvantageSection from "./StorefrontAdvantageSection";
import { WentricAuthPayload, WentricLoginButton } from "./WentricLoginButton";
import ProductCard from "./ProductCard";
import ProductDetailView, {
  BrandNavigationTarget,
  ReadyCakeRequestSubmitPayload,
} from "./ProductDetailView";
import RestaurantPortfolioView from "./RestaurantPortfolioView";
import type {
  ActiveCheckoutPromo,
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
} from "../types/storefront";

const DEFAULT_FOOD_IMAGE = "/src/assets/images/product_cake_birthday_1796101392891.jpg";
const DESKTOP_CAKE_BACKGROUND = "/src/assets/images/desktop_bakery_wallpaper_1796820694848.jpg";
const PARTNER_COVER_FALLBACKS = [
  "/src/assets/images/hero_partner_bakery_1796641045470.jpg",
  "/src/assets/images/hero_sweets_market_1796101392976.jpg",
  "/src/assets/images/product_cake_birthday_1796101392891.jpg",
  "/src/assets/images/product_chocolates_1796101392911.jpg",
];

export interface DesktopStorefrontProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
  isBootstrapping: boolean;
  dbConnected: boolean;
  productsList: Product[];
  categoriesList: CategoryItem[];
  bannersList: BannerItem[];
  restaurantsList: PartnerRestaurant[];
  storeSettings: StoreSettingsData;
  searchQuery: string;
  setSearchQuery: (q: string) => void;
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  selectedRestaurantId: number | null;
  setSelectedRestaurantId: (id: number | null) => void;
  selectedGiftGender: string;
  setSelectedGiftGender: (v: string) => void;
  selectedGiftRecipient: string;
  setSelectedGiftRecipient: (v: string) => void;
  onLaunchAiGiftForFilter: () => void;
  reviewsList: ReviewRecord[];
  filteredProducts: Product[];
  favorites: Record<string, boolean>;
  toggleFavorite: (id: string) => void;
  favCategory: string;
  setFavCategory: (cat: string) => void;
  favSort: "default" | "price_asc" | "price_desc" | "rating";
  setFavSort: (sort: "default" | "price_asc" | "price_desc" | "rating") => void;
  favOccasionTags: Record<string, string>;
  updateFavoriteOccasion: (productId: string, occasion: string) => void;
  expandedFavId: string | null;
  setExpandedFavId: (id: string | null) => void;
  onAddAllFavorites: (items: Product[]) => void;
  cartItemsList: CartEntry[];
  cartCount: number;
  cartSubtotal: number;
  hasCustomAiCakeInCart: boolean;
  deliveryFee: number;
  serviceFee: number;
  appliedBonus: number;
  promoDiscountAmount: number;
  cartTotal: number;
  deliverySpeed: "fast" | "medium" | "slow" | "scheduled" | "pickup";
  setDeliverySpeed: (speed: "fast" | "medium" | "slow" | "scheduled" | "pickup") => void;
  scheduledDate: string;
  setScheduledDate: (d: string) => void;
  scheduledTimeSlot: string;
  setScheduledTimeSlot: (slot: string) => void;
  paymentMethod: string;
  setPaymentMethod: (method: string) => void;
  tolovgoConfigured: boolean;
  checkingPaymentOrder: string | null;
  handleCheckTolovGoStatus: (orderNumber: string) => Promise<void>;
  handleCreateTolovGoLink?: (orderNumber: string) => Promise<void>;
  useBonusInCart: boolean;
  setUseBonusInCart: (fn: (prev: boolean) => boolean) => void;
  customerNote: string;
  setCustomerNote: (note: string) => void;
  cakeInscription: string;
  setCakeInscription: (v: string) => void;
  birthdayExtras: string[];
  toggleBirthdayExtra: (extraId: string) => void;
  birthdayExtrasTotal: number;
  showCartBirthdayExtras: boolean;
  setShowCartBirthdayExtras: React.Dispatch<React.SetStateAction<boolean>>;
  activeCheckoutPromo: ActiveCheckoutPromo | null;
  isPlacingOrder: boolean;
  addToCart: (
    productName: string,
    unitPrice?: number,
    image?: string,
    productId?: string,
    extra?: { aiCakeId?: number; reorderOrderId?: number; quantity?: number }
  ) => Promise<void>;
  updateCartQuantity: (itemId: string, delta: number) => Promise<void>;
  removeCartItem: (itemId: string) => Promise<void>;
  handlePlaceOrder: () => Promise<void>;
  ordersList: OrderEntry[];
  orderFilter: "all" | "active" | "done";
  setOrderFilter: (f: "all" | "active" | "done") => void;
  handleReorder: (ord: OrderEntry) => Promise<void>;
  onDownloadReceipt: (orderId: string) => Promise<void>;
  downloadingReceiptOrderId: string | null;
  onCancelOrder: (orderId: string) => Promise<void>;
  cancellingOrderId: string | null;
  onOpenReviewModal: (ord: OrderEntry) => void;
  cakeCategory: string;
  setCakeCategory: (v: string) => void;
  cakeFlavor: string;
  setCakeFlavor: (v: string) => void;
  cakeSize: string;
  setCakeSize: (v: string) => void;
  cakeSizeMode: "preset" | "custom";
  setCakeSizeMode: (v: "preset" | "custom") => void;
  cakeHeightCm: number;
  setCakeHeightCm: (v: number) => void;
  cakeWidthCm: number;
  setCakeWidthCm: (v: number) => void;
  cakeShape: string;
  setCakeShape: (v: string) => void;
  cakeFilling: string;
  setCakeFilling: (v: string) => void;
  cakeSweetness: string;
  setCakeSweetness: (v: string) => void;
  inscriptionColor: string;
  setInscriptionColor: (v: string) => void;
  cakeTopping: string;
  setCakeTopping: (v: string) => void;
  cakeOccasion: string;
  setCakeOccasion: (v: string) => void;
  aiTargetGender: string;
  setAiTargetGender: (v: string) => void;
  aiTargetRecipient: string;
  setAiTargetRecipient: (v: string) => void;
  customCakePrompt: string;
  setCustomCakePrompt: (v: string) => void;
  selectedAiModel:
    | "black-forest-labs/FLUX.1-schnell"
    | "black-forest-labs/FLUX.1-dev"
    | "gpt-image-2.5-flare";
  setSelectedAiModel: (
    m: "black-forest-labs/FLUX.1-schnell" | "black-forest-labs/FLUX.1-dev" | "gpt-image-2.5-flare"
  ) => void;
  refImageBase64: string | null;
  customCakeImageUrl: string | null;
  generatedCakeResult: AiCakeRecord | null;
  setGeneratedCakeResult: (cake: AiCakeRecord | null) => void;
  aiCakesList: AiCakeRecord[];
  isGeneratingAiCake: boolean;
  aiCakeError: string | null;
  selectedQuoteRestaurantId: number | null;
  setSelectedQuoteRestaurantId: (id: number | null) => void;
  quoteRequestNote: string;
  setQuoteRequestNote: (v: string) => void;
  isSubmittingQuoteId: number | null;
  handleGenerateAiCake: () => Promise<void>;
  handleSubmitAiCakeQuote: (
    cakeId: number,
    restaurantIdOverride?: number | null,
    noteOverride?: string
  ) => Promise<void>;
  onUploadCakeRefImage: (file: File) => void;
  onClearRefPreview: () => void;
  uploadedMediaFiles: MediaFileRecord[];
  orderAttachmentIds: number[];
  onToggleOrderAttachment: (mediaId: number) => void;
  onUploadOrderFile: (file: File) => void;
  isUploadingOrderFile: boolean;
  onDeleteAiCake: (cakeId: number) => Promise<void>;
  deletingAiCakeId: number | null;
  onDeleteMediaFile: (mediaId: number) => Promise<void>;
  deletingMediaId: number | null;
  geminiAdvisorPrompt: string;
  setGeminiAdvisorPrompt: (v: string) => void;
  geminiAdvisorReply: string;
  isAskingGemini: boolean;
  handleAskGeminiAdvisor: () => Promise<void>;
  isTelegramVerified: boolean;
  userRole: string;
  canAccessAdmin: boolean;
  canAccessMarketing: boolean;
  isMasterAdmin: boolean;
  isRestaurantPartner: boolean;
  telegramUsername: string | null;
  botUsername: string | null;
  userName: string;
  userPhone: string;
  deliveryPhone: string;
  setDeliveryPhone: (v: string) => void;
  userAddress: string;
  userLatitude?: number | null;
  userLongitude?: number | null;
  isDetectingGps?: boolean;
  onDetectGps?: (opts?: { silent?: boolean; force?: boolean }) => void;
  userBirthDate: string;
  favoriteFlavor: string;
  userAvatar: string;
  bonusCoins: number;
  notifyOrders: boolean;
  setNotifyOrders: (v: boolean) => void;
  notifyPromos: boolean;
  setNotifyPromos: (v: boolean) => void;
  isUploadingAvatar: boolean;
  onUploadAvatar: (file: File) => void;
  patchProfileFields: (
    patch: Record<string, unknown>
  ) => Promise<{ ok: boolean; error?: string; user?: any }>;
  openEditProfile: (focusField?: "name" | "phone" | "address" | "birth" | "flavor") => void;
  openAddressModal: () => void;
  openPromoModal: () => void;
  openTelegramAuthModal: () => void;
  isWentricConnected?: boolean;
  wentricCode?: string | null;
  userEmail?: string | null;
  onWentricAuthSuccess?: (payload: WentricAuthPayload) => void;
  onWentricAuthError?: (message: string) => void;
  openOnboardingModal: () => void;
  onStartTelegramContactLink: () => Promise<void>;
  telegramContactDeepLink: string | null;
  telegramContactCode: string | null;
  isCreatingContactLink: boolean;
  wizardStep: number;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
  aiCakeDrafts: AiCakeDraftRecord[];
  activeDraftId: number | null;
  isSavingDraft: boolean;
  onSaveDraft: (customTitle?: string) => Promise<void>;
  onLoadDraft: (draft: AiCakeDraftRecord) => void;
  onDeleteDraft: (draftId: number) => Promise<void>;
  onNewDraft: () => void;
  birthdayReminders: BirthdayReminderRecord[];
  onAddBirthdayReminder: (input: {
    friendName: string;
    relation: string;
    birthDate: string;
    notifyDaysBefore: number;
    notes?: string;
  }) => Promise<boolean>;
  onDeleteBirthdayReminder: (id: number) => Promise<void>;
  onOrderCakeForFriend: (friendName: string) => void;
  openPartnerPortal: () => void;
  openAdminPanel: () => void;
  openMarketingPanel: () => void;
  onLogout: () => void;
  onRefreshBootstrap: () => void;
  onRedeemBannerPromo: (bannerId: number) => void;
  showToastMsg: (msg: string) => void;
  aiCakeEligibleRestaurants: PartnerRestaurant[];
  preferredAiRestaurantId: number | null;
  setPreferredAiRestaurantId: (id: number | null) => void;
  readyCartPrepMinutes: number;
  onOpenLegalDoc: (doc: "privacy" | "offer", e?: React.MouseEvent) => void;
  detailProduct: Product | null;
  detailRestaurant: PartnerRestaurant | null;
  portfolioRestaurant: PartnerRestaurant | null;
  onOpenProductPage: (product: Product) => void;
  onOpenRestaurantPortfolio: (target: BrandNavigationTarget) => void;
  onNavigateBack: () => void;
  onOrderAiCakeAtStore: (restaurantId: number | null, restaurantName: string) => void;
  onOpenGiftChat: () => void;
  openCartSignal?: number;
  readyCakeRequests?: ReadyCakeEditRequestRecord[];
  defaultDeliveryPhone?: string;
  defaultDeliveryAddress?: string;
  onSubmitReadyCakeRequest?: (payload: ReadyCakeRequestSubmitPayload) => Promise<boolean>;
  onConfirmReadyCakeDelivery?: (requestId: number) => Promise<void>;
  customDomainMode?: boolean;
  onOpenCustomCabinet?: () => void;
  lang?: SiteLang;
  onChangeLang?: (lang: SiteLang) => void;
}

export default function DesktopStorefront(props: DesktopStorefrontProps) {
  const {
    activeTab,
    setActiveTab,
    isBootstrapping,
    dbConnected,
    productsList,
    categoriesList,
    bannersList,
    restaurantsList,
    storeSettings,
    searchQuery,
    setSearchQuery,
    selectedCategory,
    setSelectedCategory,
    selectedRestaurantId,
    setSelectedRestaurantId,
    selectedGiftGender,
    setSelectedGiftGender,
    selectedGiftRecipient,
    setSelectedGiftRecipient,
    onLaunchAiGiftForFilter,
    reviewsList,
    filteredProducts,
    favorites,
    toggleFavorite,
    favCategory,
    setFavCategory,
    favSort,
    setFavSort,
    favOccasionTags,
    updateFavoriteOccasion,
    expandedFavId,
    setExpandedFavId,
    onAddAllFavorites,
    cartItemsList,
    cartCount,
    cartSubtotal,
    hasCustomAiCakeInCart,
    deliveryFee,
    serviceFee,
    appliedBonus,
    promoDiscountAmount,
    cartTotal,
    deliverySpeed,
    setDeliverySpeed,
    scheduledDate,
    setScheduledDate,
    scheduledTimeSlot,
    setScheduledTimeSlot,
    paymentMethod,
    setPaymentMethod,
    tolovgoConfigured,
    checkingPaymentOrder,
    handleCheckTolovGoStatus,
    handleCreateTolovGoLink,
    useBonusInCart,
    setUseBonusInCart,
    customerNote,
    setCustomerNote,
    cakeInscription,
    setCakeInscription,
    birthdayExtras,
    toggleBirthdayExtra,
    birthdayExtrasTotal,
    showCartBirthdayExtras,
    setShowCartBirthdayExtras,
    activeCheckoutPromo,
    isPlacingOrder,
    addToCart,
    updateCartQuantity,
    removeCartItem,
    handlePlaceOrder,
    ordersList,
    orderFilter,
    setOrderFilter,
    handleReorder,
    onDownloadReceipt,
    downloadingReceiptOrderId,
    onCancelOrder,
    cancellingOrderId,
    onOpenReviewModal,
    cakeCategory,
    setCakeCategory,
    cakeFlavor,
    setCakeFlavor,
    cakeSize,
    setCakeSize,
    cakeSizeMode,
    setCakeSizeMode,
    cakeHeightCm,
    setCakeHeightCm,
    cakeWidthCm,
    setCakeWidthCm,
    cakeShape,
    setCakeShape,
    cakeFilling,
    setCakeFilling,
    cakeSweetness,
    setCakeSweetness,
    inscriptionColor,
    setInscriptionColor,
    cakeTopping,
    setCakeTopping,
    cakeOccasion,
    setCakeOccasion,
    aiTargetGender,
    setAiTargetGender,
    aiTargetRecipient,
    setAiTargetRecipient,
    customCakePrompt,
    setCustomCakePrompt,
    selectedAiModel,
    setSelectedAiModel,
    refImageBase64,
    customCakeImageUrl,
    generatedCakeResult,
    setGeneratedCakeResult,
    aiCakesList,
    isGeneratingAiCake,
    aiCakeError,
    selectedQuoteRestaurantId,
    setSelectedQuoteRestaurantId,
    quoteRequestNote,
    setQuoteRequestNote,
    isSubmittingQuoteId,
    handleGenerateAiCake,
    handleSubmitAiCakeQuote,
    onUploadCakeRefImage,
    onClearRefPreview,
    uploadedMediaFiles,
    orderAttachmentIds,
    onToggleOrderAttachment,
    onUploadOrderFile,
    isUploadingOrderFile,
    onDeleteAiCake,
    deletingAiCakeId,
    onDeleteMediaFile,
    deletingMediaId,
    geminiAdvisorPrompt,
    setGeminiAdvisorPrompt,
    geminiAdvisorReply,
    isAskingGemini,
    handleAskGeminiAdvisor,
    isTelegramVerified,
    userRole,
    canAccessAdmin,
    canAccessMarketing,
    isMasterAdmin,
    isRestaurantPartner,
    telegramUsername,
    botUsername,
    userName,
    userPhone,
    deliveryPhone,
    setDeliveryPhone,
    userAddress,
    userLatitude = null,
    userLongitude = null,
    isDetectingGps = false,
    onDetectGps,
    userBirthDate,
    favoriteFlavor,
    userAvatar,
    bonusCoins,
    notifyOrders,
    setNotifyOrders,
    notifyPromos,
    setNotifyPromos,
    isUploadingAvatar,
    onUploadAvatar,
    patchProfileFields,
    openEditProfile,
    openAddressModal,
    openPromoModal,
    openTelegramAuthModal,
    isWentricConnected = false,
    wentricCode = null,
    userEmail = null,
    onWentricAuthSuccess,
    onWentricAuthError,
    openOnboardingModal,
    onStartTelegramContactLink,
    telegramContactDeepLink,
    telegramContactCode,
    isCreatingContactLink,
    wizardStep,
    setWizardStep,
    aiCakeDrafts,
    lang = "uz",
    onChangeLang,
    activeDraftId,
    isSavingDraft,
    onSaveDraft,
    onLoadDraft,
    onDeleteDraft,
    onNewDraft,
    birthdayReminders,
    onAddBirthdayReminder,
    onDeleteBirthdayReminder,
    onOrderCakeForFriend,
    openPartnerPortal,
    openAdminPanel,
    openMarketingPanel,
    onLogout,
    onRefreshBootstrap,
    onRedeemBannerPromo,
    showToastMsg,
    aiCakeEligibleRestaurants,
    preferredAiRestaurantId,
    setPreferredAiRestaurantId,
    readyCartPrepMinutes,
    onOpenLegalDoc,
    detailProduct,
    detailRestaurant,
    portfolioRestaurant,
    onOpenProductPage,
    onOpenRestaurantPortfolio,
    onNavigateBack,
    onOrderAiCakeAtStore,
    onOpenGiftChat,
    openCartSignal = 0,
    readyCakeRequests = [],
    defaultDeliveryPhone = "",
    defaultDeliveryAddress = "",
    onSubmitReadyCakeRequest,
    onConfirmReadyCakeDelivery,
  } = props;

  const minCustomAiDeliveryMinutes =
    Math.max(3, Number(storeSettings.selfDeliveryMinHours ?? 3)) * 60 +
    Number(storeSettings.readyCakeMinMinutes ?? 45);

  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);

  useEffect(() => {
    if (openCartSignal > 0) {
      setIsCartDrawerOpen(true);
    }
  }, [openCartSignal]);

  useEffect(() => {
    if (
      isCartDrawerOpen &&
      deliverySpeed !== "pickup" &&
      !isValidLatLng(userLatitude, userLongitude) &&
      onDetectGps
    ) {
      onDetectGps({ silent: true });
    }
  }, [isCartDrawerOpen, deliverySpeed, userLatitude, userLongitude, onDetectGps]);
  const [catalogSort, setCatalogSort] = useState<"default" | "price_asc" | "price_desc" | "rating">("default");
  const [onlySpecialOffers, setOnlySpecialOffers] = useState(false);
  const [partnerTypeFilter, setPartnerTypeFilter] = useState<"all" | "Pishiriqchi" | "Restoran" | "Sexchi">("all");
  const [showUtilityBanner, setShowUtilityBanner] = useState(true);
  const [showDesktopStudioGuide, setShowDesktopStudioGuide] = useState(false);
  const [showDesktopCartGuide, setShowDesktopCartGuide] = useState(false);
  const [isEditingInlinePhone, setIsEditingInlinePhone] = useState(false);
  const [inlinePhoneDraft, setInlinePhoneDraft] = useState("");
  const [isSavingInlinePhone, setIsSavingInlinePhone] = useState(false);
  const [inlinePhoneError, setInlinePhoneError] = useState<string | null>(null);
  const [copiedWentricCode, setCopiedWentricCode] = useState(false);

  const formattedWentricCode = useMemo(() => {
    const digits = String(wentricCode || "").replace(/\D/g, "");
    if (digits.length === 9) {
      return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6, 9)}`;
    }
    return digits || null;
  }, [wentricCode]);

  const handleCopyWentricCode = () => {
    const digits = String(wentricCode || "").replace(/\D/g, "");
    if (!digits) return;
    navigator.clipboard?.writeText(digits);
    setCopiedWentricCode(true);
    window.setTimeout(() => setCopiedWentricCode(false), 1800);
  };

  const desktopAvatarInputRef = useRef<HTMLInputElement | null>(null);
  const desktopOrderFileInputRef = useRef<HTMLInputElement | null>(null);
  const partnerCarouselRef = useRef<HTMLDivElement | null>(null);

  const scrollPartnerCarousel = (direction: -1 | 1) => {
    partnerCarouselRef.current?.scrollBy({
      left: direction * 340,
      behavior: "smooth",
    });
  };

  const handleSaveInlinePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = inlinePhoneDraft.trim();
    const digits = clean.replace(/\D/g, "").length;
    if (clean && (digits < 7 || digits > 15)) {
      setInlinePhoneError("Kamida 7 ta raqam kiriting (+998 90 123 45 67).");
      return;
    }
    setInlinePhoneError(null);
    setIsSavingInlinePhone(true);
    try {
      const prevPhone = userPhone;
      const res = await patchProfileFields({ phone: clean });
      if (!res.ok) {
        setInlinePhoneError(res.error || "Telefon raqamini saqlab bo'lmadi.");
        showToastMsg(res.error || "Telefon raqamini saqlab bo'lmadi.");
        return;
      }
      if (clean && (!deliveryPhone.trim() || deliveryPhone.trim() === prevPhone)) {
        setDeliveryPhone(clean);
      }
      setIsEditingInlinePhone(false);
      showToastMsg(clean ? "Kontakt raqamingiz saqlandi!" : "Telefon raqam tozalandi.");
    } finally {
      setIsSavingInlinePhone(false);
    }
  };

  const favCount = useMemo(
    () => Object.values(favorites).filter(Boolean).length,
    [favorites]
  );
  const activeOrdersCount = useMemo(
    () => ordersList.filter((o) => o.rawStatus !== "completed" && o.rawStatus !== "delivered" && o.rawStatus !== "cancelled").length,
    [ordersList]
  );

  const categoryNames = useMemo(() => {
    const names = categoriesList.length > 0
      ? categoriesList.map((c) => c.name)
      : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"];
    return ["Barchasi", ...names];
  }, [categoriesList]);

  const sortedCatalogProducts = useMemo(() => {
    const list = filteredProducts.filter((p) => !onlySpecialOffers || p.isSpecialOffer);
    if (catalogSort === "price_asc") return [...list].sort((a, b) => a.price - b.price);
    if (catalogSort === "price_desc") return [...list].sort((a, b) => b.price - a.price);
    if (catalogSort === "rating") return [...list].sort((a, b) => b.rating - a.rating);
    return list;
  }, [filteredProducts, catalogSort, onlySpecialOffers]);

  const quoteStatusText = (status?: string) => {
    switch (status) {
      case "quoted":
        return "Narx tasdiqlandi";
      case "pending_quote":
        return "Restoran ko'rib chiqmoqda";
      case "rejected":
        return "Rad etildi";
      case "ordered":
        return "Buyurtma qilindi";
      default:
        return "Ariza yuborilmagan";
    }
  };

  const formatPrice = (val: number) => `${Number(val || 0).toLocaleString()} so'm`;

  const getBrandInitials = (name: string) => {
    const parts = String(name || "SM")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return String(name || "SM").slice(0, 2).toUpperCase();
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

  const renderProductCard = (p: Product) => {
    const isSaved = Boolean(favorites[p.id]);
    const brandTarget = resolveBrandForProduct(p);
    return (
      <ProductCard
        key={p.id}
        product={p}
        brand={brandTarget}
        isFavorite={isSaved}
        variant="default"
        onOpenProduct={onOpenProductPage}
        onOpenBrand={onOpenRestaurantPortfolio}
        onToggleFavorite={toggleFavorite}
        onAddToCart={(prod) => addToCart(prod.name, prod.price, prod.image, prod.id)}
      />
    );
  };

  const renderCartAndCheckoutContent = (isDrawer: boolean) => (
    <div className={isDrawer ? "flex flex-col h-full" : "space-y-8"}>
      {cartItemsList.length > 0 ? (
        <div className={isDrawer ? "flex-1 overflow-y-auto px-6 py-5 space-y-5" : "grid grid-cols-12 gap-8 items-start"}>
          {/* Items Column */}
          <div className={isDrawer ? "space-y-3" : "col-span-7 space-y-4"}>
            {cartItemsList.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl p-4 border border-[#E6DACB] flex items-center gap-4"
              >
                <img
                  src={item.image}
                  alt={item.name}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-xl object-cover shrink-0 bg-[#F4ECE2]"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="font-semibold text-[15px] text-[#23140B] truncate">
                      {item.name}
                    </h4>
                    <button
                      type="button"
                      onClick={() => removeCartItem(item.id)}
                      aria-label="O'chirish"
                      className="text-[#8A6D5B] hover:text-rose-600 p-1 cursor-pointer transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-[13px] text-[#6E5647] mt-0.5 tabular-nums">
                    {formatPrice(item.unitPrice)} / dona
                  </p>
                  <div className="mt-3 flex items-center justify-between">
                    <div className="inline-flex items-center border border-[#E0D2C1] rounded-xl bg-[#FAF6F0]">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.id, -1)}
                        aria-label="Kamaytirish"
                        className="w-8 h-8 flex items-center justify-center text-[#3B1B0B] hover:bg-[#EFE5D8] rounded-l-xl cursor-pointer transition"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-3 text-[13px] font-bold text-[#23140B] tabular-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.id, 1)}
                        aria-label="Ko'paytirish"
                        className="w-8 h-8 flex items-center justify-center text-[#3B1B0B] hover:bg-[#EFE5D8] rounded-r-xl cursor-pointer transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="font-bold text-[15px] text-[#3B1B0B] tabular-nums">
                      {formatPrice(item.unitPrice * item.quantity)}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Checkout Controls Column */}
          <div className={isDrawer ? "space-y-4" : "col-span-5 bg-white rounded-2xl p-6 border border-[#E6DACB] sticky top-24 space-y-5"}>
            {/* Concise Collapsible Checkout Guide */}
            <div className="bg-[#FAF6F0] rounded-xl border border-[#E6DACB] px-4 py-2.5">
              <button
                type="button"
                onClick={() => setShowDesktopCartGuide((v) => !v)}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span className="text-[12px] font-bold text-[#4B2510]">
                  Yetkazish va to&apos;lov ko&apos;rsatmasi
                </span>
                <span className="text-[11px] font-semibold text-[#6E5647]">
                  {showDesktopCartGuide ? "Yopish" : "O'qish"}
                </span>
              </button>
              {showDesktopCartGuide && (
                <div className="mt-2 pt-2 border-t border-[#E6DACB] space-y-1 text-[11.5px] text-[#5D473A] leading-relaxed">
                  <p>
                    <strong>Tayyor tort:</strong> minimal {storeSettings.readyCakeMinMinutes ?? 45} daqiqa.{" "}
                    <strong>AI maxsus tort:</strong> 3 soat – 10 kun.
                  </p>
                  <p>
                    <strong>O&apos;zim olib ketaman:</strong> 0 so&apos;m yetkazish va hisobingizga{" "}
                    <strong>+{formatPrice(storeSettings.pickupBonusAmount ?? 3400)}</strong> sovg&apos;a beramiz.
                  </p>
                  <p>
                    <strong>To&apos;lov:</strong> xavfsiz onlayn TolovGo.uz orqali.
                  </p>
                </div>
              )}
            </div>

            {/* Delivery Address & Live GPS */}
            {(() => {
              const hasGps = isValidLatLng(userLatitude, userLongitude);
              return (
                <div className="bg-[#FAF6F0] rounded-xl p-4 border border-[#E6DACB] space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B]">
                          Yetkazib berish manzili
                        </p>
                        {isDetectingGps ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800">
                            <Loader2 className="w-3 h-3 animate-spin" />
                            <span>GPS aniqlanmoqda...</span>
                          </span>
                        ) : hasGps ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                            <CheckCircle2 className="w-3 h-3" />
                            <span>GPS aniqlandi</span>
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold text-amber-700">
                            GPS aniqlanmagan
                          </span>
                        )}
                      </div>
                      <p className="text-[13.5px] font-semibold text-[#23140B] truncate mt-0.5">
                        {hasGps || userAddress !== "Toshkent sh., Amir Temur ko'chasi 15-uy"
                          ? userAddress
                          : "Joylashuv hali belgilanmagan"}
                      </p>
                      {hasGps && (
                        <div className="flex flex-wrap items-center gap-2 mt-1 text-[11px] font-semibold">
                          <span className="font-mono text-[#6E5647] tabular-nums">
                            {Number(userLatitude).toFixed(5)}, {Number(userLongitude).toFixed(5)}
                          </span>
                          <a
                            href={buildGoogleMapsUrl(Number(userLatitude), Number(userLongitude))}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                          >
                            <span>Google Maps</span>
                            <ExternalLink className="w-2.5 h-2.5" />
                          </a>
                          <a
                            href={buildYandexMapsUrl(Number(userLatitude), Number(userLongitude))}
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
                    <button
                      type="button"
                      onClick={openAddressModal}
                      className="text-[12px] font-bold text-[#4B2510] hover:underline shrink-0 cursor-pointer"
                    >
                      Xarita
                    </button>
                  </div>
                  {onDetectGps && (
                    <button
                      type="button"
                      disabled={isDetectingGps}
                      onClick={() => onDetectGps({ force: true })}
                      className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11.5px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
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
                  )}
                </div>
              );
            })()}

            {/* Required Active Delivery Phone Number */}
            <div className="bg-[#FAF6F0] rounded-xl p-4 border border-[#E6DACB] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-bold uppercase tracking-wider text-[#4B2510]">
                  Yetkazib berishda ishlab turgan telefon raqam *
                </label>
                {userPhone &&
                  userPhone !== "Kiritilmagan" &&
                  deliveryPhone.trim() !== userPhone.trim() && (
                    <button
                      type="button"
                      onClick={() => setDeliveryPhone(userPhone)}
                      className="text-[11.5px] font-bold text-[#4B2510] hover:underline cursor-pointer whitespace-nowrap"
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
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 text-[13.5px] font-bold text-[#23140B] tabular-nums focus:outline-none focus:border-[#4B2510]"
              />
              <p className="text-[11px] text-[#6E5647]">
                Kuryer yetkazib berishda bog&apos;lanishi uchun hozir ishlayotgan raqamingizni kiriting.
              </p>
            </div>

            {/* Delivery Speed & Pickup Tier */}
            <div className="space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B]">
                Yetkazib berish va olib ketish usuli
              </p>
              {hasCustomAiCakeInCart ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] font-semibold text-amber-900 leading-snug">
                  Maxsus AI tort tayyorlash kamida {Math.max(3, storeSettings.selfDeliveryMinHours ?? 3)} soat + kuryer (~{storeSettings.readyCakeMinMinutes ?? 45} daq) = jami{" "}
                  <strong>kamida {Math.floor(minCustomAiDeliveryMinutes / 60)} soat {minCustomAiDeliveryMinutes % 60} daq</strong> vaqt oladi. Tezkor kuryer o&apos;rniga Vaqtli yetkazish yoki Olib ketish tanlanadi.
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-1.5 text-[11.5px] font-semibold text-emerald-900">
                  Tayyor mahsulotlar: taxminan {readyCartPrepMinutes} daqiqada tayyorlanib yetkaziladi.
                </div>
              )}
              <div className="grid grid-cols-3 gap-2">
                {[
                  {
                    id: "fast" as const,
                    label: "Tez",
                    eta: "30–45 daq",
                    priceLabel: formatPrice(storeSettings.expressDeliveryFee),
                    icon: Zap,
                  },
                  {
                    id: "medium" as const,
                    label: "O'rtacha",
                    eta: "60–90 daq",
                    priceLabel:
                      cartSubtotal >= storeSettings.freeDeliveryThreshold
                        ? "Bepul"
                        : formatPrice(storeSettings.standardDeliveryFee),
                    icon: Truck,
                  },
                  {
                    id: "slow" as const,
                    label: "Loob",
                    eta: "2–3 soat",
                    priceLabel:
                      cartSubtotal >= storeSettings.freeDeliveryThreshold
                        ? "Bepul"
                        : formatPrice(storeSettings.slowDeliveryFee),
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
                      className={`p-3 rounded-xl border text-left transition ${
                        hasCustomAiCakeInCart
                          ? "bg-gray-100 text-gray-400 border-gray-200 cursor-not-allowed opacity-60"
                          : active
                          ? "bg-[#4B2510] text-white border-[#4B2510] cursor-pointer"
                          : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#FAF6F0] cursor-pointer"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span>{tier.label}</span>
                      </div>
                      <p className={`text-[11px] mt-1 ${hasCustomAiCakeInCart ? "text-gray-400" : active ? "text-amber-100" : "text-[#6E5647]"}`}>
                        {tier.eta}
                      </p>
                      <p
                        className={`text-[12px] font-bold mt-1 tabular-nums ${
                          hasCustomAiCakeInCart ? "text-gray-400" : active ? "text-amber-300" : "text-[#4B2510]"
                        }`}
                      >
                        {hasCustomAiCakeInCart ? "AI tortga yopiq" : tier.priceLabel}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  onClick={() => setDeliverySpeed("scheduled")}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-3 ${
                    deliverySpeed === "scheduled"
                      ? "bg-[#4B2510] text-white border-[#4B2510]"
                      : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#FAF6F0]"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
                      <Calendar className="w-3.5 h-3.5 shrink-0" />
                      <span>O&apos;zimiz yetkazamiz (Vaqt belgilash)</span>
                    </div>
                    <p className={`text-[11px] mt-0.5 ${deliverySpeed === "scheduled" ? "text-amber-100" : "text-[#6E5647]"}`}>
                      {!hasCustomAiCakeInCart
                        ? `Tayyor tort: ${readyCartPrepMinutes} daqiqadan – ${storeSettings.selfDeliveryMaxDays ?? 10} kungacha`
                        : `Tayyorlash (${storeSettings.selfDeliveryMinHours ?? 3} soat) + yetkazish (~${storeSettings.readyCakeMinMinutes ?? 45} daq) = Kamida ${Math.floor(minCustomAiDeliveryMinutes / 60)}s ${minCustomAiDeliveryMinutes % 60}d`}
                    </p>
                  </div>
                  <span className={`text-[12px] font-bold tabular-nums shrink-0 ${deliverySpeed === "scheduled" ? "text-amber-300" : "text-[#4B2510]"}`}>
                    {cartSubtotal >= storeSettings.freeDeliveryThreshold
                      ? "Bepul"
                      : formatPrice(storeSettings.scheduledDeliveryFee ?? 12000)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setDeliverySpeed("pickup")}
                  className={`p-3 rounded-xl border text-left transition cursor-pointer flex items-center justify-between gap-3 ${
                    deliverySpeed === "pickup"
                      ? "bg-emerald-700 text-white border-emerald-700"
                      : "bg-emerald-50/70 text-emerald-950 border-emerald-200 hover:bg-emerald-50"
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-1.5 text-[12.5px] font-bold">
                      <Store className="w-3.5 h-3.5 shrink-0" />
                      <span>O&apos;zim olib ketaman · 0 so&apos;m</span>
                    </div>
                    <p className={`text-[11px] mt-0.5 font-medium ${deliverySpeed === "pickup" ? "text-emerald-100" : "text-emerald-700"}`}>
                      {(storeSettings.pickupBonusAmount ?? 3400) > 0
                        ? `Sizga +${formatPrice(storeSettings.pickupBonusAmount ?? 3400)} bonus sovg'a beramiz!`
                        : "Do'kon punktidan o'zingiz bepul olib ketasiz"}
                    </p>
                  </div>
                  {(storeSettings.pickupBonusAmount ?? 3400) > 0 && (
                    <span className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 tabular-nums ${
                      deliverySpeed === "pickup" ? "bg-white text-emerald-800" : "bg-emerald-600 text-white"
                    }`}>
                      +{formatPrice(storeSettings.pickupBonusAmount ?? 3400)} sovg&apos;a
                    </span>
                  )}
                </button>
              </div>

              {deliverySpeed === "scheduled" && (
                <div className="bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[12px] font-bold text-[#3B1B0B]">
                      Yetkazib berish sanasi va soati
                    </span>
                    <span className="text-[11px] text-[#6E5647]">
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
                    className="w-full bg-white border border-[#E0D2C1] rounded-lg px-3 py-2 text-[12.5px] font-semibold text-[#23140B]"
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
                          className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border transition cursor-pointer tabular-nums ${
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
                        className={`px-2.5 py-1.5 rounded-lg text-[11.5px] font-semibold border transition cursor-pointer tabular-nums ${
                          scheduledTimeSlot === slot
                            ? "bg-[#4B2510] text-white border-[#4B2510]"
                            : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#F4ECE2]"
                        }`}
                      >
                        {slot}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {deliverySpeed === "pickup" && (storeSettings.pickupBonusAmount ?? 3400) > 0 && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-start gap-2.5 text-emerald-900">
                  <Gift className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <p className="text-[12px] leading-snug font-medium">
                    Buyurtma tasdiqlanganda hisobingizga{" "}
                    <strong className="tabular-nums">
                      +{formatPrice(storeSettings.pickupBonusAmount ?? 3400)}
                    </strong>{" "}
                    bonus sovg&apos;a qo&apos;shiladi (bu sizdan olinmaydi, biz sizga beramiz!).
                  </p>
                </div>
              )}
            </div>

            {/* Unified Payment Gateway (TolovGo) */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B]">
                  Yagona onlayn to&apos;lov tizimi
                </p>
                <span className="text-[11px] font-semibold text-emerald-700">
                  {tolovgoConfigured ? "TolovGo.uz faol" : "Xavfsiz onlayn to'lov"}
                </span>
              </div>
              <div className="p-3.5 rounded-xl bg-[#4B2510] text-white border border-[#4B2510] space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 shrink-0 text-amber-200" />
                    <span className="text-[13px] font-bold">{UNIFIED_PAYMENT_METHOD}</span>
                  </div>
                  <span className="text-[11px] font-medium text-amber-100">Faol tanlov</span>
                </div>
                <p className="text-[11.5px] text-amber-100/90 leading-snug">
                  To&apos;lov sahifasi ichida Payme, Click, Uzum Bank, Uzcard yoki Humo kartalaridan
                  birini tanlaysiz.
                </p>
              </div>
            </div>

            {/* Birthday Inscription & Extras (Clean Single-Line Toggle) */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setShowCartBirthdayExtras((prev) => !prev)}
                  className="text-[12.5px] font-bold text-[#4B2510] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Gift className="w-4 h-4" />
                  <span>
                    Tortga yozuv va bayram qo&apos;shimchalari
                    {birthdayExtrasTotal > 0 ? ` (+${formatPrice(birthdayExtrasTotal)})` : ""}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCartBirthdayExtras((prev) => !prev)}
                  className="text-[11.5px] font-semibold text-[#6E5647] hover:underline cursor-pointer"
                >
                  {showCartBirthdayExtras ? "Yopish" : "Tanlash"}
                </button>
              </div>
              {(showCartBirthdayExtras || cakeInscription.trim().length > 0 || birthdayExtras.length > 0) && (
                <div className="bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl p-3 space-y-2.5">
                  <input
                    type="text"
                    maxLength={40}
                    value={cakeInscription}
                    onChange={(e) => setCakeInscription(e.target.value)}
                    placeholder="Tort ustiga ism / tabrik yozuvi (max 40 belgi)..."
                    className="w-full bg-white border border-[#E0D2C1] rounded-lg px-3 py-2 text-[12.5px] text-[#23140B] placeholder-[#9D8576] focus:outline-none focus:border-[#4B2510]"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {BIRTHDAY_EXTRAS.map((extra) => {
                      const selected = birthdayExtras.includes(extra.id);
                      return (
                        <button
                          key={extra.id}
                          type="button"
                          onClick={() => toggleBirthdayExtra(extra.id)}
                          className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border transition cursor-pointer tabular-nums ${
                            selected
                              ? "bg-[#4B2510] text-white border-[#4B2510]"
                              : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#F4ECE2]"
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

            {/* Order Private File Attachments (Admin & Restaurant Only) */}
            <div className="bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-[12.5px] font-bold text-[#23140B]">
                    Buyurtmaga fayl / namuna biriktirish
                  </p>
                  <p className="text-[11px] text-[#6E5647]">
                    Faqat Admin va Restoranga ko&apos;rinadi ({orderAttachmentIds.length} ta tanlandi)
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isUploadingOrderFile}
                  onClick={() => desktopOrderFileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-white border border-[#E0D2C1] hover:bg-[#F4ECE2] text-[12px] font-semibold text-[#4B2510] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Paperclip className="w-3.5 h-3.5" />
                  <span>{isUploadingOrderFile ? "Yuklanmoqda..." : "+ Fayl yuklash"}</span>
                </button>
              </div>
              {uploadedMediaFiles.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {uploadedMediaFiles.slice(0, 10).map((file) => {
                    const selected = orderAttachmentIds.includes(file.id);
                    return (
                      <div
                        key={file.id}
                        className={`inline-flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg border text-[11.5px] font-semibold ${
                          selected
                            ? "bg-[#4B2510] text-white border-[#4B2510]"
                            : "bg-white text-[#23140B] border-[#E0D2C1]"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleOrderAttachment(file.id)}
                          className="max-w-[160px] truncate cursor-pointer text-left"
                        >
                          {selected ? "✓ " : "+ "}
                          {file.fileName}
                        </button>
                        <button
                          type="button"
                          disabled={deletingMediaId === file.id}
                          onClick={() => onDeleteMediaFile(file.id)}
                          aria-label="Faylni o'chirish"
                          className={`p-1 rounded cursor-pointer ${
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

            {/* Customer Note & Promo & Bonus */}
            <div className="space-y-3">
              <input
                type="text"
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Kuryer uchun izoh (domofon, eshik oldida...)"
                className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 text-[13px] text-[#23140B] placeholder-[#9D8576] focus:outline-none focus:border-[#4B2510]"
              />

              <div className="flex items-center justify-between bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5">
                <div className="min-w-0">
                  <p className="text-[12.5px] font-bold text-[#23140B] truncate">
                    {activeCheckoutPromo ? "Aksiya chegirmasi faol" : "Promokod qo'llash"}
                  </p>
                  <p className="text-[11px] text-[#6E5647] truncate">
                    {activeCheckoutPromo ? activeCheckoutPromo.label : "Chegirma yoki bonus"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openPromoModal}
                  className="text-[12px] font-bold text-[#4B2510] hover:underline cursor-pointer shrink-0"
                >
                  {activeCheckoutPromo ? "O'zgartirish" : "Kiritish"}
                </button>
              </div>

              {bonusCoins > 0 && (
                <div className="flex items-center justify-between bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5">
                  <div>
                    <p className="text-[12.5px] font-bold text-[#23140B]">Bonuslardan foydalanish</p>
                    <p className="text-[11px] text-[#6E5647] tabular-nums">
                      Mavjud: {formatPrice(bonusCoins)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setUseBonusInCart((v) => !v)}
                    aria-label="Bonusdan foydalanish"
                    className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                      useBonusInCart ? "bg-[#4B2510]" : "bg-[#D8C9B8]"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white transition-transform ${
                        useBonusInCart ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              )}
            </div>

            {/* Totals Breakdown */}
            <div className="border-t border-[#E6DACB] pt-4 space-y-2 text-[13px]">
              <div className="flex justify-between text-[#6E5647]">
                <span>Mahsulotlar ({cartCount} dona)</span>
                <span className="font-semibold text-[#23140B] tabular-nums">
                  {formatPrice(Math.max(0, cartSubtotal - birthdayExtrasTotal))}
                </span>
              </div>
              {birthdayExtrasTotal > 0 && (
                <div className="flex justify-between text-[#6E5647]">
                  <span>Bayram qo&apos;shimchalari ({birthdayExtras.length} ta)</span>
                  <span className="font-semibold text-[#4B2510] tabular-nums">
                    +{formatPrice(birthdayExtrasTotal)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#6E5647]">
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
                <span className={`font-semibold tabular-nums ${deliveryFee === 0 ? "text-emerald-700" : "text-[#23140B]"}`}>
                  {deliveryFee === 0 ? "0 so'm (Bepul)" : formatPrice(deliveryFee)}
                </span>
              </div>
              {deliverySpeed === "pickup" && (storeSettings.pickupBonusAmount ?? 3400) > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>O&apos;zim olib ketaman bonusi (sovg&apos;a)</span>
                  <span className="tabular-nums">+{formatPrice(storeSettings.pickupBonusAmount ?? 3400)}</span>
                </div>
              )}
              <div className="flex justify-between text-[#6E5647]">
                <span>Xizmat haqi ({storeSettings.serviceFeePercent}%)</span>
                <span className="font-semibold text-[#23140B] tabular-nums">
                  {formatPrice(serviceFee)}
                </span>
              </div>
              {promoDiscountAmount > 0 && (
                <div className="flex justify-between text-indigo-700 font-medium">
                  <span>Chegirma ({activeCheckoutPromo?.label || "Aksiya"})</span>
                  <span className="tabular-nums">-{formatPrice(promoDiscountAmount)}</span>
                </div>
              )}
              {appliedBonus > 0 && (
                <div className="flex justify-between text-amber-800 font-medium">
                  <span>Bonus chegirmasi</span>
                  <span className="tabular-nums">-{formatPrice(appliedBonus)}</span>
                </div>
              )}
              <div className="border-t border-dashed border-[#D8C9B8] pt-3 flex justify-between items-baseline">
                <span className="text-[15px] font-bold text-[#23140B]">Jami to&apos;lov</span>
                <span className="text-[20px] font-bold text-[#3B1B0B] tabular-nums">
                  {formatPrice(cartTotal)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={isPlacingOrder}
              onClick={async () => {
                await handlePlaceOrder();
                setIsCartDrawerOpen(false);
              }}
              className="w-full py-3.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[14px] font-semibold transition cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
            >
              {isPlacingOrder ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingBag className="w-4 h-4" />}
              <span>{isPlacingOrder ? "TolovGo yaratilmoqda..." : "TolovGo orqali to'lash"}</span>
            </button>
            <p className="text-[11px] text-center text-[#6E5647] leading-relaxed">
              Tasdiqlash orqali{" "}
              <a
                href="/offer"
                onClick={(e) => {
                  setIsCartDrawerOpen(false);
                  onOpenLegalDoc("offer", e);
                }}
                className="font-semibold text-[#4B2510] underline cursor-pointer"
              >
                Ommaviy oferta
              </a>{" "}
              va{" "}
              <a
                href="/privacy"
                onClick={(e) => {
                  setIsCartDrawerOpen(false);
                  onOpenLegalDoc("privacy", e);
                }}
                className="font-semibold text-[#4B2510] underline cursor-pointer"
              >
                Maxfiylik siyosati
              </a>{" "}
              bilan tanishganingizni tasdiqlaysiz.
            </p>
          </div>
        </div>
      ) : (
        <div className="py-16 px-6 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#F4ECE2] text-[#4B2510] flex items-center justify-center mx-auto border border-[#E6DACB]">
            <ShoppingBag className="w-6 h-6" />
          </div>
          <h3 className="font-display text-xl font-semibold text-[#23140B]">
            Savatchangiz hozircha bo&apos;sh
          </h3>
          <p className="text-[14px] text-[#6E5647] max-w-sm mx-auto">
            Katalogdan mualliflik tortlari, shokoladlar yoki sovg&apos;a to&apos;plamlarini tanlang.
          </p>
          <button
            type="button"
            onClick={() => {
              setIsCartDrawerOpen(false);
              setActiveTab("search");
            }}
            className="px-6 py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13.5px] font-semibold transition cursor-pointer inline-flex items-center gap-2"
          >
            <span>Katalogga o&apos;tish</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <div className="min-h-screen relative bg-[#F8F3EC] text-[#23140B] flex flex-col">
      {/* Desktop-Only Crisp Cake Background Layer (Zero Blur, Strictly Desktop) */}
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none select-none overflow-hidden"
      >
        <img
          src={DESKTOP_CAKE_BACKGROUND}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#FAF6F0]/55 via-[#FAF6F0]/18 to-[#FAF6F0]/48" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#FAF6F0]/45 via-transparent to-[#FAF6F0]/60" />
      </div>

      <input
        ref={desktopOrderFileInputRef}
        type="file"
        accept="image/*,.pdf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadOrderFile(f);
          e.target.value = "";
        }}
      />
      {/* Slim Dismissible Top Utility Strip (<= 36px) */}
      {showUtilityBanner && (
        <div className="relative z-10 bg-[#3B1B0B] text-[#FAF6F0] text-[12px] border-b border-[#5B2E10]">
          <div className="max-w-[1380px] mx-auto px-8 h-9 flex items-center justify-between gap-6">
            <div className="flex items-center gap-5 min-w-0">
              <button
                type="button"
                onClick={openAddressModal}
                className="inline-flex items-center gap-1.5 hover:text-amber-200 transition cursor-pointer truncate max-w-[360px]"
              >
                <MapPin className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                <span className="truncate">{userAddress}</span>
              </button>
              <span className="text-[#8F6E59] hidden xl:inline">|</span>
              <span className="hidden xl:inline text-[#E6D5C3]">
                {formatPrice(storeSettings.freeDeliveryThreshold)} {SITE_DICTIONARY[lang].utility.freeDeliveryFrom} · {storeSettings.workingHours}
              </span>
            </div>

            <div className="flex items-center gap-5 shrink-0">
              {(isRestaurantPartner || canAccessAdmin) && (
                <button
                  type="button"
                  onClick={openPartnerPortal}
                  className="inline-flex items-center gap-1.5 text-amber-200 hover:text-white font-semibold cursor-pointer transition"
                >
                  <Store className="w-3.5 h-3.5" />
                  <span>Restoran Kabineti</span>
                </button>
              )}
              {canAccessMarketing && (
                <button
                  type="button"
                  onClick={openMarketingPanel}
                  className="inline-flex items-center gap-1.5 text-amber-200 hover:text-white font-semibold cursor-pointer transition"
                >
                  <Megaphone className="w-3.5 h-3.5" />
                  <span>Marketing Hub</span>
                </button>
              )}
              {canAccessAdmin && (
                <button
                  type="button"
                  onClick={openAdminPanel}
                  className="inline-flex items-center gap-1.5 text-amber-300 hover:text-white font-bold cursor-pointer transition"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>{isMasterAdmin ? "Master CRM" : "Admin CRM"}</span>
                </button>
              )}
              {onChangeLang && (
                <div
                  role="group"
                  aria-label={SITE_DICTIONARY[lang].utility.languageLabel}
                  className="inline-flex items-center gap-0.5 border border-[#6F4528] rounded-md p-0.5 bg-[#2B1508]/60"
                >
                  {SITE_LANG_OPTIONS.map((opt) => {
                    const active = lang === opt.code;
                    return (
                      <button
                        key={opt.code}
                        type="button"
                        onClick={() => onChangeLang(opt.code)}
                        aria-pressed={active}
                        className={`px-1.5 py-0.5 text-[10.5px] font-semibold rounded transition cursor-pointer whitespace-nowrap shrink-0 ${
                          active
                            ? "bg-amber-200 text-[#2B1508]"
                            : "text-[#DFD0C0] hover:text-white"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("favorites")}
                className="inline-flex items-center gap-1.5 hover:text-amber-200 cursor-pointer transition"
              >
                <Bookmark className="w-3.5 h-3.5" />
                <span>{SITE_DICTIONARY[lang].nav.favorites} ({favCount})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("profile")}
                className="inline-flex items-center gap-1.5 hover:text-amber-200 cursor-pointer transition font-medium"
              >
                <User className="w-3.5 h-3.5" />
                <span>{userName}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowUtilityBanner(false)}
                aria-label="Yopish"
                className="text-[#B89B87] hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Strictly 3-Zone Sticky Desktop Header */}
      <header className="sticky top-0 z-30 bg-[#FAF6F0]/94 backdrop-blur-sm border-b border-[#E6DACB]">
        <div className="max-w-[1380px] mx-auto px-8 h-[72px] flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark (1 line) */}
          <button
            type="button"
            onClick={() => setActiveTab("home")}
            className="flex items-center gap-3 cursor-pointer shrink-0 focus:outline-none"
          >
            <img
              src="/assets/aistudio/sweetmarket_icon_trimmed.png"
              alt=""
              referrerPolicy="no-referrer"
              className="w-9 h-9 object-contain"
            />
            <span className="font-display text-[23px] font-bold tracking-tight text-[#3B1B0B] whitespace-nowrap">
              {storeSettings.storeName}
            </span>
          </button>

          {/* Zone 2: 5 Single-Line Navigation Links */}
          <nav className="flex items-center gap-8">
            {[
              { id: "home", label: SITE_DICTIONARY[lang].nav.home },
              { id: "search", label: SITE_DICTIONARY[lang].nav.catalog },
              { id: "ai_cake", label: SITE_DICTIONARY[lang].nav.aiStudio },
              { id: "restaurants", label: SITE_DICTIONARY[lang].nav.restaurants },
              {
                id: "orders",
                label:
                  activeOrdersCount > 0
                    ? `${SITE_DICTIONARY[lang].nav.orders} (${activeOrdersCount})`
                    : SITE_DICTIONARY[lang].nav.orders,
              },
            ].map((nav) => {
              const active = activeTab === nav.id;
              return (
                <button
                  key={nav.id}
                  type="button"
                  onClick={() => setActiveTab(nav.id)}
                  className={`py-2 text-[14.5px] font-semibold whitespace-nowrap shrink-0 border-b-2 transition cursor-pointer ${
                    active
                      ? "border-[#4B2510] text-[#23140B]"
                      : "border-transparent text-[#6E5647] hover:text-[#23140B]"
                  }`}
                >
                  {nav.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Primary Action CTA */}
          <button
            type="button"
            onClick={() => setIsCartDrawerOpen(true)}
            className="px-5 py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13.5px] font-semibold inline-flex items-center gap-2.5 transition cursor-pointer shrink-0 tabular-nums whitespace-nowrap"
          >
            <ShoppingBag className="w-4 h-4" />
            <span>
              {SITE_DICTIONARY[lang].nav.cart}
              {cartCount > 0 ? ` · ${cartCount}` : ""}
            </span>
          </button>
        </div>
      </header>

      {/* Main Website Content */}
      <main className="flex-1 relative z-10">
        {/* ================= HOME VIEW (Max 4 Sections) ================= */}
        {activeTab === "home" && (
          <div>
            {/* Section 1: Editorial Split Hero */}
            <section className="max-w-[1380px] mx-auto px-8 pt-10 pb-12">
              <div className="grid grid-cols-12 gap-10 items-center">
                <div className="col-span-6 space-y-6 bg-[#FAF6F0]/92 rounded-3xl p-8 border border-[#E6DACB] shadow-md">
                  <p className="text-[12px] font-bold tracking-[0.08em] text-[#8A6D5B]">
                    {SITE_DICTIONARY[lang].hero.eyebrowCity} · {storeSettings.tagline}
                  </p>
                  <h1 className="font-display text-[clamp(2.5rem,3.6vw,3.75rem)] font-semibold text-[#23140B] leading-[1.07] tracking-tight text-balance">
                    {SITE_DICTIONARY[lang].hero.title}
                  </h1>
                  <p className="text-[16px] text-[#5D473A] leading-relaxed max-w-xl">
                    {SITE_DICTIONARY[lang].hero.subtitle}
                  </p>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => setActiveTab("search")}
                      className="px-6 py-3.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[14.5px] font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <span>{SITE_DICTIONARY[lang].hero.ctaCatalog}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={onOpenGiftChat}
                      className="px-5 py-3.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-[#3B1B0B] border border-amber-300 text-[14.5px] font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Gift className="w-4 h-4 text-[#6F3A17]" />
                      <span>{SITE_DICTIONARY[lang].hero.ctaGiftAdvisor}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("ai_cake")}
                      className="px-5 py-3.5 rounded-xl bg-white hover:bg-[#F4ECE2] text-[#3B1B0B] border border-[#D8C9B8] text-[14.5px] font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Wand2 className="w-4 h-4 text-[#8A5127]" />
                      <span>{SITE_DICTIONARY[lang].hero.ctaAiStudio}</span>
                    </button>
                  </div>

                  <div className="pt-6 border-t border-[#E6DACB] grid grid-cols-3 gap-6 text-[13px]">
                    <div>
                      <p className="font-bold text-[#23140B] tabular-nums">
                        {formatPrice(storeSettings.freeDeliveryThreshold)}
                      </p>
                      <p className="text-[#6E5647] mt-0.5">{SITE_DICTIONARY[lang].hero.freeDeliveryLabel}</p>
                    </div>
                    <div>
                      <p className="font-bold text-[#23140B]">{SITE_DICTIONARY[lang].hero.speedsTitle}</p>
                      <p className="text-[#6E5647] mt-0.5">{SITE_DICTIONARY[lang].hero.speedsSubtitle}</p>
                    </div>
                    <div>
                      <p className="font-bold text-[#23140B] tabular-nums">
                        {storeSettings.cashbackPercent}% Cashback
                      </p>
                      <p className="text-[#6E5647] mt-0.5">{SITE_DICTIONARY[lang].hero.cashbackLabel}</p>
                    </div>
                  </div>
                </div>

                <div className="col-span-6">
                  <div className="relative aspect-[4/3] rounded-3xl overflow-hidden bg-[#EDE2D4] border border-[#E6DACB]">
                    <img
                      src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
                      alt="SweetMarket shirinliklar kolleksiyasi"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#23140B]/60 via-transparent to-transparent" />
                    {bannersList[0] ? (
                      <div className="absolute bottom-6 left-6 right-6 flex items-end justify-between gap-4 text-white">
                        <div>
                          <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-amber-200">
                            {bannersList[0].discountLabel || "Mavsumiy taklif"}
                          </p>
                          <h2 className="font-display text-2xl font-semibold mt-1">
                            {bannersList[0].title}
                          </h2>
                          {bannersList[0].subtitle && (
                            <p className="text-[13px] text-amber-100/90 mt-1 line-clamp-1">
                              {bannersList[0].subtitle}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            if (bannersList[0].hasPromo) {
                              onRedeemBannerPromo(bannersList[0].id);
                            } else {
                              setActiveTab("search");
                            }
                          }}
                          className="px-4 py-2 rounded-xl bg-white text-[#3B1B0B] text-[13px] font-semibold hover:bg-amber-50 transition cursor-pointer shrink-0"
                        >
                          {bannersList[0].ctaText || "Ko'rish"}
                        </button>
                      </div>
                    ) : (
                      <div className="absolute bottom-6 left-6 text-white">
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-amber-200">
                          Yangi pishirilgan kolleksiya
                        </p>
                        <p className="font-display text-xl font-semibold mt-0.5">
                          Har kuni 09:00 dan yangi mahsulotlar
                        </p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Clean 3-Step Customer Guide Strip */}
            <section className="max-w-[1380px] mx-auto px-8 pb-10">
              <div className="bg-white rounded-2xl border border-[#E6DACB] p-6 grid grid-cols-3 gap-8">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                    1-qadam · Tayyor mahsulotlar
                  </p>
                  <h3 className="text-[16px] font-semibold text-[#23140B] mt-1">
                    {storeSettings.readyCakeMinMinutes ?? 45}+ daqiqada tayyor
                  </h3>
                  <p className="text-[13px] text-[#6E5647] mt-1 leading-relaxed">
                    Katalogdagi tort ustiga bosing — tort ustiga ism yozdiring va shamlar qo&apos;shing.
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                    2-qadam · 1 qatli AI Studio
                  </p>
                  <h3 className="text-[16px] font-semibold text-[#23140B] mt-1">
                    Aniq sm o&apos;lcham va jonli maket
                  </h3>
                  <p className="text-[13px] text-[#6E5647] mt-1 leading-relaxed">
                    Balandlik va kenglikni (masalan, 10 × 45 sm) belgilang — hamkor usta yakuniy narxni tasdiqlaydi.
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                    3-qadam · Yetkazish &amp; Olib ketish
                  </p>
                  <h3 className="text-[16px] font-semibold text-[#23140B] mt-1">
                    +{formatPrice(storeSettings.pickupBonusAmount ?? 3400)} sovg&apos;a bonusi
                  </h3>
                  <p className="text-[13px] text-[#6E5647] mt-1 leading-relaxed">
                    O&apos;zimiz 3 soat – 10 kun oralig&apos;ida yetkazamiz yoki o&apos;zingiz olib ketsangiz bonus sovg&apos;a olasiz.
                  </p>
                </div>
              </div>
            </section>

            {/* Section 2: Featured Collection Grid */}
            <section className="max-w-[1380px] mx-auto px-8 py-10 mb-10 bg-[#FAF6F0]/92 rounded-3xl border border-[#E6DACB] shadow-sm">
              <div className="flex flex-wrap items-end justify-between gap-6 mb-8">
                <div>
                  <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                    Katalog tanlovi
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-[#23140B] mt-1">
                    Saralangan Mahsulotlar
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="relative w-64">
                    <Search className="w-4 h-4 text-[#8A6D5B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Mahsulot izlash..."
                      className="w-full bg-white border border-[#E0D2C1] rounded-xl pl-10 pr-8 py-2 text-[13px] text-[#23140B] placeholder-[#9D8576] focus:outline-none focus:border-[#4B2510]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        aria-label="Tozalash"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A6D5B] hover:text-[#23140B] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 bg-[#F4ECE2] p-1 rounded-xl border border-[#E6DACB]">
                    {categoryNames.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setSelectedCategory(cat)}
                        className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition cursor-pointer ${
                          selectedCategory === cat
                            ? "bg-white text-[#23140B] shadow-2xs"
                            : "text-[#6E5647] hover:text-[#23140B]"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {restaurantsList.length > 0 && (
                <div className="mb-8 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                        Hamkor Qandolatxonalar · {restaurantsList.length} ta brend
                      </p>
                      <h3 className="font-display text-2xl font-semibold text-[#23140B] mt-0.5">
                        Brend va Profil Karuseli
                      </h3>
                    </div>
                    <div className="flex items-center gap-2.5">
                      {selectedRestaurantId !== null && (
                        <button
                          type="button"
                          onClick={() => setSelectedRestaurantId(null)}
                          className="px-4 py-2 rounded-xl bg-white hover:bg-[#F4ECE2] border border-[#D8C9B8] text-[12.5px] font-bold text-[#4B2510] cursor-pointer transition"
                        >
                          Barcha do&apos;konlarni ko&apos;rsatish
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => scrollPartnerCarousel(-1)}
                        aria-label="Oldingi hamkorlar"
                        className="w-10 h-10 rounded-full bg-white hover:bg-[#F4ECE2] border border-[#D8C9B8] text-[#3B1B0B] flex items-center justify-center shadow-2xs cursor-pointer transition"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => scrollPartnerCarousel(1)}
                        aria-label="Keyingi hamkorlar"
                        className="w-10 h-10 rounded-full bg-white hover:bg-[#F4ECE2] border border-[#D8C9B8] text-[#3B1B0B] flex items-center justify-center shadow-2xs cursor-pointer transition"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div
                    ref={partnerCarouselRef}
                    className="flex items-stretch gap-4 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-smooth pb-2"
                  >
                    {restaurantsList.map((r, rIdx) => {
                      const isSelected = selectedRestaurantId === r.id;
                      const storeProdCount = productsList.filter((p) => p.restaurantId === r.id).length;
                      const coverSrc =
                        r.bannerImageUrl || PARTNER_COVER_FALLBACKS[rIdx % PARTNER_COVER_FALLBACKS.length];
                      return (
                        <div
                          key={r.id}
                          className={`group w-[292px] shrink-0 snap-start rounded-2xl overflow-hidden bg-white border transition flex flex-col ${
                            isSelected
                              ? "border-[#4B2510] ring-2 ring-[#4B2510]/20 shadow-md"
                              : "border-[#E6DACB] hover:border-[#C7A17A] shadow-2xs"
                          }`}
                        >
                          <div
                            onClick={() => setSelectedRestaurantId(isSelected ? null : r.id)}
                            className="relative h-32 w-full overflow-hidden bg-[#2E1508] cursor-pointer"
                          >
                            <img
                              src={coverSrc}
                              alt={r.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-center group-hover:scale-[1.03] transition-transform duration-300"
                            />
                            <div className="absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-black/70 to-transparent pointer-events-none" />
                            <span className="absolute bottom-2.5 right-3 text-[12px] font-bold text-white inline-flex items-center gap-1 tabular-nums">
                              <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                              {r.rating || "4.9"}
                            </span>
                          </div>

                          <div className="px-4 pb-4 flex-1 flex flex-col justify-between">
                            <div>
                              <div className="flex items-end justify-between gap-2 -mt-7 mb-2 relative z-10">
                                <button
                                  type="button"
                                  onClick={() =>
                                    onOpenRestaurantPortfolio({
                                      restaurantId: r.id,
                                      sellerName: r.name,
                                      sellerLogoUrl: r.logoUrl,
                                      sellerVerified: r.isVerified,
                                    })
                                  }
                                  aria-label={`${r.name} profili`}
                                  className="w-14 h-14 rounded-2xl bg-white p-0.5 shadow-md border-2 border-white overflow-hidden shrink-0 cursor-pointer"
                                >
                                  {r.logoUrl ? (
                                    <img
                                      src={r.logoUrl}
                                      alt={r.name}
                                      referrerPolicy="no-referrer"
                                      className="w-full h-full object-cover rounded-[13px]"
                                    />
                                  ) : (
                                    <span className="w-full h-full rounded-[13px] bg-[#4B2510] text-amber-200 text-sm font-black flex items-center justify-center">
                                      {getBrandInitials(r.name)}
                                    </span>
                                  )}
                                </button>
                                {r.isVerified && (
                                  <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-sky-700 pb-0.5">
                                    <BadgeCheck className="w-4 h-4 text-sky-500 shrink-0" />
                                    <span>Tasdiqlangan</span>
                                  </span>
                                )}
                              </div>

                              <button
                                type="button"
                                onClick={() =>
                                  onOpenRestaurantPortfolio({
                                    restaurantId: r.id,
                                    sellerName: r.name,
                                    sellerLogoUrl: r.logoUrl,
                                    sellerVerified: r.isVerified,
                                  })
                                }
                                className="text-left w-full cursor-pointer"
                              >
                                <h4 className="font-display text-[17px] font-semibold text-[#23140B] truncate hover:text-[#4B2510]">
                                  {r.name}
                                </h4>
                              </button>

                              <p className="text-[12px] text-[#6E5647] truncate mt-0.5">
                                {r.partnerCategory || "Qandolat uyi"} · {storeProdCount} ta mahsulot
                              </p>
                              <p className="text-[11.5px] text-[#8A6D5B] truncate mt-0.5">
                                {r.workingHours || "09:00 – 22:00"} · {r.address}
                              </p>
                            </div>

                            <div className="grid grid-cols-2 gap-2 pt-3">
                              <button
                                type="button"
                                onClick={() => setSelectedRestaurantId(isSelected ? null : r.id)}
                                className={`py-2 px-2.5 rounded-xl text-[12px] font-semibold transition cursor-pointer ${
                                  isSelected
                                    ? "bg-[#4B2510] text-white"
                                    : "bg-[#FAF6F0] hover:bg-[#EFE5D8] text-[#3B1B0B] border border-[#E0D2C1]"
                                }`}
                              >
                                {isSelected ? "Tanlangan ✓" : "Mahsulotlar"}
                              </button>
                              <a
                                href={`/partner-store/${encodeURIComponent(r.slug || String(r.id))}`}
                                onClick={(e) => {
                                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                                    return;
                                  }
                                  e.preventDefault();
                                  onOpenRestaurantPortfolio({
                                    restaurantId: r.id,
                                    sellerName: r.name,
                                    sellerLogoUrl: r.logoUrl,
                                    sellerVerified: r.isVerified,
                                  });
                                }}
                                className="py-2 px-2.5 rounded-xl bg-white hover:bg-[#FAF6F0] text-[#4B2510] border border-[#D8C9B8] text-[12px] font-semibold inline-flex items-center justify-center gap-1 cursor-pointer transition"
                              >
                                <span>Portfolio</span>
                                <ArrowRight className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Gift Audience Filter (Gender & Recipient) */}
              <div className="mb-8 bg-white rounded-2xl p-4 border border-[#E6DACB] flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-4 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mr-1">
                      Kimlar uchun:
                    </span>
                    {GIFT_GENDER_OPTIONS.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => setSelectedGiftGender(selectedGiftGender === g.id ? "all" : g.id)}
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                          selectedGiftGender === g.id
                            ? "bg-[#4B2510] text-white border-[#4B2510]"
                            : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                        }`}
                      >
                        {g.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 border-t sm:border-t-0 sm:border-l border-[#E6DACB] pt-2 sm:pt-0 sm:pl-4">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mr-1">
                      Sovg&apos;a oluvchi:
                    </span>
                    {GIFT_RECIPIENT_OPTIONS.map((rec) => (
                      <button
                        key={rec.id}
                        type="button"
                        onClick={() =>
                          setSelectedGiftRecipient(selectedGiftRecipient === rec.id ? "all" : rec.id)
                        }
                        className={`px-3 py-1.5 rounded-lg text-[12px] font-semibold border transition cursor-pointer whitespace-nowrap ${
                          selectedGiftRecipient === rec.id
                            ? "bg-[#4B2510] text-white border-[#4B2510]"
                            : "bg-white text-[#3B1B0B] border-[#E0D2C1] hover:bg-[#FAF6F0]"
                        }`}
                      >
                        {rec.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={onLaunchAiGiftForFilter}
                  className="px-3.5 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[#4B2510] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI bilan maxsus yasash</span>
                </button>
              </div>

              {isBootstrapping ? (
                <div className="grid grid-cols-3 gap-7">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div
                      key={n}
                      className="h-[360px] rounded-2xl bg-[#F4ECE2] border border-[#E6DACB]"
                    />
                  ))}
                </div>
              ) : filteredProducts.length > 0 ? (
                <>
                  <div className="grid grid-cols-3 gap-7">
                    {filteredProducts.slice(0, 9).map((p) => renderProductCard(p))}
                  </div>
                  {filteredProducts.length > 9 && (
                    <div className="mt-10 text-center">
                      <button
                        type="button"
                        onClick={() => setActiveTab("search")}
                        className="px-7 py-3 rounded-xl border border-[#D8C9B8] bg-white hover:bg-[#F4ECE2] text-[#3B1B0B] text-[14px] font-semibold inline-flex items-center gap-2 transition cursor-pointer"
                      >
                        <span>Barcha {filteredProducts.length} ta mahsulotni ko&apos;rish</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="bg-white rounded-2xl p-12 border border-[#E6DACB] text-center space-y-3">
                  <p className="text-[15px] font-semibold text-[#23140B]">
                    {dbConnected
                      ? "Tanlangan filtrlar bo'yicha mahsulot topilmadi."
                      : "Ma'lumotlar bazasiga ulanib bo'lmadi."}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCategory("Barchasi");
                      setSelectedRestaurantId(null);
                      setSearchQuery("");
                      onRefreshBootstrap();
                    }}
                    className="px-5 py-2.5 rounded-xl bg-[#4B2510] text-white text-[13px] font-semibold cursor-pointer"
                  >
                    Filtrlarni tozalash
                  </button>
                </div>
              )}
            </section>

            {/* Section 3: AI Tort Studio & Partner Bakeries Craftsmanship Band */}
            <section className="max-w-[1380px] mx-auto bg-[#F4ECE2]/94 border border-[#E6DACB] rounded-3xl py-14 shadow-sm">
              <div className="px-8 grid grid-cols-12 gap-10 items-center">
                <div className="col-span-6 space-y-5">
                  <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                    Sun&apos;iy intellekt va Hamkor qandolatchilar
                  </p>
                  <h2 className="font-display text-3xl font-semibold text-[#23140B] leading-tight text-balance">
                    Orzuingizdagi tortni yarating — narxni ustalar tasdiqlaydi
                  </h2>
                  <p className="text-[15px] text-[#5D473A] leading-relaxed">
                    AI Tort Studiyasida ta&apos;m, og&apos;irlik va bezakni tanlang. Tizim taxminiy bozor narxini hisoblaydi va dizayningizga eng mos hamkor qandolatchilik restoranini tavsiya qiladi. Ariza yuborilgach, restoran egasi Telegram orqali aniq yakuniy narx va tayyorlash vaqtini tasdiqlaydi.
                  </p>
                  <div className="grid grid-cols-2 gap-4 pt-2">
                    {restaurantsList.slice(0, 2).map((rest) => (
                      <button
                        key={rest.id}
                        type="button"
                        onClick={() =>
                          onOpenRestaurantPortfolio({
                            restaurantId: rest.id,
                            sellerName: rest.name,
                            sellerLogoUrl: rest.logoUrl,
                            sellerVerified: rest.isVerified,
                          })
                        }
                        className="text-left bg-white hover:bg-[#FAF6F0] rounded-xl p-4 border border-[#E6DACB] flex items-center gap-3 transition cursor-pointer"
                      >
                        {rest.logoUrl ? (
                          <img
                            src={rest.logoUrl}
                            alt={rest.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-lg object-cover border border-[#E6DACB] shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-[#F4ECE2] text-[#4B2510] flex items-center justify-center shrink-0">
                            <Store className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-[14px] font-bold text-[#23140B] flex items-center gap-1.5 min-w-0">
                            <span className="truncate">{rest.name}</span>
                            {rest.isVerified && (
                              <BadgeCheck className="w-4 h-4 text-sky-600 shrink-0" aria-label="Tasdiqlangan brend" />
                            )}
                          </p>
                          <p className="text-[12.5px] text-[#6E5647] mt-0.5 truncate">
                            {rest.rating} ★ · {rest.address}
                          </p>
                        </div>
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-4 pt-2">
                    <button
                      type="button"
                      onClick={() => setActiveTab("ai_cake")}
                      className="px-6 py-3 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[14px] font-semibold inline-flex items-center gap-2 transition cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>Tort Loyihalashni Boshlash</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("restaurants")}
                      className="text-[14px] font-semibold text-[#4B2510] hover:underline cursor-pointer"
                    >
                      Barcha restoranlar ({restaurantsList.length})
                    </button>
                  </div>
                </div>

                <div className="col-span-6 grid grid-cols-2 gap-5">
                  <div className="aspect-[4/5] rounded-2xl overflow-hidden border border-[#E0D2C1]">
                    <img
                      src="/src/assets/images/product_cake_birthday_1796101392891.jpg"
                      alt="Maxsus bayram torti"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="aspect-[4/5] rounded-2xl overflow-hidden border border-[#E0D2C1] mt-8">
                    <img
                      src="/src/assets/images/product_chocolates_1796101392911.jpg"
                      alt="Artisanal shokoladlar"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </div>
            </section>

            <StorefrontAdvantageSection
              lang={lang}
              variant="desktop"
              onOpenCatalog={(query) => {
                setSelectedCategory("Barchasi");
                setSearchQuery(query || "");
                setActiveTab("search");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
              onOpenAiStudio={() => {
                setActiveTab("ai_cake");
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          </div>
        )}

        {/* ================= CATALOG VIEW ("search") ================= */}
        {activeTab === "search" && (
          <section className="max-w-[1380px] mx-auto px-8 py-10 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <div className="flex items-end justify-between border-b border-[#E6DACB] pb-6 mb-8">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                  To&apos;liq assortiment
                </p>
                <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                  Shirinliklar Katalogi
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={onOpenGiftChat}
                  className="px-4 py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13px] font-semibold inline-flex items-center gap-2 transition cursor-pointer"
                >
                  <Gift className="w-4 h-4 text-amber-200" />
                  <span>Budjet bo&apos;yicha AI sovg&apos;a tanlash</span>
                </button>
                <p className="text-[14px] font-semibold text-[#6E5647] tabular-nums">
                  {sortedCatalogProducts.length} ta mahsulot ko&apos;rsatilmoqda
                </p>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-8 items-start">
              {/* Left Sticky Filter Sidebar */}
              <aside className="col-span-3 sticky top-24 bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-6">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mb-2">
                    Qidiruv
                  </label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Nomi yoki restoran..."
                      className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl pl-9 pr-8 py-2.5 text-[13px] focus:outline-none focus:border-[#4B2510]"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#8A6D5B] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mb-2.5">
                    Kategoriyalar
                  </p>
                  <div className="space-y-1">
                    {categoryNames.map((cat) => {
                      const count =
                        cat === "Barchasi"
                          ? productsList.length
                          : productsList.filter((p) => p.category === cat).length;
                      const active = selectedCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSelectedCategory(cat)}
                          className={`w-full px-3 py-2 rounded-xl text-[13.5px] font-semibold flex items-center justify-between transition cursor-pointer ${
                            active
                              ? "bg-[#4B2510] text-white"
                              : "text-[#3B1B0B] hover:bg-[#FAF6F0]"
                          }`}
                        >
                          <span>{cat}</span>
                          <span className={`text-[12px] tabular-nums ${active ? "text-amber-200" : "text-[#8A6D5B]"}`}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {restaurantsList.length > 0 && (
                  <div>
                    <label className="block text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mb-2">
                      Hamkor do&apos;kon
                    </label>
                    <select
                      value={selectedRestaurantId ?? ""}
                      onChange={(e) =>
                        setSelectedRestaurantId(e.target.value ? Number(e.target.value) : null)
                      }
                      className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3 py-2.5 text-[13px] font-semibold text-[#23140B]"
                    >
                      <option value="">Barcha do&apos;konlar</option>
                      {restaurantsList.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name} {r.isVerified ? "✓" : ""}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mb-2">
                    Saralash
                  </label>
                  <select
                    value={catalogSort}
                    onChange={(e) => setCatalogSort(e.target.value as typeof catalogSort)}
                    className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3 py-2.5 text-[13px] font-semibold text-[#23140B]"
                  >
                    <option value="default">Tavsiya etilgan</option>
                    <option value="rating">Yuqori reyting</option>
                    <option value="price_asc">Arzonroq avval</option>
                    <option value="price_desc">Qimmatroq avval</option>
                  </select>
                </div>

                <label className="flex items-center justify-between pt-2 border-t border-[#F1E8DC] cursor-pointer">
                  <span className="text-[13px] font-semibold text-[#23140B]">
                    Faqat maxsus takliflar
                  </span>
                  <input
                    type="checkbox"
                    checked={onlySpecialOffers}
                    onChange={(e) => setOnlySpecialOffers(e.target.checked)}
                    className="w-4 h-4 accent-[#4B2510]"
                  />
                </label>

                <div className="pt-2 border-t border-[#F1E8DC] space-y-3">
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mb-2">
                      Jins bo&apos;yicha sovg&apos;alar
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {GIFT_GENDER_OPTIONS.map((g) => (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() => setSelectedGiftGender(g.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer ${
                            selectedGiftGender === g.id
                              ? "bg-[#4B2510] text-white border-[#4B2510]"
                              : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E0D2C1]"
                          }`}
                        >
                          {g.shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] mb-2">
                      Kimga sovg&apos;a?
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {GIFT_RECIPIENT_OPTIONS.map((rec) => (
                        <button
                          key={rec.id}
                          type="button"
                          onClick={() => setSelectedGiftRecipient(rec.id)}
                          className={`px-2.5 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer ${
                            selectedGiftRecipient === rec.id
                              ? "bg-[#4B2510] text-white border-[#4B2510]"
                              : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E0D2C1]"
                          }`}
                        >
                          {rec.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onLaunchAiGiftForFilter}
                    className="w-full py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[#4B2510] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>AI orqali maxsus yasash</span>
                  </button>
                </div>

                {(searchQuery ||
                  selectedCategory !== "Barchasi" ||
                  selectedRestaurantId !== null ||
                  selectedGiftGender !== "all" ||
                  selectedGiftRecipient !== "all" ||
                  onlySpecialOffers) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("Barchasi");
                      setSelectedRestaurantId(null);
                      setSelectedGiftGender("all");
                      setSelectedGiftRecipient("all");
                      setOnlySpecialOffers(false);
                      setCatalogSort("default");
                    }}
                    className="w-full py-2.5 rounded-xl border border-[#D8C9B8] text-[12.5px] font-semibold text-[#4B2510] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    Filtrlarni tozalash
                  </button>
                )}
              </aside>

              {/* Right Product Grid */}
              <div className="col-span-9">
                {sortedCatalogProducts.length > 0 ? (
                  <div className="grid grid-cols-3 gap-6">
                    {sortedCatalogProducts.map((p) => renderProductCard(p))}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl p-14 border border-[#E6DACB] text-center space-y-3">
                    <p className="font-display text-2xl font-semibold text-[#23140B]">
                      Mos shirinlik topilmadi
                    </p>
                    <p className="text-[14px] text-[#6E5647]">
                      Qidiruv so&apos;zini yoki kategoriya filtrini o&apos;zgartirib ko&apos;ring.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* ================= AI TORT STUDIYASI ================= */}
        {activeTab === "ai_cake" && (
          <section className="max-w-[1380px] mx-auto px-8 py-10 space-y-8 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <div className="border-b border-[#E6DACB] pb-6 flex items-end justify-between gap-6">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                  Shaxsiy 1 Qatli Dizayn va Hamkor Baholashi
                </p>
                <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                  AI Tort Studiyasi
                </h1>
              </div>
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => setShowDesktopStudioGuide((v) => !v)}
                  className="px-4 py-2 rounded-xl border border-[#D8C9B8] bg-white hover:bg-[#F4ECE2] text-[13px] font-semibold text-[#4B2510] cursor-pointer transition"
                >
                  {showDesktopStudioGuide ? "Ko'rsatmani yopish" : "Qanday ishlaydi? (Ko'rsatma)"}
                </button>
              </div>
            </div>

            {showDesktopStudioGuide && (
              <div className="bg-white rounded-2xl border border-[#E6DACB] p-5 grid grid-cols-3 gap-6 text-[13px] text-[#5D473A]">
                <div>
                  <p className="font-bold text-[#23140B] mb-1">1. Aniq o&apos;lcham (sm) va shakl</p>
                  <p>
                    Balandlik (5–22 sm) va kenglik (16–65 sm, masalan 10 × 45 sm) ni tanlang. AI faqat 1 qatli qandolat yaratadi.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#23140B] mb-1">2. Ustiga yozuv va jonli maket</p>
                  <p>
                    Bayram matnini kiriting, rangini tanlang va o&apos;ng paneldagi jonli maketda darhol tekshiring.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-[#23140B] mb-1">3. AI rasm va restoran tasdiqlashi</p>
                  <p>
                    Rasm yaratilgach, mos restoranga ariza yuboring — usta aniq narx va tayyorlash soatini yuboradi.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-12 gap-8 items-start">
              {/* Left Guided 4-Step Configurator + Drafts (7 cols) */}
              <div className="col-span-7">
                <AiCakeStudioWizard
                  variant="desktop"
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
                  onUploadCakeRefImage={onUploadCakeRefImage}
                  onClearRefPreview={onClearRefPreview}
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
                  onSaveDraft={onSaveDraft}
                  onLoadDraft={onLoadDraft}
                  onDeleteDraft={onDeleteDraft}
                  onNewDraft={onNewDraft}
                  birthdayReminders={birthdayReminders}
                  aiCakeEligibleRestaurants={aiCakeEligibleRestaurants}
                  preferredRestaurantId={preferredAiRestaurantId}
                  setPreferredRestaurantId={setPreferredAiRestaurantId}
                />
              </div>

              {/* Right Result & Live Preview Panel (5 cols) */}
              <div className="col-span-5 sticky top-24 bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-5">
                <CakeDesignerPreview
                  flavor={cakeFlavor}
                  shape={cakeShape}
                  heightCm={cakeHeightCm}
                  widthCm={cakeWidthCm}
                  inscriptionText={cakeInscription}
                  inscriptionColor={inscriptionColor}
                  sizeMode={cakeSizeMode}
                  presetSize={cakeSize}
                />

                {generatedCakeResult && generatedCakeResult.imageUrl ? (
                  <>
                    <div className="flex items-center justify-between pt-2 border-t border-[#F1E8DC] gap-2">
                      <span className="text-[12.5px] font-bold text-emerald-700 inline-flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" />
                        <span>AI Tort Dizayni Tayyor</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="text-[12px] font-semibold text-[#6E5647]">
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
                              generatedCakeResult.id && onDeleteAiCake(generatedCakeResult.id)
                            }
                            aria-label="AI tortni o'chirish"
                            className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>O&apos;chirish</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="aspect-square rounded-xl overflow-hidden border border-[#E6DACB] bg-[#FAF6F0]">
                      <img
                        src={generatedCakeResult.imageUrl}
                        alt={`${generatedCakeResult.flavor} AI Tort`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>

                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#23140B]">
                        {generatedCakeResult.flavor} · {generatedCakeResult.size}
                      </h3>
                      <p className="text-[13px] text-[#6E5647] mt-1">
                        {generatedCakeResult.topping} · {generatedCakeResult.occasion}
                        {generatedCakeResult.filling ? ` · ${generatedCakeResult.filling}` : ""}
                      </p>
                    </div>

                    <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-xl p-4 space-y-2.5 text-[13px]">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#6E5647]">AI taxminiy baho</span>
                        <span className="font-bold text-[#3B1B0B] tabular-nums">
                          ~{Number(generatedCakeResult.estimatedMinPrice || 180000).toLocaleString()} –{" "}
                          {Number(generatedCakeResult.estimatedMaxPrice || 260000).toLocaleString()} so&apos;m
                        </span>
                      </div>
                      <p className="text-[11.5px] text-[#8A6D5B]">
                        Faqat bozor taxmini. Aniq yakuniy narxni restoran egasi tasdiqlaydi.
                      </p>
                      <div className="border-t border-[#E6DACB] pt-2.5 space-y-1">
                        <p className="font-bold text-[#3B1B0B] flex items-center gap-1.5">
                          <Store className="w-4 h-4 shrink-0" />
                          <span>
                            AI Mos Restorani: {generatedCakeResult.matchedRestaurantName || "Tanlanmoqda"}
                          </span>
                        </p>
                        {generatedCakeResult.aiMatchReason && (
                          <p className="text-[12px] text-[#5D473A] leading-snug">
                            {generatedCakeResult.aiMatchReason}
                          </p>
                        )}
                      </div>
                    </div>

                    {generatedCakeResult.quoteStatus === "quoted" &&
                    generatedCakeResult.ownerQuotedPrice ? (
                      <div className="space-y-3">
                        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-[13px] space-y-1">
                          <div className="flex items-center justify-between font-bold text-emerald-900">
                            <span>Tasdiqlangan narx</span>
                            <span className="text-base tabular-nums">
                              {formatPrice(Number(generatedCakeResult.ownerQuotedPrice))}
                            </span>
                          </div>
                          {generatedCakeResult.ownerPrepTime && (
                            <p className="text-emerald-800">
                              Tayyorlash vaqti: {generatedCakeResult.ownerPrepTime}
                            </p>
                          )}
                          {generatedCakeResult.ownerNote && (
                            <p className="text-emerald-800">Izoh: {generatedCakeResult.ownerNote}</p>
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
                          className="w-full py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[13.5px] font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
                        >
                          <ShoppingBag className="w-4 h-4" />
                          <span>
                            Tasdiqlangan Narxda Savatga ({formatPrice(Number(generatedCakeResult.ownerQuotedPrice))})
                          </span>
                        </button>
                      </div>
                    ) : generatedCakeResult.quoteStatus === "pending_quote" ? (
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 space-y-3 text-[13px]">
                        <div className="flex items-center gap-2 font-bold text-amber-900">
                          <Clock className="w-4 h-4 shrink-0" />
                          <span>Ariza restoranga yuborilgan. Narx kutilmoqda...</span>
                        </div>
                        <button
                          type="button"
                          onClick={onRefreshBootstrap}
                          className="w-full py-2.5 bg-white border border-amber-300 text-[#4B2510] text-[12.5px] font-bold rounded-xl cursor-pointer hover:bg-amber-100/60"
                        >
                          Holatni Yangilash
                        </button>
                      </div>
                    ) : generatedCakeResult.quoteStatus === "ordered" ? (
                      <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 text-center text-[13px] font-bold text-emerald-800">
                        Ushbu tort buyurtma qilingan!
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {generatedCakeResult.quoteStatus === "rejected" &&
                          generatedCakeResult.ownerNote && (
                            <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-[12.5px] text-rose-700 font-semibold">
                              Avvalgi ariza rad etildi: {generatedCakeResult.ownerNote}
                            </div>
                          )}
                        {aiCakeEligibleRestaurants.length > 0 ? (
                          <div>
                            <label className="block text-[12px] font-bold text-[#3B1B0B] mb-1">
                              AI tort tayyorlaydigan do&apos;konni tanlang ({aiCakeEligibleRestaurants.length} ta tayyor)
                            </label>
                            <select
                              value={
                                selectedQuoteRestaurantId ??
                                generatedCakeResult.matchedRestaurantId ??
                                aiCakeEligibleRestaurants[0]?.id ??
                                ""
                              }
                              onChange={(e) =>
                                setSelectedQuoteRestaurantId(Number(e.target.value))
                              }
                              className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3 py-2.5 text-[13px] font-semibold"
                            >
                              {aiCakeEligibleRestaurants.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name} · {r.partnerCategory || "Qandolatxona"} ({r.rating} ★)
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-[12px] font-semibold text-amber-800">
                            Hozircha AI tort buyurtmasini yoqqan hamkor do&apos;kon mavjud emas.
                          </div>
                        )}
                        <input
                          type="text"
                          value={quoteRequestNote}
                          onChange={(e) => setQuoteRequestNote(e.target.value)}
                          placeholder="Restoran uchun qo'shimcha talab (ixtiyoriy)"
                          className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 text-[13px]"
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
                          className="w-full py-3.5 bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13.5px] font-semibold rounded-xl flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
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
                  </>
                ) : (
                  <div className="py-12 text-center space-y-4">
                    <div className="w-16 h-16 rounded-2xl bg-[#F4ECE2] text-[#4B2510] flex items-center justify-center mx-auto border border-[#E6DACB]">
                      <BrainCircuit className="w-8 h-8" />
                    </div>
                    <h3 className="font-display text-2xl font-semibold text-[#23140B]">
                      Jonli Dizayn Oynasi
                    </h3>
                    <p className="text-[13.5px] text-[#6E5647] leading-relaxed">
                      Chap panelda tort parametrlarini tanlang va generatsiya tugmasini bosing. Yaratilgan tort, AI taxminiy bahosi va mos restoran shu yerda chiqadi.
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* AI Cakes History & Quotes Gallery */}
            {aiCakesList.length > 0 && (
              <div className="space-y-5 pt-4 border-t border-[#E6DACB]">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-2xl font-semibold text-[#23140B]">
                    AI Tortlarim va Arizalarim
                  </h2>
                  <button
                    type="button"
                    onClick={onRefreshBootstrap}
                    className="text-[13px] font-semibold text-[#4B2510] hover:underline cursor-pointer"
                  >
                    Holatni yangilash
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-6">
                  {aiCakesList.slice(0, 9).map((cake, idx) => {
                    const qStatus = cake.quoteStatus || "generated";
                    return (
                      <div
                        key={cake.id || idx}
                        onClick={() => {
                          if (cake.imageUrl) {
                            setGeneratedCakeResult(cake);
                            setSelectedQuoteRestaurantId(
                              cake.matchedRestaurantId ?? aiCakeEligibleRestaurants[0]?.id ?? null
                            );
                          }
                        }}
                        className="bg-white rounded-2xl border border-[#E6DACB] overflow-hidden flex flex-col justify-between cursor-pointer hover:shadow-md transition"
                      >
                        <div>
                          <div className="aspect-[4/3] bg-[#F4ECE2] overflow-hidden relative">
                            <img
                              src={cake.imageUrl || DEFAULT_FOOD_IMAGE}
                              alt={cake.flavor}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            {cake.id && (
                              <button
                                type="button"
                                disabled={deletingAiCakeId === cake.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (cake.id) onDeleteAiCake(cake.id);
                                }}
                                aria-label="AI tortni o'chirish"
                                className="absolute top-3 right-3 px-2.5 py-1.5 rounded-lg bg-white/95 hover:bg-rose-600 text-rose-700 hover:text-white text-[11px] font-semibold inline-flex items-center gap-1 shadow-xs transition cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>O&apos;chirish</span>
                              </button>
                            )}
                          </div>
                          <div className="p-5 space-y-1.5">
                            <p className="text-[11.5px] font-bold uppercase tracking-wider text-[#8A6D5B]">
                              {quoteStatusText(qStatus)}
                              {cake.matchedRestaurantName ? ` · ${cake.matchedRestaurantName}` : ""}
                            </p>
                            <h3 className="font-semibold text-[16px] text-[#23140B] truncate">
                              {cake.flavor} · {cake.size}
                            </h3>
                            <p className="text-[13px] text-[#6E5647] truncate">
                              {cake.topping} · {cake.occasion || "Bayram"}
                            </p>
                          </div>
                        </div>

                        <div className="px-5 pb-5 pt-3 border-t border-[#F1E8DC]">
                          {qStatus === "quoted" && cake.ownerQuotedPrice ? (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                addToCart(
                                  `AI Tort (Tasdiqlangan): ${cake.flavor} (${cake.size})`,
                                  Number(cake.ownerQuotedPrice),
                                  cake.imageUrl || DEFAULT_FOOD_IMAGE,
                                  undefined,
                                  { aiCakeId: cake.id }
                                );
                              }}
                              className="w-full py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[13px] font-semibold cursor-pointer tabular-nums"
                            >
                              {formatPrice(Number(cake.ownerQuotedPrice))} · Savatga
                            </button>
                          ) : qStatus === "pending_quote" ? (
                            <p className="text-[12.5px] font-semibold text-amber-800 py-1.5 text-center">
                              Restoran narx kiritishi kutilmoqda
                            </p>
                          ) : qStatus === "ordered" ? (
                            <p className="text-[12.5px] font-semibold text-emerald-700 py-1.5 text-center">
                              Buyurtma qilingan
                            </p>
                          ) : (
                            <button
                              type="button"
                              disabled={!cake.id || isSubmittingQuoteId === cake.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (cake.id) {
                                  handleSubmitAiCakeQuote(cake.id, cake.matchedRestaurantId);
                                }
                              }}
                              className="w-full py-2.5 rounded-xl bg-[#FAF6F0] hover:bg-[#F4ECE2] border border-[#E0D2C1] text-[#3B1B0B] text-[13px] font-semibold cursor-pointer"
                            >
                              {isSubmittingQuoteId === cake.id
                                ? "Yuborilmoqda..."
                                : `Ariza yuborish (~${Math.round(Number(cake.estimatedMinPrice || 180000) / 1000)}k so'm)`}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Private User Uploaded Files Gallery */}
            <div className="space-y-5 pt-4 border-t border-[#E6DACB]">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-2xl font-semibold text-[#23140B]">
                    Mening yuklagan fayllarim
                  </h2>
                  <p className="text-[13px] text-[#6E5647] mt-0.5">
                    Bu fayllar va rasmlar faqat sizga ko&apos;rinadi. Buyurtmaga biriktirilsa, faqat Admin va biriktirilgan Restoran ko&apos;ra oladi.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={isUploadingOrderFile}
                  onClick={() => desktopOrderFileInputRef.current?.click()}
                  className="px-4 py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Paperclip className="w-4 h-4" />
                  <span>{isUploadingOrderFile ? "Yuklanmoqda..." : "Rasm / PDF yuklash"}</span>
                </button>
              </div>

              {uploadedMediaFiles.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#E6DACB] p-8 text-center text-[13.5px] text-[#8A6D5B]">
                  Hozircha shaxsiy yuklangan fayllaringiz yo&apos;q.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-5">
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
                        className="bg-white rounded-2xl border border-[#E6DACB] p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="flex items-center gap-3">
                          {isPdf ? (
                            <div className="w-14 h-14 rounded-xl bg-[#F4ECE2] text-[#4B2510] flex items-center justify-center shrink-0 border border-[#E0D2C1]">
                              <FileText className="w-6 h-6" />
                            </div>
                          ) : (
                            <img
                              src={file.blobUrl}
                              alt={file.fileName}
                              referrerPolicy="no-referrer"
                              className="w-14 h-14 rounded-xl object-cover border border-[#E0D2C1] shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-[13.5px] font-semibold text-[#23140B] truncate">
                              {file.fileName}
                            </p>
                            <p className="text-[11.5px] text-[#6E5647] tabular-nums mt-0.5">
                              {purposeLabel} · {Math.max(1, Math.round(file.sizeBytes / 1024))} KB
                            </p>
                            {toSafeHref(file.blobUrl) && (
                              <a
                                href={toSafeHref(file.blobUrl)!}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#4B2510] hover:underline mt-0.5"
                              >
                                <span>Ochish</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-2 border-t border-[#F1E8DC]">
                          <button
                            type="button"
                            onClick={() => onToggleOrderAttachment(file.id)}
                            className={`flex-1 py-2 rounded-xl text-[12px] font-semibold border transition cursor-pointer ${
                              isAttached
                                ? "bg-emerald-700 text-white border-emerald-700"
                                : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E0D2C1] hover:bg-[#F4ECE2]"
                            }`}
                          >
                            {isAttached ? "✓ Buyurtmada" : "Buyurtmaga biriktirish"}
                          </button>
                          <button
                            type="button"
                            disabled={deletingMediaId === file.id}
                            onClick={() => onDeleteMediaFile(file.id)}
                            aria-label="Faylni o'chirish"
                            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[12px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>O&apos;chirish</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* ================= RESTAURANTS VIEW ================= */}
        {activeTab === "restaurants" && (
          <section className="max-w-[1380px] mx-auto px-8 py-10 space-y-8 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <div className="border-b border-[#E6DACB] pb-6 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                  Tasdiqlangan Hamkorlar
                </p>
                <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                  Pishiriqchilar, Restoranlar va Sexlar
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <div className="flex items-center gap-1 bg-[#F4ECE2] p-1 rounded-xl border border-[#E6DACB]">
                  {[
                    { id: "all" as const, label: "Barchasi" },
                    { id: "Pishiriqchi" as const, label: "Pishiriqchilar" },
                    { id: "Restoran" as const, label: "Restoranlar" },
                    { id: "Sexchi" as const, label: "Sexchilar" },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setPartnerTypeFilter(tab.id)}
                      className={`px-3.5 py-1.5 rounded-lg text-[12.5px] font-semibold transition cursor-pointer ${
                        partnerTypeFilter === tab.id
                          ? "bg-white text-[#23140B] shadow-2xs"
                          : "text-[#6E5647] hover:text-[#23140B]"
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
                {(isRestaurantPartner || canAccessAdmin) && (
                  <button
                    type="button"
                    onClick={openPartnerPortal}
                    className="px-5 py-2.5 rounded-xl bg-[#4B2510] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Store className="w-4 h-4" />
                    <span>Hamkor Kabineti</span>
                  </button>
                )}
              </div>
            </div>

            {restaurantsList.filter(
              (r) =>
                partnerTypeFilter === "all" ||
                (r.partnerCategory || "Restoran").toLowerCase() === partnerTypeFilter.toLowerCase()
            ).length > 0 ? (
              <div className="grid grid-cols-3 gap-7">
                {restaurantsList
                  .filter(
                    (r) =>
                      partnerTypeFilter === "all" ||
                      (r.partnerCategory || "Restoran").toLowerCase() === partnerTypeFilter.toLowerCase()
                  )
                  .map((rest) => (
                  <article
                    key={rest.id}
                    onClick={() =>
                      onOpenRestaurantPortfolio({
                        restaurantId: rest.id,
                        sellerName: rest.name,
                        sellerLogoUrl: rest.logoUrl,
                        sellerVerified: rest.isVerified,
                      })
                    }
                    className="bg-white rounded-2xl p-6 border border-[#E6DACB] hover:shadow-md transition flex flex-col justify-between space-y-5 cursor-pointer group"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        {rest.logoUrl ? (
                          <img
                            src={rest.logoUrl}
                            alt={rest.name}
                            referrerPolicy="no-referrer"
                            className="w-12 h-12 rounded-xl object-cover border border-[#E6DACB] shrink-0 bg-[#FAF6F0]"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-xl bg-[#F4ECE2] text-[#4B2510] flex items-center justify-center shrink-0 font-black text-base">
                            {getBrandInitials(rest.name)}
                          </div>
                        )}
                        <div className="text-right space-y-1">
                          <span className="text-[13px] font-bold text-[#3B1B0B] tabular-nums block">
                            {rest.rating} ★
                          </span>
                          <span className="inline-block px-2 py-0.5 rounded bg-[#FAF6F0] border border-[#E0D2C1] text-[10.5px] font-bold text-[#6E5647]">
                            {rest.partnerCategory || "Restoran"}
                          </span>
                        </div>
                      </div>
                      <div>
                        <h3 className="font-display text-2xl font-semibold text-[#23140B] flex items-center gap-2 group-hover:underline">
                          <span className="truncate">{rest.name}</span>
                          {rest.isVerified && (
                            <BadgeCheck className="w-5 h-5 text-sky-600 shrink-0" aria-label="Tasdiqlangan hamkor" />
                          )}
                        </h3>
                        {rest.description && (
                          <p className="text-[13.5px] text-[#5D473A] mt-2 leading-relaxed line-clamp-3">
                            {rest.description}
                          </p>
                        )}
                      </div>
                      <div className="pt-2 space-y-1.5 text-[13px] text-[#6E5647]">
                        <p className="flex items-center gap-2">
                          <MapPin className="w-4 h-4 text-[#8A5127] shrink-0" />
                          <span>{rest.address}</span>
                        </p>
                        {rest.workingHours && (
                          <p className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-[#8A5127] shrink-0" />
                            <span>{rest.workingHours}</span>
                          </p>
                        )}
                        {rest.phone && (
                          <p className="flex items-center gap-2 tabular-nums">
                            <Phone className="w-4 h-4 text-[#8A5127] shrink-0" />
                            <span>{rest.phone}</span>
                          </p>
                        )}
                        {rest.specialties?.length > 0 && (
                          <p className="text-[12.5px] text-[#4B2510] font-medium pt-1">
                            Yo&apos;nalishlar: {rest.specialties.join(" · ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenRestaurantPortfolio({
                            restaurantId: rest.id,
                            sellerName: rest.name,
                            sellerLogoUrl: rest.logoUrl,
                            sellerVerified: rest.isVerified,
                          });
                        }}
                        className="w-full py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13px] font-semibold transition cursor-pointer inline-flex items-center justify-center gap-2"
                      >
                        <span>Portfolio va Katalog</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedQuoteRestaurantId(rest.id);
                          setActiveTab("ai_cake");
                          showToastMsg(`${rest.name} tanlandi — AI tort dizaynini yarating!`);
                        }}
                        className="w-full py-2.5 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE5D8] border border-[#E0D2C1] text-[#3B1B0B] text-[13px] font-semibold transition cursor-pointer"
                      >
                        Shu restoranda AI tort buyurtma qilish
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="bg-white rounded-2xl p-12 border border-[#E6DACB] text-center">
                <p className="text-[15px] text-[#6E5647]">Hozircha faol restoranlar topilmadi.</p>
              </div>
            )}
          </section>
        )}

        {/* ================= ORDERS VIEW ================= */}
        {activeTab === "orders" && (
          <section className="max-w-[1380px] mx-auto px-8 py-10 space-y-8 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <div className="border-b border-[#E6DACB] pb-6 flex flex-wrap items-end justify-between gap-6">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                  Jonli kuzatuv va tarix
                </p>
                <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                  Buyurtmalarim ({ordersList.length})
                </h1>
              </div>

              <div className="flex items-center gap-1.5 bg-[#F4ECE2] p-1 rounded-xl border border-[#E6DACB]">
                {[
                  { id: "all" as const, label: "Barchasi" },
                  { id: "active" as const, label: "Faol" },
                  { id: "done" as const, label: "Yetkazilgan" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderFilter(tab.id)}
                    className={`px-4 py-1.5 rounded-lg text-[13px] font-semibold transition cursor-pointer ${
                      orderFilter === tab.id
                        ? "bg-white text-[#23140B] shadow-2xs"
                        : "text-[#6E5647] hover:text-[#23140B]"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {ordersList.filter((ord) => {
              if (orderFilter === "active")
                return (
                  ord.rawStatus !== "completed" &&
                  ord.rawStatus !== "delivered" &&
                  ord.rawStatus !== "cancelled"
                );
              if (orderFilter === "done")
                return ord.rawStatus === "completed" || ord.rawStatus === "delivered";
              return true;
            }).length > 0 ? (
              <div className="grid grid-cols-2 gap-6">
                {ordersList
                  .filter((ord) => {
                    if (orderFilter === "active")
                      return (
                        ord.rawStatus !== "completed" &&
                        ord.rawStatus !== "delivered" &&
                        ord.rawStatus !== "cancelled"
                      );
                    if (orderFilter === "done")
                      return ord.rawStatus === "completed" || ord.rawStatus === "delivered";
                    return true;
                  })
                  .map((ord) => {
                    const isDone = ord.rawStatus === "completed" || ord.rawStatus === "delivered";
                    const isCancelled = ord.rawStatus === "cancelled";
                    const stageIndex = isDone
                      ? 3
                      : ord.rawStatus === "delivering"
                      ? 2
                      : ord.rawStatus === "preparing"
                      ? 1
                      : 0;
                    return (
                      <div
                        key={ord.id}
                        className="bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-5 flex flex-col justify-between"
                      >
                        <div className="space-y-4">
                          <div className="flex items-center justify-between gap-3">
                            <div>
                              <span className="font-mono-num text-[15px] font-bold text-[#3B1B0B]">
                                {ord.orderNumber}
                              </span>
                              <span className="text-[12.5px] text-[#8A6D5B] ml-3">
                                {ord.dateLabel}
                              </span>
                            </div>
                            <span
                              className={`text-[12.5px] font-bold ${
                                isDone
                                  ? "text-emerald-700"
                                  : isCancelled
                                  ? "text-rose-700"
                                  : "text-amber-800"
                              }`}
                            >
                              {ord.status}
                            </span>
                          </div>

                          <div className="flex items-center gap-4">
                            <img
                              src={ord.image}
                              alt={ord.orderNumber}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 rounded-xl object-cover shrink-0 bg-[#F4ECE2]"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-[14px] font-semibold text-[#23140B]">
                                {ord.summary}
                              </p>
                              <p className="text-[12.5px] text-[#6E5647] mt-1 truncate">
                                {ord.deliveryAddress}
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
                                  <div className="flex flex-wrap items-center gap-2.5 mt-1 text-[11px] font-semibold">
                                    <span className="font-mono text-[#6E5647] tabular-nums">
                                      GPS: {ordCoords.latitude.toFixed(5)}, {ordCoords.longitude.toFixed(5)}
                                    </span>
                                    <a
                                      href={buildGoogleMapsUrl(ordCoords.latitude, ordCoords.longitude)}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-emerald-700 hover:underline inline-flex items-center gap-0.5"
                                    >
                                      <span>Google Maps</span>
                                      <ExternalLink className="w-2.5 h-2.5" />
                                    </a>
                                    <a
                                      href={buildYandexMapsUrl(ordCoords.latitude, ordCoords.longitude)}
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
                                <p className="text-[12px] text-amber-800 font-semibold mt-1">
                                  Belgilangan vaqt: {ord.scheduledDeliveryAt}
                                </p>
                              )}
                              {Number(ord.pickupBonusAwarded || 0) > 0 && (
                                <p className="text-[12px] text-emerald-700 font-semibold mt-0.5 tabular-nums">
                                  O&apos;zim olib ketaman bonusi: +{formatPrice(Number(ord.pickupBonusAwarded))}
                                </p>
                              )}
                              {ord.cakeInscription && (
                                <p className="text-[12px] text-[#4B2510] font-semibold mt-0.5 truncate">
                                  Yozuv: &ldquo;{ord.cakeInscription}&rdquo;
                                </p>
                              )}
                            </div>
                          </div>

                          {!isCancelled && (
                            <div className="bg-[#FAF6F0] rounded-xl p-3 border border-[#EFE6DA] grid grid-cols-3 gap-2 text-center">
                              {[
                                { label: "Qabul qilindi" },
                                { label: "Tayyorlanmoqda" },
                                { label: isDone ? "Yetkazildi" : "Yo'lda" },
                              ].map((step, idx) => (
                                <div key={step.label} className="space-y-1.5">
                                  <div
                                    className={`h-1.5 rounded-full ${
                                      isDone
                                        ? "bg-emerald-600"
                                        : idx < stageIndex
                                        ? "bg-[#4B2510]"
                                        : idx === stageIndex
                                        ? "bg-amber-600"
                                        : "bg-[#E2D6C8]"
                                    }`}
                                  />
                                  <span className="block text-[11px] font-semibold text-[#5D473A]">
                                    {step.label}
                                  </span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        <div className="pt-4 border-t border-[#F1E8DC] space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div>
                              <p className="text-[11.5px] text-[#8A6D5B]">
                                {ord.paymentMethod} ·{" "}
                                <strong className={ord.paymentStatus === "paid" ? "text-emerald-700" : "text-amber-700"}>
                                  {ord.paymentStatus === "paid" ? "To'langan" : "To'lov kutilmoqda"}
                                </strong>
                              </p>
                              <p className="text-[17px] font-bold text-[#3B1B0B] tabular-nums">
                                {formatPrice(ord.totalAmount)}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              {!isCancelled && (
                                <button
                                  type="button"
                                  disabled={downloadingReceiptOrderId === ord.id}
                                  onClick={() => onDownloadReceipt(ord.id)}
                                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E0D2C1] text-[#3B1B0B] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer disabled:opacity-60"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  <span>{downloadingReceiptOrderId === ord.id ? "Yuklanmoqda..." : "PDF Chek"}</span>
                                </button>
                              )}
                              {ord.rawStatus === "pending" && ord.paymentStatus !== "paid" && (
                                <button
                                  type="button"
                                  disabled={cancellingOrderId === ord.id}
                                  onClick={() => onCancelOrder(ord.id)}
                                  className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-[12.5px] font-semibold inline-flex items-center gap-1 transition cursor-pointer disabled:opacity-60"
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
                                    onClick={() => onOpenReviewModal(ord)}
                                    className="px-3.5 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 border border-amber-300 text-[#4B2510] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                                  >
                                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-600" />
                                    <span>Baho berish</span>
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => handleReorder(ord)}
                                className="px-3.5 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#4B2510] hover:text-white border border-[#E0D2C1] text-[#3B1B0B] text-[12.5px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Qayta buyurtma</span>
                              </button>
                            </div>
                          </div>

                          {ord.paymentStatus !== "paid" &&
                            !isCancelled &&
                            ord.totalAmount > 0 &&
                            (toSafeHref(ord.tolovgoPayUrl) ? (
                              <div className="flex items-center gap-2">
                                <a
                                  href={toSafeHref(ord.tolovgoPayUrl)!}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition"
                                >
                                  <CreditCard className="w-4 h-4" />
                                  <span>TolovGo orqali to&apos;lash</span>
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  disabled={checkingPaymentOrder === ord.orderNumber}
                                  onClick={() => handleCheckTolovGoStatus(ord.orderNumber)}
                                  className="px-4 py-2.5 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE5D8] text-[#3B1B0B] border border-[#E0D2C1] text-[13px] font-semibold cursor-pointer disabled:opacity-60"
                                >
                                  {checkingPaymentOrder === ord.orderNumber ? "Tekshirilmoqda..." : "Tekshirish"}
                                </button>
                              </div>
                            ) : tolovgoConfigured && handleCreateTolovGoLink ? (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={checkingPaymentOrder === ord.orderNumber}
                                  onClick={() => handleCreateTolovGoLink(ord.orderNumber)}
                                  className="flex-1 py-2.5 px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-[13px] font-semibold inline-flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-60"
                                >
                                  <CreditCard className="w-4 h-4" />
                                  <span>
                                    {checkingPaymentOrder === ord.orderNumber
                                      ? "Tayyorlanmoqda..."
                                      : "TolovGo to'lov havolasini yaratish"}
                                  </span>
                                </button>
                              </div>
                            ) : null)}
                        </div>
                      </div>
                    );
                  })}
              </div>
            ) : (
              <div className="bg-white rounded-2xl p-14 border border-[#E6DACB] text-center space-y-3">
                <Package className="w-10 h-10 text-[#8A6D5B] mx-auto" />
                <h3 className="font-display text-2xl font-semibold text-[#23140B]">
                  Buyurtmalar hozircha yo&apos;q
                </h3>
                <p className="text-[14px] text-[#6E5647]">
                  Katalogdan birinchi shirinlikni buyurtma qiling.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("search")}
                  className="px-6 py-2.5 rounded-xl bg-[#4B2510] text-white text-[13.5px] font-semibold cursor-pointer"
                >
                  Katalogga o&apos;tish
                </button>
              </div>
            )}
          </section>
        )}

        {/* ================= FAVORITES VIEW ================= */}
        {activeTab === "favorites" && (() => {
          const savedItems = productsList.filter((p) => favorites[p.id]);
          const filteredSaved = savedItems
            .filter((p) => favCategory === "Barchasi" || p.category === favCategory)
            .sort((a, b) => {
              if (favSort === "price_asc") return a.price - b.price;
              if (favSort === "price_desc") return b.price - a.price;
              if (favSort === "rating") return b.rating - a.rating;
              return 0;
            });
          const totalSavedValue = savedItems.reduce((s, p) => s + p.price, 0);

          return (
            <section className="max-w-[1380px] mx-auto px-8 py-10 space-y-8 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
              <div className="border-b border-[#E6DACB] pb-6 flex flex-wrap items-end justify-between gap-6">
                <div>
                  <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                    Shaxsiy to&apos;plam · {formatPrice(totalSavedValue)}
                  </p>
                  <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                    Sevimlilar ({savedItems.length})
                  </h1>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-1.5 bg-[#F4ECE2] p-1 rounded-xl border border-[#E6DACB]">
                    {categoryNames.map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFavCategory(cat)}
                        className={`px-3 py-1.5 rounded-lg text-[12.5px] font-semibold cursor-pointer ${
                          favCategory === cat ? "bg-white text-[#23140B]" : "text-[#6E5647]"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const order: Array<typeof favSort> = ["default", "rating", "price_asc", "price_desc"];
                      setFavSort(order[(order.indexOf(favSort) + 1) % order.length]);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-white border border-[#E0D2C1] text-[12.5px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ArrowUpDown className="w-3.5 h-3.5" />
                    <span>
                      {favSort === "price_asc"
                        ? "Arzonroq"
                        : favSort === "price_desc"
                        ? "Qimmatroq"
                        : favSort === "rating"
                        ? "Top reyting"
                        : "Saralash"}
                    </span>
                  </button>

                  {savedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onAddAllFavorites(savedItems)}
                      className="px-4 py-2 rounded-xl bg-[#4B2510] text-white text-[13px] font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Barchasini savatga ({savedItems.length})</span>
                    </button>
                  )}
                </div>
              </div>

              {filteredSaved.length > 0 ? (
                <div className="grid grid-cols-3 gap-6">
                  {filteredSaved.map((p) => {
                    const activeOccasion = favOccasionTags[p.id] || "Tug'ilgan kun";
                    const isExpanded = expandedFavId === p.id;
                    const favBrand = resolveBrandForProduct(p);
                    return (
                      <article
                        key={p.id}
                        onClick={() => onOpenProductPage(p)}
                        className="group relative min-h-[348px] rounded-[26px] p-5 bg-[#3D1C07] border-2 border-amber-200/45 ring-1 ring-white/20 shadow-[0_16px_36px_-12px_rgba(61,28,7,0.45)] hover:-translate-y-1 hover:border-amber-200/70 transition-all overflow-hidden flex flex-col justify-between cursor-pointer"
                      >
                        <img
                          src={p.image}
                          alt={p.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="absolute inset-0 w-full h-full object-cover scale-[1.03] group-hover:scale-110 transition-transform duration-500 ease-out pointer-events-none"
                        />
                        <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-[#3D1C07]/45 to-[#1F0B02]/95 pointer-events-none" />
                        <div className="absolute inset-x-4 top-1.5 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none" />

                        <div className="relative z-10 flex items-center justify-between gap-2">
                          <div className="bg-white/88 backdrop-blur-md px-2.5 py-1 rounded-full inline-flex items-center gap-1 shadow-xs">
                            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                            <span className="text-[11.5px] font-bold text-[#23140B] tabular-nums">{p.rating}</span>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleFavorite(p.id);
                            }}
                            aria-label="O'chirish"
                            className="w-9 h-9 rounded-full bg-white/90 hover:bg-white text-rose-600 flex items-center justify-center shadow-xs cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>

                        <div className="relative z-10 pt-14 space-y-2">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenRestaurantPortfolio(favBrand);
                            }}
                            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-amber-200 hover:underline min-w-0 cursor-pointer"
                          >
                            {favBrand.sellerLogoUrl ? (
                              <img
                                src={favBrand.sellerLogoUrl}
                                alt={favBrand.sellerName}
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-full object-cover border border-amber-200/75 shrink-0 bg-white"
                              />
                            ) : (
                              <span className="w-5 h-5 rounded-full bg-amber-200 text-[#4D2409] text-[8.5px] font-black flex items-center justify-center shrink-0">
                                {getBrandInitials(favBrand.sellerName)}
                              </span>
                            )}
                            <span className="truncate">{favBrand.sellerName}</span>
                            {favBrand.sellerVerified && (
                              <BadgeCheck className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-label="Tasdiqlangan brend" />
                            )}
                          </button>

                          <h3 className="font-extrabold text-[17px] text-white leading-snug line-clamp-1">
                            {p.name}
                          </h3>

                          <p className="text-[12px] text-amber-100/80 tabular-nums">
                            {p.weight || "1.0 kg"} · {p.prepTime || "35 daq"}
                          </p>

                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="pt-1 flex items-center justify-between text-[12px]"
                          >
                            <span className="font-semibold text-amber-200 inline-flex items-center gap-1">
                              <Tag className="w-3.5 h-3.5" />
                              {activeOccasion}
                            </span>
                            <button
                              type="button"
                              onClick={() => setExpandedFavId(isExpanded ? null : p.id)}
                              className="font-bold text-white/85 hover:text-white underline underline-offset-2 cursor-pointer"
                            >
                              {isExpanded ? "Yopish" : "Vaziyatni o'zgartirish"}
                            </button>
                          </div>

                          {isExpanded && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="pt-1.5 flex flex-wrap gap-1.5"
                            >
                              {["Tug'ilgan kun", "VIP sovg'a", "Mehmondorchilik", "Oila uchun"].map(
                                (occ) => (
                                  <button
                                    key={occ}
                                    type="button"
                                    onClick={() => updateFavoriteOccasion(p.id, occ)}
                                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                                      activeOccasion === occ
                                        ? "bg-amber-300 text-[#4D2409]"
                                        : "bg-white/15 text-white border border-white/25 hover:bg-white/25"
                                    }`}
                                  >
                                    {occ}
                                  </button>
                                )
                              )}
                            </div>
                          )}

                          <div className="pt-2.5 border-t border-white/15 flex items-center justify-between gap-2">
                            <span className="font-black text-[16.5px] text-amber-200 tabular-nums">
                              {formatPrice(p.price)}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                addToCart(p.name, p.price, p.image, p.id);
                              }}
                              className="px-3.5 py-2 rounded-xl bg-white hover:bg-amber-50 text-[#4B2510] text-[12.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Savatga</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white rounded-2xl p-14 border border-[#E6DACB] text-center space-y-3">
                  <Bookmark className="w-10 h-10 text-[#8A6D5B] mx-auto" />
                  <h3 className="font-display text-2xl font-semibold text-[#23140B]">
                    Saqlangan shirinliklar yo&apos;q
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("search")}
                    className="px-6 py-2.5 rounded-xl bg-[#4B2510] text-white text-[13.5px] font-semibold cursor-pointer"
                  >
                    Katalogga o&apos;tish
                  </button>
                </div>
              )}
            </section>
          );
        })()}

        {/* ================= CART CHECKOUT VIEW ================= */}
        {activeTab === "cart" && (
          <section className="max-w-[1380px] mx-auto px-8 py-10 space-y-8 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <div className="border-b border-[#E6DACB] pb-6 flex items-end justify-between">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                  Buyurtmani rasmiylashtirish
                </p>
                <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                  Savatcha ({cartCount})
                </h1>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab("search")}
                className="text-[13.5px] font-semibold text-[#4B2510] hover:underline cursor-pointer"
              >
                + Yana mahsulot qo&apos;shish
              </button>
            </div>
            {renderCartAndCheckoutContent(false)}
          </section>
        )}

        {/* ================= PROFILE VIEW ================= */}
        {activeTab === "profile" && (
          <section className="max-w-[1380px] mx-auto px-8 py-10 space-y-8 bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <input
              ref={desktopAvatarInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadAvatar(f);
                e.target.value = "";
              }}
            />

            <div className="border-b border-[#E6DACB] pb-6 flex items-end justify-between gap-6">
              <div>
                <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B]">
                  Shaxsiy kabinet va kontakt ma&apos;lumotlari
                </p>
                <h1 className="font-display text-4xl font-semibold text-[#23140B] mt-1">
                  {userName}
                </h1>
              </div>
              <button
                type="button"
                onClick={() => openEditProfile("phone")}
                className="px-5 py-2.5 rounded-xl bg-white border border-[#D8C9B8] hover:bg-[#F4ECE2] text-[#3B1B0B] text-[13.5px] font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>Kontakt va profilni tahrirlash</span>
              </button>
            </div>

            <div className="grid grid-cols-12 gap-8 items-start">
              {/* Left Profile Card + Auth/Admin/Partner Actions (5 cols) */}
              <div className="col-span-5 space-y-5">
                <div className="bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-5">
                  <div className="flex items-center gap-4">
                    <div className="relative shrink-0">
                      <img
                        src={userAvatar}
                        alt={userName}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (!img.dataset.fallbackApplied) {
                            img.dataset.fallbackApplied = "1";
                            img.src = "/src/assets/images/product_cake_birthday_1796101392891.jpg";
                          }
                        }}
                        className="w-20 h-20 rounded-2xl object-cover border border-[#E0D2C1]"
                      />
                      <button
                        type="button"
                        onClick={() => desktopAvatarInputRef.current?.click()}
                        disabled={isUploadingAvatar}
                        aria-label="Profil rasmini yuklash"
                        className="absolute -bottom-2 -right-2 w-8 h-8 rounded-full bg-[#4B2510] text-white flex items-center justify-center shadow-sm cursor-pointer"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="min-w-0">
                      <h2 className="font-display text-2xl font-semibold text-[#23140B] truncate">
                        {userName}
                      </h2>
                      <p className="text-[13px] text-[#6E5647] mt-0.5 truncate">
                        {(() => {
                          const hasPhone = Boolean(userPhone && userPhone !== "Kiritilmagan");
                          const primaryContact = userEmail || (telegramUsername ? `@${telegramUsername}` : null);
                          if (primaryContact && hasPhone) return `${primaryContact} · ${userPhone}`;
                          if (primaryContact) return primaryContact;
                          return userPhone || "Kiritilmagan";
                        })()}
                      </p>
                      <p className="text-[12px] font-bold text-[#8A5127] mt-1 inline-flex items-center gap-1">
                        <Crown className="w-3.5 h-3.5" />
                        <span>
                          {isWentricConnected
                            ? "Wentric ID Tasdiqlangan"
                            : isTelegramVerified
                            ? "Telegram Tasdiqlangan VIP"
                            : "VIP Oltin Mijoz"}
                        </span>
                      </p>
                    </div>
                  </div>

                  {isWentricConnected && formattedWentricCode && (
                    <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl bg-[#0A0A0C] text-white border border-white/10">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-black ring-1 ring-white/15 overflow-hidden shrink-0">
                          <img
                            src="/assets/aistudio/photo_2026-05-09_18-43-30_a4bf7b1c.jpg"
                            alt="Wentric"
                            className="w-full h-full object-cover scale-125"
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="block text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                            Wentric ID
                          </span>
                          <span className="block text-[15px] font-bold tracking-[0.08em] tabular-nums text-white truncate">
                            {formattedWentricCode}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyWentricCode}
                        aria-label="Wentric ID ni nusxalash"
                        className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-zinc-100 text-[11px] font-semibold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0"
                      >
                        {copiedWentricCode ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Nusxalandi</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Nusxalash</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-3 gap-3 pt-4 border-t border-[#F1E8DC] text-center">
                    <div>
                      <span className="block text-xl font-bold text-[#3B1B0B] tabular-nums">
                        {ordersList.length}
                      </span>
                      <span className="text-[12px] text-[#6E5647]">Buyurtma</span>
                    </div>
                    <div>
                      <span className="block text-xl font-bold text-amber-700 tabular-nums">
                        {bonusCoins.toLocaleString()}
                      </span>
                      <span className="text-[12px] text-[#6E5647]">Bonus so&apos;m</span>
                    </div>
                    <div>
                      <span className="block text-xl font-bold text-[#3B1B0B] tabular-nums">
                        {favCount}
                      </span>
                      <span className="text-[12px] text-[#6E5647]">Sevimli</span>
                    </div>
                  </div>

                  <div className="bg-[#FAF6F0] rounded-xl p-4 border border-[#E6DACB] space-y-2">
                    <div className="flex justify-between text-[12.5px] font-bold text-[#23140B]">
                      <span>{ordersList.length >= 10 ? "VIP Platina" : "VIP Oltin"}</span>
                      <span className="tabular-nums">{storeSettings.cashbackPercent}% cashback</span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#E6DACB] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#4B2510]"
                        style={{ width: `${Math.min(100, Math.max(10, ordersList.length * 10))}%` }}
                      />
                    </div>
                    <p className="text-[12px] text-[#6E5647]">
                      {ordersList.length >= 10
                        ? "Eng yuqori Platina darajasidasiz."
                        : `Platina uchun yana ${Math.max(1, 10 - ordersList.length)} ta buyurtma qoldi.`}
                    </p>
                  </div>
                </div>

                {!isWentricConnected && onWentricAuthSuccess && (
                  <WentricLoginButton
                    variant="desktop-card"
                    onSuccess={onWentricAuthSuccess}
                    onError={onWentricAuthError}
                  />
                )}

                {!isTelegramVerified && (
                  <button
                    type="button"
                    onClick={openTelegramAuthModal}
                    className="w-full px-4 py-3 rounded-2xl bg-white hover:bg-sky-50/70 border border-[#E6DACB] hover:border-sky-200 text-[#3B1B0B] flex items-center justify-between cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 text-left min-w-0">
                      <div className="w-9 h-9 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
                        <Send className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13.5px] font-semibold text-[#23140B] truncate">
                          {isWentricConnected ? "Telegram hisobini ulash" : "Telegram orqali kirish"}
                        </p>
                        <p className="text-[11.5px] text-[#6E5647] truncate">
                          {isWentricConnected
                            ? "Ixtiyoriy · buyurtma bildirishnomalari uchun"
                            : "Qo'shimcha usul · 6 xonali maxsus kod orqali"}
                        </p>
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[#8C7465] shrink-0" />
                  </button>
                )}

                {(isRestaurantPartner || canAccessAdmin) && (
                  <button
                    type="button"
                    onClick={openPartnerPortal}
                    className="w-full p-4 rounded-2xl bg-white border-2 border-[#C7A17A] text-[#3B1B0B] flex items-center justify-between cursor-pointer hover:bg-[#FAF6F0] transition"
                  >
                    <div className="flex items-center gap-3 text-left">
                      <Store className="w-5 h-5 text-[#4B2510]" />
                      <div>
                        <p className="text-[14px] font-bold">Restoran Arizalari Kabineti</p>
                        <p className="text-[12px] text-[#6E5647]">
                          AI tort buyurtmalariga yakuniy narx qo&apos;yish
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4" />
                  </button>
                )}

                {canAccessMarketing && (
                  <button
                    type="button"
                    onClick={openMarketingPanel}
                    className="w-full p-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-between cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 text-left">
                      <Megaphone className="w-5 h-5 text-amber-400" />
                      <div>
                        <p className="text-[14px] font-bold">Marketing &amp; Growth Hub</p>
                        <p className="text-[12px] text-slate-300">
                          Mahsulotlar analitikasi, bannerlar, promokod va Telegram kampaniya
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-amber-400" />
                  </button>
                )}

                {canAccessAdmin && (
                  <button
                    type="button"
                    onClick={openAdminPanel}
                    className="w-full p-4 rounded-2xl bg-[#3B1B0B] hover:bg-[#2B1206] text-white flex items-center justify-between cursor-pointer transition"
                  >
                    <div className="flex items-center gap-3 text-left">
                      <ShieldCheck className="w-5 h-5 text-amber-300" />
                      <div>
                        <p className="text-[14px] font-bold">
                          Web Brauzer Admin Panel CRM {isMasterAdmin ? "(Master)" : ""}
                        </p>
                        <p className="text-[12px] text-amber-200/90">
                          Passcode orqali kengaytirilgan CRM boshqaruv tizimi
                        </p>
                      </div>
                    </div>
                    <ExternalLink className="w-4 h-4 text-amber-300" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={onLogout}
                  className="w-full py-3 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-[13.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Hisobdan chiqish</span>
                </button>
              </div>

              {/* Right Details & Settings (7 cols) */}
              <div className="col-span-7 space-y-6">
                {(!userPhone || userPhone === "Kiritilmagan" || !userBirthDate) && (
                  <div className="bg-amber-50/80 border border-amber-200 rounded-2xl p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <h4 className="text-[14px] font-bold text-[#4B2510]">
                        Telegram Contact va Tug&apos;ilgan kun ma&apos;lumotlari
                      </h4>
                      <p className="text-[12.5px] text-[#6E5647] mt-0.5">
                        {!userPhone || userPhone === "Kiritilmagan"
                          ? "Telefon raqamingizni Telegram Contact orqali ulang va tug'ilgan kuningizni kiriting."
                          : "O'z tug'ilgan kuningiz va yaqinlar eslatmalarini to'ldiring."}
                      </p>
                      {telegramContactDeepLink && toSafeHref(telegramContactDeepLink) && (
                        <a
                          href={toSafeHref(telegramContactDeepLink)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-xl bg-sky-500 text-white text-xs font-bold"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Telegram Botda Contact Ulashish ({telegramContactCode})</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {(!userPhone || userPhone === "Kiritilmagan") && !telegramContactDeepLink && (
                        <button
                          type="button"
                          disabled={isCreatingContactLink}
                          onClick={onStartTelegramContactLink}
                          className="px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-[12px] font-bold cursor-pointer disabled:opacity-60"
                        >
                          {isCreatingContactLink ? "..." : "Telegram Contact"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openOnboardingModal}
                        className="px-4 py-2 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[12.5px] font-bold cursor-pointer"
                      >
                        Sozlash
                      </button>
                    </div>
                  </div>
                )}

                <div className="bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-display text-xl font-semibold text-[#23140B]">
                      Shaxsiy va kontakt ma&apos;lumotlar
                    </h3>
                    <button
                      type="button"
                      onClick={openPromoModal}
                      className="text-[13px] font-semibold text-[#4B2510] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Ticket className="w-4 h-4" />
                      <span>Promokod kiritish</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-[13.5px] pt-2">
                    <div className="bg-[#FAF6F0] rounded-xl p-3.5 border border-[#EFE6DA] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase text-[#8A6D5B]">Ism</p>
                        <p className="font-semibold text-[#23140B] mt-0.5 truncate">{userName}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditProfile("name")}
                        className="text-[12px] font-bold text-[#4B2510] hover:underline shrink-0 cursor-pointer"
                      >
                        Tahrirlash
                      </button>
                    </div>

                    <div className="bg-[#FAF6F0] rounded-xl p-3.5 border border-[#EFE6DA]">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase text-[#8A6D5B]">Telefon</p>
                        {!isEditingInlinePhone && (
                          <button
                            type="button"
                            onClick={() => {
                              setInlinePhoneDraft(userPhone === "Kiritilmagan" ? "" : userPhone);
                              setInlinePhoneError(null);
                              setIsEditingInlinePhone(true);
                            }}
                            className="text-[12px] font-bold text-[#4B2510] hover:underline cursor-pointer"
                          >
                            O&apos;zgartirish
                          </button>
                        )}
                      </div>
                      {!isEditingInlinePhone ? (
                        <p className="font-semibold text-[#23140B] mt-0.5 tabular-nums truncate">
                          {userPhone}
                        </p>
                      ) : (
                        <form onSubmit={handleSaveInlinePhone} className="mt-1.5 space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <input
                              type="tel"
                              autoFocus
                              value={inlinePhoneDraft}
                              onChange={(e) => {
                                setInlinePhoneDraft(e.target.value);
                                if (inlinePhoneError) setInlinePhoneError(null);
                              }}
                              placeholder="+998 90 123 45 67"
                              className="flex-1 min-w-0 bg-white border border-[#C7A17A] rounded-lg px-2.5 py-1.5 text-[12.5px] font-semibold tabular-nums focus:outline-none focus:border-[#4B2510]"
                            />
                            <button
                              type="submit"
                              disabled={isSavingInlinePhone}
                              className="px-2.5 py-1.5 rounded-lg bg-[#4B2510] text-white text-[11.5px] font-bold cursor-pointer disabled:opacity-60"
                            >
                              {isSavingInlinePhone ? "..." : "Saqlash"}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setIsEditingInlinePhone(false);
                                setInlinePhoneError(null);
                              }}
                              className="px-2 py-1.5 rounded-lg border border-[#D8C9B8] text-[#5D473A] text-[11.5px] font-semibold cursor-pointer"
                            >
                              Bekor
                            </button>
                          </div>
                          {inlinePhoneError && (
                            <p className="text-[11px] font-semibold text-rose-600">{inlinePhoneError}</p>
                          )}
                        </form>
                      )}
                    </div>

                    <div className="bg-[#FAF6F0] rounded-xl p-3.5 border border-[#EFE6DA] col-span-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase text-[#8A6D5B]">Manzil</p>
                        <p className="font-semibold text-[#23140B] mt-0.5 truncate">{userAddress}</p>
                      </div>
                      <button
                        type="button"
                        onClick={openAddressModal}
                        className="text-[12.5px] font-bold text-[#4B2510] hover:underline shrink-0 cursor-pointer"
                      >
                        O&apos;zgartirish
                      </button>
                    </div>

                    <div className="bg-[#FAF6F0] rounded-xl p-3.5 border border-[#EFE6DA] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase text-[#8A6D5B]">
                          Tug&apos;ilgan kun
                        </p>
                        <p className="font-semibold text-[#23140B] mt-0.5 tabular-nums truncate">
                          {userBirthDate || "Kiritilmagan"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditProfile("birth")}
                        className="text-[12px] font-bold text-[#4B2510] hover:underline shrink-0 cursor-pointer"
                      >
                        Tahrirlash
                      </button>
                    </div>

                    <div className="bg-[#FAF6F0] rounded-xl p-3.5 border border-[#EFE6DA] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase text-[#8A6D5B]">Sevimli ta&apos;m</p>
                        <p className="font-semibold text-[#23140B] mt-0.5 truncate">
                          {favoriteFlavor || "Tanlanmagan"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openEditProfile("flavor")}
                        className="text-[12px] font-bold text-[#4B2510] hover:underline shrink-0 cursor-pointer"
                      >
                        Tahrirlash
                      </button>
                    </div>
                  </div>
                </div>

                {/* Friends & Family Birthday Reminders */}
                <BirthdayRemindersCard
                  variant="desktop"
                  reminders={birthdayReminders}
                  onAddReminder={onAddBirthdayReminder}
                  onDeleteReminder={onDeleteBirthdayReminder}
                  onOrderCakeForFriend={onOrderCakeForFriend}
                />

                <div className="bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-xl font-semibold text-[#23140B] flex items-center gap-2">
                      <Wallet className="w-5 h-5 text-[#4B2510]" />
                      <span>Yagona to&apos;lov tizimi va Bildirishnomalar</span>
                    </h3>
                    <span className="text-[11px] font-semibold text-emerald-700">
                      {tolovgoConfigured ? "TolovGo faol" : "Ulangan"}
                    </span>
                  </div>
                  <div className="p-4 rounded-xl bg-[#4B2510] text-white space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <CreditCard className="w-4 h-4 text-amber-200" />
                        <span className="text-[14px] font-bold">{UNIFIED_PAYMENT_METHOD}</span>
                      </div>
                      <span className="text-[11.5px] text-amber-100">Yagona onlayn shlyuz</span>
                    </div>
                    <p className="text-[12px] text-amber-100/90">
                      Ichidagi to&apos;lov tizimlari:{" "}
                      <strong className="text-white">
                        {TOLOVGO_GATEWAY_PROVIDERS.join(" · ")}
                      </strong>
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#F1E8DC] space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Bell className="w-4 h-4 text-[#4B2510]" />
                        <span className="text-[13.5px] font-semibold text-[#23140B]">
                          Buyurtma holati xabarlari
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !notifyOrders;
                          setNotifyOrders(next);
                          patchProfileFields({ notifyOrders: next });
                        }}
                        className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                          notifyOrders ? "bg-[#4B2510]" : "bg-[#D8C9B8]"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${
                            notifyOrders ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <Gift className="w-4 h-4 text-[#4B2510]" />
                        <span className="text-[13.5px] font-semibold text-[#23140B]">
                          Aksiya va chegirmalar
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          const next = !notifyPromos;
                          setNotifyPromos(next);
                          patchProfileFields({ notifyPromos: next });
                        }}
                        className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                          notifyPromos ? "bg-[#4B2510]" : "bg-[#D8C9B8]"
                        }`}
                      >
                        <div
                          className={`w-5 h-5 rounded-full bg-white transition-transform ${
                            notifyPromos ? "translate-x-5" : "translate-x-0"
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </section>
        )}

        {/* ================= PRODUCT DETAIL PAGE (POPUP-FREE) ================= */}
        {activeTab === "product_detail" && detailProduct && (
          <div className="max-w-[1380px] mx-auto bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <ProductDetailView
              product={detailProduct}
              restaurant={detailRestaurant}
              allProducts={productsList}
              reviewsList={reviewsList}
              storeSettings={storeSettings}
              readyCakeRequests={readyCakeRequests}
              defaultPhone={defaultDeliveryPhone}
              defaultAddress={defaultDeliveryAddress}
              onSubmitReadyCakeRequest={onSubmitReadyCakeRequest}
              onConfirmReadyCakeDelivery={onConfirmReadyCakeDelivery}
              isDesktop={true}
              isFavorite={Boolean(favorites[detailProduct.id])}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              cakeInscription={cakeInscription}
              setCakeInscription={setCakeInscription}
              birthdayExtras={birthdayExtras}
              toggleBirthdayExtra={toggleBirthdayExtra}
              birthdayExtrasTotal={birthdayExtrasTotal}
              onAddToCart={async (prod, qty) => {
                if (cakeInscription.trim() || birthdayExtras.length > 0) {
                  setShowCartBirthdayExtras(true);
                }
                await addToCart(prod.name, prod.price, prod.image, prod.id, { quantity: qty });
                setIsCartDrawerOpen(true);
              }}
              onBack={onNavigateBack}
              onOpenRestaurantPortfolio={onOpenRestaurantPortfolio}
              onSelectProduct={onOpenProductPage}
            />
          </div>
        )}

        {/* ================= STORE PORTFOLIO PAGE (POPUP-FREE) ================= */}
        {activeTab === "store_portfolio" && portfolioRestaurant && (
          <div className="max-w-[1380px] mx-auto bg-[#FAF6F0]/92 rounded-3xl my-8 border border-[#E6DACB] shadow-md">
            <RestaurantPortfolioView
              restaurant={portfolioRestaurant}
              productsList={productsList}
              reviewsList={reviewsList}
              categoriesList={categoriesList}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              onSelectProduct={onOpenProductPage}
              onAddToCart={async (prod) => {
                await addToCart(prod.name, prod.price, prod.image, prod.id);
                setIsCartDrawerOpen(true);
              }}
              onOrderAiCakeHere={onOrderAiCakeAtStore}
              onBack={onNavigateBack}
              isDesktop={true}
              customDomainMode={props.customDomainMode}
              onOpenPartnerCabinet={props.onOpenCustomCabinet}
            />
          </div>
        )}
      </main>

      {/* MVP Notice & Ecosystem Logo Carousel */}
      <EcosystemMvpBanner variant="desktop" />

      {/* Desktop Footer */}
      <footer className="relative z-10 bg-[#2B1508] text-[#EDE2D4] border-t border-[#4B2510] mt-10">
        <div className="max-w-[1380px] mx-auto px-8 py-12 grid grid-cols-12 gap-8">
          <div className="col-span-4 space-y-3">
            <div className="flex items-center gap-3">
              <img
                src="/assets/aistudio/sweetmarket_icon_trimmed.png"
                alt=""
                referrerPolicy="no-referrer"
                className="w-9 h-9 object-contain"
              />
              <span className="font-display text-2xl font-bold text-white">
                {storeSettings.storeName}
              </span>
            </div>
            <p className="text-[13.5px] text-[#CDBAA6] leading-relaxed max-w-xs">
              {SITE_DICTIONARY[lang].footer.description}
            </p>
          </div>

          <div className="col-span-2 space-y-2.5 text-[13px]">
            <p className="text-[11px] font-bold tracking-wider text-amber-300">
              {SITE_DICTIONARY[lang].footer.pagesTitle}
            </p>
            {[
              { id: "home", href: "/", label: SITE_DICTIONARY[lang].nav.home },
              { id: "search", href: "/katalog", label: SITE_DICTIONARY[lang].nav.catalog },
              { id: "ai_cake", href: "/ai-tort", label: SITE_DICTIONARY[lang].nav.aiStudio },
              { id: "restaurants", href: "/restoranlar", label: SITE_DICTIONARY[lang].nav.restaurants },
            ].map((item) => (
              <a
                key={item.id}
                href={item.href}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setActiveTab(item.id);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="block text-[#DFD0C0] hover:text-white cursor-pointer"
              >
                {item.label}
              </a>
            ))}
            <a href="/hamkor-bolish" className="block text-[#DFD0C0] hover:text-white cursor-pointer">
              {SITE_DICTIONARY[lang].footer.partnerApply}
            </a>
            <a href="/group" className="block text-[#DFD0C0] hover:text-white cursor-pointer">
              {SITE_DICTIONARY[lang].footer.teamLink}
            </a>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className="block text-[#DFD0C0] hover:text-white cursor-pointer"
            >
              {SITE_DICTIONARY[lang].nav.orders}
            </button>
          </div>

          <div className="col-span-3 space-y-2.5 text-[13px]">
            <p className="text-[11px] font-bold tracking-wider text-amber-300">
              {SITE_DICTIONARY[lang].footer.serviceTitle}
            </p>
            <p className="flex items-center gap-2 text-[#DFD0C0]">
              <Clock className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{storeSettings.workingHours}</span>
            </p>
            <p className="flex items-center gap-2 text-[#DFD0C0] tabular-nums">
              <Headphones className="w-4 h-4 text-amber-300 shrink-0" />
              <span>{storeSettings.supportPhone}</span>
            </p>
            <p className="text-[#CDBAA6] text-[12.5px]">
              {formatPrice(storeSettings.freeDeliveryThreshold)} {SITE_DICTIONARY[lang].footer.freeDeliveryFrom}
            </p>
          </div>

          <div className="col-span-3 space-y-3 text-[13px]">
            <p className="text-[11px] font-bold tracking-wider text-amber-300">
              {SITE_DICTIONARY[lang].footer.telegramTitle}
            </p>
            {botUsername && (
              <a
                href={`https://t.me/${botUsername}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold transition"
              >
                <Send className="w-4 h-4 text-sky-300" />
                <span>@{botUsername}</span>
              </a>
            )}
            <div className="flex flex-wrap gap-3 pt-1">
              <a
                href="/katalog"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setActiveTab("search");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="text-amber-200 hover:text-white underline text-[12.5px]"
              >
                Katalog
              </a>
              <a
                href="/ai-tort"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setActiveTab("ai_cake");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="text-amber-200 hover:text-white underline text-[12.5px]"
              >
                AI Tort Dizayni
              </a>
              <a
                href="/restoranlar"
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                  e.preventDefault();
                  setActiveTab("restaurants");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                className="text-amber-200 hover:text-white underline text-[12.5px]"
              >
                Qandolatxonalar
              </a>
              <button
                type="button"
                onClick={openPromoModal}
                className="text-amber-200 hover:text-white underline cursor-pointer text-[12.5px]"
              >
                Promokod faollashtirish
              </button>
              <a
                href="/hamkor-bolish"
                className="text-amber-200 hover:text-white underline text-[12.5px]"
              >
                Hamkor bo&apos;ling
              </a>
              <a
                href="/privacy"
                onClick={(e) => onOpenLegalDoc("privacy", e)}
                className="text-amber-200 hover:text-white underline cursor-pointer text-[12.5px]"
              >
                Maxfiylik siyosati
              </a>
              <a
                href="/offer"
                onClick={(e) => onOpenLegalDoc("offer", e)}
                className="text-amber-200 hover:text-white underline cursor-pointer text-[12.5px]"
              >
                Ommaviy oferta
              </a>
              {canAccessAdmin && (
                <button
                  type="button"
                  onClick={openAdminPanel}
                  className="text-amber-300 hover:text-white underline cursor-pointer text-[12.5px] font-semibold"
                >
                  Admin CRM
                </button>
              )}
            </div>
          </div>
        </div>
        <div className="border-t border-white/10">
          <div className="max-w-[1380px] mx-auto px-8 py-4 flex flex-wrap items-center justify-between gap-3 text-[12px] text-[#A8927D]">
            <span>© {new Date().getFullYear()} {storeSettings.storeName}. Barcha huquqlar himoyalangan.</span>
            <div className="flex items-center gap-4">
              <a
                href="/privacy"
                onClick={(e) => onOpenLegalDoc("privacy", e)}
                className="hover:text-white underline"
              >
                Maxfiylik siyosati
              </a>
              <a
                href="/offer"
                onClick={(e) => onOpenLegalDoc("offer", e)}
                className="hover:text-white underline"
              >
                Ommaviy oferta
              </a>
              <span>TolovGo yagona to&apos;lov tizimi (Payme · Click · Uzum · Uzcard / Humo)</span>
            </div>
          </div>
        </div>
      </footer>

      {/* Slide-Over Desktop Cart & Checkout Drawer */}
      {isCartDrawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end animate-fadeIn">
          <div
            onClick={() => setIsCartDrawerOpen(false)}
            className="flex-1 bg-black/45 backdrop-blur-xs"
          />
          <aside className="w-full max-w-[520px] bg-[#FAF6F0] h-full shadow-2xl border-l border-[#E0D2C1] flex flex-col">
            <div className="px-6 py-5 bg-white border-b border-[#E6DACB] flex items-center justify-between">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#23140B]">
                  Savatcha ({cartCount})
                </h2>
                <p className="text-[12.5px] text-[#6E5647]">
                  Yetkazib berish va to&apos;lov sozlamalari
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCartDrawerOpen(false)}
                aria-label="Yopish"
                className="w-9 h-9 rounded-full bg-[#FAF6F0] hover:bg-[#EFE5D8] text-[#3B1B0B] flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderCartAndCheckoutContent(true)}
          </aside>
        </div>
      )}

      {/* Floating Desktop AI Gift Concierge Launcher */}
      <button
        type="button"
        onClick={onOpenGiftChat}
        className="hidden lg:inline-flex items-center gap-2.5 fixed bottom-6 right-6 z-30 px-5 py-3.5 rounded-2xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white shadow-[0_14px_32px_-8px_rgba(35,20,11,0.5)] border border-amber-200/35 text-[13.5px] font-bold transition cursor-pointer"
      >
        <Gift className="w-4 h-4 text-amber-200" />
        <span>AI Sovg&apos;a Chat</span>
      </button>
    </div>
  );
}
