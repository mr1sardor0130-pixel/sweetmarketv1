import { GoogleGenAI, Type } from "@google/genai";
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

function buildFallbackReason(
  prod: Product,
  budgetTargetUzs: number,
  occasion: string,
  recipientLabel: string
): string {
  const parts: string[] = [];
  if (budgetTargetUzs > 0) {
    if (prod.price <= budgetTargetUzs) {
      parts.push(
        `${budgetTargetUzs.toLocaleString()} so'mlik budjetingiz doirasida (${prod.price.toLocaleString()} so'm)`
      );
    } else {
      const diff = prod.price - budgetTargetUzs;
      parts.push(`budjetingizdan ${diff.toLocaleString()} so'm farq bilan premium variant`);
    }
  } else {
    parts.push(`${prod.price.toLocaleString()} so'mlik xaridorgir tanlov`);
  }
  if (occasion) {
    parts.push(`${occasion.toLowerCase()} va ${recipientLabel.toLowerCase()} uchun mos`);
  }
  return `${prod.category} bo'limidan ${parts.join(" — ")}.`;
}

function buildFitLabel(prod: Product, budgetTargetUzs: number): string {
  if (budgetTargetUzs > 0) {
    if (prod.price <= budgetTargetUzs && prod.price >= budgetTargetUzs * 0.65) {
      return "Budjetga ayni mos";
    }
    if (prod.price < budgetTargetUzs * 0.65) {
      return "Tejamkor tanlov";
    }
    if (prod.price <= budgetTargetUzs * 1.25) {
      return "Premium yaqin variant";
    }
  }
  if (prod.isSpecialOffer) return "Maxsus taklif";
  if (Number(prod.rating) >= 4.9) return "Eng yuqori baho";
  return "Sovg'abop tanlov";
}

function scoreCatalogProduct(
  prod: Product,
  understood: GiftAssistantUnderstood,
  queryLower: string
): number {
  let score = Number(prod.rating || 4.5) * 10;
  if (prod.stock !== undefined && prod.stock <= 0) score -= 500;
  if (prod.isSpecialOffer) score += 12;

  const targetCategoriesLower = understood.categories.map((c) => c.trim().toLowerCase());
  if (targetCategoriesLower.includes(prod.category.trim().toLowerCase())) {
    score += 45;
  }

  const genderFilter = normalizeGiftGenderFilter(understood.gender);
  const recipientFilter = normalizeSingleRecipient(understood.recipient);
  if (
    matchesGiftAudience(
      {
        targetGender: prod.targetGender,
        targetRecipients: prod.targetRecipients,
      },
      genderFilter,
      recipientFilter
    )
  ) {
    score += 30;
  }

  if (understood.budgetTargetUzs > 0) {
    const budget = understood.budgetTargetUzs;
    if (prod.price <= budget) {
      // Closer to target budget without exceeding gets higher score
      const ratio = prod.price / budget;
      score += 40 + ratio * 35;
    } else if (prod.price <= budget * 1.25) {
      score += 20;
    } else {
      score -= Math.min(80, Math.round((prod.price - budget) / 10000));
    }
  }

  const haystack = `${prod.name} ${prod.category} ${prod.description || ""} ${(prod.tags || []).join(" ")}`.toLowerCase();
  const keywords = queryLower.split(/\s+/).filter((w) => w.length >= 3);
  for (const kw of keywords) {
    if (haystack.includes(kw)) score += 8;
  }

  return score;
}

export async function runGiftAssistantSearch(params: {
  ai: GoogleGenAI;
  message: string;
  history?: GiftChatHistoryTurn[];
}): Promise<GiftAssistantResponsePayload> {
  const { ai, message, history = [] } = params;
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

  const storefrontProducts: Product[] = catalogRows.map((p) => {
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
  const productMap = new Map(candidateCatalog.map((p) => [p.id, p]));

  const categoryNames = activeCategories.map((c) => c.name);
  const compactCatalogForAi = candidateCatalog.map((p) => ({
    id: Number(p.id),
    name: p.name,
    category: p.category,
    priceUzs: p.price,
    seller: p.seller,
    weight: p.weight || "",
    prepTime: p.prepTime || "",
    tags: p.tags || [],
    targetGender: p.targetGender || "unisex",
    targetRecipients: p.targetRecipients || ["all"],
    rating: p.rating,
    isSpecialOffer: Boolean(p.isSpecialOffer),
    description: (p.description || "").slice(0, 140),
  }));

  const recentHistory = history
    .slice(-6)
    .map((h) => `${h.role === "user" ? "Mijoz" : "Maslahatchi"}: ${String(h.text || "").slice(0, 260)}`)
    .join("\n");

  const systemInstruction = `Siz SweetMarket onlayn qandolat va sovg'alar do'konining "AI Sovg'a Maslahatchisi"siz.
Vazifangiz: mijoz so'rovini o'zbek tilida (lotin yozuvida) chuqur tushunish, katalogdan REAL mahsulotlarni tanlash va 3-5 ta eng mos variantni tavsiya qilish.

QAT'IY QOIDALAR:
1. Faqat quyida berilgan KATALOG ro'yxatidagi mavjud productId lardan foydalaning. Yangi mahsulot yoki narx to'qib chiqarmang!
2. Agar katalogda kamida 3 ta mahsulot bo'lsa, albatta 3 tadan 5 tagacha mahsulot tavsiya qiling (budjetga eng yaqin, mos kategoriya va sovg'a oluvchiga mos variantlarni tanlang; agar ayni budjetdagi mahsulotlar kam bo'lsa, budjetga eng yaqin eng yaxshi muqobil variantlarni ham qo'shib izohlang).
3. Budjetni aniq hisoblang: "300 ming" = 300000, "200k" = 200000, "500 mingacha" -> budgetMaxUzs: 500000.
4. Sovg'a oluvchi kodlari (recipient): "all", "lover", "parents", "family", "friend", "kids".
5. Jins kodlari (gender): "all", "female", "male", "kids", "unisex".
6. Tortlar haqida gapirganda faqat 1 qatli (single-tier) tortlarni nazarda tuting, hech qachon 2+ qatli tort tavsiya qilmang.
7. Javob samimiy, aniq, foydali va xaridga yo'naltirilgan bo'lsin ("Mahsulot sahifasiga o'tish" yoki "Savatga qo'shish" amallariga undang).`;

  const userPrompt = `${recentHistory ? `OLDINGI SUHBAT:\n${recentHistory}\n\n` : ""}MIJOZNING JORIY XABARI:
"${cleanMessage}"

FAOL KATEGORIYALAR: ${JSON.stringify(categoryNames)}

SWEETMARKET KATALOGI (${compactCatalogForAi.length} ta mahsulot):
${JSON.stringify(compactCatalogForAi)}

Iltimos:
1) Budjet, tadbir (occasion), kim uchunligi (recipient/gender) va mos kategoriyalarni aniqlang.
2) Katalogdan 3–5 ta eng mos productId ni tanlab, har biri uchun qisqa asosli izoh (reason) va qisqa yorliq (fitLabel) yozing.
3) Buyurtma berish bo'yicha qisqa ko'rsatma (orderGuidance) va 2–4 ta keyingi tezkor savol (quickReplies) qaytaring.`;

  const response = await ai.models.generateContent({
    model: "gemini-4-hydrogen",
    contents: userPrompt,
    config: {
      systemInstruction,
      responseMimeType: "application/json",
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          understood: {
            type: Type.OBJECT,
            properties: {
              budgetTargetUzs: { type: Type.INTEGER },
              budgetMinUzs: { type: Type.INTEGER },
              budgetMaxUzs: { type: Type.INTEGER },
              budgetLabel: { type: Type.STRING },
              occasion: { type: Type.STRING },
              recipient: { type: Type.STRING },
              recipientLabel: { type: Type.STRING },
              gender: { type: Type.STRING },
              categories: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
            },
            required: [
              "budgetTargetUzs",
              "budgetMinUzs",
              "budgetMaxUzs",
              "budgetLabel",
              "occasion",
              "recipient",
              "recipientLabel",
              "gender",
              "categories",
            ],
          },
          reply: { type: Type.STRING },
          orderGuidance: { type: Type.STRING },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                productId: { type: Type.INTEGER },
                reason: { type: Type.STRING },
                fitLabel: { type: Type.STRING },
              },
              required: ["productId", "reason", "fitLabel"],
            },
          },
          quickReplies: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          suggestCustomAiCake: { type: Type.BOOLEAN },
        },
        required: [
          "understood",
          "reply",
          "orderGuidance",
          "recommendations",
          "quickReplies",
          "suggestCustomAiCake",
        ],
      },
    },
  });

  const rawText = (response.text || "").trim();
  if (!rawText) {
    throw new Error("AI bo'sh javob qaytardi.");
  }

  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error("AI javobini tahlil qilib bo'lmadi.");
    }
    parsed = JSON.parse(jsonMatch[0]);
  }

  const rawUnderstood = parsed.understood || {};
  const budgetTargetUzs = Math.max(0, Math.round(Number(rawUnderstood.budgetTargetUzs || 0)));
  const budgetMinUzs = Math.max(0, Math.round(Number(rawUnderstood.budgetMinUzs || 0)));
  const budgetMaxUzs = Math.max(0, Math.round(Number(rawUnderstood.budgetMaxUzs || budgetTargetUzs)));

  const validCategorySet = new Set(categoryNames.map((c) => c.toLowerCase()));
  const matchedCategories = Array.isArray(rawUnderstood.categories)
    ? Array.from(
        new Set<string>(
          rawUnderstood.categories
            .map((c: unknown) => String(c || "").trim())
            .filter((c: string) => c && (validCategorySet.size === 0 || validCategorySet.has(c.toLowerCase())))
        )
      )
    : [];

  const understood: GiftAssistantUnderstood = {
    budgetTargetUzs,
    budgetMinUzs,
    budgetMaxUzs,
    budgetLabel:
      String(rawUnderstood.budgetLabel || "").trim() ||
      (budgetTargetUzs > 0 ? `~${budgetTargetUzs.toLocaleString()} so'm` : "Belgilanmagan"),
    occasion: String(rawUnderstood.occasion || "Sovg'a").trim() || "Sovg'a",
    recipient: normalizeSingleRecipient(rawUnderstood.recipient),
    recipientLabel: String(rawUnderstood.recipientLabel || "Yaqin inson uchun").trim() || "Yaqin inson uchun",
    gender: normalizeGiftGenderFilter(rawUnderstood.gender),
    categories: matchedCategories.length > 0 ? matchedCategories : categoryNames.slice(0, 3),
  };

  // Validate AI-picked product IDs against PostgreSQL catalog
  const selectedIds = new Set<string>();
  const verifiedRecs: GiftAssistantRecommendation[] = [];

  if (Array.isArray(parsed.recommendations)) {
    for (const item of parsed.recommendations) {
      const idStr = String(item?.productId ?? "");
      const prod = productMap.get(idStr);
      if (!prod || selectedIds.has(idStr)) continue;
      selectedIds.add(idStr);
      const effectiveCap = budgetMaxUzs > 0 ? budgetMaxUzs : budgetTargetUzs;
      verifiedRecs.push({
        product: prod,
        reason:
          String(item?.reason || "").trim() ||
          buildFallbackReason(prod, budgetTargetUzs, understood.occasion, understood.recipientLabel),
        fitLabel: String(item?.fitLabel || "").trim() || buildFitLabel(prod, budgetTargetUzs),
        withinBudget: effectiveCap > 0 ? prod.price <= effectiveCap * 1.05 : true,
      });
      if (verifiedRecs.length >= 5) break;
    }
  }

  // Ensure 3–5 curated options whenever catalog has >= 3 active products
  const minRequired = Math.min(3, candidateCatalog.length);
  if (verifiedRecs.length < minRequired) {
    const queryLower = cleanMessage.toLowerCase();
    const rankedRemaining = candidateCatalog
      .filter((p) => !selectedIds.has(p.id))
      .sort((a, b) => scoreCatalogProduct(b, understood, queryLower) - scoreCatalogProduct(a, understood, queryLower));

    for (const prod of rankedRemaining) {
      if (verifiedRecs.length >= Math.min(4, candidateCatalog.length)) break;
      selectedIds.add(prod.id);
      const effectiveCap = budgetMaxUzs > 0 ? budgetMaxUzs : budgetTargetUzs;
      verifiedRecs.push({
        product: prod,
        reason: buildFallbackReason(prod, budgetTargetUzs, understood.occasion, understood.recipientLabel),
        fitLabel: buildFitLabel(prod, budgetTargetUzs),
        withinBudget: effectiveCap > 0 ? prod.price <= effectiveCap * 1.05 : true,
      });
    }
  }

  const quickReplies = Array.isArray(parsed.quickReplies)
    ? parsed.quickReplies
        .map((q: unknown) => String(q || "").trim())
        .filter(Boolean)
        .slice(0, 4)
    : [];

  return {
    understood,
    reply:
      String(parsed.reply || "").trim() ||
      `So'rovingiz bo'yicha katalogimizdan eng mos ${verifiedRecs.length} ta variantni saraladim.`,
    orderGuidance:
      String(parsed.orderGuidance || "").trim() ||
      "Yoqqan mahsulotning sahifasiga o'tib batafsil ko'ring, xohlasangiz sham yoki tabrik yozuvi qo'shib bir tugmada buyurtma bering.",
    recommendations: verifiedRecs.slice(0, 5),
    quickReplies:
      quickReplies.length > 0
        ? quickReplies
        : ["Arzonroq variant bormi?", "Tort va shokolad birga", "1 qatli maxsus AI tort yasash"],
    suggestCustomAiCake: Boolean(parsed.suggestCustomAiCake),
  };
}
