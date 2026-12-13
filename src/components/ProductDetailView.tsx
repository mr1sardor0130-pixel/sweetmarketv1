import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bookmark,
  CheckCircle2,
  ChefHat,
  Clock,
  Gift,
  Layers,
  MapPin,
  Minus,
  Navigation,
  Package,
  Plus,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Truck,
  Wand2,
} from "lucide-react";
import {
  BIRTHDAY_EXTRAS,
  BIRTHDAY_INSCRIPTION_PRESETS,
  GIFT_GENDER_OPTIONS,
  GIFT_RECIPIENT_OPTIONS,
} from "../lib/cakeRules";
import RealInteractiveMap from "./RealInteractiveMap";
import type {
  PartnerRestaurant,
  Product,
  ReadyCakeEditRequestRecord,
  ReviewRecord,
  StoreSettingsData,
} from "../types/storefront";

export interface BrandNavigationTarget {
  restaurantId?: number | null;
  sellerName: string;
  sellerLogoUrl?: string | null;
  sellerVerified?: boolean;
}

export interface ReadyCakeRequestSubmitPayload {
  productId: number;
  recipientFor: string;
  customInscription?: string;
  flavorNote?: string;
  sizeWeightNote?: string;
  changesRequested: string;
  deliveryRequested: boolean;
  deliveryAddress?: string;
  deliveryPhone?: string;
  latitude?: number | null;
  longitude?: number | null;
}

interface ProductDetailViewProps {
  product: Product;
  restaurant: PartnerRestaurant | null;
  allProducts: Product[];
  reviewsList: ReviewRecord[];
  storeSettings: StoreSettingsData;
  readyCakeRequests?: ReadyCakeEditRequestRecord[];
  defaultPhone?: string;
  defaultAddress?: string;
  onSubmitReadyCakeRequest?: (payload: ReadyCakeRequestSubmitPayload) => Promise<boolean>;
  onConfirmReadyCakeDelivery?: (requestId: number) => Promise<void>;
  isDesktop: boolean;
  isFavorite: boolean;
  favorites: Record<string, boolean>;
  onToggleFavorite: (id: string) => void;
  cakeInscription: string;
  setCakeInscription: (v: string) => void;
  birthdayExtras: string[];
  toggleBirthdayExtra: (extraId: string) => void;
  birthdayExtrasTotal: number;
  onAddToCart: (product: Product, quantity: number) => Promise<void>;
  onBack: () => void;
  onOpenRestaurantPortfolio: (target: BrandNavigationTarget) => void;
  onSelectProduct: (p: Product) => void;
}

const RECIPIENT_QUICK_CHIPS = [
  "Onamga",
  "Turmush o'rtog'imga",
  "Do'stimga",
  "Farzandimga",
  "Hamkasbimga",
];

const getInitials = (name: string) => {
  const parts = String(name || "SM")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || "SM").slice(0, 2).toUpperCase();
};

export default function ProductDetailView({
  product,
  restaurant,
  allProducts,
  reviewsList,
  storeSettings,
  readyCakeRequests = [],
  defaultPhone = "",
  defaultAddress = "",
  onSubmitReadyCakeRequest,
  onConfirmReadyCakeDelivery,
  isDesktop,
  isFavorite,
  favorites,
  onToggleFavorite,
  cakeInscription,
  setCakeInscription,
  birthdayExtras,
  toggleBirthdayExtra,
  birthdayExtrasTotal,
  onAddToCart,
  onBack,
  onOpenRestaurantPortfolio,
  onSelectProduct,
}: ProductDetailViewProps) {
  const [quantity, setQuantity] = useState<number>(1);
  const [isAdding, setIsAdding] = useState<boolean>(false);

  // Multi-photo gallery state
  const galleryPhotos = useMemo(() => {
    const raw = [product.image, ...(Array.isArray(product.galleryImages) ? product.galleryImages : [])];
    const clean: string[] = [];
    for (const url of raw) {
      const s = String(url || "").trim();
      if (s && !clean.includes(s)) clean.push(s);
    }
    return clean.length > 0 ? clean : [product.image];
  }, [product.image, product.galleryImages]);

  const [activePhotoIndex, setActivePhotoIndex] = useState<number>(0);

  useEffect(() => {
    setActivePhotoIndex(0);
    setQuantity(1);
  }, [product.id]);

  // Inline Ready-Cake Customization & Delivery Request State (Zero Popups)
  const [showEditRequestForm, setShowEditRequestForm] = useState<boolean>(false);
  const [showEditMapPicker, setShowEditMapPicker] = useState<boolean>(false);
  const [recipientFor, setRecipientFor] = useState<string>("");
  const [reqInscription, setReqInscription] = useState<string>(cakeInscription || "");
  const [flavorNote, setFlavorNote] = useState<string>("");
  const [sizeWeightNote, setSizeWeightNote] = useState<string>(product.weight || "");
  const [changesRequested, setChangesRequested] = useState<string>("");
  const [deliveryRequested, setDeliveryRequested] = useState<boolean>(true);
  const [deliveryAddress, setDeliveryAddress] = useState<string>(defaultAddress);
  const [deliveryPhone, setDeliveryPhone] = useState<string>(defaultPhone);
  const [deliveryLat, setDeliveryLat] = useState<number | null>(null);
  const [deliveryLng, setDeliveryLng] = useState<number | null>(null);
  const [submittingRequest, setSubmittingRequest] = useState<boolean>(false);
  const [confirmingRequestId, setConfirmingRequestId] = useState<number | null>(null);

  useEffect(() => {
    if (defaultAddress && !deliveryAddress) setDeliveryAddress(defaultAddress);
  }, [defaultAddress]);

  useEffect(() => {
    if (defaultPhone && !deliveryPhone) setDeliveryPhone(defaultPhone);
  }, [defaultPhone]);

  const productRequests = useMemo(() => {
    return readyCakeRequests.filter((r) => Number(r.productId) === Number(product.id));
  }, [readyCakeRequests, product.id]);

  const brandName = restaurant?.name || product.seller || "Hamkor qandolatxona";
  const brandLogoUrl = restaurant?.logoUrl || product.sellerLogoUrl || null;
  const brandVerified = Boolean(restaurant?.isVerified ?? product.sellerVerified);
  const brandCategory = restaurant?.partnerCategory || "Qandolatxona";

  const openBrandPage = () => {
    onOpenRestaurantPortfolio({
      restaurantId: restaurant?.id ?? product.restaurantId ?? null,
      sellerName: brandName,
      sellerLogoUrl: brandLogoUrl,
      sellerVerified: brandVerified,
    });
  };

  const productReviews = useMemo(() => {
    return reviewsList.filter(
      (r) =>
        (r.productId && Number(r.productId) === Number(product.id)) ||
        (product.restaurantId &&
          r.restaurantId &&
          Number(r.restaurantId) === Number(product.restaurantId))
    );
  }, [reviewsList, product.id, product.restaurantId]);

  const sameStoreProducts = useMemo(() => {
    return allProducts
      .filter((other) => {
        if (other.id === product.id) return false;
        if (product.restaurantId && other.restaurantId) {
          return Number(other.restaurantId) === Number(product.restaurantId);
        }
        return (
          other.seller.trim().toLowerCase() === brandName.trim().toLowerCase()
        );
      })
      .slice(0, 4);
  }, [allProducts, product.id, product.restaurantId, brandName]);

  const genderLabel = useMemo(() => {
    if (!product.targetGender || product.targetGender === "unisex") return null;
    return (
      GIFT_GENDER_OPTIONS.find((g) => g.id === product.targetGender)?.label || null
    );
  }, [product.targetGender]);

  const recipientLabels = useMemo(() => {
    if (!Array.isArray(product.targetRecipients)) return [];
    return product.targetRecipients
      .filter((id) => id && id !== "all")
      .map(
        (id) => GIFT_RECIPIENT_OPTIONS.find((r) => r.id === id)?.label || id
      );
  }, [product.targetRecipients]);

  const unitTotal = product.price + birthdayExtrasTotal;
  const grandTotal = unitTotal * quantity;
  const prepText =
    product.prepTime || `${storeSettings.readyCakeMinMinutes ?? 45} daqiqa`;
  const stockCount = typeof product.stock === "number" ? product.stock : 20;
  const currentHeroPhoto = galleryPhotos[activePhotoIndex] || product.image;

  const handleConfirmAdd = async () => {
    if (isAdding) return;
    setIsAdding(true);
    try {
      await onAddToCart(product, quantity);
    } finally {
      setIsAdding(false);
    }
  };

  const handleSubmitEditRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitReadyCakeRequest || submittingRequest) return;
    setSubmittingRequest(true);
    try {
      const ok = await onSubmitReadyCakeRequest({
        productId: Number(product.id),
        recipientFor: recipientFor.trim(),
        customInscription: reqInscription.trim() || undefined,
        flavorNote: flavorNote.trim() || undefined,
        sizeWeightNote: sizeWeightNote.trim() || undefined,
        changesRequested: changesRequested.trim(),
        deliveryRequested,
        deliveryAddress: deliveryRequested ? deliveryAddress.trim() : undefined,
        deliveryPhone: deliveryRequested ? deliveryPhone.trim() : undefined,
        latitude: deliveryRequested ? deliveryLat : null,
        longitude: deliveryRequested ? deliveryLng : null,
      });
      if (ok) {
        setShowEditRequestForm(false);
        setChangesRequested("");
      }
    } finally {
      setSubmittingRequest(false);
    }
  };

  return (
    <section
      className={
        isDesktop
          ? "max-w-[1320px] mx-auto px-8 py-8 space-y-12 animate-fadeIn"
          : "px-4 sm:px-5 pt-4 pb-8 space-y-6 animate-fadeIn"
      }
    >
      {/* Top Breadcrumb / Back Navigation Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-[#3B1B0B] text-xs sm:text-[13px] font-bold inline-flex items-center gap-2 transition cursor-pointer shadow-2xs whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Orqaga</span>
        </button>

        <button
          type="button"
          onClick={openBrandPage}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-[#3B1B0B] text-xs font-bold inline-flex items-center gap-2 transition cursor-pointer max-w-[65%]"
        >
          {brandLogoUrl ? (
            <img
              src={brandLogoUrl}
              alt={brandName}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-lg object-cover border border-[#E6DACB] shrink-0 bg-[#FAF6F0]"
            />
          ) : (
            <span className="w-6 h-6 rounded-lg bg-[#5B2E10] text-amber-100 text-[10px] font-black flex items-center justify-center shrink-0">
              {getInitials(brandName)}
            </span>
          )}
          <span className="truncate">{brandName}</span>
          {brandVerified && (
            <BadgeCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
          )}
        </button>
      </div>

      {/* Main Split: Left Gallery + Right Contiguous Purchase Module */}
      <div
        className={
          isDesktop
            ? "grid grid-cols-12 gap-10 items-start"
            : "space-y-5"
        }
      >
        {/* Product Image Gallery & Quick Metadata */}
        <div className={isDesktop ? "col-span-6 lg:sticky lg:top-24 space-y-4" : "space-y-3"}>
          <div className="relative aspect-[4/3] rounded-[26px] sm:rounded-[30px] overflow-hidden bg-[#F4ECE2] border border-[#E6DACB] shadow-sm">
            <img
              src={currentHeroPhoto}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-opacity duration-200"
            />
            {product.isSpecialOffer && (
              <span className="absolute top-3.5 left-3.5 bg-[#3B1B0B]/90 text-[#FAF6F0] text-[11px] font-bold tracking-wide px-3 py-1 rounded-lg backdrop-blur-xs">
                Maxsus taklif
              </span>
            )}
            {galleryPhotos.length > 1 && (
              <span className="absolute bottom-3.5 left-3.5 bg-[#23140B]/75 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg tabular-nums">
                {activePhotoIndex + 1} / {galleryPhotos.length}
              </span>
            )}
            <button
              type="button"
              onClick={() => onToggleFavorite(product.id)}
              aria-label="Sevimlilarga qo'shish"
              className={`absolute top-3.5 right-3.5 w-10 h-10 rounded-xl flex items-center justify-center border transition cursor-pointer shadow-sm ${
                isFavorite
                  ? "bg-[#4B2510] text-amber-200 border-[#4B2510]"
                  : "bg-white/92 text-[#4B2510] border-[#E6DACB] hover:bg-white"
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isFavorite ? "fill-amber-200" : ""}`} />
            </button>
          </div>

          {/* Interactive Multi-Photo Thumbnails Strip */}
          {galleryPhotos.length > 1 && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              {galleryPhotos.map((imgUrl, idx) => {
                const selected = idx === activePhotoIndex;
                return (
                  <button
                    key={`${imgUrl}-${idx}`}
                    type="button"
                    onClick={() => setActivePhotoIndex(idx)}
                    aria-label={`Rasm ${idx + 1}`}
                    className={`w-16 h-16 sm:w-20 sm:h-20 rounded-xl overflow-hidden border-2 shrink-0 cursor-pointer transition ${
                      selected
                        ? "border-[#4B2510] ring-2 ring-[#4B2510]/20"
                        : "border-[#E6DACB] opacity-75 hover:opacity-100"
                    }`}
                  >
                    <img
                      src={imgUrl}
                      alt={`${product.name} — rasm ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
            </div>
          )}

          {/* Clean Spec Strip */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="bg-white rounded-2xl p-3 border border-[#E6DACB]">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8A6D5B] flex items-center gap-1">
                <Layers className="w-3.5 h-3.5 text-[#6F3A17]" />
                <span>Og&apos;irligi</span>
              </span>
              <p className="text-xs sm:text-sm font-extrabold text-[#23140B] mt-1 tabular-nums">
                {product.weight || "1.0 kg"}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-3 border border-[#E6DACB]">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8A6D5B] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#6F3A17]" />
                <span>Tayyorlash</span>
              </span>
              <p className="text-xs sm:text-sm font-extrabold text-[#23140B] mt-1 tabular-nums">
                {prepText}
              </p>
            </div>
            <div className="bg-white rounded-2xl p-3 border border-[#E6DACB]">
              <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8A6D5B] flex items-center gap-1">
                <Package className="w-3.5 h-3.5 text-[#6F3A17]" />
                <span>Mavjud</span>
              </span>
              <p className="text-xs sm:text-sm font-extrabold text-emerald-700 mt-1 tabular-nums">
                {stockCount > 0 ? `${stockCount} dona` : "Buyurtma asosida"}
              </p>
            </div>
          </div>
        </div>

        {/* Right Column: Title, Brand Card -> Portfolio, Customizer, CTA, Inline Ready-Cake Edit Request */}
        <div className={isDesktop ? "col-span-6 space-y-5" : "space-y-4"}>
          {/* Category + Unboxed Stats */}
          <div className="space-y-2">
            <p className="text-[11.5px] font-bold uppercase tracking-[0.1em] text-[#8A6D5B] flex flex-wrap items-center gap-2">
              <span>{product.category}</span>
              <span>·</span>
              <span className="inline-flex items-center gap-1 text-[#3B1B0B] tabular-nums">
                <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                {product.rating}
              </span>
              {productReviews.length > 0 && (
                <>
                  <span>·</span>
                  <span className="tabular-nums">{productReviews.length} ta sharh</span>
                </>
              )}
            </p>
            <h1
              className={
                isDesktop
                  ? "font-display text-4xl font-semibold text-[#23140B] leading-tight"
                  : "text-2xl font-black text-[#23140B] leading-tight"
              }
            >
              {product.name}
            </h1>
            <p className="text-xs sm:text-[14.5px] text-[#5D473A] leading-relaxed">
              {product.description ||
                "Ustalarimiz tomonidan yangi va tabiiy masalliqlardan tayyorlangan mualliflik shirinligi."}
            </p>

            {(genderLabel || recipientLabels.length > 0 || (product.tags && product.tags.length > 0)) && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11.5px] font-semibold text-[#6F3A17]">
                {genderLabel && (
                  <span className="inline-flex items-center gap-1 bg-amber-50 border border-amber-200/80 px-2.5 py-1 rounded-lg">
                    <Gift className="w-3 h-3" />
                    {genderLabel}
                  </span>
                )}
                {recipientLabels.map((lbl) => (
                  <span
                    key={lbl}
                    className="bg-[#FAF6F0] border border-[#E6DACB] text-[#4B2510] px-2.5 py-1 rounded-lg"
                  >
                    {lbl}
                  </span>
                ))}
                {product.tags?.slice(0, 3).map((tag) => (
                  <span
                    key={tag}
                    className="text-[#6E5647] border border-[#E6DACB] bg-white px-2.5 py-1 rounded-lg"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Organization / Brand Portfolio Card (Clickable to Open Portfolio Page) */}
          <button
            type="button"
            onClick={openBrandPage}
            className="w-full text-left bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-4 transition shadow-2xs flex items-center justify-between gap-3 group cursor-pointer"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              {brandLogoUrl ? (
                <img
                  src={brandLogoUrl}
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  className="w-13 h-13 rounded-2xl object-cover border border-[#E6DACB] shrink-0 bg-[#FAF6F0]"
                />
              ) : (
                <div className="w-13 h-13 rounded-2xl bg-gradient-to-br from-[#5B2E10] to-[#8A5127] text-amber-100 font-black text-base flex items-center justify-center shrink-0">
                  {getInitials(brandName)}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#8A6D5B] flex items-center gap-1.5">
                  <Store className="w-3 h-3 text-[#6F3A17] shrink-0" />
                  <span>{brandCategory}</span>
                  {restaurant?.rating && (
                    <span className="text-[#3B1B0B] tabular-nums">· {restaurant.rating} ★</span>
                  )}
                </p>
                <p className="text-sm sm:text-base font-extrabold text-[#23140B] flex items-center gap-1.5 mt-0.5 min-w-0">
                  <span className="truncate">{brandName}</span>
                  {brandVerified && (
                    <BadgeCheck
                      className="w-4 h-4 text-sky-600 shrink-0"
                      aria-label="Tasdiqlangan brend"
                    />
                  )}
                </p>
                {restaurant?.address && (
                  <p className="text-[11.5px] text-[#6E5647] flex items-center gap-1 mt-0.5 truncate">
                    <MapPin className="w-3 h-3 text-[#8A5127] shrink-0" />
                    <span className="truncate">{restaurant.address}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="px-3 py-2 rounded-xl bg-[#FAF6F0] group-hover:bg-[#5B2E10] text-[#4B2510] group-hover:text-white border border-[#E6DACB] text-[11.5px] font-bold inline-flex items-center gap-1.5 transition shrink-0 whitespace-nowrap">
              <span>Portfolio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </div>
          </button>

          {/* Inscription & Birthday Extras Customizer + Contiguous Purchase Module */}
          <div className="bg-white border border-[#E6DACB] rounded-[24px] p-4 sm:p-5 space-y-4 shadow-2xs">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-extrabold text-[#3B1B0B]">
                  Tort ustiga ism / tabrik yozuvi (ixtiyoriy)
                </label>
                <span className="text-[11px] text-[#6E5647] tabular-nums">
                  {cakeInscription.length}/40
                </span>
              </div>
              <input
                type="text"
                maxLength={40}
                value={cakeInscription}
                onChange={(e) => setCakeInscription(e.target.value)}
                placeholder="Masalan: Aziza 25 yosh! yoki Tug'ilgan kuning bilan!"
                className="w-full bg-[#FAF8F5] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 text-xs sm:text-[13px] font-medium focus:outline-none focus:border-[#4B2510]"
              />
              <div className="flex flex-wrap gap-1.5">
                {BIRTHDAY_INSCRIPTION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCakeInscription(preset)}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border transition cursor-pointer ${
                      cakeInscription === preset
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-[#FAF6F0] text-[#4B2510] border-[#E0D2C1] hover:bg-[#F3E7DA]"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-[#EFE5D8] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-[#3B1B0B]">
                  Bayram qo&apos;shimchalari
                </span>
                {birthdayExtrasTotal > 0 && (
                  <span className="text-xs font-extrabold text-[#6F3A17] tabular-nums">
                    +{birthdayExtrasTotal.toLocaleString()} so&apos;m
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
                      className={`min-h-[36px] px-3 py-1.5 rounded-xl text-[11px] font-bold border transition cursor-pointer tabular-nums ${
                        selected
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#FAF6F0]"
                      }`}
                    >
                      {extra.shortLabel} · +{(extra.price / 1000).toFixed(0)}k
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Price & Quantity & Add CTA */}
            <div className="pt-3 border-t border-[#EFE5D8] space-y-3">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <span className="block text-[10.5px] font-bold uppercase tracking-wider text-[#8A6D5B]">
                    Jami summa
                  </span>
                  <span className="text-xl sm:text-2xl font-black text-[#3B1B0B] tabular-nums">
                    {grandTotal.toLocaleString()} so&apos;m
                  </span>
                </div>

                {/* Quantity Stepper */}
                <div className="inline-flex items-center gap-1 bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Kamaytirish"
                    className="w-9 h-9 rounded-lg bg-white hover:bg-[#EFE5D8] text-[#3B1B0B] flex items-center justify-center cursor-pointer transition"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="w-8 text-center text-sm font-black text-[#23140B] tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.min(20, q + 1))}
                    aria-label="Ko'paytirish"
                    className="w-9 h-9 rounded-lg bg-white hover:bg-[#EFE5D8] text-[#3B1B0B] flex items-center justify-center cursor-pointer transition"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={isAdding}
                  onClick={handleConfirmAdd}
                  className="flex-1 min-h-[48px] py-3 px-4 rounded-2xl bg-[#4B2510] hover:bg-[#3B1B0B] disabled:opacity-60 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-sm transition cursor-pointer whitespace-nowrap"
                >
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  <span>{isAdding ? "Qo'shilmoqda..." : "Savatga qo'shish"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(product.id)}
                  aria-label="Sevimlilarga saqlash"
                  className={`min-h-[48px] w-12 rounded-2xl border flex items-center justify-center cursor-pointer transition shrink-0 ${
                    isFavorite
                      ? "bg-[#4B2510] text-amber-200 border-[#4B2510]"
                      : "bg-[#FAF6F0] text-[#3B1B0B] border-[#E0D2C1] hover:bg-[#F3E7DA]"
                  }`}
                >
                  <Bookmark className={`w-4 h-4 ${isFavorite ? "fill-amber-200" : ""}`} />
                </button>
              </div>
            </div>
          </div>

          {/* INLINE READY-CAKE CUSTOMIZATION & DELIVERY REQUEST (NO POPUP) */}
          {onSubmitReadyCakeRequest && (
            <div className="bg-white border border-[#E6DACB] rounded-[24px] p-4 sm:p-5 space-y-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <h2 className="text-sm sm:text-base font-extrabold text-[#23140B] flex items-center gap-2">
                    <Wand2 className="w-4 h-4 text-[#6F3A17] shrink-0" />
                    <span>Tayyor tortni tahrirlash va yetkazishga ariza</span>
                  </h2>
                  <p className="text-xs text-[#6E5647]">
                    Kimga yasatish, yozuv, tarkib o&apos;zgartirish va manzilga yetkazish so&apos;rovini qoldiring — qandolatchi sizga tezda narx va vaqt tasdiqlaydi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowEditRequestForm((prev) => !prev)}
                  className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer shrink-0 whitespace-nowrap ${
                    showEditRequestForm
                      ? "bg-[#FAF6F0] text-[#3B1B0B] border border-[#E0D2C1]"
                      : "bg-[#5B2E10] hover:bg-[#3B1B0B] text-white"
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{showEditRequestForm ? "Arizani yopish" : "Tahrirlatishga ariza berish"}</span>
                </button>
              </div>

              {showEditRequestForm && (
                <form
                  onSubmit={handleSubmitEditRequest}
                  className="pt-3 border-t border-[#EFE5D8] space-y-3.5 text-xs"
                >
                  <div className="space-y-1.5">
                    <label className="block font-extrabold text-[#3B1B0B]">
                      Kimga yasatiladi? *
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {RECIPIENT_QUICK_CHIPS.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => setRecipientFor(chip)}
                          className={`px-2.5 py-1 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                            recipientFor === chip
                              ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                              : "bg-[#FAF6F0] text-[#4B2510] border-[#E0D2C1] hover:bg-[#F3E7DA]"
                          }`}
                        >
                          {chip}
                        </button>
                      ))}
                    </div>
                    <input
                      required
                      minLength={2}
                      value={recipientFor}
                      onChange={(e) => setRecipientFor(e.target.value)}
                      placeholder="Masalan: Onam — Dilnozaga 50 yosh yubileyi"
                      className="w-full bg-[#FAF8F5] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 font-medium focus:outline-none focus:border-[#4B2510]"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-bold text-[#3B1B0B] mb-1">
                        Tort ustiga yozuv
                      </label>
                      <input
                        value={reqInscription}
                        onChange={(e) => setReqInscription(e.target.value)}
                        placeholder="Masalan: Onajonim 50 yosh!"
                        className="w-full bg-[#FAF8F5] border border-[#E0D2C1] rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-[#4B2510]"
                      />
                    </div>
                    <div>
                      <label className="block font-bold text-[#3B1B0B] mb-1">
                        Hajm / Vazn istagi
                      </label>
                      <input
                        value={sizeWeightNote}
                        onChange={(e) => setSizeWeightNote(e.target.value)}
                        placeholder="Masalan: 2.5 kg, 2 qavat"
                        className="w-full bg-[#FAF8F5] border border-[#E0D2C1] rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-[#4B2510]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block font-bold text-[#3B1B0B] mb-1">
                      Ta&apos;m va tarkib bo&apos;yicha istak (ixtiyoriy)
                    </label>
                    <input
                      value={flavorNote}
                      onChange={(e) => setFlavorNote(e.target.value)}
                      placeholder="Masalan: Yong'oq qo'shilsin, shakari kamroq bo'lsin"
                      className="w-full bg-[#FAF8F5] border border-[#E0D2C1] rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-[#4B2510]"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-[#3B1B0B] mb-1">
                      Qanday tahrir va bezak qilinsin? *
                    </label>
                    <textarea
                      required
                      minLength={4}
                      rows={3}
                      value={changesRequested}
                      onChange={(e) => setChangesRequested(e.target.value)}
                      placeholder="Rangi pushti-oltin rangda bo'lsin, ustiga tirik gullar va tabrik kartochkasi qo'yilsin..."
                      className="w-full bg-[#FAF8F5] border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 font-medium focus:outline-none focus:border-[#4B2510]"
                    />
                  </div>

                  <div className="p-3.5 rounded-2xl bg-[#FAF6F0] border border-[#E6DACB] space-y-3">
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <span className="font-extrabold text-[#23140B] flex items-center gap-2">
                        <Truck className="w-4 h-4 text-[#6F3A17]" />
                        <span>Manzilga yetkazish chaqirish</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={deliveryRequested}
                        onChange={(e) => setDeliveryRequested(e.target.checked)}
                        className="w-4 h-4 accent-[#4B2510]"
                      />
                    </label>

                    {deliveryRequested && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            required={deliveryRequested}
                            value={deliveryAddress}
                            onChange={(e) => setDeliveryAddress(e.target.value)}
                            placeholder="Yetkazish manzili (ko'cha, uy, mo'ljal) *"
                            className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-[#4B2510]"
                          />
                          <input
                            required={deliveryRequested}
                            value={deliveryPhone}
                            onChange={(e) => setDeliveryPhone(e.target.value)}
                            placeholder="Telefon raqamingiz (+998 90 ...) *"
                            className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 font-medium focus:outline-none focus:border-[#4B2510]"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => setShowEditMapPicker((v) => !v)}
                            className="px-3 py-1.5 rounded-xl bg-white border border-[#E0D2C1] hover:bg-[#FAF8F5] text-[#4B2510] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" />
                            <span>
                              {showEditMapPicker
                                ? "Xaritani yashirish"
                                : "Xaritada manzilni belgilash"}
                            </span>
                          </button>
                          {deliveryLat != null && deliveryLng != null && (
                            <span className="text-[11px] font-mono text-emerald-700 font-semibold">
                              Nuqta tanlandi ✓ ({deliveryLat.toFixed(4)}, {deliveryLng.toFixed(4)})
                            </span>
                          )}
                        </div>

                        {showEditMapPicker && (
                          <RealInteractiveMap
                            mode="pick"
                            heightClass="h-[220px]"
                            latitude={deliveryLat}
                            longitude={deliveryLng}
                            addressNote={deliveryAddress}
                            onSelectLocation={({ latitude, longitude, address }) => {
                              setDeliveryLat(latitude);
                              setDeliveryLng(longitude);
                              if (address && !deliveryAddress.trim()) {
                                setDeliveryAddress(address);
                              }
                            }}
                          />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowEditRequestForm(false)}
                      className="px-4 py-2.5 rounded-xl bg-[#FAF6F0] border border-[#E0D2C1] text-[#5D473A] font-bold cursor-pointer"
                    >
                      Bekor qilish
                    </button>
                    <button
                      type="submit"
                      disabled={submittingRequest}
                      className="px-5 py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] disabled:opacity-60 text-white font-extrabold cursor-pointer"
                    >
                      {submittingRequest ? "Yuborilmoqda..." : "Arizani yuborish"}
                    </button>
                  </div>
                </form>
              )}

              {/* Existing Requests Tracking for This Product */}
              {productRequests.length > 0 && (
                <div className="pt-3 border-t border-[#EFE5D8] space-y-2.5">
                  <div className="text-xs font-extrabold text-[#3B1B0B]">
                    Ushbu tort bo&apos;yicha sizning arizalaringiz ({productRequests.length})
                  </div>
                  <div className="space-y-2">
                    {productRequests.map((reqItem) => (
                      <div
                        key={reqItem.id}
                        className="p-3 rounded-2xl bg-[#FAF8F5] border border-[#E6DACB] space-y-2 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#23140B]">
                            #{reqItem.id} · Kimga: {reqItem.recipientFor}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-bold ${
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
                              ? "Qandolatchi ko'rib chiqmoqda"
                              : reqItem.status === "quoted"
                              ? "Narx taklif qilindi!"
                              : reqItem.status === "accepted"
                              ? "Buyurtma tasdiqlangan"
                              : reqItem.status === "preparing"
                              ? "Tayyorlanmoqda"
                              : reqItem.status === "delivering"
                              ? "Kuryer yo'lda"
                              : reqItem.status === "completed"
                              ? "Yetkazildi ✓"
                              : "Rad etilgan"}
                          </span>
                        </div>
                        <p className="text-[#5D473A]">{reqItem.changesRequested}</p>
                        {reqItem.partnerNote && (
                          <p className="text-[#4B2510] bg-white border border-[#E6DACB] rounded-lg px-2.5 py-1.5">
                            <strong>Qandolatchi izohi:</strong> {reqItem.partnerNote}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="font-bold text-[#23140B] tabular-nums">
                            {reqItem.quotedPrice
                              ? `Taklif narxi: ${Number(reqItem.quotedPrice).toLocaleString()} so'm`
                              : `Asosiy narx: ${product.price.toLocaleString()} so'm`}
                            {reqItem.partnerPrepTime ? ` · ⏱ ${reqItem.partnerPrepTime}` : ""}
                          </div>
                          {onConfirmReadyCakeDelivery &&
                            !reqItem.orderId &&
                            reqItem.status !== "rejected" &&
                            (reqItem.status === "quoted" || reqItem.status === "pending") && (
                              <button
                                type="button"
                                disabled={confirmingRequestId === reqItem.id}
                                onClick={async () => {
                                  setConfirmingRequestId(reqItem.id);
                                  try {
                                    await onConfirmReadyCakeDelivery(reqItem.id);
                                  } finally {
                                    setConfirmingRequestId(null);
                                  }
                                }}
                                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-[11.5px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>
                                  {confirmingRequestId === reqItem.id
                                    ? "Rasmiylashtirilmoqda..."
                                    : "Yetkazish chaqirish & Tasdiqlash"}
                                </span>
                              </button>
                            )}
                          {reqItem.orderId && (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold">
                              <Navigation className="w-3.5 h-3.5" />
                              <span>Buyurtma #{reqItem.orderId} yaratilgan ✓</span>
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Customer Reviews Section */}
      {productReviews.length > 0 && (
        <div className="space-y-4 pt-2 border-t border-[#E6DACB]">
          <div className="flex items-center justify-between">
            <h2 className="text-base sm:text-xl font-black text-[#23140B]">
              Xaridorlar sharhlari ({productReviews.length})
            </h2>
            <button
              type="button"
              onClick={openBrandPage}
              className="text-xs font-bold text-[#6F3A17] hover:underline cursor-pointer"
            >
              Do&apos;kon sharhlariga o&apos;tish
            </button>
          </div>
          <div className={isDesktop ? "grid grid-cols-3 gap-4" : "space-y-2.5"}>
            {productReviews.slice(0, 6).map((rev) => (
              <div
                key={rev.id}
                className="bg-white rounded-2xl p-4 border border-[#E6DACB] space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-[13px] font-bold text-[#23140B] truncate">
                    {rev.authorName || "Tasdiqlangan xaridor"}
                  </span>
                  <span className="text-xs font-black text-amber-600 tabular-nums shrink-0">
                    {rev.rating} ★
                  </span>
                </div>
                {rev.comment && (
                  <p className="text-xs text-[#5D473A] leading-relaxed">{rev.comment}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Other Products from Same Store */}
      {sameStoreProducts.length > 0 && (
        <div className="space-y-4 pt-2 border-t border-[#E6DACB]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <ChefHat className="w-4 h-4 text-[#6F3A17] shrink-0" />
              <h2 className="text-base sm:text-xl font-black text-[#23140B] truncate">
                {brandName} — boshqa shirinliklar
              </h2>
            </div>
            <button
              type="button"
              onClick={openBrandPage}
              className="text-xs font-bold text-[#6F3A17] hover:underline inline-flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
            >
              <span>Barchasi</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className={isDesktop ? "grid grid-cols-4 gap-5" : "grid grid-cols-2 gap-3"}>
            {sameStoreProducts.map((other) => {
              const otherFav = Boolean(favorites[other.id]);
              return (
                <article
                  key={other.id}
                  onClick={() => onSelectProduct(other)}
                  className="bg-white rounded-2xl border border-[#E6DACB] overflow-hidden flex flex-col justify-between hover:shadow-md transition cursor-pointer group"
                >
                  <div>
                    <div className="relative aspect-[4/3] bg-[#F4ECE2] overflow-hidden">
                      <img
                        src={other.image}
                        alt={other.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(other.id);
                        }}
                        aria-label="Sevimliga saqlash"
                        className={`absolute top-2 right-2 w-8 h-8 rounded-xl flex items-center justify-center border transition cursor-pointer ${
                          otherFav
                            ? "bg-[#4B2510] text-amber-200 border-[#4B2510]"
                            : "bg-white/90 text-[#4B2510] border-[#E6DACB]"
                        }`}
                      >
                        <Bookmark className={`w-3.5 h-3.5 ${otherFav ? "fill-amber-200" : ""}`} />
                      </button>
                    </div>
                    <div className="p-3 sm:p-4 space-y-1">
                      <p className="text-[10px] font-bold text-[#8A6D5B] uppercase truncate">
                        {other.category}
                      </p>
                      <h3 className="text-xs sm:text-sm font-extrabold text-[#23140B] truncate">
                        {other.name}
                      </h3>
                      <p className="text-[11px] text-[#6E5647] tabular-nums">
                        {other.rating} ★ · {other.weight || "1.0 kg"}
                      </p>
                    </div>
                  </div>
                  <div className="px-3 sm:px-4 pb-3 sm:pb-4 flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-black text-[#3B1B0B] tabular-nums">
                      {other.price.toLocaleString()} so&apos;m
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAddToCart(other, 1);
                      }}
                      aria-label="Savatga qo'shish"
                      className="w-8 h-8 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white flex items-center justify-center cursor-pointer transition shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
