import crypto from "crypto";
import { and, eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { aiCakes, auditLogs, mediaFiles, restaurants, users } from "../db/schema.ts";
import { estimateAdvisoryCakePriceAndMatchRestaurant } from "./aiCakeMatcher.ts";
import { getEnvAdminTelegramIds } from "./auth.ts";
import { isBlobConfigured, uploadImageToBlob } from "./blob.ts";
import { isSafeExternalHttpsUrl } from "./security.ts";
import {
  computeBirthdayExtrasSummary,
  GIFT_RECIPIENT_OPTIONS,
  normalizeSingleRecipient,
  normalizeTargetGender,
  sanitizeBirthdayExtraIds,
  validateConfectioneryPrompt,
} from "./cakeRules.ts";
import {
  escapeTelegramHtml,
  isTelegramConfigured,
  resolveTelegramPhotoUrl,
  sendTelegramPhoto,
} from "./telegramHelpers.ts";

export class ImageProviderMissingError extends Error {
  code = "IMAGE_PROVIDER_KEY_REQUIRED";
  constructor() {
    super(
      "Rasm yaratish modeli ulanmagan. RUNWARE_API_KEY, STABILITY_API_KEY, HF_TOKEN, FAL_KEY yoki OPENAI_API_KEY ni .env da sozlang."
    );
  }
}

export class InvalidCakePromptError extends Error {
  statusCode = 400;
  code = "INVALID_CONFECTIONERY_PROMPT";
  constructor(message: string) {
    super(message);
  }
}

export function detectImageProvider(): string | null {
  const configured: string[] = [];
  if ((process.env.RUNWARE_API_KEY || "").trim()) {
    configured.push("Runware.ai (FLUX.1)");
  }
  if ((process.env.STABILITY_API_KEY || "").trim()) {
    configured.push("Stability AI (Stable Image Core)");
  }
  if ((process.env.HF_TOKEN || "").trim()) {
    configured.push("Hugging Face (FLUX.1)");
  }
  if ((process.env.FAL_KEY || "").trim()) {
    configured.push("fal.ai (FLUX.1)");
  }
  if ((process.env.OPENAI_API_KEY || "").trim()) {
    configured.push("OpenAI (GPT Image)");
  }
  if (!configured.length) return null;
  if (configured.length === 1) return configured[0];
  return `${configured[0]} (+${configured.length - 1} zaxira)`;
}

export interface GenerateAiCakeParams {
  flavor: string;
  size: string;
  topping: string;
  occasion: string;
  cakeCategory?: string;
  targetGender?: string;
  targetRecipient?: string;
  heightCm?: number | null;
  widthCm?: number | null;
  cakeShape?: string | null;
  filling?: string | null;
  sweetnessLevel?: string | null;
  customPrompt?: string;
  inscriptionText?: string;
  inscriptionColor?: string | null;
  birthdayExtras?: string[];
  model?: string;
  userId?: number | null;
  referenceImageUrl?: string | null;
  preferredRestaurantId?: number | null;
}

export async function generateAiCakeAndSave(params: GenerateAiCakeParams) {
  const flavor = String(params.flavor || "Shokoladli").trim().slice(0, 80) || "Shokoladli";
  const topping = String(params.topping || "Mevali va Oltin").trim().slice(0, 120) || "Mevali va Oltin";
  const occasion = String(params.occasion || "Bayramona tantana").trim().slice(0, 100) || "Bayramona tantana";
  const filling =
    typeof params.filling === "string" && params.filling.trim()
      ? params.filling.trim().slice(0, 80)
      : null;
  const sweetnessLevel =
    typeof params.sweetnessLevel === "string" && params.sweetnessLevel.trim()
      ? params.sweetnessLevel.trim().slice(0, 40)
      : null;
  const inscriptionColor =
    typeof params.inscriptionColor === "string" && params.inscriptionColor.trim()
      ? params.inscriptionColor.trim().slice(0, 40)
      : "Oq krem";

  const validation = validateConfectioneryPrompt({
    category: params.cakeCategory,
    size: params.size,
    customPrompt: params.customPrompt,
    inscriptionText: params.inscriptionText,
    heightCm: params.heightCm,
    widthCm: params.widthCm,
    cakeShape: params.cakeShape,
  });
  if (!validation.ok) {
    throw new InvalidCakePromptError(validation.error);
  }

  const { cleanCategory, cleanSize, cleanPrompt, cleanInscription, heightCm, widthCm, cakeShape } =
    validation;
  const cleanExtras = sanitizeBirthdayExtraIds(params.birthdayExtras);
  const targetGender = normalizeTargetGender(params.targetGender);
  const targetRecipient = normalizeSingleRecipient(params.targetRecipient);
  const recipientMeta = GIFT_RECIPIENT_OPTIONS.find((r) => r.id === targetRecipient);

  const allowedModels = [
    "black-forest-labs/FLUX.1-schnell",
    "black-forest-labs/FLUX.1-dev",
    "gpt-image-2.5-flare",
  ] as const;
  const requestedModel = allowedModels.includes(params.model as any)
    ? (params.model as (typeof allowedModels)[number])
    : "black-forest-labs/FLUX.1-schnell";

  const runwareKey = (process.env.RUNWARE_API_KEY || "").trim();
  const stabilityKey = (process.env.STABILITY_API_KEY || "").trim();
  const hfToken = (process.env.HF_TOKEN || "").trim();
  const falKey = (process.env.FAL_KEY || "").trim();
  const openAiKey = (process.env.OPENAI_API_KEY || "").trim();

  if (!runwareKey && !stabilityKey && !hfToken && !falKey && !openAiKey) {
    throw new ImageProviderMissingError();
  }

  const shapeEn =
    cakeShape === "To'rtburchak"
      ? "rectangular slab"
      : cakeShape === "Yurakcha"
      ? "heart-shaped"
      : "round";

  const isVeryWide = Boolean(heightCm && widthCm && widthCm / heightCm >= 3.0);
  const dimensionEn =
    heightCm && widthCm
      ? isVeryWide
        ? `extra-wide low-profile flat ${shapeEn} cake (${widthCm} cm wide, shallow ${heightCm} cm height, wide broad horizontal flat top, low single-story cake sitting directly on a wide flat plate)`
        : `single-story flat-top ${shapeEn} cake (${widthCm} cm wide, ${heightCm} cm tall, uniform one-story cylinder sitting directly on a flat plate)`
      : `single-story flat-top ${shapeEn} cake (${cleanSize}, one horizontal cake body on a flat plate)`;

  const subjectLine =
    cleanCategory === "Savat shirinliklari"
      ? "Luxury commercial patisserie food photography of a beautifully arranged gourmet sweet gift basket filled ONLY with artisan chocolates, macarons, pralines, pastries, and confectionery sweets."
      : cleanCategory === "Shirinliklar"
      ? "Luxury commercial patisserie food photography of an elegant bakery assortment box of artisan pastries, macarons, eclairs, tartlets, and fine confectionery sweets."
      : `Luxury commercial patisserie food photography, high-angle 45-degree view of ONE ${dimensionEn}.`;

  const colorEn =
    inscriptionColor === "Shokolad"
      ? "dark chocolate"
      : inscriptionColor === "Oltin"
      ? "metallic gold"
      : inscriptionColor === "Pushti"
      ? "rose pink"
      : "crisp white";

  const inscriptionPromptLine = cleanInscription
    ? `Prominently piped ${colorEn} buttercream celebration greeting inscription clearly readable on the smooth flat top frosting reading "${cleanInscription}".`
    : "Clean smooth decorated frosting top with zero text or letters.";

  const genderStyleCue =
    targetGender === "female"
      ? "Delicate feminine patisserie aesthetic, soft pastel buttercream tones, fresh berries, and subtle edible floral accents."
      : targetGender === "male"
      ? "Refined masculine luxury patisserie aesthetic, rich dark chocolate ganache, brushed gold leaf accents, architectural minimal geometry."
      : targetGender === "kids"
      ? "Playful joyful colorful patisserie aesthetic, cheerful rainbow buttercream swirls and fun edible candy sprinkles."
      : "";

  const recipientStyleCue =
    targetRecipient === "lover"
      ? "Romantic gift presentation with soft rose petals or delicate heart motif."
      : targetRecipient === "parents"
      ? "Dignified warm classic family honor aesthetic with cream silk piping and gold accents."
      : targetRecipient === "family"
      ? "Generous warm family celebration centerpiece."
      : targetRecipient === "friend"
      ? "Modern stylish gift presentation."
      : targetRecipient === "kids"
      ? "Whimsical kid-friendly joyful birthday cake styling."
      : "";

  const promptText = [
    subjectLine,
    `Confectionery patisserie photography (${cleanCategory}).`,
    `Flavor profile: ${flavor}${filling ? `, inner filling ${filling}` : ""}.`,
    `Decoration & topping style: ${topping}.`,
    `Occasion theme: ${occasion}${recipientMeta && recipientMeta.id !== "all" ? ` (Gift for ${recipientMeta.label})` : ""}.`,
    genderStyleCue,
    recipientStyleCue,
    cleanPrompt ? `Edible pastry design details: ${cleanPrompt}.` : "",
    inscriptionPromptLine,
    `Presented on a clean ceramic platter over a warm walnut or cream marble table, soft bakery studio lighting, sharp edible frosting texture, photorealistic, ultra detailed.`,
  ]
    .filter(Boolean)
    .join(" ");

  let generatedBase64: string | null = null;
  let generatedMime = "image/png";
  let modelUsed: string = requestedModel;
  let providerUsed = "";

  type ProviderAttempt = {
    name: string;
    run: () => Promise<{ base64: string; mime: string; model: string }>;
  };

  const providers: ProviderAttempt[] = [];

  if (runwareKey) {
    providers.push({
      name: "Runware.ai",
      run: async () => {
        const customRunwareModel = (process.env.RUNWARE_MODEL || "").trim();
        const rwModel =
          customRunwareModel ||
          (requestedModel === "black-forest-labs/FLUX.1-dev"
            ? "runware:101@1"
            : "runware:100@1");
        const taskUUID = crypto.randomUUID();
        const rwRes = await fetch("https://api.runware.ai/v1", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${runwareKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify([
            {
              taskType: "imageInference",
              taskUUID,
              model: rwModel,
              positivePrompt: promptText,
              width: 1024,
              height: 1024,
              numberResults: 1,
              outputType: "base64Data",
              outputFormat: "JPG",
            },
          ]),
          signal: AbortSignal.timeout(45000),
        });
        const rwJson: any = await rwRes.json().catch(() => ({}));
        if (!rwRes.ok || (Array.isArray(rwJson?.errors) && rwJson.errors.length > 0)) {
          const errMsg =
            rwJson?.errors?.[0]?.message ||
            rwJson?.message ||
            `Runware API error (HTTP ${rwRes.status})`;
          throw new Error(errMsg);
        }
        const item = Array.isArray(rwJson?.data) ? rwJson.data[0] : null;
        if (typeof item?.imageBase64Data === "string" && item.imageBase64Data.length > 0) {
          return {
            base64: item.imageBase64Data,
            mime: "image/jpeg",
            model: rwModel,
          };
        }
        if (typeof item?.imageDataURI === "string" && item.imageDataURI.includes("base64,")) {
          const [meta, b64] = item.imageDataURI.split("base64,");
          const mimeMatch = meta.match(/^data:([^;]+);/i);
          return {
            base64: b64,
            mime: mimeMatch?.[1] || "image/jpeg",
            model: rwModel,
          };
        }
        if (typeof item?.imageURL === "string" && isSafeExternalHttpsUrl(item.imageURL)) {
          const imgFetch = await fetch(item.imageURL, {
            redirect: "error",
            signal: AbortSignal.timeout(25000),
          });
          if (!imgFetch.ok) {
            throw new Error(`Runware rasmni yuklab bo'lmadi (HTTP ${imgFetch.status})`);
          }
          const buf = await imgFetch.arrayBuffer();
          return {
            base64: Buffer.from(buf).toString("base64"),
            mime: imgFetch.headers.get("content-type") || "image/jpeg",
            model: rwModel,
          };
        }
        throw new Error("Runware API rasm ma'lumotini qaytarmadi");
      },
    });
  }

  if (stabilityKey) {
    providers.push({
      name: "Stability AI",
      run: async () => {
        const formData = new FormData();
        formData.append("prompt", promptText);
        formData.append("output_format", "jpeg");
        formData.append("aspect_ratio", "1:1");

        const stabRes = await fetch("https://api.stability.ai/v2beta/stable-image/generate/core", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stabilityKey}`,
            Accept: "application/json",
          },
          body: formData,
          signal: AbortSignal.timeout(45000),
        });
        const stabJson: any = await stabRes.json().catch(() => ({}));
        if (!stabRes.ok || !stabJson?.image) {
          throw new Error(
            stabJson?.message || stabJson?.errors?.[0] || `Stability AI error (HTTP ${stabRes.status})`
          );
        }
        return {
          base64: stabJson.image,
          mime: "image/jpeg",
          model: "stability-ai/stable-image-core",
        };
      },
    });
  }

  if (hfToken) {
    providers.push({
      name: "Hugging Face",
      run: async () => {
        const hfModel =
          requestedModel === "black-forest-labs/FLUX.1-dev"
            ? "black-forest-labs/FLUX.1-dev"
            : "black-forest-labs/FLUX.1-schnell";

        const hfRes = await fetch(`https://router.huggingface.co/hf-inference/models/${hfModel}`, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${hfToken}`,
            "Content-Type": "application/json",
            Accept: "image/png",
          },
          body: JSON.stringify({ inputs: promptText }),
          signal: AbortSignal.timeout(45000),
        });
        if (!hfRes.ok) {
          const errText = await hfRes.text().catch(() => "");
          throw new Error(`Hugging Face xatosi (${hfRes.status}): ${errText.slice(0, 140)}`);
        }
        const arrayBuf = await hfRes.arrayBuffer();
        return {
          base64: Buffer.from(arrayBuf).toString("base64"),
          mime: hfRes.headers.get("content-type") || "image/png",
          model: hfModel,
        };
      },
    });
  }

  if (falKey) {
    providers.push({
      name: "fal.ai",
      run: async () => {
        const falRes = await fetch("https://fal.run/fal-ai/flux/schnell", {
          method: "POST",
          headers: {
            Authorization: `Key ${falKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ prompt: promptText, image_size: "square_hd" }),
          signal: AbortSignal.timeout(45000),
        });
        const falJson: any = await falRes.json().catch(() => ({}));
        const imgUrl = falJson?.images?.[0]?.url;
        if (!falRes.ok || !imgUrl || !isSafeExternalHttpsUrl(String(imgUrl))) {
          throw new Error(falJson?.detail || `fal.ai error (HTTP ${falRes.status})`);
        }
        const imgFetch = await fetch(imgUrl, {
          redirect: "error",
          signal: AbortSignal.timeout(25000),
        });
        const buf = await imgFetch.arrayBuffer();
        return {
          base64: Buffer.from(buf).toString("base64"),
          mime: imgFetch.headers.get("content-type") || "image/png",
          model: "fal-ai/flux/schnell",
        };
      },
    });
  }

  if (openAiKey) {
    providers.push({
      name: "OpenAI",
      run: async () => {
        const oaRes = await fetch("https://api.openai.com/v1/images/generations", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${openAiKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ model: "gpt-image-1", prompt: promptText, size: "1024x1024" }),
          signal: AbortSignal.timeout(45000),
        });
        const oaJson: any = await oaRes.json().catch(() => ({}));
        const b64 = oaJson?.data?.[0]?.b64_json;
        if (!oaRes.ok || !b64) {
          throw new Error(oaJson?.error?.message || `OpenAI image error (HTTP ${oaRes.status})`);
        }
        return {
          base64: b64,
          mime: "image/png",
          model: "gpt-image-1",
        };
      },
    });
  }

  const providerErrors: string[] = [];
  for (const provider of providers) {
    try {
      const result = await provider.run();
      if (result.base64) {
        generatedBase64 = result.base64;
        generatedMime = result.mime;
        modelUsed = result.model;
        providerUsed = provider.name;
        break;
      }
    } catch (err: any) {
      const msg = err?.message || "Noma'lum xatolik";
      providerErrors.push(`${provider.name}: ${msg}`);
      console.warn(`[AI Cake] ${provider.name} muvaffaqiyatsiz (${msg}), keyingi provayderga o'tilmoqda...`);
    }
  }

  if (!generatedBase64 && providerErrors.length > 0) {
    throw new Error(`Rasm yaratib bo'lmadi (${providerErrors.join(" | ")})`);
  }

  if (!generatedBase64) {
    throw new Error(
      "Rasm generatori javob qaytarmadi. Iltimos, boshqa tavsif bilan qayta urinib ko'ring."
    );
  }

  let finalImageUrl = `data:${generatedMime};base64,${generatedBase64}`;
  let savedBlobInfo: { url: string; pathname: string; sizeBytes: number } | null = null;

  if (isBlobConfigured()) {
    const ext = generatedMime.includes("jpeg") ? "jpg" : "png";
    const uploaded = await uploadImageToBlob({
      dataBase64: generatedBase64,
      contentType: generatedMime,
      originalName: `ai-cake-${Date.now()}.${ext}`,
      purpose: "custom_cake",
    });
    finalImageUrl = uploaded.url;
    savedBlobInfo = {
      url: uploaded.url,
      pathname: uploaded.pathname,
      sizeBytes: uploaded.sizeBytes,
    };
  }

  const dbReady = isDatabaseConfigured() ? await ensureDatabaseReady() : false;
  const db = dbReady ? getDb() : null;
  const allRestaurants = db
    ? await db
        .select()
        .from(restaurants)
        .where(
          and(
            eq(restaurants.isActive, true),
            eq(restaurants.isAcceptingOrders, true),
            eq(restaurants.acceptsCustomAiCakes, true)
          )
        )
        .orderBy(restaurants.id)
    : [];

  const advisory = await estimateAdvisoryCakePriceAndMatchRestaurant(
    {
      flavor,
      size: cleanSize,
      topping,
      occasion,
      customPrompt: cleanPrompt,
      heightCm,
      widthCm,
      cakeShape,
      filling,
      sweetnessLevel,
    },
    allRestaurants
  );
  const preferredId =
    params.preferredRestaurantId && Number.isInteger(Number(params.preferredRestaurantId))
      ? Number(params.preferredRestaurantId)
      : null;
  const preferredRest = preferredId
    ? allRestaurants.find((r) => r.id === preferredId) || null
    : null;
  const matchedRestaurant =
    preferredRest || allRestaurants.find((r) => r.id === advisory.matchedRestaurantId) || null;
  const effectiveMatchReason = preferredRest
    ? `Siz tanlagan hamkor: ${preferredRest.name} (AI tort tayyorlash rejimi faol, kamida ${Math.max(
        3,
        Number(preferredRest.customDeliveryHoursMin ?? 3)
      )} soatda tayyorlaydi).`
    : advisory.aiMatchReason;

  const cleanReferenceImageUrl =
    typeof params.referenceImageUrl === "string" &&
    params.referenceImageUrl.trim().startsWith("https://")
      ? params.referenceImageUrl.trim().slice(0, 600)
      : null;

  const extrasSummary = computeBirthdayExtrasSummary(cleanExtras);
  const aiTextNote = `${providerUsed} (${modelUsed}): ${cleanCategory} · ${flavor}, ${cleanSize}, ${topping}`;
  let savedCake: any = {
    flavor,
    size: cleanSize,
    heightCm,
    widthCm,
    cakeShape,
    filling,
    sweetnessLevel,
    topping,
    cakeCategory: cleanCategory,
    targetGender,
    targetRecipient,
    prompt: cleanPrompt || promptText,
    occasion,
    inscriptionText: cleanInscription || null,
    inscriptionColor: cleanInscription ? inscriptionColor : null,
    birthdayExtras: cleanExtras,
    birthdayExtrasJson: cleanExtras,
    aiModel: modelUsed,
    aiDescription: aiTextNote,
    imageUrl: finalImageUrl,
    referenceImageUrl: cleanReferenceImageUrl,
    price: 0,
    estimatedMinPrice: advisory.estimatedMinPrice + extrasSummary.totalAmount,
    estimatedMaxPrice: advisory.estimatedMaxPrice + extrasSummary.totalAmount,
    matchedRestaurantId: matchedRestaurant?.id ?? null,
    matchedRestaurantName: matchedRestaurant?.name ?? null,
    aiMatchReason: effectiveMatchReason,
    ownerQuotedPrice: null,
    quoteStatus: "generated",
    status: "generated",
  };

  if (dbReady && db) {
    const cleanUserId = params.userId && params.userId > 0 ? params.userId : null;

    if (savedBlobInfo) {
      await db.insert(mediaFiles).values({
        userId: cleanUserId,
        fileName: `ai-cake-${Date.now()}.png`,
        contentType: generatedMime,
        sizeBytes: savedBlobInfo.sizeBytes,
        blobUrl: savedBlobInfo.url,
        blobPathname: savedBlobInfo.pathname,
        purpose: "custom_cake",
      });
    }

    const inserted = await db
      .insert(aiCakes)
      .values({
        userId: cleanUserId,
        flavor,
        size: cleanSize,
        heightCm: heightCm ?? 10,
        widthCm: widthCm ?? 28,
        cakeShape,
        filling,
        sweetnessLevel,
        topping,
        cakeCategory: cleanCategory,
        targetGender,
        targetRecipient,
        prompt: cleanPrompt || null,
        occasion,
        inscriptionText: cleanInscription || null,
        inscriptionColor: cleanInscription ? inscriptionColor : null,
        birthdayExtrasJson: cleanExtras,
        aiModel: modelUsed,
        aiDescription: aiTextNote,
        imageUrl: savedBlobInfo ? savedBlobInfo.url : null,
        referenceImageUrl: cleanReferenceImageUrl,
        price: 0,
        estimatedMinPrice: advisory.estimatedMinPrice + extrasSummary.totalAmount,
        estimatedMaxPrice: advisory.estimatedMaxPrice + extrasSummary.totalAmount,
        matchedRestaurantId: matchedRestaurant?.id ?? null,
        aiMatchReason: effectiveMatchReason,
        quoteStatus: "generated",
        status: "generated",
      })
      .returning();

    savedCake = {
      ...inserted[0],
      birthdayExtras: inserted[0].birthdayExtrasJson || cleanExtras,
      matchedRestaurantName: matchedRestaurant?.name ?? null,
      imageUrl: finalImageUrl,
    };

    await db.insert(auditLogs).values({
      actor: providerUsed || "AI Studio",
      action: "ai_cake_generated",
      entityType: "ai_cakes",
      entityId: String(inserted[0].id),
      details: `${modelUsed}: ${cleanCategory} (${flavor}, ${cleanSize}) -> Restoran: ${matchedRestaurant?.name || "Tanlanmadi"}`,
    });
  }

  return {
    cake: savedCake,
    matchedRestaurant: matchedRestaurant
      ? {
          id: matchedRestaurant.id,
          name: matchedRestaurant.name,
          address: matchedRestaurant.address,
          rating: matchedRestaurant.rating,
          specialties: matchedRestaurant.specialties,
        }
      : null,
    imageUrl: finalImageUrl,
    generatedBase64,
    generatedMime,
    modelUsed,
    providerUsed,
    storedInBlob: Boolean(savedBlobInfo),
  };
}

export async function submitAiCakeQuoteApplication(params: {
  cakeId: number;
  userId: number;
  restaurantId?: number | null;
  note?: string | null;
  publicOrigin?: string | null;
}) {
  await ensureDatabaseReady();
  const db = getDb();
  const { cakeId, userId } = params;

  const cakeRows = await db.select().from(aiCakes).where(eq(aiCakes.id, cakeId)).limit(1);
  if (!cakeRows.length) {
    throw Object.assign(new Error("AI tort topilmadi."), { statusCode: 404 });
  }
  const cake = cakeRows[0];
  if (!cake.userId || cake.userId !== userId) {
    throw Object.assign(new Error("Bu tort dizayni sizga tegishli emas."), {
      statusCode: 403,
    });
  }
  if (cake.deletedByUser) {
    throw Object.assign(new Error("O'chirilgan AI tort dizayni uchun ariza yuborib bo'lmaydi."), {
      statusCode: 400,
    });
  }
  if (cake.quoteStatus === "ordered" || cake.quoteStatus === "quoted") {
    throw Object.assign(
      new Error("Bu AI tortga allaqachon narx qo'yilgan yoki buyurtma rasmiylashtirilgan."),
      { statusCode: 409 }
    );
  }

  const explicitRestId = params.restaurantId ? Number(params.restaurantId) : null;
  const fallbackRestId = cake.matchedRestaurantId;
  const customerRequestNote =
    typeof params.note === "string" && params.note.trim() ? params.note.trim().slice(0, 260) : null;

  const eligibleRestaurants = await db
    .select()
    .from(restaurants)
    .where(
      and(
        eq(restaurants.isActive, true),
        eq(restaurants.isAcceptingOrders, true),
        eq(restaurants.acceptsCustomAiCakes, true)
      )
    )
    .orderBy(restaurants.id);

  let chosenRest: any = null;
  if (explicitRestId && Number.isInteger(explicitRestId)) {
    chosenRest = eligibleRestaurants.find((r) => r.id === explicitRestId) || null;
    if (!chosenRest) {
      throw Object.assign(
        new Error("Tanlangan hamkor hozircha maxsus AI tort tayyorlash rejimini yoqmagan yoki buyurtma qabul qilmayapti."),
        { statusCode: 400 }
      );
    }
  } else if (fallbackRestId && Number.isInteger(fallbackRestId)) {
    chosenRest = eligibleRestaurants.find((r) => r.id === fallbackRestId) || null;
  }
  if (!chosenRest) {
    chosenRest = eligibleRestaurants[0] || null;
  }
  if (!chosenRest) {
    throw Object.assign(
      new Error("Hozircha AI tort tayyorlash rejimini yoqqan faol hamkor topilmadi."),
      { statusCode: 400 }
    );
  }

  const nextPrompt = customerRequestNote
    ? [cake.prompt, `Mijoz ilovasi: ${customerRequestNote}`].filter(Boolean).join(" | ").slice(0, 500)
    : cake.prompt;

  const minPrepHours = Math.max(3, Number(chosenRest.customDeliveryHoursMin ?? 3));
  const updated = await db
    .update(aiCakes)
    .set({
      matchedRestaurantId: chosenRest.id,
      prompt: nextPrompt,
      quoteStatus: "pending_quote",
      status: "pending_quote",
    })
    .where(and(eq(aiCakes.id, cakeId), eq(aiCakes.userId, userId)))
    .returning();

  const custRows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
  const customer = custRows[0];

  const notifyTargets = new Set<string>();
  if (chosenRest?.ownerTelegramId) notifyTargets.add(String(chosenRest.ownerTelegramId).trim());
  const masterIds = getEnvAdminTelegramIds();
  if (masterIds[0]) notifyTargets.add(masterIds[0]);

  const extrasSummary = computeBirthdayExtrasSummary(cake.birthdayExtrasJson || []);

  let ownerNotified = false;
  if (isTelegramConfigured() && notifyTargets.size > 0) {
    const midPrice =
      Math.round(((Number(cake.estimatedMinPrice || 180000) + Number(cake.estimatedMaxPrice || 240000)) / 2) / 5000) *
      5000;

    const caption = [
      `📩 <b>YANGI AI ${escapeTelegramHtml((cake.cakeCategory || "TORT").toUpperCase())} ARIZASI (#${cake.id})</b>`,
      chosenRest ? `🏪 <b>Restoran:</b> ${escapeTelegramHtml(chosenRest.name)}` : "",
      `👤 <b>Mijoz:</b> ${escapeTelegramHtml(customer?.firstName || "Mijoz")} ${customer?.phone ? "(" + escapeTelegramHtml(customer.phone) + ")" : ""}`,
      `🎂 <b>Ta'm &amp; O'lcham:</b> ${escapeTelegramHtml(cake.flavor)} · ${escapeTelegramHtml(cake.size)} (1 qatli)`,
      cake.heightCm && cake.widthCm
        ? `📐 <b>Aniq o'lcham:</b> Balandligi ${cake.heightCm} sm × Kengligi ${cake.widthCm} sm (${escapeTelegramHtml(cake.cakeShape || "Dumaloq")})`
        : "",
      cake.filling ? `🍓 <b>Nachinka:</b> ${escapeTelegramHtml(cake.filling)}` : "",
      cake.sweetnessLevel ? `🍯 <b>Shirinlik:</b> ${escapeTelegramHtml(cake.sweetnessLevel)}` : "",
      `✨ <b>Bezak:</b> ${escapeTelegramHtml(cake.topping)}`,
      cake.occasion ? `🎉 <b>Tadbir:</b> ${escapeTelegramHtml(cake.occasion)}` : "",
      cake.inscriptionText
        ? `✍️ <b>Tortga yozuv (${escapeTelegramHtml(cake.inscriptionColor || "Oq krem")}):</b> "${escapeTelegramHtml(cake.inscriptionText)}"`
        : "",
      extrasSummary.labels.length > 0
        ? `🕯 <b>Qo'shimchalar:</b> ${escapeTelegramHtml(extrasSummary.labels.join(", "))}`
        : "",
      nextPrompt ? `📝 <b>Izoh:</b> ${escapeTelegramHtml(nextPrompt)}` : "",
      `💡 <b>AI Taxminiy baho:</b> ~${Number(cake.estimatedMinPrice).toLocaleString()} – ${Number(cake.estimatedMaxPrice).toLocaleString()} so'm`,
      ``,
      `💰 <b>Tez narx qo'yish:</b> tugmalarni bosing yoki <code>/narx ${cake.id} ${midPrice} ${minPrepHours} soat</code> yozing`,
    ]
      .filter(Boolean)
      .join("\n");

    const markup = {
      inline_keyboard: [
        [
          {
            text: `⚡ ${midPrice.toLocaleString()} so'm (${minPrepHours} soat)`,
            callback_data: `partner_quick_quote:${cake.id}:${midPrice}`,
          },
        ],
        [
          { text: "✍️ Boshqa Narx Kiritish", callback_data: `quote_prompt:${cake.id}` },
          { text: "❌ Rad Etish", callback_data: `quote_reject:${cake.id}` },
        ],
      ],
    };

    const resolvedPhoto = resolveTelegramPhotoUrl(cake.imageUrl, params.publicOrigin || null);
    const resolvedRefPhoto = cake.referenceImageUrl
      ? resolveTelegramPhotoUrl(cake.referenceImageUrl, params.publicOrigin || null)
      : null;
    for (const tgTarget of notifyTargets) {
      const sent = await sendTelegramPhoto(tgTarget, resolvedPhoto, caption, {
        reply_markup: markup,
      });
      if (sent) ownerNotified = true;
      if (resolvedRefPhoto && resolvedRefPhoto !== resolvedPhoto) {
        await sendTelegramPhoto(
          tgTarget,
          resolvedRefPhoto,
          `📎 <b>Mijoz yuklagan namuna rasm</b> (AI Tort arizasi #${cake.id})`
        ).catch(() => {});
      }
    }
  }

  await db.insert(auditLogs).values({
    actor: customer?.firstName || "Mijoz",
    action: "ai_cake_quote_requested",
    entityType: "ai_cakes",
    entityId: String(cakeId),
    details: `${chosenRest?.name || "Restoran"} ga ariza yuborildi`,
  });

  return {
    cake: {
      ...updated[0],
      matchedRestaurantName: chosenRest?.name ?? null,
    },
    ownerNotified,
  };
}

export async function notifyCustomerAiCakeQuoted(params: {
  cake: {
    id: number;
    userId: number | null;
    flavor: string;
    size: string;
    imageUrl: string | null;
  };
  quotedPrice: number;
  ownerPrepTime: string;
  ownerNote?: string | null;
  restaurantName?: string | null;
  publicOrigin?: string | null;
}) {
  const { cake, quotedPrice, ownerPrepTime, ownerNote, restaurantName, publicOrigin } = params;
  if (!cake.userId || !isTelegramConfigured()) return false;

  const db = getDb();
  const custRows = await db.select().from(users).where(eq(users.id, cake.userId)).limit(1);
  const telegramId = custRows[0]?.telegramId;
  if (!telegramId) return false;

  const caption = [
    `🎂 <b>AI Tortingiz Uchun Yakuniy Narx Tasdiqlandi!</b>`,
    ``,
    restaurantName ? `🏪 <b>Restoran:</b> ${escapeTelegramHtml(restaurantName)}` : "",
    `• <b>Tort:</b> ${escapeTelegramHtml(cake.flavor)} (${escapeTelegramHtml(cake.size)})`,
    `• <b>Tasdiqlangan narx:</b> <b>${quotedPrice.toLocaleString()} so'm</b>`,
    `• <b>Tayyorlash vaqti:</b> ${escapeTelegramHtml(ownerPrepTime)}`,
    ownerNote ? `• <b>Izoh:</b> ${escapeTelegramHtml(ownerNote)}` : "",
    ``,
    `Quyidagi tugma orqali to'g'ridan-to'g'ri bot savatchasiga qo'shishingiz yoki Mini App da buyurtma berishingiz mumkin!`,
  ]
    .filter(Boolean)
    .join("\n");

  const inlineRows: Array<Array<Record<string, unknown>>> = [
    [{ text: "🛒 Savatga qo'shish", callback_data: `cart_add_ai:${cake.id}` }],
  ];
  if (publicOrigin) {
    inlineRows.push([{ text: "🍰 SweetMarket Mini App", web_app: { url: publicOrigin } }]);
  }

  const resolvedPhoto = resolveTelegramPhotoUrl(cake.imageUrl, publicOrigin || null);
  const sent = await sendTelegramPhoto(telegramId, resolvedPhoto, caption, {
    reply_markup: { inline_keyboard: inlineRows },
  });
  return Boolean(sent);
}
