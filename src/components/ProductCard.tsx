import React, { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Bookmark, Check, ChevronLeft, ChevronRight, Plus, Star } from "lucide-react";
import type { Product } from "../types/storefront";
import type { BrandNavigationTarget } from "./ProductDetailView";

interface ProductCardProps {
  product: Product;
  brand?: BrandNavigationTarget | null;
  hideBrandRow?: boolean;
  isFavorite?: boolean;
  variant?: "default" | "compact";
  onOpenProduct: (product: Product) => void;
  onOpenBrand?: (brand: BrandNavigationTarget) => void;
  onToggleFavorite: (productId: string) => void;
  onAddToCart: (product: Product) => void | Promise<void>;
}

function getBrandInitials(name: string): string {
  return String(name || "SM")
    .trim()
    .slice(0, 2)
    .toUpperCase();
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  brand,
  hideBrandRow = false,
  isFavorite = false,
  variant = "default",
  onOpenProduct,
  onOpenBrand,
  onToggleFavorite,
  onAddToCart,
}) => {
  const photos = useMemo(() => {
    const raw = [product.image, ...(Array.isArray(product.galleryImages) ? product.galleryImages : [])];
    const seen = new Set<string>();
    const out: string[] = [];
    for (const item of raw) {
      const clean = String(item || "").trim();
      if (clean && !seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    }
    return out.length > 0 ? out : [product.image];
  }, [product.image, product.galleryImages]);

  const [photoIdx, setPhotoIdx] = useState(0);
  const [justAdded, setJustAdded] = useState(false);

  useEffect(() => {
    setPhotoIdx(0);
  }, [product.id]);

  useEffect(() => {
    if (!justAdded) return;
    const timer = window.setTimeout(() => setJustAdded(false), 1100);
    return () => window.clearTimeout(timer);
  }, [justAdded]);

  const activePhoto = photos[photoIdx] || product.image;
  const isCompact = variant === "compact";
  const resolvedBrand: BrandNavigationTarget = brand || {
    restaurantId: product.restaurantId ?? null,
    sellerName: product.seller || "Hamkor qandolatxona",
    sellerLogoUrl: product.sellerLogoUrl ?? null,
    sellerVerified: Boolean(product.sellerVerified),
  };

  const handleStepPhoto = (e: React.MouseEvent, delta: number) => {
    e.stopPropagation();
    if (photos.length <= 1) return;
    setPhotoIdx((prev) => (prev + delta + photos.length) % photos.length);
  };

  const handleQuickAdd = (e: React.MouseEvent) => {
    e.stopPropagation();
    setJustAdded(true);
    void onAddToCart(product);
  };

  return (
    <article
      onClick={() => onOpenProduct(product)}
      className={`group relative overflow-hidden bg-[#3D1C07] border-2 border-amber-200/45 ring-1 ring-white/20 flex flex-col justify-between cursor-pointer transition-all duration-300 ${
        isCompact
          ? "min-h-[225px] rounded-[22px] p-3 shadow-[0_12px_26px_-8px_rgba(61,28,7,0.45)] hover:-translate-y-0.5 hover:shadow-[0_18px_32px_-8px_rgba(61,28,7,0.55)]"
          : "min-h-[348px] rounded-[26px] p-4 sm:p-5 shadow-[0_16px_36px_-12px_rgba(61,28,7,0.45)] hover:-translate-y-1 hover:border-amber-200/70 hover:shadow-[0_26px_48px_-14px_rgba(61,28,7,0.6)]"
      }`}
    >
      {/* Full-bleed Background Product Photo */}
      <img
        src={activePhoto}
        alt={product.name}
        loading="lazy"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover scale-[1.03] group-hover:scale-110 transition-transform duration-500 ease-out pointer-events-none"
      />

      {/* Rich Caramel & Espresso Vignette for Photo Clarity + Text Contrast */}
      <div className="absolute inset-0 bg-gradient-to-b from-black/20 via-[#3D1C07]/38 to-[#1F0B02]/94 pointer-events-none" />

      {/* Glossy Top Highlight Rim */}
      <div className="absolute inset-x-4 top-1.5 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none" />

      {/* Multi-photo hover arrows when product has gallery images */}
      {photos.length > 1 && !isCompact && (
        <>
          <button
            type="button"
            onClick={(e) => handleStepPhoto(e, -1)}
            aria-label="Oldingi rasm"
            className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity absolute left-3 top-[42%] -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-md items-center justify-center border border-white/25 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={(e) => handleStepPhoto(e, 1)}
            aria-label="Keyingi rasm"
            className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity absolute right-3 top-[42%] -translate-y-1/2 z-20 w-8 h-8 rounded-full bg-black/45 hover:bg-black/70 text-white backdrop-blur-md items-center justify-center border border-white/25 cursor-pointer"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </>
      )}

      {/* Top Overlay Row: Rating / Category + Bookmark */}
      <div className="relative z-10 flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <div className="bg-white/88 backdrop-blur-md px-2.5 py-1 rounded-full inline-flex items-center gap-1 shadow-xs">
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
            <span className="text-[11.5px] font-bold text-[#23140B] tabular-nums">{product.rating}</span>
            {!isCompact && (
              <>
                <span className="text-[#8A6D5B] text-[10px]" aria-hidden="true">·</span>
                <span className="text-[11px] font-semibold text-[#5B2E10] truncate max-w-[100px]">
                  {product.category}
                </span>
              </>
            )}
          </div>
          {product.isSpecialOffer && (
            <span className="bg-[#5B2E10]/90 backdrop-blur-md text-amber-100 text-[10.5px] font-bold px-2.5 py-1 rounded-full border border-amber-200/40 shadow-xs">
              Maxsus taklif
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(product.id);
          }}
          aria-label="Sevimlilarga qo'shish"
          className={`rounded-full backdrop-blur-md flex items-center justify-center shadow-xs cursor-pointer transition-colors shrink-0 ${
            isCompact ? "w-8 h-8" : "w-9 h-9"
          } ${
            isFavorite
              ? "bg-amber-300 text-[#4D2409]"
              : "bg-white/88 text-[#4D2409] hover:bg-white"
          }`}
        >
          <Bookmark className={`${isCompact ? "w-3.5 h-3.5" : "w-4 h-4"} ${isFavorite ? "fill-[#4D2409]" : ""}`} />
        </button>
      </div>

      {/* Bottom Content Block */}
      <div className="relative z-10 pt-14">
        {/* Multi-photo Indicator Dots */}
        {photos.length > 1 && (
          <div className="flex items-center gap-1 mb-2">
            {photos.slice(0, 5).map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPhotoIdx(idx);
                }}
                aria-label={`${idx + 1}-rasm`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  photoIdx === idx ? "w-4 bg-amber-200 shadow-xs" : "w-1.5 bg-white/50 hover:bg-white/80"
                }`}
              />
            ))}
          </div>
        )}

        {/* Maker Brand Row */}
        {!hideBrandRow ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBrand?.(resolvedBrand);
            }}
            className="inline-flex items-center gap-1.5 max-w-full text-left hover:underline cursor-pointer"
          >
            {resolvedBrand.sellerLogoUrl ? (
              <img
                src={resolvedBrand.sellerLogoUrl}
                alt={resolvedBrand.sellerName}
                referrerPolicy="no-referrer"
                className={`${
                  isCompact ? "w-4 h-4" : "w-5 h-5"
                } rounded-full object-cover border border-amber-200/75 shrink-0 bg-white`}
              />
            ) : (
              <span
                className={`${
                  isCompact ? "w-4 h-4 text-[8px]" : "w-5 h-5 text-[9px]"
                } rounded-full bg-amber-200 text-[#4D2409] font-black flex items-center justify-center shrink-0`}
              >
                {getBrandInitials(resolvedBrand.sellerName)}
              </span>
            )}
            <span
              className={`${
                isCompact ? "text-[10.5px]" : "text-[12px]"
              } text-amber-200 font-semibold truncate drop-shadow-xs`}
            >
              {resolvedBrand.sellerName}
            </span>
            {resolvedBrand.sellerVerified && (
              <BadgeCheck className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-label="Tasdiqlangan hamkor" />
            )}
          </button>
        ) : (
          <p className="text-[10.5px] text-amber-200/90 font-semibold truncate">{product.category}</p>
        )}

        {/* Product Title */}
        <h3
          className={`mt-1 font-extrabold text-white leading-snug drop-shadow-xs ${
            isCompact ? "text-[13.5px] line-clamp-1" : "text-[17px] line-clamp-1"
          }`}
        >
          <a
            href={`/product/${product.id}`}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                e.stopPropagation();
                return;
              }
              e.preventDefault();
            }}
            className="hover:text-amber-200 transition-colors focus:outline-none"
          >
            {product.name}
          </a>
        </h3>

        {/* Quiet Specs Line */}
        {!isCompact && (
          <p className="mt-1 text-[12px] text-amber-100/80 tabular-nums truncate">
            {product.weight || "1.0 kg"} <span aria-hidden="true">·</span> {product.prepTime || "35 daq"}
          </p>
        )}

        {/* Price + Action Footer */}
        <div
          className={`flex items-center justify-between gap-2 ${
            isCompact ? "mt-2" : "mt-3 pt-2.5 border-t border-white/15"
          }`}
        >
          <span
            className={`font-black text-amber-200 tabular-nums drop-shadow-xs truncate ${
              isCompact ? "text-[13px]" : "text-[16.5px]"
            }`}
          >
            {Number(product.price || 0).toLocaleString()} so&apos;m
          </span>

          <button
            type="button"
            onClick={handleQuickAdd}
            aria-label="Savatga qo'shish"
            className={`inline-flex items-center justify-center gap-1 font-extrabold transition-all cursor-pointer shrink-0 active:scale-90 shadow-sm ${
              isCompact
                ? "w-8 h-8 rounded-full"
                : "px-3.5 py-2 rounded-xl text-[12.5px]"
            } ${
              justAdded
                ? "bg-emerald-500 text-white"
                : "bg-white hover:bg-amber-50 text-[#4B2510]"
            }`}
          >
            {justAdded ? (
              <>
                <Check className="w-3.5 h-3.5" />
                {!isCompact && <span>Qo&apos;shildi</span>}
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                {!isCompact && <span>Savatga</span>}
              </>
            )}
          </button>
        </div>
      </div>
    </article>
  );
};

export default ProductCard;
