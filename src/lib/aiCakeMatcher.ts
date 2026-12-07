import { GoogleGenAI, Type } from "@google/genai";
import { computeCakeVolumeAndWeight } from "./cakeRules.ts";

export interface PartnerRestaurantCandidate {
  id: number;
  name: string;
  partnerCategory?: string | null;
  description: string | null;
  address: string;
  specialties: string[];
  rating: string;
  prepCapacity: number;
  ownerTelegramId: string | null;
  ownerUserId: number | null;
  isActive: boolean;
  isAcceptingOrders?: boolean;
  acceptsCustomAiCakes?: boolean;
  customDeliveryHoursMin?: number;
}

export interface CakeEstimationInput {
  flavor: string;
  size: string;
  topping: string;
  occasion: string;
  customPrompt?: string;
  heightCm?: number | null;
  widthCm?: number | null;
  cakeShape?: string | null;
  filling?: string | null;
  sweetnessLevel?: string | null;
}

export interface CakeEstimationResult {
  estimatedMinPrice: number;
  estimatedMaxPrice: number;
  matchedRestaurantId: number | null;
  aiMatchReason: string;
}

const BASE_ESTIMATE_BY_SIZE: Record<string, [number, number]> = {
  "1 kg": [155000, 215000],
  "1.5 kg": [210000, 290000],
  "2.5 kg": [320000, 440000],
  "3.0 kg": [390000, 520000],
};

function roundToFiveThousand(n: number): number {
  return Math.max(100000, Math.round(n / 5000) * 5000);
}

function deterministicFallbackEstimate(
  input: CakeEstimationInput,
  restaurants: PartnerRestaurantCandidate[]
): CakeEstimationResult {
  let [baseMin, baseMax] = BASE_ESTIMATE_BY_SIZE[input.size] || [200000, 280000];
  if (input.heightCm && input.widthCm) {
    const calc = computeCakeVolumeAndWeight({
      shape: input.cakeShape || "Dumaloq",
      heightCm: input.heightCm,
      widthCm: input.widthCm,
    });
    baseMin = roundToFiveThousand(calc.estimatedKg * 135000);
    baseMax = Math.max(baseMin + 55000, roundToFiveThousand(calc.estimatedKg * 175000));
  }
  const combinedText = `${input.flavor} ${input.size} ${input.topping} ${input.occasion} ${input.filling || ""} ${input.cakeShape || ""} ${input.customPrompt || ""}`.toLowerCase();

  let extraFactor = 1.0;
  if (/oltin|gold|premium|vip|eksklyuziv|belgiya|pista|pistali/i.test(combinedText)) {
    extraFactor += 0.14;
  }
  if (/to'y|toy|marosim|3d|haykal|rasmli|foto|shokolad|makaron|gullar|savat/i.test(combinedText)) {
    extraFactor += 0.12;
  }
  if ((input.customPrompt || "").trim().length > 40) {
    extraFactor += 0.08;
  }

  const estimatedMinPrice = roundToFiveThousand(baseMin * extraFactor);
  const estimatedMaxPrice = Math.max(
    estimatedMinPrice + 40000,
    roundToFiveThousand(baseMax * (extraFactor + 0.05))
  );

  const activeRestaurants = restaurants.filter(
    (r) => r.isActive && r.isAcceptingOrders !== false && Boolean(r.acceptsCustomAiCakes)
  );
  let bestRest: PartnerRestaurantCandidate | null = activeRestaurants[0] || null;
  let bestScore = -1;
  let matchedKeywords: string[] = [];

  for (const r of activeRestaurants) {
    let score = Number(r.rating || 4.8);
    const hits: string[] = [];
    for (const spec of r.specialties || []) {
      const normalizedSpec = spec.toLowerCase();
      if (
        combinedText.includes(normalizedSpec) ||
        normalizedSpec.split(/\s+/).some((w) => w.length >= 4 && combinedText.includes(w))
      ) {
        score += 10;
        hits.push(spec);
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestRest = r;
      matchedKeywords = hits;
    }
  }

  const reason = bestRest
    ? matchedKeywords.length > 0
      ? `${bestRest.name} (${matchedKeywords.slice(0, 3).join(", ")}) ixtisosligi va ${bestRest.rating}★ reytingi ushbu tort dizayniga eng mos keladi.`
      : `${bestRest.name} maxsus bayram tortlari tajribasi va ${bestRest.rating}★ sifat reytingi bo'yicha tavsiya etildi.`
    : "Hozircha AI maxsus tort rejimini yoqqan hamkor topilmadi.";

  return {
    estimatedMinPrice,
    estimatedMaxPrice,
    matchedRestaurantId: bestRest?.id ?? null,
    aiMatchReason: reason,
  };
}

export async function estimateAdvisoryCakePriceAndMatchRestaurant(
  input: CakeEstimationInput,
  restaurants: PartnerRestaurantCandidate[]
): Promise<CakeEstimationResult> {
  const fallback = deterministicFallbackEstimate(input, restaurants);
  const activeRestaurants = restaurants.filter(
    (r) => r.isActive && r.isAcceptingOrders !== false && Boolean(r.acceptsCustomAiCakes)
  );
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();

  if (!geminiKey || geminiKey === "MY_GEMINI_API_KEY" || activeRestaurants.length === 0) {
    return fallback;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const restContext = activeRestaurants.map((r) => ({
      id: r.id,
      name: r.name,
      specialties: r.specialties,
      description: r.description,
      rating: r.rating,
    }));

    const prompt = [
      `Siz O'zbekistondagi premium qandolatchilik platformasi uchun aqlli narx baholovchi va restoran tanlovchi yordamchisiz.`,
      `MUHIM: Siz yakuniy narx qo'ymaysiz! Faqat bozor narxidan kelib chiqib EHTIYOTKOR taxminiy narx oralig'ini (UZS so'mda) hisoblaysiz, toki do'kon zarar ko'rmasin. Yakuniy narxni restoran egasi tasdiqlaydi.`,
      `Tort parametrlari (1 qatli):`,
      `- Ta'm: ${input.flavor}`,
      `- Vazn/O'lcham: ${input.size}`,
      input.heightCm && input.widthCm
        ? `- Aniq o'lcham: Balandligi ${input.heightCm} sm, Kengligi ${input.widthCm} sm (${input.cakeShape || "Dumaloq"})`
        : "",
      input.filling ? `- Ichki nachinka: ${input.filling}` : "",
      input.sweetnessLevel ? `- Shirinlik darajasi: ${input.sweetnessLevel}` : "",
      `- Bezak: ${input.topping}`,
      `- Tadbir: ${input.occasion}`,
      `- Qo'shimcha izoh: ${input.customPrompt || "Yo'q"}`,
      `Faol hamkor restoranlar ro'yxati: ${JSON.stringify(restContext)}`,
      `Vazifa: Eng mos restoran ID sini tanlang, nima uchun mos ekanini o'zbek tilida (1-2 qisqa jumla) yozing va xavfsiz taxminiy min/max narx (UZS) qaytaring.`,
    ]
      .filter(Boolean)
      .join("\n");

    const response = await ai.models.generateContent({
      model: "gemini-2.5-flash",
      contents: prompt,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            estimatedMinPrice: { type: Type.INTEGER },
            estimatedMaxPrice: { type: Type.INTEGER },
            matchedRestaurantId: { type: Type.INTEGER },
            aiMatchReason: { type: Type.STRING },
          },
          required: ["estimatedMinPrice", "estimatedMaxPrice", "matchedRestaurantId", "aiMatchReason"],
        },
      },
    });

    const parsed = JSON.parse(response.text || "{}") as Partial<CakeEstimationResult>;
    const validRestaurant = activeRestaurants.find((r) => r.id === Number(parsed.matchedRestaurantId));
    const minPrice = Number.isFinite(Number(parsed.estimatedMinPrice))
      ? Math.max(120000, Math.min(5000000, roundToFiveThousand(Number(parsed.estimatedMinPrice))))
      : fallback.estimatedMinPrice;
    const maxPrice = Number.isFinite(Number(parsed.estimatedMaxPrice))
      ? Math.max(minPrice + 35000, Math.min(7000000, roundToFiveThousand(Number(parsed.estimatedMaxPrice))))
      : Math.max(minPrice + 45000, fallback.estimatedMaxPrice);

    return {
      estimatedMinPrice: minPrice,
      estimatedMaxPrice: maxPrice,
      matchedRestaurantId: validRestaurant?.id ?? fallback.matchedRestaurantId,
      aiMatchReason:
        typeof parsed.aiMatchReason === "string" && parsed.aiMatchReason.trim()
          ? parsed.aiMatchReason.trim().slice(0, 260)
          : fallback.aiMatchReason,
    };
  } catch (err) {
    console.warn("Gemini advisory cake matching fallback used:", err);
    return fallback;
  }
}

export type DeliverySpeedTier = "fast" | "medium" | "slow" | "scheduled" | "pickup";

export function normalizeDeliverySpeed(raw: unknown): DeliverySpeedTier {
  if (
    raw === "fast" ||
    raw === "medium" ||
    raw === "slow" ||
    raw === "scheduled" ||
    raw === "pickup"
  ) {
    return raw;
  }
  return "medium";
}

export function computeAuthoritativeOrderCharges(params: {
  subtotalAmount: number;
  deliverySpeed: DeliverySpeedTier;
  freeDeliveryThreshold: number;
  expressDeliveryFee: number;
  standardDeliveryFee: number;
  slowDeliveryFee: number;
  scheduledDeliveryFee?: number;
  serviceFeePercent: number;
  serviceFeeMax: number;
}) {
  const {
    subtotalAmount,
    deliverySpeed,
    freeDeliveryThreshold,
    expressDeliveryFee,
    standardDeliveryFee,
    slowDeliveryFee,
    scheduledDeliveryFee = 12000,
    serviceFeePercent,
    serviceFeeMax,
  } = params;

  let deliveryFee = 0;
  if (subtotalAmount > 0) {
    if (deliverySpeed === "pickup") {
      deliveryFee = 0;
    } else if (deliverySpeed === "fast") {
      // Priority express delivery is never waived so company never loses on express couriers
      deliveryFee = Math.max(0, expressDeliveryFee);
    } else if (deliverySpeed === "scheduled") {
      deliveryFee = subtotalAmount >= freeDeliveryThreshold ? 0 : Math.max(0, scheduledDeliveryFee);
    } else if (deliverySpeed === "slow") {
      deliveryFee = subtotalAmount >= freeDeliveryThreshold ? 0 : Math.max(0, slowDeliveryFee);
    } else {
      deliveryFee = subtotalAmount >= freeDeliveryThreshold ? 0 : Math.max(0, standardDeliveryFee);
    }
  }

  const rawService = subtotalAmount > 0 ? Math.round((subtotalAmount * Math.max(0, serviceFeePercent)) / 100) : 0;
  const serviceFee = Math.min(Math.max(0, serviceFeeMax), rawService);

  return { deliveryFee, serviceFee };
}
