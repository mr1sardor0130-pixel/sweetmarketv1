import { and, eq } from "drizzle-orm";
import { ensureDatabaseReady, getDb, isDatabaseConfigured } from "../db/index.ts";
import { aiCakes, auditLogs, mediaFiles, restaurants, users } from "../db/schema.ts";
import { estimateAdvisoryCakePriceAndMatchRestaurant } from "./aiCakeMatcher.ts";
import { getEnvAdminTelegramIds } from "./auth.ts";
import { isBlobConfigured, uploadImageToBlob } from "./blob.ts";
import {
  computeBirthdayExtrasSummary,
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
      "Rasm yaratish modeli ulanmagan. STABILITY_API_KEY, HF_TOKEN, FAL_KEY yoki OPENAI_API_KEY ni .env da sozlang."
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
  if ((process.env.STABILITY_API_KEY || "").trim()) {
    return "Stability AI (Stable Image Core)";
  }
  if ((process.env.HF_TOKEN || "").trim()) {
    return "Hugging Face (FLUX.1)";
  }
  if ((process.env.FAL_KEY || "").trim()) {
    return "fal.ai (FLUX.1)";
  }
  if ((process.env.OPENAI_API_KEY || "").trim()) {
    return "OpenAI (GPT Image)";
  }
  return null;
}

export interface GenerateAiCakeParams {
  flavor: string;
  size: string;
  topping: string;
  occasion: string;
  cakeCategory?: string;
  customPrompt?: string;
  inscriptionText?: string;
  birthdayExtras?: string[];
  model?: string;
  userId?: number | null;
}

export async function generateAiCakeAndSave(params: GenerateAiCakeParams) {
  const flavor = String(params.flavor || "Shokoladli").trim().slice(0, 80) || "Shokoladli";
  const topping = String(params.topping || "Mevali va Oltin").trim().slice(0, 120) || "Mevali va Oltin";
  const occasion = String(params.occasion || "Bayramona tantana").trim().slice(0, 100) || "Bayramona tantana";

  const validation = validateConfectioneryPrompt({
    category: params.cakeCategory,
    size: params.size,
    customPrompt: params.customPrompt,
    inscriptionText: params.inscriptionText,
  });
  if (!validation.ok) {
    throw new InvalidCakePromptError(validation.error);
  }

  const { cleanCategory, cleanSize, cleanPrompt, cleanInscription } = validation;
  const cleanExtras = sanitizeBirthdayExtraIds(params.birthdayExtras);

  const allowedModels = [
    "black-forest-labs/FLUX.1-schnell",
    "black-forest-labs/FLUX.1-dev",
    "gpt-image-2.5-flare",
  ] as const;
  const requestedModel = allowedModels.includes(params.model as any)
    ? (params.model as (typeof allowedModels)[number])
    : "black-forest-labs/FLUX.1-schnell";

  const stabilityKey = (process.env.STABILITY_API_KEY || "").trim();
  const hfToken = (process.env.HF_TOKEN || "").trim();
  const falKey = (process.env.FAL_KEY || "").trim();
  const openAiKey = (process.env.OPENAI_API_KEY || "").trim();

  if (!stabilityKey && !hfToken && !falKey && !openAiKey) {
    throw new ImageProviderMissingError();
  }

  const subjectLine =
    cleanCategory === "Savat shirinliklari"
      ? "Luxury commercial patisserie food photography of a beautifully arranged gourmet sweet gift basket filled ONLY with artisan chocolates, macarons, pralines, pastries, and confectionery sweets."
      : cleanCategory === "Shirinliklar"
      ? "Luxury commercial patisserie food photography of an elegant bakery assortment box of artisan pastries, macarons, eclairs, tartlets, and fine confectionery sweets."
      : "Luxury commercial patisserie food photography of a bespoke custom celebration cake — STRICTLY SINGLE-TIER (one layer height only, flat top, NEVER two-tier, NEVER multi-tiered, NEVER stacked layers).";

  const inscriptionPromptLine = cleanInscription
    ? `Neatly piped buttercream or chocolate celebration greeting inscription reading "${cleanInscription}" on top of the frosting.`
    : "No text, no letters, and no watermarks.";

  const promptText = [
    subjectLine,
    `Category strictly limited to confectionery / patisserie / sweets (${cleanCategory}).`,
    `Flavor profile: ${flavor}.`,
    `Portion / size: ${cleanSize} (single-tier confectionery presentation only).`,
    `Decoration & topping style: ${topping}.`,
    `Occasion theme: ${occasion}.`,
    cleanPrompt ? `Edible pastry design details: ${cleanPrompt}.` : "",
    inscriptionPromptLine,
    `Served on a refined ceramic stand or luxury bakery presentation over warm walnut or cream marble surface, soft studio lighting, sharp edible textures, photorealistic, ultra detailed, no watermarks or logos.`,
  ]
    .filter(Boolean)
    .join(" ");

  let generatedBase64: string | null = null;
  let generatedMime = "image/png";
  let modelUsed: string = requestedModel;
  let providerUsed = "";

  if (stabilityKey) {
    modelUsed = "stability-ai/stable-image-core";
    providerUsed = "Stability AI";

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
    });
    const stabJson: any = await stabRes.json().catch(() => ({}));
    if (!stabRes.ok || !stabJson?.image) {
      throw new Error(
        stabJson?.message || stabJson?.errors?.[0] || `Stability AI error (HTTP ${stabRes.status})`
      );
    }
    generatedBase64 = stabJson.image;
    generatedMime = "image/jpeg";
  } else if (hfToken) {
    const hfModel =
      requestedModel === "black-forest-labs/FLUX.1-dev"
        ? "black-forest-labs/FLUX.1-dev"
        : "black-forest-labs/FLUX.1-schnell";
    modelUsed = hfModel;
    providerUsed = "Hugging Face";

    const hfRes = await fetch(`https://router.huggingface.co/hf-inference/models/${hfModel}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${hfToken}`,
        "Content-Type": "application/json",
        Accept: "image/png",
      },
      body: JSON.stringify({ inputs: promptText }),
    });
    if (!hfRes.ok) {
      const errText = await hfRes.text().catch(() => "");
      throw new Error(`Hugging Face xatosi (${hfRes.status}): ${errText.slice(0, 140)}`);
    }
    const arrayBuf = await hfRes.arrayBuffer();
    generatedBase64 = Buffer.from(arrayBuf).toString("base64");
    generatedMime = hfRes.headers.get("content-type") || "image/png";
  } else if (falKey) {
    modelUsed = "fal-ai/flux/schnell";
    providerUsed = "fal.ai";
    const falRes = await fetch("https://fal.run/fal-ai/flux/schnell", {
      method: "POST",
      headers: {
        Authorization: `Key ${falKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ prompt: promptText, image_size: "square_hd" }),
    });
    const falJson: any = await falRes.json().catch(() => ({}));
    const imgUrl = falJson?.images?.[0]?.url;
    if (!falRes.ok || !imgUrl) {
      throw new Error(falJson?.detail || `fal.ai error (HTTP ${falRes.status})`);
    }
    const imgFetch = await fetch(imgUrl);
    const buf = await imgFetch.arrayBuffer();
    generatedBase64 = Buffer.from(buf).toString("base64");
    generatedMime = imgFetch.headers.get("content-type") || "image/png";
  } else if (openAiKey) {
    modelUsed = "gpt-image-1";
    providerUsed = "OpenAI";
    const oaRes = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${openAiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: "gpt-image-1", prompt: promptText, size: "1024x1024" }),
    });
    const oaJson: any = await oaRes.json().catch(() => ({}));
    const b64 = oaJson?.data?.[0]?.b64_json;
    if (!oaRes.ok || !b64) {
      throw new Error(oaJson?.error?.message || `OpenAI image error (HTTP ${oaRes.status})`);
    }
    generatedBase64 = b64;
    generatedMime = "image/png";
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
    ? await db.select().from(restaurants).where(eq(restaurants.isActive, true)).orderBy(restaurants.id)
    : [];

  const advisory = await estimateAdvisoryCakePriceAndMatchRestaurant(
    { flavor, size: cleanSize, topping, occasion, customPrompt: cleanPrompt },
    allRestaurants
  );
  const matchedRestaurant =
    allRestaurants.find((r) => r.id === advisory.matchedRestaurantId) || null;

  const extrasSummary = computeBirthdayExtrasSummary(cleanExtras);
  const aiTextNote = `${providerUsed} (${modelUsed}): ${cleanCategory} · ${flavor}, ${cleanSize}, ${topping}`;
  let savedCake: any = {
    flavor,
    size: cleanSize,
    topping,
    cakeCategory: cleanCategory,
    prompt: cleanPrompt || promptText,
    occasion,
    inscriptionText: cleanInscription || null,
    birthdayExtras: cleanExtras,
    birthdayExtrasJson: cleanExtras,
    aiModel: modelUsed,
    aiDescription: aiTextNote,
    imageUrl: finalImageUrl,
    price: 0,
    estimatedMinPrice: advisory.estimatedMinPrice + extrasSummary.totalAmount,
    estimatedMaxPrice: advisory.estimatedMaxPrice + extrasSummary.totalAmount,
    matchedRestaurantId: matchedRestaurant?.id ?? null,
    matchedRestaurantName: matchedRestaurant?.name ?? null,
    aiMatchReason: advisory.aiMatchReason,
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
        topping,
        cakeCategory: cleanCategory,
        prompt: cleanPrompt || null,
        occasion,
        inscriptionText: cleanInscription || null,
        birthdayExtrasJson: cleanExtras,
        aiModel: modelUsed,
        aiDescription: aiTextNote,
        imageUrl: savedBlobInfo ? savedBlobInfo.url : null,
        price: 0,
        estimatedMinPrice: advisory.estimatedMinPrice + extrasSummary.totalAmount,
        estimatedMaxPrice: advisory.estimatedMaxPrice + extrasSummary.totalAmount,
        matchedRestaurantId: matchedRestaurant?.id ?? null,
        aiMatchReason: advisory.aiMatchReason,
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
  if (cake.userId && cake.userId !== userId) {
    throw Object.assign(new Error("Bu tort dizayni boshqa foydalanuvchiga tegishli."), {
      statusCode: 403,
    });
  }

  const requestedRestId = params.restaurantId ? Number(params.restaurantId) : cake.matchedRestaurantId;
  const customerRequestNote =
    typeof params.note === "string" && params.note.trim() ? params.note.trim().slice(0, 260) : null;

  let chosenRest: any = null;
  if (requestedRestId && Number.isInteger(requestedRestId)) {
    const rRows = await db
      .select()
      .from(restaurants)
      .where(and(eq(restaurants.id, requestedRestId), eq(restaurants.isActive, true)))
      .limit(1);
    chosenRest = rRows[0] || null;
  }
  if (!chosenRest) {
    const firstActive = await db
      .select()
      .from(restaurants)
      .where(eq(restaurants.isActive, true))
      .limit(1);
    chosenRest = firstActive[0] || null;
  }

  const nextPrompt = customerRequestNote
    ? [cake.prompt, `Mijoz ilovasi: ${customerRequestNote}`].filter(Boolean).join(" | ").slice(0, 500)
    : cake.prompt;

  const updated = await db
    .update(aiCakes)
    .set({
      userId: cake.userId || userId,
      matchedRestaurantId: chosenRest?.id ?? cake.matchedRestaurantId,
      prompt: nextPrompt,
      quoteStatus: "pending_quote",
      status: "pending_quote",
    })
    .where(eq(aiCakes.id, cakeId))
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
      `🎂 <b>Ta'm &amp; Vazn:</b> ${escapeTelegramHtml(cake.flavor)} · ${escapeTelegramHtml(cake.size)} (1 qatli)`,
      `✨ <b>Bezak:</b> ${escapeTelegramHtml(cake.topping)}`,
      cake.occasion ? `🎉 <b>Tadbir:</b> ${escapeTelegramHtml(cake.occasion)}` : "",
      cake.inscriptionText
        ? `✍️ <b>Tortga yozuv:</b> "${escapeTelegramHtml(cake.inscriptionText)}"`
        : "",
      extrasSummary.labels.length > 0
        ? `🕯 <b>Qo'shimchalar:</b> ${escapeTelegramHtml(extrasSummary.labels.join(", "))}`
        : "",
      nextPrompt ? `📝 <b>Izoh:</b> ${escapeTelegramHtml(nextPrompt)}` : "",
      `💡 <b>AI Taxminiy baho:</b> ~${Number(cake.estimatedMinPrice).toLocaleString()} – ${Number(cake.estimatedMaxPrice).toLocaleString()} so'm`,
      ``,
      `💰 <b>Tez narx qo'yish:</b> tugmalarni bosing yoki <code>/narx ${cake.id} ${midPrice} 3 soat</code> yozing`,
    ]
      .filter(Boolean)
      .join("\n");

    const markup = {
      inline_keyboard: [
        [
          {
            text: `⚡ ${midPrice.toLocaleString()} so'm (3 soat)`,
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
    for (const tgTarget of notifyTargets) {
      const sent = await sendTelegramPhoto(tgTarget, resolvedPhoto, caption, {
        reply_markup: markup,
      });
      if (sent) ownerNotified = true;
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
