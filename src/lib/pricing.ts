export type ProductMarkupType = "none" | "fixed" | "percent";

export type ProductPricingStatus = "approved" | "pending_review";

export const MARKUP_TYPE_OPTIONS: Array<{
  id: ProductMarkupType;
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    id: "none",
    label: "Ustamasiz (Tannarxda sotish)",
    shortLabel: "Tannarxda (0 ustama)",
    description:
      "Mahsulot hamkor tannarxida sotiladi; SweetMarket mahsulot ustiga ustama qo'ymaydi (xizmat haqi va yetkazib berish tariflari alohida saqlanadi).",
  },
  {
    id: "fixed",
    label: "So'm ustama (+ so'm)",
    shortLabel: "+ So'm ustama",
    description: "Hamkor tannarxiga belgilangan miqdorda so'm ustama qo'shiladi.",
  },
  {
    id: "percent",
    label: "Foiz ustama (+ %)",
    shortLabel: "+ Foiz ustama",
    description: "Hamkor tannarxiga foiz hisobida ustama qo'shiladi.",
  },
];

export function normalizeMarkupType(raw: unknown): ProductMarkupType {
  if (raw === "fixed" || raw === "percent" || raw === "none") {
    return raw;
  }
  return "none";
}

export function normalizePricingStatus(raw: unknown): ProductPricingStatus {
  if (raw === "pending_review" || raw === "approved") {
    return raw;
  }
  return "approved";
}

export function computeCustomerPrice(params: {
  partnerPrice: number;
  markupType?: ProductMarkupType | string | null;
  markupValue?: number | null;
}): {
  partnerPrice: number;
  markupType: ProductMarkupType;
  markupValue: number;
  markupAmount: number;
  finalPrice: number;
} {
  const partnerPrice = Math.max(0, Math.round(Number(params.partnerPrice) || 0));
  const markupType = normalizeMarkupType(params.markupType);
  const rawMarkup = Math.max(0, Math.round(Number(params.markupValue) || 0));

  let markupValue = rawMarkup;
  let markupAmount = 0;

  if (markupType === "none") {
    markupValue = 0;
    markupAmount = 0;
  } else if (markupType === "fixed") {
    markupValue = Math.min(50_000_000, rawMarkup);
    markupAmount = markupValue;
  } else if (markupType === "percent") {
    markupValue = Math.min(500, rawMarkup);
    markupAmount = Math.round((partnerPrice * markupValue) / 100);
  }

  return {
    partnerPrice,
    markupType,
    markupValue,
    markupAmount,
    finalPrice: Math.max(1000, partnerPrice + markupAmount),
  };
}

export function isSafeProductImageRef(url: unknown): boolean {
  if (typeof url !== "string") return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 600) return false;
  if (trimmed.startsWith("https://")) return true;
  if (trimmed.startsWith("/src/assets/") || trimmed.startsWith("/assets/")) return true;
  if (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) return true;
  return false;
}

export function sanitizeGalleryImages(raw: unknown, primaryImageUrl?: string | null): string[] {
  if (!Array.isArray(raw)) return [];
  const primaryNorm = String(primaryImageUrl || "").trim();
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (!isSafeProductImageRef(item)) continue;
    const clean = String(item).trim();
    if (primaryNorm && clean === primaryNorm) continue;
    if (seen.has(clean)) continue;
    seen.add(clean);
    result.push(clean);
    if (result.length >= 8) break;
  }
  return result;
}
