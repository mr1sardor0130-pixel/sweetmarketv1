import React, { useEffect, useMemo, useState } from "react";
import { BadgeCheck, Bookmark, Check, ChevronLeft, ChevronRight, Plus } from "lucide-react";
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
      className={`group relative bg-white border border-[#E7DAC8] hover:border-[#CFB89D] transition-all duration-300 flex flex-col justify-between cursor-pointer overflow-hidden ${
        isCompact
          ? "rounded-[22px] shadow-[0_8px_22px_-12px_rgba(59,27,11,0.16)] hover:shadow-[0_14px_28px_-12px_rgba(59,27,11,0.22)]"
          : "rounded-[24px] shadow-[0_10px_28px_-16px_rgba(59,27,11,0.14)] hover:-translate-y-1 hover:shadow-[0_24px_46px_-18px_rgba(59,27,11,0.22)]"
      }`}
    >
      <div>
        {/* Inset Framed Media Viewport (Nested Radius Math: 24px - 8px = 16px) */}
        <div className={isCompact ? "p-2 pb-0" : "p-2.5 pb-0"}>
          <div
            className={`relative aspect-[4/3] bg-[#F5EDE3] overflow-hidden ${
              isCompact ? "rounded-[14px]" : "rounded-[16px]"
            }`}
          >
            <img
              src={activePhoto}
              alt={product.name}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.05]"
            />

            {/* Soft edge vignette for legibility of controls */}
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/28 via-transparent to-black/10 opacity-80 transition-opacity group-hover:opacity-95" />

            {/* Top-left subtle offer accent (editorial block, not a pill) */}
            {product.isSpecialOffer && (
              <span
                className={`absolute top-2 left-2 bg-[#2B1408]/88 backdrop-blur-sm text-[#FFF6EB] font-semibold tracking-wide rounded-lg ${
                  isCompact ? "px-2 py-0.5 text-[10px]" : "px-2.5 py-1 text-[11px]"
                }`}
              >
                Maxsus taklif
              </span>
            )}

            {/* Top-right Bookmark Affordance */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleFavorite(product.id);
              }}
              aria-label="Sevimlilarga qo'shish"
              className={`absolute top-2 right-2 flex items-center justify-center rounded-xl backdrop-blur-md border transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${
                isCompact ? "w-8 h-8" : "w-9 h-9"
              } ${
                isFavorite
                  ? "bg-[#4B2510] text-amber-200 border-[#4B2510] shadow-sm"
                  : "bg-white/90 text-[#4B2510] border-white/70 hover:bg-white shadow-xs"
              }`}
            >
              <Bookmark className={`${isCompact ? "w-3.5 h-3.5" : "w-4 h-4"} ${isFavorite ? "fill-amber-200" : ""}`} />
            </button>

            {/* Interactive Gallery Switcher when product has multiple images */}
            {photos.length > 1 && (
              <>
                {!isCompact && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => handleStepPhoto(e, -1)}
                      aria-label="Oldingi rasm"
                      className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-white/90 hover:bg-white text-[#3B1B0B] items-center justify-center shadow-sm cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => handleStepPhoto(e, 1)}
                      aria-label="Keyingi rasm"
                      className="hidden sm:flex opacity-0 group-hover:opacity-100 transition-opacity absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg bg-white/90 hover:bg-white text-[#3B1B0B] items-center justify-center shadow-sm cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </>
                )}

                <div className="absolute bottom-2 inset-x-0 flex items-center justify-center gap-1 px-2">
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
                        photoIdx === idx ? "w-4 bg-white shadow-xs" : "w-1.5 bg-white/60 hover:bg-white/90"
                      }`}
                    />
                  ))}
                </div>
              </>
            )}
          </div>
        </div>

        {/* Product Content */}
        <div className={isCompact ? "px-3 pt-2.5 pb-2 space-y-1.5" : "px-4 sm:px-5 pt-3.5 pb-3 space-y-2"}>
          {/* Maker & Category Metadata Line (Unboxed, clean typography) */}
          {!hideBrandRow ? (
            <div className="flex items-center justify-between gap-2 min-w-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onOpenBrand?.(resolvedBrand);
                }}
                className="inline-flex items-center gap-1.5 min-w-0 text-left hover:underline cursor-pointer"
              >
                {resolvedBrand.sellerLogoUrl ? (
                  <img
                    src={resolvedBrand.sellerLogoUrl}
                    alt={resolvedBrand.sellerName}
                    referrerPolicy="no-referrer"
                    className={`${
                      isCompact ? "w-4 h-4" : "w-5 h-5"
                    } rounded-full object-cover border border-[#E6DACB] shrink-0 bg-[#FAF6F0]`}
                  />
                ) : (
                  <span
                    className={`${
                      isCompact ? "w-4 h-4 text-[8px]" : "w-5 h-5 text-[9px]"
                    } rounded-full bg-[#5B2E10] text-amber-100 font-bold flex items-center justify-center shrink-0`}
                  >
                    {getBrandInitials(resolvedBrand.sellerName)}
                  </span>
                )}
                <span
                  className={`${
                    isCompact ? "text-[11px]" : "text-[12px]"
                  } font-semibold text-[#6F3A17] truncate`}
                >
                  {resolvedBrand.sellerName}
                </span>
                {resolvedBrand.sellerVerified && (
                  <BadgeCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-label="Tasdiqlangan hamkor" />
                )}
              </button>
              {!isCompact && (
                <span className="text-[11.5px] font-medium text-[#8B6F5C] shrink-0 truncate max-w-[110px]">
                  {product.category}
                </span>
              )}
            </div>
          ) : (
            <p className="text-[11px] font-medium text-[#8B6F5C] truncate">{product.category}</p>
          )}

          {/* Product Title */}
          <h3
            className={`font-semibold text-[#1F1209] leading-snug ${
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
              className="hover:text-[#5B2E10] transition-colors focus:outline-none"
            >
              {product.name}
            </a>
          </h3>

          {/* Quiet Unboxed Specs */}
          <p
            className={`text-[#735B4C] tabular-nums truncate ${
              isCompact ? "text-[11px]" : "text-[12.5px]"
            }`}
          >
            {product.rating} ★ <span aria-hidden="true">·</span> {product.weight || "1.0 kg"}
            {!isCompact && (
              <>
                {" "}
                <span aria-hidden="true">·</span> {product.prepTime || "35 daq"}
              </>
            )}
          </p>
        </div>
      </div>

      {/* Footer Price + Primary Action */}
      <div
        className={`border-t border-[#F1E7DA] flex items-center justify-between gap-2 ${
          isCompact ? "px-3 py-2.5" : "px-4 sm:px-5 py-3.5"
        }`}
      >
        <div className="min-w-0">
          <span
            className={`block font-bold text-[#2E1508] tabular-nums truncate ${
              isCompact ? "text-[13px]" : "text-[16.5px]"
            }`}
          >
            {Number(product.price || 0).toLocaleString()} <span className="text-[0.78em] font-semibold text-[#735B4C]">so&apos;m</span>
          </span>
        </div>

        <button
          type="button"
          onClick={handleQuickAdd}
          aria-label="Savatga qo'shish"
          className={`inline-flex items-center justify-center gap-1.5 font-semibold transition-all cursor-pointer shrink-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6F3A17]/40 ${
            isCompact
              ? "min-h-[34px] px-2.5 py-1.5 rounded-xl text-[11.5px]"
              : "min-h-[38px] px-4 py-2 rounded-xl text-[13px]"
          } ${
            justAdded
              ? "bg-emerald-700 text-white shadow-sm"
              : "bg-[#4B2510] hover:bg-[#341809] text-white shadow-xs"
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
              <span>{isCompact ? "Savat" : "Savatga"}</span>
            </>
          )}
        </button>
      </div>
    </article>
  );
};

export default ProductCard;
