import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Bookmark,
  ChefHat,
  Clock,
  Gift,
  Layers,
  MapPin,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Star,
  Store,
} from "lucide-react";
import {
  BIRTHDAY_EXTRAS,
  BIRTHDAY_INSCRIPTION_PRESETS,
  GIFT_GENDER_OPTIONS,
  GIFT_RECIPIENT_OPTIONS,
} from "../lib/cakeRules";
import type {
  PartnerRestaurant,
  Product,
  ReviewRecord,
  StoreSettingsData,
} from "../types/storefront";

export interface BrandNavigationTarget {
  restaurantId?: number | null;
  sellerName: string;
  sellerLogoUrl?: string | null;
  sellerVerified?: boolean;
}

interface ProductDetailViewProps {
  product: Product;
  restaurant: PartnerRestaurant | null;
  allProducts: Product[];
  reviewsList: ReviewRecord[];
  storeSettings: StoreSettingsData;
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

  const handleConfirmAdd = async () => {
    if (isAdding) return;
    setIsAdding(true);
    try {
      await onAddToCart(product, quantity);
    } finally {
      setIsAdding(false);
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
        {/* Product Image & Quick Metadata */}
        <div className={isDesktop ? "col-span-6 lg:sticky lg:top-24 space-y-4" : "space-y-3"}>
          <div className="relative aspect-[4/3] rounded-[26px] sm:rounded-[30px] overflow-hidden bg-[#F4ECE2] border border-[#E6DACB] shadow-sm">
            <img
              src={product.image}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            {product.isSpecialOffer && (
              <span className="absolute top-3.5 left-3.5 bg-[#3B1B0B]/90 text-[#FAF6F0] text-[11px] font-bold tracking-wide px-3 py-1 rounded-lg backdrop-blur-xs">
                Maxsus taklif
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

        {/* Right Column: Title, Brand Card -> Portfolio, Customizer, CTA */}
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
