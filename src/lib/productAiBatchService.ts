import crypto from "crypto";
import fs from "fs/promises";
import path from "path";
import { GoogleGenAI, Type } from "@google/genai";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { mediaFiles } from "../db/schema.ts";
import { isBlobConfigured, uploadImageToBlob } from "./blob.ts";
import { normalizeTargetGender, normalizeTargetRecipients } from "./cakeRules.ts";
import { MAX_MONEY_UZS } from "./security.ts";

export interface ParsedUzbekCaptionResult {
  name: string;
  partnerPrice: number | null;
  weight: string;
  category: string;
  notes: string;
  variantPrices: number[];
}

export interface AiProductAnalysisResult {
  name: string;
  category: string;
  weight: string;
  prepTime: string;
  description: string;
  tags: string[];
  targetGender: "unisex" | "female" | "male" | "kids";
  targetRecipients: string[];
  partnerPrice: number | null;
  usedGemini: boolean;
}

export interface BatchParsedProductDraft {
  name: string;
  category: string;
  partnerPrice: number | null;
  weight: string;
  prepTime: string;
  description: string;
  tags: string[];
  rawSource: string;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function generateGeminiContentWithFallback(
  ai: GoogleGenAI,
  payload: Omit<Parameters<GoogleGenAI["models"]["generateContent"]>[0], "model">
) {
  const candidates = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
  let lastErr: unknown = null;
  for (const model of candidates) {
    try {
      const reqPromise = ai.models.generateContent({ ...payload, model });
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error(`Gemini timeout (${model})`)), 18000)
      );
      return await Promise.race([reqPromise, timeoutPromise]);
    } catch (err: any) {
      lastErr = err;
      const msg = String(err?.message || "");
      if (!/404|NOT_FOUND|no longer available|not found|timeout/i.test(msg)) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function cleanUzbekQuotes(text: string): string {
  return text.replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"');
}

function roundToThousand(val: number): number {
  return Math.max(1000, Math.round(val));
}

function isAllowedRemoteAssetUrl(url: string): boolean {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:") return false;
    const host = u.hostname.toLowerCase();
    if (
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "0.0.0.0" ||
      host.startsWith("10.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
      host.endsWith(".local") ||
      host.endsWith(".internal")
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function loadImageInputToBuffer(params: {
  imageBase64?: string | null;
  imageUrl?: string | null;
  mimeType?: string | null;
}): Promise<{ base64: string; mime: string } | null> {
  if (typeof params.imageBase64 === "string" && params.imageBase64.trim()) {
    const raw = params.imageBase64.trim();
    if (raw.includes("base64,")) {
      const [meta, b64] = raw.split("base64,");
      const m = /^data:([^;]+);/i.exec(meta);
      return { base64: b64, mime: m?.[1] || params.mimeType || "image/jpeg" };
    }
    return { base64: raw, mime: params.mimeType || "image/jpeg" };
  }

  const cleanUrl = typeof params.imageUrl === "string" ? params.imageUrl.trim() : "";
  if (!cleanUrl) return null;

  if (cleanUrl.startsWith("data:") && cleanUrl.includes("base64,")) {
    const [meta, b64] = cleanUrl.split("base64,");
    const m = /^data:([^;]+);/i.exec(meta);
    return { base64: b64, mime: m?.[1] || "image/jpeg" };
  }

  if (cleanUrl.startsWith("/src/assets/") || cleanUrl.startsWith("/assets/")) {
    const rel = cleanUrl.replace(/^\/+/, "");
    const absPath = path.resolve(process.cwd(), rel);
    if (!absPath.startsWith(process.cwd())) return null;
    try {
      const buf = await fs.readFile(absPath);
      const ext = absPath.toLowerCase().endsWith(".png")
        ? "image/png"
        : absPath.toLowerCase().endsWith(".webp")
        ? "image/webp"
        : "image/jpeg";
      return { base64: buf.toString("base64"), mime: ext };
    } catch {
      return null;
    }
  }

  if (cleanUrl.startsWith("https://") && isAllowedRemoteAssetUrl(cleanUrl)) {
    try {
      const res = await fetch(cleanUrl, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return null;
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > 8 * 1024 * 1024) return null;
      const ct = (res.headers.get("content-type") || "image/jpeg").split(";")[0].trim();
      return {
        base64: buf.toString("base64"),
        mime: ct.startsWith("image/") ? ct : "image/jpeg",
      };
    } catch {
      return null;
    }
  }

  return null;
}

/**
 * Parses an explicit price entry typed by a partner/admin in the price prompt step.
 * Supports: "115 ming", "115000", "115", "115k", "1.2 mln", "115 000 so'm"
 */
export function parseUzbekExplicitPrice(raw: string): number | null {
  const cleaned = cleanUzbekQuotes(String(raw || "")).toLowerCase().trim();
  if (!cleaned) return null;

  const mlnMatch = /(\d+(?:[.,]\d+)?)\s*(?:mln|million|m\b)/i.exec(cleaned);
  if (mlnMatch) {
    const val = Math.round(Number(mlnMatch[1].replace(",", ".")) * 1_000_000);
    if (val >= 1000 && val <= MAX_MONEY_UZS) return val;
  }

  const mingMatch = /(\d+(?:[.,]\d+)?)\s*(?:ming(?:lik)?|k\b|тыс)/i.exec(cleaned);
  if (mingMatch) {
    const val = Math.round(Number(mingMatch[1].replace(",", ".")) * 1000);
    if (val >= 1000 && val <= MAX_MONEY_UZS) return val;
  }

  const digitsOnly = Number(cleaned.replace(/[^\d]/g, ""));
  if (!Number.isFinite(digitsOnly) || digitsOnly <= 0) return null;
  // Shorthand like "115" or "250" -> 115,000 or 250,000
  if (digitsOnly >= 5 && digitsOnly <= 2500) {
    const scaled = digitsOnly * 1000;
    return scaled <= MAX_MONEY_UZS ? scaled : null;
  }
  if (digitsOnly >= 1000 && digitsOnly <= MAX_MONEY_UZS) {
    return Math.round(digitsOnly);
  }
  return null;
}

/**
 * Parses freeform Uzbek product caption from Telegram/WhatsApp forwards, e.g.:
 * - "115 ming 19 smlik Banan va snikrs nachinkali"
 * - "60 ming bento tortlar"
 * - "To'y torti 650 ming 40 smlik diametri"
 * - "Trayfl 40-35-20-15 minglik"
 */
export function parseUzbekProductCaption(
  rawCaption: string,
  allowedCategories: string[] = ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"]
): ParsedUzbekCaptionResult {
  const original = cleanUzbekQuotes(String(rawCaption || "")).trim();
  if (!original) {
    return {
      name: "",
      partnerPrice: null,
      weight: "1.0 kg",
      category: allowedCategories[0] || "Tortlar",
      notes: "",
      variantPrices: [],
    };
  }

  let working = original
    .replace(/\[[^\]]*(?:rasm|video|stiker|audio|file)[^\]]*\]/gi, " ")
    .replace(/^[^\n]*orqali uzatilgan\s*$/gim, " ")
    .replace(/\r/g, " ")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  let partnerPrice: number | null = null;
  const variantPrices: number[] = [];

  // 1. Multi-price pattern like "40-35-20-15 minglik" or "40/35/20 ming"
  const multiPriceRe = /((?:\d+\s*[-–/]\s*){1,5}\d+)\s*(?:ming(?:lik)?|k\b|so'm|som)?/i;
  const multiMatch = multiPriceRe.exec(working);
  if (multiMatch && /ming/i.test(multiMatch[0])) {
    const nums = multiMatch[1]
      .split(/[-–/]/)
      .map((x) => Number(x.trim()))
      .filter((n) => Number.isFinite(n) && n >= 3 && n <= 2500)
      .map((n) => n * 1000);
    if (nums.length >= 2) {
      variantPrices.push(...nums);
      partnerPrice = nums[0];
      working = (working.slice(0, multiMatch.index) + " " + working.slice(multiMatch.index + multiMatch[0].length)).trim();
    }
  }

  // 2. Million shorthand ("1.2 mln")
  if (partnerPrice === null) {
    const mlnRe = /(\d+(?:[.,]\d+)?)\s*(?:mln|million)\b(?:lik)?/i;
    const m = mlnRe.exec(working);
    if (m) {
      const val = Math.round(Number(m[1].replace(",", ".")) * 1_000_000);
      if (val >= 1000 && val <= MAX_MONEY_UZS) {
        partnerPrice = val;
        working = (working.slice(0, m.index) + " " + working.slice(m.index + m[0].length)).trim();
      }
    }
  }

  // 3. Thousand shorthand ("115 ming", "200 minglik", "115k")
  if (partnerPrice === null) {
    const mingRe = /(\d+(?:[.,]\d+)?)\s*(?:ming(?:lik)?|k\b|тыс(?:\.?))/i;
    const m = mingRe.exec(working);
    if (m) {
      const val = roundToThousand(Number(m[1].replace(",", ".")) * 1000);
      if (val >= 1000 && val <= MAX_MONEY_UZS) {
        partnerPrice = val;
        working = (working.slice(0, m.index) + " " + working.slice(m.index + m[0].length)).trim();
      }
    }
  }

  // 4. Explicit large sum ("150 000", "250000 so'm")
  if (partnerPrice === null) {
    const bigSumRe = /(\d{2,3}(?:[\s.,]\d{3})+|\d{5,8})\s*(?:so'm|som|uzs)?/i;
    const m = bigSumRe.exec(working);
    if (m) {
      const val = Number(m[1].replace(/[^\d]/g, ""));
      if (Number.isFinite(val) && val >= 5000 && val <= MAX_MONEY_UZS) {
        partnerPrice = Math.round(val);
        working = (working.slice(0, m.index) + " " + working.slice(m.index + m[0].length)).trim();
      }
    }
  }

  // 5. Extract size/weight ("24-24 smlik", "40 smlik diametri", "19 sm", "1.5 kg", "500 gr")
  let weight = "";
  const sqSmMatch = /(\d{1,3})\s*[-×x*]\s*(\d{1,3})\s*(?:sm(?:lik)?|cm)\b(?:\s*diametr(?:i|lik)?)?/i.exec(working);
  if (sqSmMatch) {
    weight = `${sqSmMatch[1]}×${sqSmMatch[2]} sm`;
    working = (working.slice(0, sqSmMatch.index) + " " + working.slice(sqSmMatch.index + sqSmMatch[0].length)).trim();
  } else {
    const diamMatch = /(\d{1,3}(?:[.,]\d+)?)\s*(?:sm(?:lik)?|cm)\b(?:\s*(diametr(?:i|lik)?))?/i.exec(working);
    if (diamMatch) {
      weight = diamMatch[2] ? `${diamMatch[1]} sm diametr` : `${diamMatch[1]} sm`;
      working = (working.slice(0, diamMatch.index) + " " + working.slice(diamMatch.index + diamMatch[0].length)).trim();
    } else {
      const kgMatch = /(\d+(?:[.,]\d+)?)\s*(kg|kilo|gr|gramm|g|dona|ta)\b/i.exec(working);
      if (kgMatch) {
        weight = `${kgMatch[1].replace(",", ".")} ${kgMatch[2].toLowerCase()}`;
        working = (working.slice(0, kgMatch.index) + " " + working.slice(kgMatch.index + kgMatch[0].length)).trim();
      }
    }
  }

  // Detect bento weight default
  if (!weight && /bento/i.test(original)) {
    weight = "Bento (~450 g)";
  }
  if (!weight && /trayfl|trifle/i.test(original)) {
    weight = "1 porsiya";
  }

  // Clean leftover name text
  let name = working
    .replace(/\b(?:diametri|nachinkali)\b(?=\s*$)/i, (m) => m) // keep meaningful adjectives like nachinkali inside name
    .replace(/^[-–:,.\s]+|[-–:,.\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Capitalize first character nicely if name exists
  if (name) {
    name = name.charAt(0).toUpperCase() + name.slice(1);
  }

  // Infer category
  const lower = original.toLowerCase();
  let category = allowedCategories.find((c) => c.toLowerCase() === "tortlar") || allowedCategories[0] || "Tortlar";
  if (/shokolad|truffle|ganash|praline|dubay/i.test(lower)) {
    const c = allowedCategories.find((x) => /shokolad/i.test(x));
    if (c) category = c;
  } else if (/paxlava|chak|halva|somsa|holva|milliy/i.test(lower)) {
    const c = allowedCategories.find((x) => /milliy/i.test(x));
    if (c) category = c;
  } else if (/savat|box|boks|to'plam|toplam|sovg/i.test(lower)) {
    const c = allowedCategories.find((x) => /sovg/i.test(x));
    if (c) category = c;
  }

  const notes =
    variantPrices.length > 1
      ? `Variant narxlari: ${variantPrices.map((v) => `${(v / 1000).toFixed(0)} ming`).join(" / ")} so'm`
      : "";

  return {
    name: name.slice(0, 120),
    partnerPrice,
    weight: weight || "1.0 kg",
    category,
    notes,
    variantPrices,
  };
}

/**
 * Uses Gemini Vision/Text to analyze an uploaded product photo + optional Uzbek caption,
 * returning structured product details ready for Admin Panel or Telegram Bot auto-fill.
 */
export async function analyzeProductPhotoOrCaptionWithAi(params: {
  imageUrl?: string | null;
  imageBase64?: string | null;
  mimeType?: string | null;
  caption?: string | null;
  categoryNames?: string[];
}): Promise<AiProductAnalysisResult> {
  const categoryNames =
    Array.isArray(params.categoryNames) && params.categoryNames.length > 0
      ? params.categoryNames
      : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"];

  const parsedCaption = parseUzbekProductCaption(params.caption || "", categoryNames);
  const fallbackName =
    parsedCaption.name ||
    (parsedCaption.weight && parsedCaption.weight !== "1.0 kg"
      ? `Maxsus Shirinlik (${parsedCaption.weight})`
      : "Yangi Pishiriq Mahsuloti");

  const fallbackResult: AiProductAnalysisResult = {
    name: fallbackName,
    category: parsedCaption.category,
    weight: parsedCaption.weight || "1.0 kg",
    prepTime: /to'y|toy|marosim|40 sm/i.test(params.caption || "") ? "3–5 soat" : "45 daqiqa",
    description: parsedCaption.notes || "",
    tags: ["Halol", "Yangi pishirilgan"],
    targetGender: "unisex",
    targetRecipients: ["all"],
    partnerPrice: parsedCaption.partnerPrice,
    usedGemini: false,
  };

  const ai = getGeminiClient();
  if (!ai) {
    return fallbackResult;
  }

  const imgData = await loadImageInputToBuffer({
    imageUrl: params.imageUrl,
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
  });

  if (!imgData && !(params.caption || "").trim()) {
    return fallbackResult;
  }

  try {
    const promptParts: Array<any> = [];
    if (imgData) {
      promptParts.push({
        inlineData: {
          data: imgData.base64,
          mimeType: imgData.mime,
        },
      });
    }

    promptParts.push({
      text: [
        `Siz O'zbekistondagi SweetMarket qandolatchilik bozori katalog menejerisiz.`,
        `Rasm va/yoki hamkor yuborgan qisqa izoh asosida katalog kartochkasini o'zbek tilida chiroyli to'ldiring.`,
        params.caption ? `Hamkor yozgan matn: "${cleanUzbekQuotes(params.caption).slice(0, 400)}"` : "",
        parsedCaption.partnerPrice
          ? `Matndan aniqlangan narx: ${parsedCaption.partnerPrice} so'm.`
          : "",
        `Mavjud kategoriyalar: ${categoryNames.join(", ")}.`,
        `Qoidalar:`,
        `- name: mijozga yoqadigan aniq o'zbekcha mahsulot nomi (masalan: "Banan va Snikersli Shokoladli Tort", "Mevali Bento Tort", "Trayfl Assorti" — agar rasm ko'rinsa rasmga qarab ta'mi/ko'rinishini aniqlang, narxni nomga qo'shmang).`,
        `- category: faqat yuqoridagi ro'yxatdan eng mosini tanlang.`,
        `- weight: matnda sm/kg bo'lsa o'shani qoldiring (masalan "${parsedCaption.weight}"), bo'lmasa rasmdan taxminiy vazn/o'lcham yozing (masalan "1.2 kg" yoki "450 g (Bento)").`,
        `- prepTime: tayyorlash vaqti (oddiy tort "45 daqiqa", katta to'y torti "4 soat").`,
        `- description: 1-2 ta qisqa, ishtaha ochuvchi o'zbekcha jumla (ta'm, krem va bezak haqida).`,
        `- tags: 2-4 ta qisqa teg (masalan ["Shokoladli", "Banan", "Halol"]).`,
        `- targetGender: "unisex" | "female" | "male" | "kids".`,
        `- targetRecipients: ["all"] yoki ["kids","lover","parents","friend","colleague","family"] dan moslari.`,
        `- partnerPrice: agar matnda narx bo'lsa butun son so'mda (masalan 115 ming -> 115000), bo'lmasa 0.`,
      ]
        .filter(Boolean)
        .join("\n"),
    });

    const response = await generateGeminiContentWithFallback(ai, {
      contents: [{ role: "user", parts: promptParts }],
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            name: { type: Type.STRING },
            category: { type: Type.STRING },
            weight: { type: Type.STRING },
            prepTime: { type: Type.STRING },
            description: { type: Type.STRING },
            tags: { type: Type.ARRAY, items: { type: Type.STRING } },
            targetGender: { type: Type.STRING },
            targetRecipients: { type: Type.ARRAY, items: { type: Type.STRING } },
            partnerPrice: { type: Type.INTEGER },
          },
          required: [
            "name",
            "category",
            "weight",
            "prepTime",
            "description",
            "tags",
            "targetGender",
            "targetRecipients",
            "partnerPrice",
          ],
        },
      },
    });

    const rawJson = JSON.parse(response.text || "{}");
    const matchedCat =
      categoryNames.find((c) => c.toLowerCase() === String(rawJson.category || "").trim().toLowerCase()) ||
      parsedCaption.category;

    const aiPrice =
      Number.isInteger(Number(rawJson.partnerPrice)) &&
      Number(rawJson.partnerPrice) >= 5000 &&
      Number(rawJson.partnerPrice) <= MAX_MONEY_UZS
        ? Number(rawJson.partnerPrice)
        : null;

    const aiName = String(rawJson.name || "").trim().slice(0, 120);
    const cleanWeight =
      parsedCaption.weight && parsedCaption.weight !== "1.0 kg"
        ? parsedCaption.weight
        : String(rawJson.weight || parsedCaption.weight || "1.0 kg").trim().slice(0, 40);

    return {
      name: parsedCaption.name && parsedCaption.name.length >= 6 ? parsedCaption.name : aiName || fallbackResult.name,
      category: matchedCat,
      weight: cleanWeight,
      prepTime: String(rawJson.prepTime || fallbackResult.prepTime).trim().slice(0, 40),
      description: [parsedCaption.notes, String(rawJson.description || "").trim()]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 500),
      tags: Array.isArray(rawJson.tags)
        ? rawJson.tags.map((t: unknown) => String(t).trim()).filter(Boolean).slice(0, 5)
        : fallbackResult.tags,
      targetGender: normalizeTargetGender(rawJson.targetGender),
      targetRecipients: normalizeTargetRecipients(rawJson.targetRecipients),
      partnerPrice: parsedCaption.partnerPrice ?? aiPrice,
      usedGemini: true,
    };
  } catch (err) {
    console.warn("[AI Product Analyze] Gemini fallback:", err);
    return fallbackResult;
  }
}

/**
 * Parses copied Telegram/WhatsApp chat messages (or plain multi-line lists) into batch product rows.
 */
export async function parseBulkTelegramOrCsvText(params: {
  rawText: string;
  categoryNames?: string[];
}): Promise<{ items: BatchParsedProductDraft[]; usedGemini: boolean }> {
  const categoryNames =
    Array.isArray(params.categoryNames) && params.categoryNames.length > 0
      ? params.categoryNames
      : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"];

  const rawText = cleanUzbekQuotes(String(params.rawText || "")).trim().slice(0, 20000);
  if (!rawText) return { items: [], usedGemini: false };

  // Split by WhatsApp/Telegram timestamp headers "[13/12/2026 09:12] Name:" or blank lines
  const timestampSplit = rawText.split(/(?=\[\d{1,2}[./-]\d{1,2}[./-]\d{2,4}[^\]]*\])/g);
  const rawChunks =
    timestampSplit.length > 1
      ? timestampSplit
      : rawText.split(/\n{2,}/g);

  const parsedItems: BatchParsedProductDraft[] = [];

  for (const chunk of rawChunks) {
    // Strip "[13/12/2026 09:12] Umida Bultakova:" header and forwarded notes
    const cleanedBlock = chunk
      .replace(/^\[\d{1,2}[./-]\d{1,2}[./-]\d{2,4}[^\]]*\][^:\n]*:\s*/gim, "")
      .replace(/^[^\n]*orqali uzatilgan\s*$/gim, "")
      .replace(/\[[^\]]*(?:rasm|video|stiker|audio|file)[^\]]*\]/gi, "")
      .trim();

    if (!cleanedBlock) continue;
    // Skip pure conversation chatter without price or product hint
    if (
      cleanedBlock.length < 40 &&
      !/\d+\s*(?:ming|mln|sm|kg|k\b|so'm)|\d{5,}/i.test(cleanedBlock)
    ) {
      continue;
    }

    const parsed = parseUzbekProductCaption(cleanedBlock, categoryNames);
    if (!parsed.partnerPrice && !parsed.name) continue;

    parsedItems.push({
      name:
        parsed.name ||
        (parsed.weight && parsed.weight !== "1.0 kg"
          ? `Maxsus Tort (${parsed.weight})`
          : parsed.partnerPrice
          ? `Maxsus Shirinlik (${Math.round(parsed.partnerPrice / 1000)} minglik)`
          : "Yangi Mahsulot"),
      category: parsed.category,
      partnerPrice: parsed.partnerPrice,
      weight: parsed.weight,
      prepTime: /to'y|toy|marosim|40 sm/i.test(cleanedBlock) ? "4 soat" : "45 daqiqa",
      description: parsed.notes,
      tags: ["Halol", "Yangi pishirilgan"],
      rawSource: cleanedBlock.slice(0, 160),
    });
  }

  // If rawText had lines without blank-line gaps (one product per line), try line-by-line
  if (parsedItems.length === 0) {
    for (const line of rawText.split("\n")) {
      const l = line.trim();
      if (!l || l.length < 5) continue;
      const parsed = parseUzbekProductCaption(l, categoryNames);
      if (parsed.partnerPrice || parsed.name.length >= 4) {
        parsedItems.push({
          name: parsed.name || `Yangi Shirinlik`,
          category: parsed.category,
          partnerPrice: parsed.partnerPrice,
          weight: parsed.weight,
          prepTime: "45 daqiqa",
          description: parsed.notes,
          tags: ["Halol", "Yangi pishirilgan"],
          rawSource: l.slice(0, 160),
        });
      }
    }
  }

  // Refine ambiguous names using Gemini if available (while keeping regex prices intact)
  const ai = getGeminiClient();
  if (ai && parsedItems.length > 0 && parsedItems.length <= 40) {
    try {
      const response = await generateGeminiContentWithFallback(ai, {
        contents: [
          `Quyidagi Telegram/WhatsApp matnidan olingan mahsulotlar ro'yxatini tartibga soling. Narxlarni o'zgartirmang, faqat nom, kategoriya, o'lcham va qisqa tavsifni tozalang.`,
          `Kategoriyalar: ${categoryNames.join(", ")}.`,
          `Kirish: ${JSON.stringify(
            parsedItems.map((it, idx) => ({
              idx,
              raw: it.rawSource,
              parsedName: it.name,
              price: it.partnerPrice,
              weight: it.weight,
            }))
          )}`,
        ].join("\n"),
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              refined: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    idx: { type: Type.INTEGER },
                    name: { type: Type.STRING },
                    category: { type: Type.STRING },
                    weight: { type: Type.STRING },
                    description: { type: Type.STRING },
                  },
                  required: ["idx", "name", "category", "weight", "description"],
                },
              },
            },
            required: ["refined"],
          },
        },
      });
      const json = JSON.parse(response.text || "{}");
      if (Array.isArray(json.refined)) {
        for (const r of json.refined) {
          const item = parsedItems[Number(r.idx)];
          if (!item) continue;
          if (typeof r.name === "string" && r.name.trim()) {
            item.name = r.name.trim().slice(0, 120);
          }
          const matchedCat = categoryNames.find(
            (c) => c.toLowerCase() === String(r.category || "").trim().toLowerCase()
          );
          if (matchedCat) item.category = matchedCat;
          if (typeof r.weight === "string" && r.weight.trim()) {
            item.weight = r.weight.trim().slice(0, 40);
          }
          if (typeof r.description === "string" && r.description.trim() && !item.description) {
            item.description = r.description.trim().slice(0, 300);
          }
        }
        return { items: parsedItems, usedGemini: true };
      }
    } catch (err) {
      console.warn("[Bulk Text AI Refine] fallback:", err);
    }
  }

  return { items: parsedItems, usedGemini: false };
}

/**
 * Replaces a noisy kitchen/home background with a luxury commercial bakery studio surface
 * while preserving the original dessert design, uploaded cleanly to Vercel Blob.
 */
export async function polishProductPhotoStudio(params: {
  imageUrl?: string | null;
  imageBase64?: string | null;
  mimeType?: string | null;
  productNameHint?: string | null;
  userId?: number | null;
}): Promise<{
  imageUrl: string;
  providerUsed: string;
  modelUsed: string;
  storedInBlob: boolean;
}> {
  const sourceImg = await loadImageInputToBuffer({
    imageUrl: params.imageUrl,
    imageBase64: params.imageBase64,
    mimeType: params.mimeType,
  });

  if (!sourceImg) {
    throw new Error("Yaxshilash uchun asosiy rasm topilmadi yoki yuklab bo'lmadi.");
  }

  // Step 1: Describe the exact dessert via Gemini Vision so both img2img and re-render stay faithful
  let cakeDescription = params.productNameHint?.trim()
    ? `artisanal cake or pastry (${params.productNameHint.trim()})`
    : "artisanal decorated celebration cake or dessert";

  const ai = getGeminiClient();
  if (ai) {
    try {
      const visionRes = await generateGeminiContentWithFallback(ai, {
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { data: sourceImg.base64, mimeType: sourceImg.mime } },
              {
                text: `Describe ONLY the cake/pastry/sweets shown in this photo in 2 concise English sentences for a studio product photo editor: exact shape, tiers, frosting color and texture, toppings, fruits/chocolate/piping/decorations, and any topper/text. Ignore the messy background completely.`,
              },
            ],
          },
        ],
      });
      if (visionRes.text && visionRes.text.trim().length > 12) {
        cakeDescription = visionRes.text.trim().slice(0, 420);
      }
    } catch (err) {
      console.warn("[Studio Polish] Gemini vision describe skipped:", err);
    }
  }

  const editPrompt = [
    `Keep the exact cake/dessert (${cakeDescription}) completely unchanged in shape, colors, toppings, decorations, and frosting details.`,
    `Remove the messy background completely and place the cake on a clean luxury cream travertine marble pedestal stand over a soft warm neutral patisserie studio backdrop with gentle softbox lighting, crisp shadows, shallow depth of field, commercial food catalog photography, no text watermarks.`,
  ].join(" ");

  const runwareKey = (process.env.RUNWARE_API_KEY || "").trim();
  const openAiKey = (process.env.OPENAI_API_KEY || "").trim();
  const stabilityKey = (process.env.STABILITY_API_KEY || "").trim();
  const falKey = (process.env.FAL_KEY || "").trim();
  const hfToken = (process.env.HF_TOKEN || "").trim();

  if (!runwareKey && !openAiKey && !stabilityKey && !falKey && !hfToken) {
    throw new Error(
      "AI fon yaxshilash uchun serverda rasm provayderi kaliti (OPENAI_API_KEY, RUNWARE_API_KEY, STABILITY_API_KEY, FAL_KEY yoki HF_TOKEN) sozlanmagan."
    );
  }

  type Attempt = {
    name: string;
    run: () => Promise<{ base64: string; mime: string; model: string }>;
  };
  const attempts: Attempt[] = [];

  if (openAiKey) {
    attempts.push({
      name: "OpenAI Image Edit",
      run: async () => {
        const buf = Buffer.from(sourceImg.base64, "base64");
        const ext = sourceImg.mime.includes("png") ? "png" : sourceImg.mime.includes("webp") ? "webp" : "jpg";
        const form = new FormData();
        form.append("model", "gpt-image-1");
        form.append("prompt", editPrompt);
        form.append("size", "1024x1024");
        form.append("image", new Blob([buf], { type: sourceImg.mime }), `source.${ext}`);

        const res = await fetch("https://api.openai.com/v1/images/edits", {
          method: "POST",
          headers: { Authorization: `Bearer ${openAiKey}` },
          body: form,
          signal: AbortSignal.timeout(55000),
        });
        const json: any = await res.json().catch(() => ({}));
        const b64 = json?.data?.[0]?.b64_json;
        if (!res.ok || !b64) {
          throw new Error(json?.error?.message || `OpenAI edit HTTP ${res.status}`);
        }
        return { base64: b64, mime: "image/png", model: "gpt-image-1" };
      },
    });
  }

  if (runwareKey) {
    attempts.push({
      name: "Runware Studio Img2Img",
      run: async () => {
        const rwModel = (process.env.RUNWARE_MODEL || "").trim() || "runware:100@1";
        const dataUri = `data:${sourceImg.mime};base64,${sourceImg.base64}`;
        const res = await fetch("https://api.runware.ai/v1", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${runwareKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            {
              taskType: "imageInference",
              taskUUID: crypto.randomUUID(),
              model: rwModel,
              positivePrompt: editPrompt,
              seedImage: dataUri,
              strength: 0.56,
              width: 1024,
              height: 1024,
              numberResults: 1,
              outputType: "base64Data",
              outputFormat: "JPG",
            },
          ]),
          signal: AbortSignal.timeout(50000),
        });
        const json: any = await res.json().catch(() => ({}));
        if (!res.ok || (Array.isArray(json?.errors) && json.errors.length > 0)) {
          throw new Error(json?.errors?.[0]?.message || `Runware HTTP ${res.status}`);
        }
        const item = Array.isArray(json?.data) ? json.data[0] : null;
        if (typeof item?.imageBase64Data === "string" && item.imageBase64Data) {
          return { base64: item.imageBase64Data, mime: "image/jpeg", model: rwModel };
        }
        if (typeof item?.imageURL === "string" && isAllowedRemoteAssetUrl(item.imageURL)) {
          const r = await fetch(item.imageURL, { signal: AbortSignal.timeout(20000) });
          const b = Buffer.from(await r.arrayBuffer());
          return { base64: b.toString("base64"), mime: "image/jpeg", model: rwModel };
        }
        throw new Error("Runware bo'sh rasm qaytardi");
      },
    });
  }

  if (stabilityKey) {
    attempts.push({
      name: "Stability AI Img2Img",
      run: async () => {
        const buf = Buffer.from(sourceImg.base64, "base64");
        const form = new FormData();
        form.append("prompt", editPrompt);
        form.append("mode", "image-to-image");
        form.append("strength", "0.55");
        form.append("output_format", "jpeg");
        form.append("image", new Blob([buf], { type: sourceImg.mime }), "source.jpg");

        const res = await fetch("https://api.stability.ai/v2beta/stable-image/generate/sd3", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stabilityKey}`,
            Accept: "application/json",
          },
          body: form,
          signal: AbortSignal.timeout(50000),
        });
        const json: any = await res.json().catch(() => ({}));
        if (!res.ok || !json?.image) {
          throw new Error(json?.message || json?.errors?.[0] || `Stability HTTP ${res.status}`);
        }
        return { base64: json.image, mime: "image/jpeg", model: "sd3-img2img" };
      },
    });
  }

  if (falKey) {
    attempts.push({
      name: "fal.ai Studio",
      run: async () => {
        const res = await fetch("https://fal.run/fal-ai/flux/schnell", {
          method: "POST",
          headers: {
            Authorization: `Key ${falKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt: editPrompt, image_size: "square_hd" }),
          signal: AbortSignal.timeout(45000),
        });
        const json: any = await res.json().catch(() => ({}));
        const imgUrl = json?.images?.[0]?.url;
        if (!res.ok || !imgUrl || !isAllowedRemoteAssetUrl(String(imgUrl))) {
          throw new Error(json?.detail || `fal.ai HTTP ${res.status}`);
        }
        const dl = await fetch(imgUrl, { signal: AbortSignal.timeout(25000) });
        const b = Buffer.from(await dl.arrayBuffer());
        return { base64: b.toString("base64"), mime: "image/png", model: "fal-ai/flux/schnell" };
      },
    });
  }

  if (hfToken) {
    attempts.push({
      name: "Hugging Face Studio",
      run: async () => {
        const res = await fetch("https://router.huggingface.co/hf-inference/models/black-forest-labs/FLUX.1-schnell", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken}`,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({ inputs: editPrompt }),
          signal: AbortSignal.timeout(45000),
        });
        if (!res.ok) throw new Error(`Hugging Face HTTP ${res.status}`);
        const b = Buffer.from(await res.arrayBuffer());
        return {
          base64: b.toString("base64"),
          mime: res.headers.get("content-type") || "image/png",
          model: "FLUX.1-schnell",
        };
      },
    });
  }

  const errs: string[] = [];
  let result: { base64: string; mime: string; model: string; provider: string } | null = null;
  for (const att of attempts) {
    try {
      const r = await att.run();
      if (r.base64) {
        result = { ...r, provider: att.name };
        break;
      }
    } catch (err: any) {
      errs.push(`${att.name}: ${err?.message || "xatolik"}`);
    }
  }

  if (!result) {
    throw new Error(`Studio fonini yaxshilab bo'lmadi (${errs.join(" | ")})`);
  }

  let finalUrl = `data:${result.mime};base64,${result.base64}`;
  let storedInBlob = false;
  if (isBlobConfigured()) {
    const ext = result.mime.includes("jpeg") ? "jpg" : "png";
    const uploaded = await uploadImageToBlob({
      dataBase64: result.base64,
      contentType: result.mime,
      originalName: `studio-product-${Date.now()}.${ext}`,
      purpose: "product",
    });
    finalUrl = uploaded.url;
    storedInBlob = true;

    if (isDatabaseConfigured()) {
      try {
        await ensureDatabaseReady();
        const db = getDb();
        await db.insert(mediaFiles).values({
          userId: params.userId && params.userId > 0 ? params.userId : null,
          fileName: `studio-product-${Date.now()}.${ext}`,
          contentType: result.mime,
          sizeBytes: uploaded.sizeBytes,
          blobUrl: uploaded.url,
          blobPathname: uploaded.pathname,
          purpose: "product",
        });
      } catch {
        // Non-critical media log
      }
    }
  }

  return {
    imageUrl: finalUrl,
    providerUsed: result.provider,
    modelUsed: result.model,
    storedInBlob,
  };
}
