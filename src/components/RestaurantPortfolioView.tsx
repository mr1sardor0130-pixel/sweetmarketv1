import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  BadgeCheck,
  Bookmark,
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Phone,
  Plus,
  Search,
  Sparkles,
  Star,
  Store,
  Truck,
} from "lucide-react";
import { GIFT_GENDER_OPTIONS } from "../lib/cakeRules";
import { toSafeTelHref } from "../lib/safeUrl";
import RealInteractiveMap from "./RealInteractiveMap";
import type {
  CategoryItem,
  PartnerRestaurant,
  Product,
  ReviewRecord,
} from "../types/storefront";

interface RestaurantPortfolioViewProps {
  restaurant: PartnerRestaurant;
  productsList: Product[];
  reviewsList: ReviewRecord[];
  categoriesList: CategoryItem[];
  favorites: Record<string, boolean>;
  onToggleFavorite: (id: string) => void;
  onSelectProduct: (p: Product) => void;
  onAddToCart: (p: Product) => Promise<void>;
  onOrderAiCakeHere: (restaurantId: number | null, restaurantName: string) => void;
  onBack: () => void;
  isDesktop: boolean;
}

const DEFAULT_PORTFOLIO_COVER = "/src/assets/images/hero_partner_bakery_1796641045470.jpg";

const getInitials = (name: string) => {
  const parts = String(name || "SM")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return String(name || "SM").slice(0, 2).toUpperCase();
};

export default function RestaurantPortfolioView({
  restaurant,
  productsList,
  reviewsList,
  categoriesList,
  favorites,
  onToggleFavorite,
  onSelectProduct,
  onAddToCart,
  onOrderAiCakeHere,
  onBack,
  isDesktop,
}: RestaurantPortfolioViewProps) {
  const [subTab, setSubTab] = useState<"catalog" | "reviews" | "about">("catalog");
  const [selectedCategory, setSelectedCategory] = useState<string>("Barchasi");
  const [selectedGender, setSelectedGender] = useState<string>("all");
  const [storeSearch, setStoreSearch] = useState<string>("");

  const storeProducts = useMemo(() => {
    const normalizedName = restaurant.name.trim().toLowerCase();
    return productsList.filter((p) => {
      if (restaurant.id > 0 && p.restaurantId && Number(p.restaurantId) === Number(restaurant.id)) {
        return true;
      }
      return p.seller.trim().toLowerCase() === normalizedName;
    });
  }, [productsList, restaurant.id, restaurant.name]);

  const storeReviews = useMemo(() => {
    const productIdSet = new Set(storeProducts.map((p) => Number(p.id)));
    return reviewsList.filter(
      (r) =>
        (restaurant.id > 0 && r.restaurantId && Number(r.restaurantId) === Number(restaurant.id)) ||
        (r.productId && productIdSet.has(Number(r.productId)))
    );
  }, [reviewsList, restaurant.id, storeProducts]);

  const availableCategories = useMemo(() => {
    const prodCats = Array.from(new Set(storeProducts.map((p) => p.category).filter(Boolean)));
    if (prodCats.length > 0) return ["Barchasi", ...prodCats];
    const fallback = categoriesList.map((c) => c.name).filter(Boolean);
    return ["Barchasi", ...fallback];
  }, [storeProducts, categoriesList]);

  const filteredProducts = useMemo(() => {
    const q = storeSearch.trim().toLowerCase();
    return storeProducts.filter((p) => {
      if (selectedCategory !== "Barchasi" && p.category !== selectedCategory) return false;
      if (selectedGender !== "all") {
        const g = (p.targetGender || "unisex").toLowerCase();
        if (g !== selectedGender && g !== "unisex") return false;
      }
      if (q) {
        const text = `${p.name} ${p.category} ${p.description || ""}`.toLowerCase();
        if (!text.includes(q)) return false;
      }
      return true;
    });
  }, [storeProducts, selectedCategory, selectedGender, storeSearch]);

  const ratingStats = useMemo(() => {
    const counts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 } as Record<number, number>;
    for (const r of storeReviews) {
      const clamped = Math.min(5, Math.max(1, Math.round(Number(r.rating || 5))));
      counts[clamped] = (counts[clamped] || 0) + 1;
    }
    const avg =
      storeReviews.length > 0
        ? (storeReviews.reduce((s, r) => s + Number(r.rating || 5), 0) / storeReviews.length).toFixed(1)
        : restaurant.rating || "4.9";
    return { counts, avg, total: storeReviews.length };
  }, [storeReviews, restaurant.rating]);

  const safeTel = toSafeTelHref(restaurant.phone);
  const coverUrl = restaurant.bannerImageUrl || DEFAULT_PORTFOLIO_COVER;
  const brandCategory = restaurant.partnerCategory || "Restoran";
  const isAccepting = restaurant.isAcceptingOrders !== false;

  return (
    <section
      className={
        isDesktop
          ? "max-w-[1320px] mx-auto px-8 py-8 space-y-8 animate-fadeIn"
          : "px-4 sm:px-5 pt-4 pb-8 space-y-5 animate-fadeIn"
      }
    >
      {/* Top Back Bar */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#E6DACB] text-[#3B1B0B] text-xs sm:text-[13px] font-bold inline-flex items-center gap-2 transition cursor-pointer shadow-2xs whitespace-nowrap"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>Orqaga</span>
        </button>

        <span className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B] truncate">
          Tashkilot Portfolio Sahifasi
        </span>
      </div>

      {/* Portfolio Cover Banner + Store Identity Header */}
      <div className="bg-white rounded-[28px] border border-[#E6DACB] overflow-hidden shadow-xs">
        <div className="relative h-44 sm:h-64 bg-[#3B1B0B]">
          <img
            src={coverUrl}
            alt={restaurant.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#23140B]/92 via-[#23140B]/45 to-black/20" />
          <div className="absolute top-4 right-4 bg-white/92 backdrop-blur-xs px-3 py-1 rounded-xl text-[11.5px] font-bold text-[#23140B] inline-flex items-center gap-1.5 shadow-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                isAccepting ? "bg-emerald-500" : "bg-rose-500"
              }`}
            />
            <span>{isAccepting ? "Buyurtmalar qabul qilinmoqda" : "Vaqtincha yopiq"}</span>
          </div>
        </div>

        <div className="px-5 sm:px-8 pb-6 sm:pb-8">
          {/* Overlapping Brand Logo & Primary Actions */}
          <div className="relative -mt-10 sm:-mt-14 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-end gap-4 min-w-0">
              {restaurant.logoUrl ? (
                <img
                  src={restaurant.logoUrl}
                  alt={restaurant.name}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl sm:rounded-3xl object-cover border-4 border-white bg-white shadow-md shrink-0"
                />
              ) : (
                <div className="w-20 h-20 sm:w-28 sm:h-28 rounded-2xl sm:rounded-3xl border-4 border-white bg-gradient-to-br from-[#5B2E10] to-[#8A5127] text-amber-100 font-black text-2xl sm:text-3xl flex items-center justify-center shadow-md shrink-0">
                  {getInitials(restaurant.name)}
                </div>
              )}

              <div className="pt-2 sm:pb-1 min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A6D5B]">
                  {brandCategory}
                </p>
                <h1
                  className={
                    isDesktop
                      ? "font-display text-3xl sm:text-4xl font-semibold text-[#23140B] flex items-center gap-2 min-w-0"
                      : "text-xl sm:text-2xl font-black text-[#23140B] flex items-center gap-1.5 min-w-0"
                  }
                >
                  <span className="truncate">{restaurant.name}</span>
                  {restaurant.isVerified && (
                    <BadgeCheck
                      className="w-5 h-5 sm:w-6 sm:h-6 text-sky-600 shrink-0"
                      aria-label="Tasdiqlangan brend"
                    />
                  )}
                </h1>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {safeTel && (
                <a
                  href={safeTel}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE5D8] border border-[#E0D2C1] text-[#3B1B0B] text-xs sm:text-[13px] font-bold inline-flex items-center gap-2 transition whitespace-nowrap"
                >
                  <Phone className="w-4 h-4 text-[#6F3A17]" />
                  <span>Qo&apos;ng&apos;iroq qilish</span>
                </a>
              )}
              {restaurant.acceptsCustomAiCakes !== false && (
                <button
                  type="button"
                  onClick={() =>
                    onOrderAiCakeHere(restaurant.id > 0 ? restaurant.id : null, restaurant.name)
                  }
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-xs sm:text-[13px] font-bold inline-flex items-center gap-2 shadow-xs transition cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>AI Tort Buyurtma</span>
                </button>
              )}
            </div>
          </div>

          {/* Unboxed Metadata Line + Bio */}
          <div className="mt-4 space-y-3">
            <p className="text-xs sm:text-[13.5px] font-semibold text-[#5D473A] flex flex-wrap items-center gap-x-2.5 gap-y-1 tabular-nums">
              <span className="inline-flex items-center gap-1 text-[#23140B] font-extrabold">
                <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                {ratingStats.avg}
              </span>
              <span>·</span>
              <span>{storeProducts.length} ta mahsulot</span>
              <span>·</span>
              <span>{ratingStats.total} ta sharh</span>
              {restaurant.workingHours && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5 text-[#8A5127]" />
                    {restaurant.workingHours}
                  </span>
                </>
              )}
              {restaurant.address && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#8A5127]" />
                    {restaurant.address}
                  </span>
                </>
              )}
            </p>

            {restaurant.description && (
              <p className="text-xs sm:text-[14.5px] text-[#4E3A2F] leading-relaxed max-w-3xl">
                {restaurant.description}
              </p>
            )}

            {/* Specialties & Key Logistics Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
              <div className="bg-[#FAF6F0] rounded-2xl p-3 border border-[#E6DACB]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A6D5B] block">
                  Minimal buyurtma
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-[#23140B] tabular-nums mt-0.5 block">
                  {Number(restaurant.minOrderAmount || 0) > 0
                    ? `${Number(restaurant.minOrderAmount).toLocaleString()} so'm`
                    : "Cheklovsiz"}
                </span>
              </div>
              <div className="bg-[#FAF6F0] rounded-2xl p-3 border border-[#E6DACB]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A6D5B] block">
                  Maxsus tort vaqti
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-[#23140B] tabular-nums mt-0.5 block">
                  {Number(restaurant.customDeliveryHoursMin || 3)} soatdan
                </span>
              </div>
              <div className="bg-[#FAF6F0] rounded-2xl p-3 border border-[#E6DACB]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A6D5B] block">
                  Yetkazib berish
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-[#23140B] mt-0.5 block truncate">
                  {restaurant.selfDeliveryEnabled !== false
                    ? "Kuryer va olib ketish"
                    : "Kuryer orqali"}
                </span>
              </div>
              <div className="bg-[#FAF6F0] rounded-2xl p-3 border border-[#E6DACB]">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A6D5B] block">
                  Yo&apos;nalishlar
                </span>
                <span className="text-xs sm:text-sm font-extrabold text-[#23140B] mt-0.5 block truncate">
                  {restaurant.specialties?.length > 0
                    ? restaurant.specialties.slice(0, 2).join(", ")
                    : "Tortlar va pishiriqlar"}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Sub-Tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-[#E6DACB] pb-3 overflow-x-auto no-scrollbar">
        {[
          { id: "catalog" as const, label: `Katalog (${storeProducts.length})` },
          { id: "reviews" as const, label: `Sharhlar (${storeReviews.length})` },
          { id: "about" as const, label: "Tashkilot haqida" },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`min-h-[40px] px-4 py-2 rounded-xl text-xs sm:text-[13px] font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              subTab === tab.id
                ? "bg-[#4B2510] text-white shadow-xs"
                : "bg-white text-[#5D473A] border border-[#E6DACB] hover:bg-[#FAF6F0]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Sub-Tab 1: Store Catalog */}
      {subTab === "catalog" && (
        <div className="space-y-4">
          {/* Store Internal Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {availableCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer whitespace-nowrap shrink-0 ${
                    selectedCategory === cat
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-white text-[#3B1B0B] border-[#E6DACB] hover:bg-[#FAF6F0]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-[#8A6D5B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={storeSearch}
                  onChange={(e) => setStoreSearch(e.target.value)}
                  placeholder="Do'kon ichidan qidirish..."
                  className="w-full bg-white border border-[#E6DACB] rounded-xl pl-9 pr-3 py-2 text-xs font-medium focus:outline-none focus:border-[#4B2510]"
                />
              </div>
              <select
                value={selectedGender}
                onChange={(e) => setSelectedGender(e.target.value)}
                aria-label="Jins bo'yicha saralash"
                className="bg-white border border-[#E6DACB] rounded-xl px-3 py-2 text-xs font-bold text-[#3B1B0B] focus:outline-none focus:border-[#4B2510]"
              >
                {GIFT_GENDER_OPTIONS.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredProducts.length > 0 ? (
            <div
              className={
                isDesktop
                  ? "grid grid-cols-3 gap-6"
                  : "grid grid-cols-2 gap-3.5"
              }
            >
              {filteredProducts.map((p) => {
                const isSaved = Boolean(favorites[p.id]);
                return (
                  <article
                    key={p.id}
                    onClick={() => onSelectProduct(p)}
                    className="bg-white rounded-2xl border border-[#E6DACB] overflow-hidden flex flex-col justify-between hover:shadow-md hover:-translate-y-0.5 transition cursor-pointer group"
                  >
                    <div>
                      <div className="relative aspect-[4/3] bg-[#F4ECE2] overflow-hidden">
                        <img
                          src={p.image}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onToggleFavorite(p.id);
                          }}
                          aria-label="Sevimliga saqlash"
                          className={`absolute top-2.5 right-2.5 w-8 h-8 rounded-xl flex items-center justify-center border transition cursor-pointer ${
                            isSaved
                              ? "bg-[#4B2510] text-amber-200 border-[#4B2510]"
                              : "bg-white/92 text-[#4B2510] border-[#E6DACB]"
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${isSaved ? "fill-amber-200" : ""}`} />
                        </button>
                      </div>

                      <div className="p-3.5 sm:p-5 space-y-1.5">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {restaurant.logoUrl ? (
                            <img
                              src={restaurant.logoUrl}
                              alt={restaurant.name}
                              referrerPolicy="no-referrer"
                              className="w-4 h-4 rounded-full object-cover border border-[#E6DACB] shrink-0"
                            />
                          ) : (
                            <span className="w-4 h-4 rounded-full bg-[#5B2E10] text-amber-100 text-[8px] font-black flex items-center justify-center shrink-0">
                              {getInitials(restaurant.name)}
                            </span>
                          )}
                          <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#8A6D5B] truncate">
                            {p.category} · {restaurant.name}
                          </span>
                          {restaurant.isVerified && (
                            <BadgeCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                          )}
                        </div>
                        <h3 className="text-xs sm:text-[16px] font-extrabold text-[#23140B] leading-snug line-clamp-1">
                          {p.name}
                        </h3>
                        <p className="text-[11px] sm:text-[12.5px] text-[#6E5647] tabular-nums">
                          {p.rating} ★ · {p.weight || "1.0 kg"} · {p.prepTime || "35 daq"}
                        </p>
                      </div>
                    </div>

                    <div className="px-3.5 sm:px-5 pb-3.5 sm:pb-5 pt-2.5 border-t border-[#F1E8DC] flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-[15.5px] font-black text-[#3B1B0B] tabular-nums">
                        {p.price.toLocaleString()} so&apos;m
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAddToCart(p);
                        }}
                        className="min-h-[34px] px-2.5 sm:px-3.5 py-1.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 transition cursor-pointer shrink-0 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Savatga</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-8 border border-[#E6DACB] text-center space-y-2.5">
              <p className="text-sm font-bold text-[#23140B]">
                Tanlangan filtr bo&apos;yicha ushbu do&apos;konda mahsulot topilmadi
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedCategory("Barchasi");
                  setSelectedGender("all");
                  setStoreSearch("");
                }}
                className="px-4 py-2 rounded-xl bg-[#4B2510] text-white text-xs font-bold cursor-pointer"
              >
                Filtrlarni tozalash
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 2: Reviews & Rating Distribution */}
      {subTab === "reviews" && (
        <div className="space-y-5">
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E6DACB] grid grid-cols-1 sm:grid-cols-12 gap-6 items-center">
            <div className="sm:col-span-4 text-center sm:border-r sm:border-[#EFE5D8] sm:pr-6 space-y-1">
              <p className="text-4xl font-black text-[#23140B] tabular-nums">{ratingStats.avg}</p>
              <div className="flex items-center justify-center gap-1 text-amber-500">
                {[1, 2, 3, 4, 5].map((n) => (
                  <Star key={n} className="w-4 h-4 fill-amber-500" />
                ))}
              </div>
              <p className="text-xs font-semibold text-[#6E5647] tabular-nums">
                Jami {ratingStats.total} ta tasdiqlangan sharh
              </p>
            </div>

            <div className="sm:col-span-8 space-y-2">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = ratingStats.counts[star] || 0;
                const pct = ratingStats.total > 0 ? Math.round((count / ratingStats.total) * 100) : 0;
                return (
                  <div key={star} className="flex items-center gap-3 text-xs tabular-nums">
                    <span className="w-8 font-bold text-[#3B1B0B]">{star} ★</span>
                    <div className="flex-1 h-2 bg-[#FAF6F0] rounded-full overflow-hidden border border-[#EFE5D8]">
                      <div
                        className="h-full bg-amber-500 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-10 text-right font-semibold text-[#6E5647]">{count}</span>
                  </div>
                );
              })}
            </div>
          </div>

          {storeReviews.length > 0 ? (
            <div className={isDesktop ? "grid grid-cols-2 gap-4" : "space-y-3"}>
              {storeReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E6DACB] space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-[#23140B]">
                      {rev.authorName || "Xaridor"}
                    </span>
                    <span className="text-xs font-black text-amber-600 tabular-nums">
                      {rev.rating} ★
                    </span>
                  </div>
                  {rev.comment && (
                    <p className="text-xs sm:text-[13.5px] text-[#5D473A] leading-relaxed">
                      {rev.comment}
                    </p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="bg-white rounded-2xl p-8 border border-[#E6DACB] text-center text-xs sm:text-sm text-[#6E5647]">
              Hozircha ushbu tashkilot uchun sharhlar qoldirilmagan. Buyurtma yetkazilgach, birinchi bo&apos;lib baho bering!
            </div>
          )}
        </div>
      )}

      {/* Sub-Tab 3: Organization Info, Real Map Location & Credentials */}
      {subTab === "about" && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E6DACB] space-y-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#23140B] flex items-center gap-2">
                <Store className="w-4 h-4 text-[#6F3A17]" />
                <span>Tashkilot ma&apos;lumotlari</span>
              </h3>
              <p className="text-xs sm:text-[13.5px] text-[#5D473A] leading-relaxed">
                {restaurant.description ||
                  `${restaurant.name} — SweetMarket hamkor qandolatxona va mualliflik shirinliklar ustaxonasi.`}
              </p>
              <div className="space-y-2 pt-2 text-xs sm:text-[13px] text-[#4E3A2F]">
                <p className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#8A5127] shrink-0 mt-0.5" />
                  <span>{restaurant.address || "Toshkent shahri"}</span>
                </p>
                {restaurant.pickupAddressNote && (
                  <p className="flex items-start gap-2 bg-[#FAF6F0] border border-[#E6DACB] rounded-xl px-3 py-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span>
                      <strong>Manzil izohi / Mo&apos;ljal:</strong> {restaurant.pickupAddressNote}
                    </span>
                  </p>
                )}
                {restaurant.workingHours && (
                  <p className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#8A5127] shrink-0 mt-0.5" />
                    <span>Ish vaqti: {restaurant.workingHours}</span>
                  </p>
                )}
                {safeTel && restaurant.phone && (
                  <p className="flex items-start gap-2 tabular-nums">
                    <Phone className="w-4 h-4 text-[#8A5127] shrink-0 mt-0.5" />
                    <a href={safeTel} className="font-bold text-[#4B2510] hover:underline">
                      {restaurant.phone}
                    </a>
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E6DACB] space-y-3">
              <h3 className="text-sm sm:text-base font-extrabold text-[#23140B] flex items-center gap-2">
                <Truck className="w-4 h-4 text-[#6F3A17]" />
                <span>Xizmat ko&apos;rsatish va yo&apos;nalishlar</span>
              </h3>
              <div className="space-y-2 text-xs sm:text-[13px] text-[#4E3A2F]">
                <p>
                  <strong>Hamkor turi:</strong> {brandCategory}
                </p>
                <p>
                  <strong>Rasmiy tasdiq:</strong>{" "}
                  {restaurant.isVerified ? "Tasdiqlangan hamkor ✓" : "Standart hamkor"}
                </p>
                <p>
                  <strong>AI Maxsus tortlar:</strong>{" "}
                  {restaurant.acceptsCustomAiCakes !== false
                    ? "Individual dizayn buyurtmalari qabul qilinadi ✓"
                    : "Faqat tayyor katalog"}
                </p>
                {restaurant.specialties?.length > 0 && (
                  <div>
                    <strong className="block mb-1.5">Ixtisoslashgan yo&apos;nalishlar:</strong>
                    <div className="flex flex-wrap gap-1.5">
                      {restaurant.specialties.map((sp) => (
                        <span
                          key={sp}
                          className="px-2.5 py-1 rounded-lg bg-[#FAF6F0] border border-[#E6DACB] text-[11.5px] font-semibold text-[#4B2510]"
                        >
                          {sp}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Interactive Real Map Location & Manzil Izohi */}
          <div className="bg-white rounded-2xl p-5 sm:p-6 border border-[#E6DACB] space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-[#23140B] flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-[#6F3A17]" />
                  <span>Manzil va Jonli Xarita (Olib ketish nuqtasi)</span>
                </h3>
                <p className="text-xs text-[#6E5647] mt-0.5">
                  {restaurant.address || "Toshkent sh."}
                  {restaurant.pickupAddressNote ? ` — ${restaurant.pickupAddressNote}` : ""}
                </p>
              </div>
              {restaurant.latitude != null && restaurant.longitude != null && (
                <div className="flex items-center gap-2 text-xs">
                  <a
                    href={`https://www.google.com/maps?q=${restaurant.latitude},${restaurant.longitude}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE5D8] border border-[#E0D2C1] text-[#4B2510] font-bold inline-flex items-center gap-1"
                  >
                    <span>Google Maps</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <a
                    href={`https://yandex.com/maps/?pt=${restaurant.longitude},${restaurant.latitude}&z=16&l=map`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE5D8] border border-[#E0D2C1] text-[#4B2510] font-bold inline-flex items-center gap-1"
                  >
                    <span>Yandex Xarita</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>

            {restaurant.latitude != null && restaurant.longitude != null ? (
              <RealInteractiveMap
                mode="view"
                heightClass="h-[280px]"
                latitude={restaurant.latitude}
                longitude={restaurant.longitude}
                label={restaurant.name}
                addressNote={restaurant.pickupAddressNote || restaurant.address}
              />
            ) : (
              <div className="p-4 rounded-xl bg-[#FAF6F0] border border-[#E6DACB] text-xs text-[#6E5647]">
                Ushbu hamkor hali aniq GPS lokatsiya nuqtasini biriktirmagan. Rasmiy manzil:{" "}
                <strong className="text-[#23140B]">{restaurant.address || "Toshkent shahri"}</strong>
                {restaurant.pickupAddressNote ? ` (${restaurant.pickupAddressNote})` : ""}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
