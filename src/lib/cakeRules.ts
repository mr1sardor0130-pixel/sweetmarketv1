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

export const CAKE_SHAPES = ["Dumaloq", "To'rtburchak", "Yurakcha"] as const;
export type CakeShape = (typeof CAKE_SHAPES)[number];

export const CAKE_FILLINGS = [
  "Klassik biskvit va qaymoq",
  "Qulupnay konfityur",
  "Karamel va yong'oq",
  "Shokolad ganash",
  "Gilos va shokolad",
] as const;

export const CAKE_SWEETNESS_LEVELS = [
  "Me'yoriy",
  "Kam shakar (Light)",
  "Klassik shirin",
] as const;

export const INSCRIPTION_COLORS = [
  { id: "Oq krem", label: "Oq krem", hex: "#FFF9F0", stroke: "#B59C82" },
  { id: "Shokolad", label: "Shokolad", hex: "#3B1B0B", stroke: "#231006" },
  { id: "Oltin", label: "Oltin", hex: "#C88A1E", stroke: "#8C5C08" },
  { id: "Pushti", label: "Pushti", hex: "#C93B6B", stroke: "#922248" },
] as const;

export const BIRTHDAY_INSCRIPTION_PRESETS = [
  "Tug'ilgan kuning bilan!",
  "Onajonimga mehr bilan",
  "Yubiley muborak!",
  "Baxtli bo'l, azizim!",
] as const;

export type GiftGender = "all" | "female" | "male" | "kids" | "unisex";
export type ProductTargetGender = "unisex" | "female" | "male" | "kids";
export type GiftRecipient = "all" | "lover" | "parents" | "family" | "friend" | "kids";

export const GIFT_GENDER_OPTIONS: ReadonlyArray<{ id: GiftGender; label: string; shortLabel: string }> = [
  { id: "all", label: "Barchasi", shortLabel: "Hammasi" },
  { id: "female", label: "Ayollar uchun", shortLabel: "Ayollar" },
  { id: "male", label: "Erkaklar uchun", shortLabel: "Erkaklar" },
  { id: "kids", label: "Bolalar uchun", shortLabel: "Bolalar" },
  { id: "unisex", label: "Umumiy / Oilaviy", shortLabel: "Oilaviy" },
];

export const PRODUCT_GENDER_OPTIONS: ReadonlyArray<{ id: ProductTargetGender; label: string }> = [
  { id: "unisex", label: "Umumiy (Ayollar va Erkaklar)" },
  { id: "female", label: "Ayollar uchun" },
  { id: "male", label: "Erkaklar uchun" },
  { id: "kids", label: "Bolalar uchun" },
];

export const GIFT_RECIPIENT_OPTIONS: ReadonlyArray<{
  id: GiftRecipient;
  label: string;
  aiHint: string;
  sampleInscription: string;
}> = [
  {
    id: "all",
    label: "Hammaga",
    aiHint: "Umumiy bayramona bezak",
    sampleInscription: "Tug'ilgan kuning bilan!",
  },
  {
    id: "lover",
    label: "Sevgilimga",
    aiHint: "Romantik gullar, yurakcha yoki nozik krem uslubi",
    sampleInscription: "Mening eng aziz sevgilimga!",
  },
  {
    id: "parents",
    label: "Ota-onamga",
    aiHint: "Muhtasham, oltin va klassik hurmat uslubi",
    sampleInscription: "Otajon va Onajonim, baxtimga sog' bo'ling!",
  },
  {
    id: "family",
    label: "Oila a'zolariga",
    aiHint: "Keng dasturxonbop oilaviy tantana uslubi",
    sampleInscription: "Ahil oilamizga shirin tilaklar!",
  },
  {
    id: "friend",
    label: "Do'st / Hamkasbga",
    aiHint: "Zamonaviy, didli va bayramona sovg'a uslubi",
    sampleInscription: "Aziz do'stim, bayram muborak!",
  },
  {
    id: "kids",
    label: "Farzandimga",
    aiHint: "Quvnoq, yorqin va bolajonlar sevadigan bezak",
    sampleInscription: "Shirin farzandimga omad va baxt!",
  },
];

export function normalizeTargetGender(raw: unknown): ProductTargetGender {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (v === "female" || v === "male" || v === "kids" || v === "unisex") {
    return v;
  }
  return "unisex";
}

export function normalizeGiftGenderFilter(raw: unknown): GiftGender {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (v === "female" || v === "male" || v === "kids" || v === "unisex" || v === "all") {
    return v;
  }
  return "all";
}

export function normalizeTargetRecipients(raw: unknown): GiftRecipient[] {
  const allowed = new Set<GiftRecipient>(["all", "lover", "parents", "family", "friend", "kids"]);
  if (!Array.isArray(raw)) return ["all"];
  const cleaned = raw
    .map((item) => String(item || "").trim().toLowerCase() as GiftRecipient)
    .filter((item) => allowed.has(item));
  const unique = Array.from(new Set(cleaned));
  return unique.length > 0 ? unique : ["all"];
}

export function normalizeSingleRecipient(raw: unknown): GiftRecipient {
  const v = typeof raw === "string" ? raw.trim().toLowerCase() as GiftRecipient : "all";
  if (v === "lover" || v === "parents" || v === "family" || v === "friend" || v === "kids" || v === "all") {
    return v;
  }
  return "all";
}

export function matchesGiftAudience(
  item: {
    targetGender?: string | null;
    targetRecipients?: string[] | null;
    name?: string | null;
    category?: string | null;
    description?: string | null;
    tags?: string[] | null;
  },
  genderFilter: string,
  recipientFilter: string
): boolean {
  const gFilter = normalizeGiftGenderFilter(genderFilter);
  const rFilter = normalizeSingleRecipient(recipientFilter);
  if (gFilter === "all" && rFilter === "all") return true;

  const itemGender = normalizeTargetGender(item.targetGender);
  const itemRecipients = normalizeTargetRecipients(item.targetRecipients);
  const haystack = `${item.name || ""} ${item.category || ""} ${item.description || ""} ${(item.tags || []).join(" ")}`.toLowerCase();

  let genderOk = true;
  if (gFilter !== "all") {
    if (gFilter === "unisex") {
      genderOk = itemGender === "unisex";
    } else if (itemGender === gFilter) {
      genderOk = true;
    } else if (itemGender === "unisex") {
      if (gFilter === "female") {
        genderOk = /(atirgul|gul|qulupnay|makaron|malika|pushti|sevgili|ayol|baxmal|velvet|meva|tort|savat)/i.test(
          haystack
        );
      } else if (gFilter === "male") {
        genderOk = /(shokolad|belgiya|kofe|espresso|yong'oq|pista|asal|paxlava|erkak|vip|savat|premium)/i.test(
          haystack
        );
      } else if (gFilter === "kids") {
        genderOk = /(bola|farzand|tug'ilgan|meva|vanil|qaymoq|quvnoq|rang)/i.test(haystack);
      }
    } else {
      genderOk = false;
    }
  }

  let recipientOk = true;
  if (rFilter !== "all") {
    const hasExplicitRec = itemRecipients.some((r) => r !== "all");
    if (hasExplicitRec) {
      recipientOk = itemRecipients.includes(rFilter);
    } else if (rFilter === "lover") {
      recipientOk = /(yurak|sevgili|romantik|atirgul|shokolad|makaron|savat|vip|tug'ilgan)/i.test(haystack);
    } else if (rFilter === "parents") {
      recipientOk = /(ota|ona|oila|milliy|paxlava|asal|yong'oq|pista|savat|premium)/i.test(haystack);
    } else if (rFilter === "family") {
      recipientOk = /(oila|milliy|paxlava|tort|savat|bayram|tantana)/i.test(haystack);
    } else if (rFilter === "friend") {
      recipientOk = /(tug'ilgan|shokolad|do'st|sovg'a|tort)/i.test(haystack);
    } else if (rFilter === "kids") {
      recipientOk = /(bola|tug'ilgan|vanil|qulupnay|meva)/i.test(haystack);
    }
  }

  return genderOk && recipientOk;
}

export const DIMENSION_PRESETS = [
  { label: "Standart (10 × 26 sm)", heightCm: 10, widthCm: 26, shape: "Dumaloq" as CakeShape },
  { label: "Katta bazm (10 × 45 sm)", heightCm: 10, widthCm: 45, shape: "Dumaloq" as CakeShape },
  { label: "Keng to'rtburchak (9 × 40 sm)", heightCm: 9, widthCm: 40, shape: "To'rtburchak" as CakeShape },
  { label: "Romantik yurak (9 × 30 sm)", heightCm: 9, widthCm: 30, shape: "Yurakcha" as CakeShape },
] as const;

export function clampCakeDimensions(heightRaw: unknown, widthRaw: unknown) {
  const hNum = Number(heightRaw);
  const wNum = Number(widthRaw);
  const heightCm = Number.isFinite(hNum) ? Math.max(5, Math.min(22, Math.round(hNum))) : 10;
  const widthCm = Number.isFinite(wNum) ? Math.max(16, Math.min(65, Math.round(wNum))) : 28;
  return { heightCm, widthCm };
}

export function computeCakeVolumeAndWeight(params: {
  shape?: string;
  heightCm?: number;
  widthCm?: number;
}) {
  const shape: CakeShape = (CAKE_SHAPES as readonly string[]).includes(String(params.shape || ""))
    ? (params.shape as CakeShape)
    : "Dumaloq";
  const { heightCm, widthCm } = clampCakeDimensions(params.heightCm ?? 10, params.widthCm ?? 28);

  // Realistic sponge + cream density (~0.00052 kg per cm3 for wide cakes, scaled accurately)
  const radius = widthCm / 2;
  let areaCm2 = Math.PI * radius * radius;
  if (shape === "To'rtburchak") {
    areaCm2 = widthCm * (widthCm * 0.72);
  } else if (shape === "Yurakcha") {
    areaCm2 = Math.PI * radius * radius * 0.84;
  }

  const rawKg = areaCm2 * heightCm * 0.00048;
  const estimatedKg = Math.max(0.8, Math.min(12, Math.round(rawKg * 10) / 10));
  const minServings = Math.max(6, Math.round(estimatedKg * 7));
  const maxServings = Math.max(minServings + 2, Math.round(estimatedKg * 9));

  return {
    shape,
    heightCm,
    widthCm,
    estimatedKg,
    minServings,
    maxServings,
    dimensionLabel: `${heightCm}×${widthCm} sm · ${shape} (~${estimatedKg} kg · 1 qatli)`,
  };
}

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
  heightCm?: number | null;
  widthCm?: number | null;
  cakeShape?: string | null;
}):
  | {
      ok: true;
      cleanPrompt: string;
      cleanInscription: string;
      cleanCategory: AiCakeCategory;
      cleanSize: string;
      heightCm: number | null;
      widthCm: number | null;
      cakeShape: CakeShape;
    }
  | { ok: false; error: string } {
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

  let heightCm: number | null = null;
  let widthCm: number | null = null;
  const cakeShape: CakeShape = (CAKE_SHAPES as readonly string[]).includes(String(params.cakeShape || ""))
    ? (params.cakeShape as CakeShape)
    : "Dumaloq";

  if (params.heightCm !== undefined && params.heightCm !== null && Number(params.heightCm) > 0) {
    const h = Number(params.heightCm);
    const w = Number(params.widthCm || 28);
    if (!Number.isFinite(h) || h < 5 || h > 22) {
      return {
        ok: false,
        error: "1 qatli tort balandligi 5 sm dan 22 sm gacha bo'lishi mumkin.",
      };
    }
    if (!Number.isFinite(w) || w < 16 || w > 65) {
      return {
        ok: false,
        error: "Tort kengligi (diametri) 16 sm dan 65 sm gacha bo'lishi mumkin.",
      };
    }
    heightCm = Math.round(h);
    widthCm = Math.round(w);
  }

  const allowedSizeValues = AI_CAKE_SIZES.map((s) => s.value as string);
  let cleanSize = allowedSizeValues.includes(rawSize) ? rawSize : "1.5 kg";
  if (heightCm && widthCm) {
    const calc = computeCakeVolumeAndWeight({ shape: cakeShape, heightCm, widthCm });
    cleanSize = `${heightCm}×${widthCm} sm · ${cakeShape} (~${calc.estimatedKg} kg)`;
  }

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
    heightCm,
    widthCm,
    cakeShape,
  };
}
