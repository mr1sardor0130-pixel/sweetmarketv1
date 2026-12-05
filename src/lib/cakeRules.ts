export interface BirthdayExtraOption {
  id: string;
  label: string;
  shortLabel: string;
  price: number;
}

export const BIRTHDAY_EXTRAS: BirthdayExtraOption[] = [
  { id: "candles_classic", label: "Bayram shamlari to'plami", shortLabel: "Shamlar", price: 8000 },
  { id: "candles_number", label: "Raqamli sham (yosh)", shortLabel: "Raqamli sham", price: 12000 },
  { id: "fountain_candle", label: "Feyerverk sham", shortLabel: "Feyerverk sham", price: 15000 },
  { id: "greeting_card", label: "Tabrik otkritkasi", shortLabel: "Otkritka", price: 5000 },
  { id: "gift_ribbon", label: "Sovg'abop lenta va qadoq", shortLabel: "Sovg'a lenta", price: 10000 },
];

export const BIRTHDAY_EXTRA_MAP = new Map<string, BirthdayExtraOption>(
  BIRTHDAY_EXTRAS.map((e) => [e.id, e])
);

export const AI_CAKE_CATEGORIES = [
  "Tortlar",
  "Shirinliklar",
  "Savat shirinliklari",
] as const;

export type AiCakeCategory = (typeof AI_CAKE_CATEGORIES)[number];

export const AI_CAKE_SIZES = [
  { value: "1 kg", label: "1 kg (6–8 kishi · 1 qatli)" },
  { value: "1.5 kg", label: "1.5 kg (10–12 kishi · 1 qatli)" },
  { value: "2.5 kg", label: "2.5 kg (18–22 kishi · 1 qatli)" },
  { value: "3.0 kg", label: "3.0 kg (25–30 kishi · 1 qatli)" },
] as const;

export const ALLOWED_ONLINE_PAYMENTS = [
  "TolovGo (Click · Payme · Uzum)",
  "Payme",
  "Click",
  "Uzum / Paynet",
  "Uzcard / Humo",
] as const;

export function normalizeOnlinePaymentMethod(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || /naqd/i.test(s) || /cash/i.test(s)) {
    return "TolovGo (Click · Payme · Uzum)";
  }
  return s.slice(0, 40);
}

export function sanitizeBirthdayExtraIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const valid: string[] = [];
  for (const item of raw) {
    const id = typeof item === "string" ? item.trim() : "";
    if (id && BIRTHDAY_EXTRA_MAP.has(id) && !seen.has(id)) {
      seen.add(id);
      valid.push(id);
    }
  }
  return valid;
}

export function computeBirthdayExtrasSummary(extraIds: string[]): {
  ids: string[];
  labels: string[];
  totalAmount: number;
} {
  const ids = sanitizeBirthdayExtraIds(extraIds);
  const labels: string[] = [];
  let totalAmount = 0;
  for (const id of ids) {
    const opt = BIRTHDAY_EXTRA_MAP.get(id);
    if (opt) {
      labels.push(opt.label);
      totalAmount += opt.price;
    }
  }
  return { ids, labels, totalAmount };
}

const MULTI_TIER_PATTERN =
  /\b([2-9]|10|ikki|uch|to'rt|besh|ko'p|kop|multi|two|three|four|double|triple|dva|tri|двух|трех|трёх)\s*[-]?\s*(qat|qavat|qavatli|tier|tiered|layer|layered|story|stories|ярус|ярусн|этаж)/i;

const INAPPROPRIATE_OR_OFFTOPIC_PATTERN =
  /\b(porn|nsfw|nude|naked|sex|erotic|xxx|hentai|weapon|gun|knife|bomb|grenade|kill|blood|gore|murder|suicide|drug|cocaine|heroin|weed|marijuana|alcohol|vodka|whiskey|beer|wine|cigarette|vape|smoke|gambling|casino|crypto|bitcoin|politics|president|war|military|tank|nazi|terror|prostitute|fuck|shit|bitch|dick|pussy|jalab|am|sik|qo'toq|xuy|blya|suka|pidar|car|bmw|mercedes|iphone|laptop|robot|skeleton|skull|monster|zombie|demon|devil)\b/i;

const NON_FOOD_SPAM_URL_PATTERN = /(https?:\/\/|www\.|t\.me\/|@[a-z0-9_]{4,})/i;

export function validateConfectioneryPrompt(params: {
  category?: string;
  size?: string;
  customPrompt?: string;
  inscriptionText?: string;
}): { ok: true; cleanPrompt: string; cleanInscription: string; cleanCategory: AiCakeCategory; cleanSize: string } | { ok: false; error: string } {
  const rawCategory = String(params.category || "Tortlar").trim();
  const cleanCategory: AiCakeCategory = (AI_CAKE_CATEGORIES as readonly string[]).includes(rawCategory)
    ? (rawCategory as AiCakeCategory)
    : "Tortlar";

  const rawSize = String(params.size || "1.5 kg").trim();
  if (MULTI_TIER_PATTERN.test(rawSize) || /qavat/i.test(rawSize)) {
    return {
      ok: false,
      error: "AI dizaynerda 2 va ko'p qatli tort yaratish taqiqlangan. Faqat 1 qatli tortlar, shirinliklar va savat shirinliklari mumkin.",
    };
  }
  const allowedSizeValues = AI_CAKE_SIZES.map((s) => s.value as string);
  const cleanSize = allowedSizeValues.includes(rawSize) ? rawSize : "1.5 kg";

  const cleanPrompt = String(params.customPrompt || "").trim().replace(/\s+/g, " ").slice(0, 280);
  const cleanInscription = String(params.inscriptionText || "").trim().replace(/\s+/g, " ").slice(0, 40);

  const combined = `${cleanPrompt} ${cleanInscription}`.trim();

  if (MULTI_TIER_PATTERN.test(combined) || /\b(2|3|4)\s*qat(li)?\b/i.test(combined)) {
    return {
      ok: false,
      error: "2 qatli yoki ko'p qatli tort chizish mumkin emas. Iltimos, faqat 1 qatli tort, shirinlik yoki savat shirinligini tasvirlang.",
    };
  }

  if (INAPPROPRIATE_OR_OFFTOPIC_PATTERN.test(combined) || NON_FOOD_SPAM_URL_PATTERN.test(combined)) {
    return {
      ok: false,
      error: "Iltimos, tartibsiz yoki mavzudan tashqari so'z ishlatmang. AI studiya faqat tort, shirinlik, savat shirinliklari va qandolat uchun ishlaydi.",
    };
  }

  // Reject pure gibberish / repeated spam characters (e.g. "aaaaaaaaaa" or "asdfghjkl;;;" with no vowels/real structure)
  if (cleanPrompt.length >= 6 && /(.)\1{5,}/.test(cleanPrompt)) {
    return {
      ok: false,
      error: "Iltimos, tushunarli qandolat tavsifini yozing (masalan: oq krem, qulupnay va oltin bezak).",
    };
  }

  if (cleanInscription.length > 0 && /[<>{}[\]$\\]/.test(cleanInscription)) {
    return {
      ok: false,
      error: "Tort ustidagi yozuvda maxsus belgilar (< > { } $) ishlatmang.",
    };
  }

  return {
    ok: true,
    cleanPrompt,
    cleanInscription,
    cleanCategory,
    cleanSize,
  };
}
