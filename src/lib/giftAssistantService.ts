import type { GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { categories, products, restaurants } from "../db/schema.ts";
import {
  matchesGiftAudience,
  normalizeGiftGenderFilter,
  normalizeSingleRecipient,
  normalizeTargetGender,
  normalizeTargetRecipients,
} from "./cakeRules.ts";
import {
  analyzeGiftMessage,
  foldText,
  type GiftNluAnalysis,
  type ParsedBudget,
  getKnowledgeBaseStats,
} from "./giftKnowledgeBase.ts";
import type { Product } from "../types/storefront.ts";

export interface GiftChatHistoryTurn {
  role: "user" | "assistant";
  text: string;
}

export class GiftDatabaseUnavailableError extends Error {
  constructor(message = "SweetMarket katalogi ma'lumotlar bazasi ulanmagan (DATABASE_URL).") {
    super(message);
    this.name = "GiftDatabaseUnavailableError";
  }
}

export interface GiftAssistantUnderstood {
  budgetTargetUzs: number;
  budgetMinUzs: number;
  budgetMaxUzs: number;
  budgetLabel: string;
  occasion: string;
  recipient: string;
  recipientLabel: string;
  gender: string;
  categories: string[];
  matchedKeywords?: string[];
}

export interface GiftAssistantRecommendation {
  product: Product;
  reason: string;
  fitLabel: string;
  withinBudget: boolean;
}

export interface GiftAssistantResponsePayload {
  understood: GiftAssistantUnderstood;
  reply: string;
  orderGuidance: string;
  recommendations: GiftAssistantRecommendation[];
  quickReplies: string[];
  suggestCustomAiCake: boolean;
}

function formatUzs(amount: number): string {
  return `${Math.round(amount).toLocaleString("en-US")} so'm`;
}

function formatShortUzs(amount: number): string {
  if (amount >= 1_000_000) {
    const mln = amount / 1_000_000;
    return `${Number.isInteger(mln) ? mln : mln.toFixed(1)} mln so'm`;
  }
  return `${Math.round(amount / 1000).toLocaleString("en-US")} ming so'm`;
}

function parseWeightKg(weightStr?: string | null): number | null {
  if (!weightStr) return null;
  const m = String(weightStr).toLowerCase().replace(",", ".").match(/(\d+(?:\.\d+)?)\s*(kg|кг|g|gr|гр)/);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  return m[2].startsWith("g") || m[2].startsWith("г") ? num / 1000 : num;
}

function parsePrepMinutes(prepStr?: string | null): number | null {
  if (!prepStr) return null;
  const s = String(prepStr).toLowerCase();
  const hMatch = s.match(/(\d+(?:[.,]\d+)?)\s*(soat|hour|час)/);
  if (hMatch) return Math.round(Number(hMatch[1].replace(",", ".")) * 60);
  const mMatch = s.match(/(\d+)\s*(daq|min|мин)/);
  if (mMatch) return Number(mMatch[1]);
  return null;
}

function resolveCategoriesAgainstDb(
  analysis: GiftNluAnalysis,
  dbCategories: string[]
): string[] {
  if (dbCategories.length === 0) {
    return analysis.categoryHints.map((c) => c.label).slice(0, 3);
  }
  const matched: string[] = [];
  const addedLower = new Set<string>();

  const pushMatch = (dbCat: string) => {
    const lower = dbCat.toLowerCase();
    if (!addedLower.has(lower)) {
      addedLower.add(lower);
      matched.push(dbCat);
    }
  };

  for (const hint of analysis.categoryHints) {
    for (const dbCat of dbCategories) {
      const foldedDb = foldText(dbCat);
      if (hint.matchTerms.some((mt) => foldedDb.includes(foldText(mt)))) {
        pushMatch(dbCat);
      }
    }
  }

  // Infer categories from flavors (e.g. "paxlava" -> Milliy, "shokolad" -> Shokolad, "bento" -> Tortlar)
  for (const fl of analysis.flavors) {
    for (const dbCat of dbCategories) {
      const foldedDb = foldText(dbCat);
      if (fl.key === "baklava_national" && foldedDb.includes("milliy")) pushMatch(dbCat);
      if (fl.key === "chocolate" && foldedDb.includes("shokolad")) pushMatch(dbCat);
      if (
        (fl.key === "bento_small" ||
          fl.key === "red_velvet" ||
          fl.key === "cheesecake" ||
          fl.key === "napoleon") &&
        foldedDb.includes("tort")
      ) {
        pushMatch(dbCat);
      }
    }
  }

  // If combo intent ("tort va shokolad birga"), ensure Tortlar + Shokolad/Sovg'alar
  if (analysis.intents.has("combo")) {
    for (const dbCat of dbCategories) {
      const f = foldText(dbCat);
      if (f.includes("tort") || f.includes("shokolad") || f.includes("sovg")) {
        pushMatch(dbCat);
      }
    }
  }

  // Occasion-based default categories if none explicitly mentioned
  if (matched.length === 0) {
    if (analysis.occasionKey === "eid" || analysis.occasionKey === "navruz" || analysis.occasionKey === "visit_host") {
      for (const dbCat of dbCategories) {
        const f = foldText(dbCat);
        if (f.includes("milliy") || f.includes("sovg")) pushMatch(dbCat);
      }
    } else if (analysis.occasionKey === "romantic" || analysis.occasionKey === "apology_thanks") {
      for (const dbCat of dbCategories) {
        const f = foldText(dbCat);
        if (f.includes("shokolad") || f.includes("tort") || f.includes("sovg")) pushMatch(dbCat);
      }
    } else if (analysis.occasionKey === "birthday" || analysis.occasionKey === "anniversary" || analysis.occasionKey === "wedding" || analysis.occasionKey === "baby") {
      for (const dbCat of dbCategories) {
        const f = foldText(dbCat);
        if (f.includes("tort") || f.includes("sovg")) pushMatch(dbCat);
      }
    }
  }

  return matched.slice(0, 3);
}

/**
 * Merges the current message's NLU analysis with recent user history turns
 * so follow-ups like "arzonroq variant bormi?" or "shokoladlisidan" retain context.
 */
function mergeAnalysisWithHistory(
  current: GiftNluAnalysis,
  history: GiftChatHistoryTurn[]
): {
  analysis: GiftNluAnalysis;
  usedPreviousBudget: boolean;
  excludedProductNames: Set<string>;
} {
  const userTurns = history.filter((h) => h.role === "user").slice(-4);
  const assistantTurns = history.filter((h) => h.role === "assistant").slice(-2);

  let prevBudget: ParsedBudget | null = null;
  let prevOccasionKey = "";
  let prevOccasionLabel = "Sovg'a";
  let prevOccasionExtrasHint: string | undefined;
  let prevRecipient = current.recipient;
  let prevRecipientSpecificLabel = current.recipientSpecificLabel;
  let prevRecipientLabel = current.recipientLabel;
  let prevGender = current.gender;
  let prevFlavors = [...current.flavors];

  for (const turn of userTurns) {
    const h = analyzeGiftMessage(turn.text);
    if (h.budget.targetUzs > 0) prevBudget = h.budget;
    if (h.occasionKey && h.occasionKey !== "general_gift") {
      prevOccasionKey = h.occasionKey;
      prevOccasionLabel = h.occasionLabel;
      prevOccasionExtrasHint = h.occasionExtrasHint;
    }
    if (h.recipient !== "all" && current.recipient === "all") {
      prevRecipient = h.recipient;
      prevRecipientSpecificLabel = h.recipientSpecificLabel;
      prevRecipientLabel = h.recipientLabel;
    }
    if (h.gender !== "all" && current.gender === "all") {
      prevGender = h.gender;
    }
    if (current.flavors.length === 0 && h.flavors.length > 0 && current.intents.has("more_options")) {
      prevFlavors = h.flavors;
    }
  }

  let budget = current.budget;
  let usedPreviousBudget = false;
  const isFollowUpPriceShift = current.intents.has("cheaper") || current.intents.has("pricier");

  if (budget.targetUzs === 0 && prevBudget && prevBudget.targetUzs > 0) {
    if (current.intents.has("cheaper")) {
      const nextTarget = Math.max(50_000, Math.round((prevBudget.targetUzs * 0.7) / 10_000) * 10_000);
      budget = {
        targetUzs: nextTarget,
        minUzs: 0,
        maxUzs: nextTarget,
        mode: "cap",
        label: `${formatShortUzs(nextTarget)}gacha (arzonroq)`,
      };
      usedPreviousBudget = true;
    } else if (current.intents.has("pricier")) {
      const nextTarget = Math.round((prevBudget.targetUzs * 1.45) / 10_000) * 10_000;
      budget = {
        targetUzs: nextTarget,
        minUzs: Math.round(prevBudget.targetUzs * 0.9),
        maxUzs: Math.round(nextTarget * 1.15),
        mode: "range",
        label: `~${formatShortUzs(nextTarget)} (premium)`,
      };
      usedPreviousBudget = true;
    } else if (
      current.intents.has("more_options") ||
      current.intents.has("combo") ||
      current.flavors.length > 0 ||
      current.categoryHints.length > 0
    ) {
      budget = prevBudget;
      usedPreviousBudget = true;
    }
  }

  const excludedProductNames = new Set<string>();
  if (current.intents.has("more_options") && assistantTurns.length > 0) {
    for (const at of assistantTurns) {
      for (const word of foldText(at.text).split(/[^a-z0-9]+/)) {
        if (word.length >= 5) excludedProductNames.add(word);
      }
    }
  }

  const merged: GiftNluAnalysis = {
    ...current,
    budget,
    occasionKey:
      current.occasionKey && current.occasionKey !== "general_gift"
        ? current.occasionKey
        : prevOccasionKey || current.occasionKey,
    occasionLabel:
      current.occasionKey && current.occasionKey !== "general_gift"
        ? current.occasionLabel
        : prevOccasionKey
        ? prevOccasionLabel
        : current.occasionLabel,
    occasionExtrasHint: current.occasionExtrasHint || prevOccasionExtrasHint,
    recipient: current.recipient !== "all" ? current.recipient : prevRecipient,
    recipientSpecificLabel:
      current.recipient !== "all" ? current.recipientSpecificLabel : prevRecipientSpecificLabel,
    recipientLabel: current.recipient !== "all" ? current.recipientLabel : prevRecipientLabel,
    gender: current.gender !== "all" ? current.gender : prevGender,
    flavors: current.flavors.length > 0 ? current.flavors : prevFlavors,
    suggestCustomAiCake: current.suggestCustomAiCake || (isFollowUpPriceShift ? false : false),
  };

  return { analysis: merged, usedPreviousBudget, excludedProductNames };
}

interface ProductScoreBreakdown {
  total: number;
  matchedFlavors: string[];
  matchedCategory: boolean;
  matchedAudience: boolean;
  withinBudget: boolean;
  budgetDelta: number;
  fastReady: boolean;
  goodWeightFit: boolean;
}

function scoreProduct(
  prod: Product & { salesCount?: number },
  analysis: GiftNluAnalysis,
  resolvedCategories: string[],
  foldedQuery: string
): ProductScoreBreakdown {
  let score = Number(prod.rating || 4.5) * 10;

  if (prod.stock !== undefined && prod.stock <= 0) score -= 600;
  if (prod.sellerVerified) score += 8;
  if (prod.isSpecialOffer) score += analysis.intents.has("discount") ? 48 : 10;

  const sales = Number(prod.salesCount || 0);
  if (sales > 0) {
    score += analysis.intents.has("bestseller")
      ? Math.min(55, Math.log10(sales + 1) * 28)
      : Math.min(18, Math.log10(sales + 1) * 8);
  }

  // Category matching
  const targetCatLower = resolvedCategories.map((c) => c.trim().toLowerCase());
  const matchedCategory =
    targetCatLower.length > 0 && targetCatLower.includes(prod.category.trim().toLowerCase());
  if (matchedCategory) score += 48;

  // Audience (gender + recipient) matching
  const genderFilter = normalizeGiftGenderFilter(analysis.gender);
  const recipientFilter = normalizeSingleRecipient(analysis.recipient);
  const hasAudienceFilter = genderFilter !== "all" || recipientFilter !== "all";
  const matchedAudience =
    hasAudienceFilter &&
    matchesGiftAudience(
      {
        targetGender: prod.targetGender,
        targetRecipients: prod.targetRecipients,
        name: prod.name,
        category: prod.category,
        description: prod.description,
        tags: prod.tags,
      },
      genderFilter,
      recipientFilter
    );
  if (matchedAudience) score += 34;

  // Haystack for flavor, style, and keyword matching
  const haystack = foldText(
    `${prod.name} ${prod.category} ${prod.description || ""} ${(prod.tags || []).join(" ")} ${prod.seller || ""}`
  );

  // Flavor & ingredient matching
  const matchedFlavors: string[] = [];
  for (const fl of analysis.flavors) {
    if (fl.matchTerms.some((mt) => haystack.includes(foldText(mt)))) {
      matchedFlavors.push(fl.label);
      score += 42;
    }
  }

  // Style & dietary attribute matching
  for (const attr of analysis.attributes) {
    if (attr.key === "premium_vip") {
      if (/(vip|premium|hashamat|lyuks|belgiya|oltin|savat)/i.test(haystack)) score += 24;
      if (prod.price >= 250_000) score += 12;
    } else if (attr.key === "budget_saving") {
      score += prod.price <= 180_000 ? 32 : prod.price <= 250_000 ? 12 : -15;
    } else if (attr.key === "sugar_free_light") {
      if (/(kam shakar|shakarsiz|light|diet|fit|meva|qaymoq|yengil)/i.test(haystack)) score += 30;
    } else if (attr.key === "gift_wrapped") {
      if (/(savat|qadoq|lenta|otkritka|boks|box|vip|sovga)/i.test(haystack)) score += 26;
    } else if (attr.key === "flower_shape") {
      if (/(yurak|gul|atirgul|pushti|baxmal|velvet|romantik|makaron)/i.test(haystack)) score += 26;
    } else if (attr.key === "halal_fresh") {
      if (/(halol|yangi|tabiiy|fresh)/i.test(haystack)) score += 14;
    }
  }

  // Fast delivery intent
  const prepMins = parsePrepMinutes(prod.prepTime);
  const fastReady = prepMins !== null && prepMins <= 50;
  if (analysis.intents.has("urgent") || analysis.attributes.some((a) => a.key === "fast_delivery")) {
    if (fastReady) score += 25;
    else if (prepMins !== null && prepMins >= 120) score -= 12;
  }

  // Guest count weight fit
  let goodWeightFit = false;
  const weightKg = parseWeightKg(prod.weight);
  if (analysis.guestEstimate && weightKg !== null) {
    const g = analysis.guestEstimate.guests;
    if (g <= 3 && weightKg <= 0.95) {
      goodWeightFit = true;
      score += 24;
    } else if (g >= 4 && g <= 8 && weightKg >= 0.9 && weightKg <= 1.5) {
      goodWeightFit = true;
      score += 24;
    } else if (g >= 9 && g <= 14 && weightKg >= 1.4 && weightKg <= 2.3) {
      goodWeightFit = true;
      score += 24;
    } else if (g >= 15 && weightKg >= 2.0) {
      goodWeightFit = true;
      score += 28;
    }
  }

  // Price shift intents without explicit budget
  if (analysis.budget.targetUzs === 0) {
    if (analysis.intents.has("cheaper")) {
      score += Math.max(0, 45 - Math.round(prod.price / 8_000));
    } else if (analysis.intents.has("pricier")) {
      score += Math.min(45, Math.round(prod.price / 10_000));
    }
  }

  // Budget matching
  const effectiveCap = analysis.budget.maxUzs > 0 ? analysis.budget.maxUzs : analysis.budget.targetUzs;
  const budgetDelta = effectiveCap > 0 ? prod.price - effectiveCap : 0;
  const withinBudget = effectiveCap > 0 ? prod.price <= effectiveCap * 1.05 : true;

  if (analysis.budget.targetUzs > 0) {
    if (analysis.budget.mode === "range" && analysis.budget.minUzs > 0 && analysis.budget.maxUzs > 0) {
      if (prod.price >= analysis.budget.minUzs && prod.price <= analysis.budget.maxUzs) {
        score += 75;
      } else if (prod.price < analysis.budget.minUzs) {
        score += 35;
      } else if (prod.price <= analysis.budget.maxUzs * 1.2) {
        score += 18;
      } else {
        score -= Math.min(90, Math.round((prod.price - analysis.budget.maxUzs) / 8_000));
      }
    } else if (analysis.budget.mode === "floor" && analysis.budget.minUzs > 0) {
      if (prod.price >= analysis.budget.minUzs) {
        score += 65;
      } else {
        score += 10;
      }
    } else {
      const cap = analysis.budget.targetUzs;
      if (prod.price <= cap) {
        const ratio = prod.price / cap;
        score += 46 + ratio * 34;
      } else if (prod.price <= cap * 1.22) {
        score += 18;
      } else {
        score -= Math.min(95, Math.round((prod.price - cap) / 7_500));
      }
    }
  }

  // Raw keyword overlap bonus
  for (const kw of analysis.keywords) {
    if (haystack.includes(kw)) score += 9;
  }
  if (foldedQuery.includes(foldText(prod.name))) {
    score += 40;
  }

  return {
    total: score,
    matchedFlavors,
    matchedCategory,
    matchedAudience,
    withinBudget,
    budgetDelta,
    fastReady,
    goodWeightFit,
  };
}

function buildFitLabel(
  prod: Product,
  breakdown: ProductScoreBreakdown,
  analysis: GiftNluAnalysis
): string {
  if (breakdown.matchedFlavors.length > 0 && breakdown.withinBudget) {
    return `${breakdown.matchedFlavors[0]} · Mos`;
  }
  if (analysis.budget.targetUzs > 0) {
    const cap = analysis.budget.maxUzs > 0 ? analysis.budget.maxUzs : analysis.budget.targetUzs;
    if (prod.price <= cap && prod.price >= cap * 0.62) return "Budjetga ayni mos";
    if (prod.price < cap * 0.62) return "Tejamkor tanlov";
    if (prod.price <= cap * 1.25) return "Premium yaqin variant";
    return "Muqobil variant";
  }
  if (breakdown.fastReady && analysis.intents.has("urgent")) return "Tez tayyorlanadi";
  if (prod.isSpecialOffer) return "Maxsus taklif";
  if (Number(prod.rating) >= 4.9) return "Eng yuqori baho";
  return "Sovg'abop tanlov";
}

function buildProductReason(
  prod: Product,
  breakdown: ProductScoreBreakdown,
  analysis: GiftNluAnalysis
): string {
  const highlights: string[] = [];

  if (breakdown.matchedFlavors.length > 0) {
    highlights.push(`tarkibida ${breakdown.matchedFlavors.join(", ").toLowerCase()} ta'mi bor`);
  }

  if (analysis.budget.targetUzs > 0) {
    const cap = analysis.budget.maxUzs > 0 ? analysis.budget.maxUzs : analysis.budget.targetUzs;
    if (prod.price <= cap) {
      const saved = cap - prod.price;
      if (saved >= 25_000) {
        highlights.push(`budjetingizdan ${formatUzs(saved)} tejaladi`);
      } else {
        highlights.push(`${formatShortUzs(cap)} budjetga ayni tushadi`);
      }
    } else {
      highlights.push(`budjetdan ${formatUzs(prod.price - cap)} yuqori, ammo sifatli premium tanlov`);
    }
  } else {
    highlights.push(`${formatUzs(prod.price)} narxda xaridorgir tanlov`);
  }

  if (breakdown.goodWeightFit && prod.weight) {
    highlights.push(`${prod.weight} hajmi ${analysis.guestEstimate?.guests} kishi uchun qulay`);
  } else if (analysis.occasionKey && analysis.occasionKey !== "general_gift") {
    highlights.push(`${analysis.occasionLabel.toLowerCase()} va ${analysis.recipientSpecificLabel.toLowerCase()} mos`);
  } else if (breakdown.matchedAudience) {
    highlights.push(`${analysis.recipientSpecificLabel.toLowerCase()} saralangan`);
  }

  if (breakdown.fastReady && prod.prepTime) {
    highlights.push(`${prod.prepTime}da tayyor bo'ladi`);
  } else if (prod.sellerVerified) {
    highlights.push(`tasdiqlangan ${prod.seller} hamkoridan`);
  }

  return `${prod.category} bo'limidan: ${highlights.slice(0, 3).join(", ")}.`;
}

function buildSmartReply(params: {
  analysis: GiftNluAnalysis;
  recs: GiftAssistantRecommendation[];
  resolvedCategories: string[];
  usedPreviousBudget: boolean;
  isPureGreeting: boolean;
  isHowAreYou: boolean;
  greetingPrefix: string;
  isAskName: boolean;
  isUndecided: boolean;
  isPureThanks: boolean;
  isPureBye: boolean;
  isAboutBot: boolean;
  isOffTopic: boolean;
  isFaqOnly: boolean;
  minCatalogPrice: number;
  maxCatalogPrice: number;
}): { reply: string; orderGuidance: string; quickReplies: string[] } {
  const {
    analysis,
    recs,
    resolvedCategories,
    usedPreviousBudget,
    isPureGreeting,
    isHowAreYou,
    greetingPrefix,
    isAskName,
    isUndecided,
    isPureThanks,
    isPureBye,
    isAboutBot,
    isOffTopic,
    isFaqOnly,
    minCatalogPrice,
    maxCatalogPrice,
  } = params;

  if (isOffTopic) {
    return {
      reply: `Men faqat SweetMarket do'konidagi tort, shokolad, milliy shirinliklar va sovg'a to'plamlarini tanlashda yordam bera olaman. Agar sovg'a yoki bayram shirinligi kerak bo'lsa — kimga, qaysi tadbirga va qancha budjetligini yozing!`,
      orderGuidance:
        "Masalan: «Onamga 200 minggacha tort», «Sevgilimga shokolad» yoki «Do'stimga tug'ilgan kunga sovg'a».",
      quickReplies: [
        "Onam uchun 200 minggacha sovg'a",
        "Eng ko'p sotilganlar",
        "Narxlari qanaqa?",
      ],
    };
  }

  if (isAboutBot) {
    const kb = getKnowledgeBaseStats();
    return {
      reply: `Men SweetMarket’ning avto Sovg'a Maslahatchisiman (${kb.totalParameters.toLocaleString("en-US")}+ kalit so'z va parametrlar asosida ishlayman). Men budjet, tadbir, kim uchunligi, ta'm (shokolad, qulupnay, pista, paxlava...), mehmonlar soni va imlo xatolarini tahlil qilib, real katalogdan eng mos 3–4 ta sovg'ani darhol topib beraman!`,
      orderGuidance:
        "O'zbek (lotin/kirill), rus yoki ingliz tilida yozishingiz mumkin. Masalan: «Singlim 18 ga kirdi, 250 mingga tort» yoki «300k shokolad».",
      quickReplies: [
        "Narxlari qanaqa?",
        "Yetkazib berish qancha vaqt oladi?",
        "Sevgilimga romantik sovg'a 300 ming",
        "1 qatli maxsus AI tort yasash",
      ],
    };
  }

  // Multi-tier polite note
  if (analysis.intents.has("multi_tier")) {
    return {
      reply: `SweetMarket qandolatxonalarida yetkazib berish xavfsizligi va sifatini saqlash uchun faqat 1 qatli (keng va ko'rkam) tortlar tayyorlanadi. Shu sababli sizga katta diametrli 1 qatli ${recs.length} ta eng chiroyli variantni saraladim — mehmonlar soniga bemalol yetadi!`,
      orderGuidance:
        "Keng 1 qatli tortni o'zingiz xohlagan o'lcham, bezak va yozuv bilan «1 qatli maxsus AI tort yasash» studiyasida ham chizdirishingiz mumkin.",
      quickReplies: [
        "1 qatli maxsus AI tort yasash",
        "15 kishiga yetadigan tort",
        "Tort va shokolad birga",
      ],
    };
  }

  if (isAskName) {
    return {
      reply: `Mening ismim — SweetMarket Sovg'a Maslahatchisi! Men sizga budjet, tadbir va ta'mga mos tort, shokolad hamda sovg'a to'plamlarini bir necha soniyada topib beradigan aqlli yordamchiman.`,
      orderGuidance:
        "Kimga va qancha budjetga sovg'a kerakligini yozing — masalan: «Onamga 200 minggacha tort» yoki «Buyurtma qanday bersam bo'ladi?».",
      quickReplies: [
        "Nima qila olasan?",
        "Buyurtma qanday beraman?",
        "Narxlari qanaqa?",
        "200 minggacha sovg'a",
      ],
    };
  }

  if (isHowAreYou) {
    return {
      reply: `${greetingPrefix}Rahmat, juda yaxshiman! O'zingiz yaxshimisiz? Bizda ishlar a'lo — SweetMarket’da bugun ham eng shirin tort, shokolad va sovg'a savatlari tayyor. Sizga kimga yoki qaysi tadbirga sovg'a tanlashda yordam beray? Hozircha eng mashhur ${recs.length} ta tanlovni ko'rib turishingiz mumkin:`,
      orderGuidance:
        "Shunchaki «Singlim 18 ga kirdi, 250 mingga tort» yoki «Buyurtma qanday beraman?» deb yozavering.",
      quickReplies: [
        "Nima olsam ekan?",
        "Buyurtma qanday beraman?",
        "Onam uchun 200 minggacha sovg'a",
        "Eng ko'p sotilganlar",
      ],
    };
  }

  if (isUndecided) {
    return {
      reply: `Xavotir olmang, birga tez tanlaymiz! Menga atigi 2–3 ta narsani yozing — kimga (ona, sevgili, do'st, farzand), qaysi tadbirga va taxminan qancha budjetga. Ungacha esa eng ko'p tanlanayotgan ${recs.length} ta xit sovg'adan boshlab ko'ring:`,
      orderGuidance:
        "Masalan: «Sevgilimga romantik shokolad 300 ming», «Do'stimga 250 minglik boks» yoki «150 minggacha eng yaxshi tort».",
      quickReplies: [
        "Onam uchun 200 minggacha sovg'a",
        "Sevgilimga romantik shokolad 300 ming",
        "Do'stimga tug'ilgan kunga 250 ming",
        "1 qatli maxsus AI tort yasash",
      ],
    };
  }

  if (isPureGreeting) {
    return {
      reply: `Assalomu alaykum! Men SweetMarket’ning tezkor Sovg'a Maslahatchisiman. Kimga, qanday tadbirga va taxminan qancha budjetga sovg'a izlayotganingizni yozing — o'zbek, rus yoki ingliz tilida tushunib, katalogimizdan eng mos variantlarni darhol topib beraman. Hozircha eng mashhur ${recs.length} ta tanlovni ko'ring:`,
      orderGuidance:
        "Masalan: «Onamga tug'ilgan kunga 250 minggacha tort», «Sevgilimga shokolad 300k», yoki «15 kishiga 1 qatli tort» deb yozing.",
      quickReplies: [
        "Onam uchun 200 minggacha sovg'a",
        "Sevgilimga romantik shokolad 300 ming",
        "Do'stimga tug'ilgan kunga 250 ming",
        "1 qatli maxsus AI tort yasash",
      ],
    };
  }

  if (isPureThanks) {
    return {
      reply: `Arzimaydi, xursand bo'ldim! Yaqinlaringizga shirin quvonch ulashishda doim yoningizdamiz. Agar xohlasangiz, quyidagi eng mashhur variantlarni ham ko'rib qo'yishingiz mumkin:`,
      orderGuidance:
        "Yoqqan sovg'ani savatchaga qo'shib, sham yoki tabrik otkritkasi bilan bir tugmada rasmiylashtirishingiz mumkin.",
      quickReplies: [
        "Savatchaga o'tish",
        "Eng ko'p sotilganlar",
        "1 qatli maxsus AI tort yasash",
      ],
    };
  }

  if (isPureBye) {
    return {
      reply: `Xayr, kuningiz shirin va fayzli o'tsin! Istagan paytingiz qaytib keling — budjet va didingizga mos sovg'alarni darhol saralab beraman.`,
      orderGuidance: "Savatchangizda mahsulot bo'lsa, istalgan vaqtda rasmiylashtirishingiz mumkin.",
      quickReplies: ["Eng ko'p sotilganlar", "Savatchaga o'tish"],
    };
  }

  // Direct FAQ answers paired with helpful picks
  if (isFaqOnly) {
    if (analysis.intents.has("faq_delivery")) {
      return {
        reply: `Yetkazib berish Toshkent bo'yicha kuryer orqali amalga oshiriladi. Ko'pchilik tayyor tort va sovg'alar 30–60 daqiqa ichida yetkaziladi (ba'zi hamkorlarda tayyorlanish vaqti mahsulot kartochkasida yozilgan). Tez yetkaziladigan ${recs.length} ta tanlov:`,
        orderGuidance:
          "Buyurtma paytida aniq manzil va qulay vaqtni belgilaysiz; xohlasangiz sovg'ani to'g'ridan-to'g'ri oluvchiga yuborishingiz ham mumkin.",
        quickReplies: [
          "Bugun tez kerak",
          "To'lov usullari qanday?",
          "200 minggacha sovg'a",
        ],
      };
    }
    if (analysis.intents.has("faq_pricing")) {
      const rangeText =
        minCatalogPrice > 0 && maxCatalogPrice > 0
          ? `Hozirgi katalogimizda narxlar ${formatUzs(minCatalogPrice)} dan ${formatUzs(maxCatalogPrice)} gacha.`
          : "Katalogimizda turli budjetga mos mahsulotlar mavjud.";
      return {
        reply: `${rangeText} Sizga har xil narx toifasidan ${recs.length} ta mashhur variantni saralab qo'ydim — aniq budjetingizni yozsangiz (masalan, «200 minggacha»), aynan shunga moslarini topib beraman:`,
        orderGuidance:
          "Masalan: «150 minggacha», «200-350 ming oralig'ida» yoki «eng arzon tortlar» deb yozing.",
        quickReplies: [
          "150 minggacha variantlar",
          "300 minglik sovg'alar",
          "Arzonroq variant bormi?",
          "Chegirma bormi?",
        ],
      };
    }
    if (analysis.intents.has("faq_payment")) {
      return {
        reply: `SweetMarket’da to'lovlar yagona xavfsiz TolovGo tizimi orqali qabul qilinadi: Payme, Click, Uzum Bank, Uzcard va Humo kartalari bilan bir necha soniyada to'lashingiz mumkin.`,
        orderGuidance:
          "Avval yoqqan mahsulotni savatchaga qo'shing, so'ng «Buyurtma berish» tugmasi orqali qulay to'lov turini tanlang.",
        quickReplies: [
          "Yetkazib berish qancha vaqt oladi?",
          "Savatchaga o'tish",
          "300 minglik sovg'a tanla",
        ],
      };
    }
    if (analysis.intents.has("faq_extras")) {
      return {
        reply: `Ha! Buyurtma berishda qo'shimcha bayram bezaklarini qo'shishingiz mumkin: bayram shamlari (8 000 so'm), raqamli sham (12 000 so'm), feyerverk sham (15 000 so'm), tabrik otkritkasi (5 000 so'm) va sovg'abop lenta (10 000 so'm).`,
        orderGuidance:
          "Ushbu qo'shimchalar savatchada yoki mahsulot sahifasida 1 bosishda qo'shiladi.",
        quickReplies: [
          "Tug'ilgan kun uchun tort",
          "Sevgilimga sovg'a savati",
          "1 qatli maxsus AI tort yasash",
        ],
      };
    }
    if (analysis.intents.has("faq_location")) {
      return {
        reply: `SweetMarket — Toshkent bo'ylab tasdiqlangan qandolatxona va restoranlarni birlashtirgan onlayn marketpleys. Buyurtmalar har kuni 08:00 dan 23:00 gacha qabul qilinadi.`,
        orderGuidance:
          "Har bir mahsulot kartochkasida uni tayyorlayotgan hamkor qandolatxona nomi, reytingi va tayyorlanish vaqti ko'rsatilgan.",
        quickReplies: [
          "Eng ko'p sotilganlar",
          "Yetkazib berish qanday?",
          "To'lov usullari qanday?",
        ],
      };
    }
    if (analysis.intents.has("faq_order")) {
      return {
        reply: `Buyurtma berish juda oson: 1) Yoqqan mahsulotda «Savatga qo'shish» ni bosing; 2) Xohlasangiz sham yoki otkritka qo'shing; 3) Manzilni kiritib, TolovGo (Payme / Click / Uzum / Uzcard / Humo) orqali tasdiqlang!`,
        orderGuidance:
          "Agar katalogdan tashqari o'zingiz xohlagan yozuvli yoki dizaynli tort kerak bo'lsa, 1 qatli maxsus AI tort studiyasidan ham foydalanishingiz mumkin.",
        quickReplies: [
          "200 minggacha sovg'a",
          "1 qatli maxsus AI tort yasash",
          "Savatchaga o'tish",
        ],
      };
    }
  }

  // Standard rich recommendation summary
  const introParts: string[] = [];
  if (analysis.detectedAge !== null) {
    introParts.push(`${analysis.detectedAge} yosh`);
  }
  if (analysis.occasionKey && analysis.occasionKey !== "general_gift") {
    introParts.push(`${analysis.occasionLabel}`);
  }
  if (analysis.recipient !== "all") {
    introParts.push(analysis.recipientSpecificLabel.toLowerCase());
  }
  if (analysis.flavors.length > 0) {
    introParts.push(`${analysis.flavors.map((f) => f.label.toLowerCase()).join(" / ")} ta'mida`);
  }
  if (analysis.budget.targetUzs > 0) {
    introParts.push(
      usedPreviousBudget
        ? `yangilangan ${analysis.budget.label} budjetga`
        : `${analysis.budget.label} budjetga`
    );
  }

  let reply = "";
  if (analysis.intents.has("combo") && recs.length >= 2) {
    const pairTotal = recs[0].product.price + recs[1].product.price;
    reply = `Ajoyib kombo! ${
      introParts.length > 0 ? `${introParts.join(", ")} mos ` : ""
    }birga olish uchun ${recs.length} ta uyg'un variantni saraladim (birinchi 2 ta mahsulotni birga olsangiz jami ${formatUzs(pairTotal)}).`;
  } else if (analysis.intents.has("cheaper")) {
    reply = `Hamyonboproq variantlarni saraladim! ${
      introParts.length > 0 ? `${introParts.join(", ")} ` : ""
    }katalogimizdagi eng qulay narx va yuqori sifatli ${recs.length} ta tanlov:`;
  } else if (analysis.intents.has("pricier")) {
    reply = `Yanada hashamatli va premium sovg'alar! ${
      introParts.length > 0 ? `${introParts.join(", ")} ` : ""
    }eng nufuzli ${recs.length} ta tanlov:`;
  } else if (analysis.intents.has("more_options")) {
    reply = `Marhamat, boshqa ${recs.length} ta muqobil variantni topib berdim${
      resolvedCategories.length > 0 ? ` (${resolvedCategories.join(", ")})` : ""
    }:`;
  } else if (analysis.intents.has("bestseller")) {
    reply = `Mijozlarimiz eng ko'p tanlayotgan va yuqori baholangan TOP ${recs.length} ta sovg'a:`;
  } else if (analysis.intents.has("discount")) {
    reply = `Aksiya va maxsus takliflarga e'tibor qaratib, eng foydali ${recs.length} ta variantni saraladim:`;
  } else if (introParts.length > 0) {
    reply = `${introParts.join(", ")} mos katalogimizdan eng yaxshi ${recs.length} ta real variantni tanlab berdim:`;
  } else {
    reply = `So'rovingiz bo'yicha katalogimizdan eng mos ${recs.length} ta sovg'a variantini saraladim:`;
  }

  if (analysis.guestEstimate) {
    reply += ` (${analysis.guestEstimate.tip})`;
  }
  if (analysis.attributes.some((a) => a.key === "sugar_free_light")) {
    reply += ` Eslatma: allergiya yoki tarkib bo'yicha (tuxumsiz, shakarsiz, yong'oqsiz) buyurtmadan oldin mahsulot izohida hamkordan aniqlab olishingiz tavsiya etiladi.`;
  }

  const extrasHint = analysis.occasionExtrasHint || "bayram shamlari, otkritka yoki lenta";
  const orderGuidance =
    recs.length > 0
      ? `Yoqqan mahsulotni «Savatga qo'shish» orqali darhol qo'shishingiz yoki «Mahsulot sahifasi» ga o'tib batafsil ko'rishingiz mumkin. Sovg'ani yanada esda qolarli qilish uchun ${extrasHint} ham qo'shish tavsiya etiladi.`
      : "Aniqroq budjet yoki kategoriya (tort, shokolad, milliy, sovg'a savati) yozing — darhol mos variantlarni topaman.";

  const quickReplies: string[] = [];
  if (!analysis.intents.has("cheaper")) quickReplies.push("Arzonroq variant bormi?");
  if (!analysis.intents.has("combo")) quickReplies.push("Tort va shokolad birga");
  if (analysis.intents.has("more_options") || recs.length >= 3) quickReplies.push("Yana boshqa variantlar");
  if (analysis.suggestCustomAiCake || !analysis.intents.has("custom_ai_cake")) {
    quickReplies.push("1 qatli maxsus AI tort yasash");
  }

  return {
    reply,
    orderGuidance,
    quickReplies: Array.from(new Set(quickReplies)).slice(0, 4),
  };
}

export function getOfflineGiftKbDiagnostics() {
  return getKnowledgeBaseStats();
}

export async function runGiftAssistantSearch(params: {
  ai?: GoogleGenAI | null;
  message: string;
  history?: GiftChatHistoryTurn[];
}): Promise<GiftAssistantResponsePayload> {
  const { message, history = [] } = params;
  const cleanMessage = message.trim();

  const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
  if (!dbReady) {
    throw new GiftDatabaseUnavailableError();
  }
  const db = getDb();

  const [catalogRows, activeCategories, activeRestaurants] = await Promise.all([
    db.select().from(products).where(eq(products.isActive, true)).orderBy(products.id),
    db.select().from(categories).where(eq(categories.isActive, true)).orderBy(categories.sortOrder, categories.id),
    db.select().from(restaurants).where(eq(restaurants.isActive, true)).orderBy(restaurants.id),
  ]);

  const restById = new Map(activeRestaurants.map((r) => [r.id, r]));
  const restByName = new Map(activeRestaurants.map((r) => [r.name.toLowerCase(), r]));

  const storefrontProducts: Array<Product & { salesCount?: number }> = catalogRows.map((p) => {
    const matchedRest =
      (p.restaurantId ? restById.get(p.restaurantId) : undefined) ||
      restByName.get(String(p.seller || "").toLowerCase());
    return {
      id: String(p.id),
      name: p.name,
      category: p.category,
      price: Number(p.price),
      rating: Number(p.rating || 4.8),
      image: p.imageUrl,
      seller: matchedRest?.name || p.seller,
      weight: p.weight,
      prepTime: p.prepTime,
      description: p.description ?? undefined,
      tags: Array.isArray(p.tags) ? p.tags : [],
      stock: Number(p.stock ?? 0),
      salesCount: Number(p.salesCount ?? 0),
      restaurantId: matchedRest?.id ?? p.restaurantId ?? null,
      sellerVerified: Boolean(matchedRest?.isVerified),
      sellerLogoUrl: matchedRest?.logoUrl || null,
      sellerSlug: matchedRest?.slug || null,
      isSpecialOffer: Boolean(p.isSpecialOffer),
      targetGender: normalizeTargetGender(p.targetGender),
      targetRecipients: normalizeTargetRecipients(p.targetRecipients),
    };
  });

  const inStockCatalog = storefrontProducts.filter((p) => (p.stock ?? 1) > 0);
  const candidateCatalog = inStockCatalog.length > 0 ? inStockCatalog : storefrontProducts;
  const categoryNames = activeCategories.map((c) => c.name);

  // 1. Offline 1,700+ parameter NLU analysis + multi-turn context merge
  const currentAnalysis = analyzeGiftMessage(cleanMessage);
  const { analysis, usedPreviousBudget, excludedProductNames } = mergeAnalysisWithHistory(
    currentAnalysis,
    history
  );
  const resolvedCategories = resolveCategoriesAgainstDb(analysis, categoryNames);
  const foldedQuery = foldText(cleanMessage);

  const isPureGreeting =
    currentAnalysis.intents.has("greeting") && !currentAnalysis.hasGiftSignal;
  const isHowAreYou =
    currentAnalysis.intents.has("how_are_you") && !currentAnalysis.hasGiftSignal;
  const isAskName =
    currentAnalysis.intents.has("ask_name") && !currentAnalysis.hasGiftSignal;
  const isUndecided =
    currentAnalysis.intents.has("undecided") && !currentAnalysis.hasGiftSignal;
  const isPureThanks =
    currentAnalysis.intents.has("thanks") && !currentAnalysis.hasGiftSignal;
  const isPureBye =
    currentAnalysis.intents.has("bye") && !currentAnalysis.hasGiftSignal;
  const isAboutBot =
    currentAnalysis.intents.has("about_bot") && !currentAnalysis.hasGiftSignal;
  const isOffTopic =
    currentAnalysis.intents.has("off_topic") && !currentAnalysis.hasGiftSignal;
  const hasFaqIntent =
    currentAnalysis.intents.has("faq_delivery") ||
    currentAnalysis.intents.has("faq_payment") ||
    currentAnalysis.intents.has("faq_pricing") ||
    currentAnalysis.intents.has("faq_order") ||
    currentAnalysis.intents.has("faq_extras") ||
    currentAnalysis.intents.has("faq_location");
  const isFaqOnly = hasFaqIntent && !currentAnalysis.hasGiftSignal;

  const prices = candidateCatalog.map((p) => p.price).filter((n) => n > 0);
  const minCatalogPrice = prices.length > 0 ? Math.min(...prices) : 0;
  const maxCatalogPrice = prices.length > 0 ? Math.max(...prices) : 0;

  // 2. Score every active product
  const scored = candidateCatalog.map((prod) => {
    const breakdown = scoreProduct(prod, analysis, resolvedCategories, foldedQuery);
    // Light penalty for items just mentioned when user asks for "yana variant"
    let adjustedScore = breakdown.total;
    if (excludedProductNames.size > 0) {
      const nameWords = foldText(prod.name).split(/[^a-z0-9]+/).filter((w) => w.length >= 5);
      if (nameWords.length > 0 && nameWords.every((w) => excludedProductNames.has(w))) {
        adjustedScore -= 60;
      }
    }
    return { prod, breakdown, adjustedScore };
  });

  scored.sort((a, b) => b.adjustedScore - a.adjustedScore || a.prod.price - b.prod.price);

  // 3. Select top 3–5 diverse recommendations (or forced multi-category combo)
  const hideProducts = isPureBye || isOffTopic || isAboutBot || isAskName;
  const targetCount = Math.min(hideProducts ? 0 : 4, scored.length);
  const chosen: typeof scored = [];
  const chosenIds = new Set<string>();
  const usedCatCount = new Map<string, number>();

  if (analysis.intents.has("combo") && scored.length >= 2) {
    const distinctCats = new Set<string>();
    for (const item of scored) {
      if (chosen.length >= targetCount) break;
      const catKey = item.prod.category.toLowerCase();
      if (!distinctCats.has(catKey)) {
        distinctCats.add(catKey);
        chosen.push(item);
        chosenIds.add(item.prod.id);
        usedCatCount.set(catKey, 1);
      }
    }
  }

  for (const item of scored) {
    if (chosen.length >= targetCount) break;
    if (chosenIds.has(item.prod.id)) continue;
    const catKey = item.prod.category.toLowerCase();
    const countInCat = usedCatCount.get(catKey) || 0;
    // Encourage variety if user didn't strictly ask for one single category
    const strictlyOneCategory = resolvedCategories.length === 1;
    if (!strictlyOneCategory && countInCat >= 2 && scored.length > targetCount + 1) {
      continue;
    }
    chosen.push(item);
    chosenIds.add(item.prod.id);
    usedCatCount.set(catKey, countInCat + 1);
  }

  // Fill remaining slots if diversity filter left < targetCount
  for (const item of scored) {
    if (chosen.length >= targetCount) break;
    if (chosenIds.has(item.prod.id)) continue;
    chosen.push(item);
    chosenIds.add(item.prod.id);
  }

  const recommendations: GiftAssistantRecommendation[] = chosen.map(({ prod, breakdown }) => ({
    product: prod,
    reason: buildProductReason(prod, breakdown, analysis),
    fitLabel: buildFitLabel(prod, breakdown, analysis),
    withinBudget: breakdown.withinBudget,
  }));

  const understood: GiftAssistantUnderstood = {
    budgetTargetUzs: analysis.budget.targetUzs,
    budgetMinUzs: analysis.budget.minUzs,
    budgetMaxUzs: analysis.budget.maxUzs,
    budgetLabel: analysis.budget.label,
    occasion: analysis.occasionLabel,
    recipient: analysis.recipient,
    recipientLabel: analysis.recipientSpecificLabel,
    gender: analysis.gender,
    categories:
      resolvedCategories.length > 0
        ? resolvedCategories
        : Array.from(new Set(recommendations.map((r) => r.product.category))).slice(0, 3),
    matchedKeywords: currentAnalysis.matchedKeywords,
  };

  const { reply, orderGuidance, quickReplies } = buildSmartReply({
    analysis,
    recs: recommendations,
    resolvedCategories,
    usedPreviousBudget,
    isPureGreeting,
    isHowAreYou,
    greetingPrefix: isPureGreeting
      ? /assalom|alaykum|aleykum|alekum/.test(foldedQuery)
        ? "Va alaykum assalom! "
        : "Salom! "
      : "",
    isAskName,
    isUndecided,
    isPureThanks,
    isPureBye,
    isAboutBot,
    isOffTopic,
    isFaqOnly,
    minCatalogPrice,
    maxCatalogPrice,
  });

  return {
    understood,
    reply,
    orderGuidance,
    recommendations,
    quickReplies,
    suggestCustomAiCake: analysis.suggestCustomAiCake,
  };
}
