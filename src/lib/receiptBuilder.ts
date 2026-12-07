import crypto from "crypto";
import { decryptField } from "./cryptoField.ts";
import type { OfficialReceiptData } from "./receiptPdf.ts";

let cachedFallbackSeal: string | null = null;

function getFiscalSignSecret(): string {
  const seed = [
    process.env.SESSION_SECRET || "",
    process.env.DATA_ENCRYPTION_KEY || "",
    process.env.DATABASE_URL || "",
    process.env.TELEGRAM_BOT_TOKEN || "",
  ]
    .map((v) => v.trim())
    .filter(Boolean)
    .join("|");

  if (seed) {
    return crypto
      .createHmac("sha256", "sweetmarket-fiscal-seal-v1")
      .update(seed)
      .digest("hex");
  }
  if (!cachedFallbackSeal) {
    cachedFallbackSeal = crypto.randomBytes(32).toString("hex");
  }
  return cachedFallbackSeal;
}

export function buildOfficialReceiptData(params: {
  order: any;
  restaurant?: any | null;
  customer?: any | null;
}): OfficialReceiptData {
  const { order: ord, restaurant: rest, customer: cust } = params;

  const items = (Array.isArray(ord.itemsJson) ? ord.itemsJson : []).map((it: any, idx: number) => {
    const qty = Math.max(1, Number(it.quantity || 1));
    const unitPrice = Number(it.unitPrice || 0);
    return {
      index: idx + 1,
      name: String(it.name || "Mahsulot"),
      quantity: qty,
      unitPrice,
      lineTotal: qty * unitPrice,
    };
  });

  const computedItemsSum = items.reduce((s: number, it: { lineTotal: number }) => s + it.lineTotal, 0);
  const subtotalAmount = Number(ord.subtotalAmount || computedItemsSum);
  const birthdayExtrasTotal = Number(ord.birthdayExtrasTotal || 0);
  const deliveryFee = Number(ord.deliveryFee || 0);
  const serviceFee = Number(ord.serviceFee || 0);
  const promoDiscount = Number(ord.promoDiscount || 0);
  const bonusUsed = Number(ord.bonusUsed || 0);
  const totalAmount = Number(ord.totalAmount || 0);
  const pickupBonusAwarded = Number(ord.pickupBonusAwarded || 0);
  const vatRate = Number(rest?.vatRate || 0);
  const vatAmount = vatRate > 0 ? Math.round((totalAmount * vatRate) / (100 + vatRate)) : 0;

  const partnerSelfDelivery = ord.deliverySpeed === "scheduled" ? deliveryFee : 0;
  const partnerGrossShare = subtotalAmount + birthdayExtrasTotal + partnerSelfDelivery;
  const netPartnerPayout = Math.max(
    0,
    Math.min(totalAmount, partnerGrossShare) - (ord.status === "cancelled" ? totalAmount : 0)
  );

  const decryptedLegalName = decryptField(rest?.legalName) || rest?.name || "SweetMarket";
  const decryptedStir = decryptField(rest?.stirInn) || null;
  const decryptedMfo = decryptField(rest?.mfo) || null;
  const decryptedBankAccount = decryptField(rest?.bankAccount) || null;
  const decryptedOwnerPhone = decryptField(rest?.ownerPhone) || null;
  const decryptedTerminalId =
    decryptField(rest?.fiscalTerminalId) ||
    `UZ-SW-${String(rest?.id || 1).padStart(5, "0")}`;

  const issuedDate = new Date(ord.createdAt || Date.now());
  const issuedAt = issuedDate.toLocaleString("uz-UZ", { timeZone: "Asia/Tashkent" });
  const fiscalSign = crypto
    .createHmac("sha256", getFiscalSignSecret())
    .update(`${ord.orderNumber}|${rest?.id || 0}|${totalAmount}|${issuedDate.toISOString()}`)
    .digest("hex")
    .slice(0, 14)
    .toUpperCase();

  const deliveryMethodLabels: Record<string, string> = {
    fast: "Tez yetkazish (Ekspress)",
    medium: "Standart yetkazish",
    slow: "Rejali yetkazish",
    scheduled: "Hamkor tomonidan vaqtli yetkazish",
    pickup: "O'zim olib ketaman (Sovg'a bonusi bilan)",
  };

  const qrPayload = [
    "SWEETMARKET-OFD",
    `CHEK:${ord.orderNumber}`,
    `STIR:${decryptedStir || "KIRITILMAGAN"}`,
    `SUMMA:${totalAmount} UZS`,
    `QQS:${vatAmount}`,
    `VAQT:${issuedDate.toISOString()}`,
    `IMZO:SW-${fiscalSign}`,
  ].join("|");

  return {
    orderId: ord.id,
    receiptNumber: ord.orderNumber,
    fiscalSign: `SW-${fiscalSign}`,
    issuedAt,
    issuedIso: issuedDate.toISOString(),
    seller: {
      brandName: rest?.name || "SweetMarket",
      legalName: decryptedLegalName,
      stirInn: decryptedStir,
      mfo: decryptedMfo,
      bankAccount: decryptedBankAccount,
      fiscalTerminalId: decryptedTerminalId,
      address: rest?.address || "Toshkent sh.",
      phone: rest?.phone || decryptedOwnerPhone || "-",
      cashierName: rest?.ownerName || rest?.name || "SweetMarket Kassir",
      isVerified: Boolean(rest?.isVerified),
    },
    customer: {
      name: cust ? `${cust.firstName}${cust.lastName ? " " + cust.lastName : ""}` : "Mijoz",
      phone: ord.phone || cust?.phone || "-",
      address:
        ord.deliverySpeed === "pickup"
          ? rest?.pickupAddressNote || rest?.address || "Do'kondan olib ketish"
          : ord.deliveryAddress,
      deliveryMethod: ord.deliverySpeed,
      deliveryMethodLabel: deliveryMethodLabels[ord.deliverySpeed] || "Standart yetkazish",
      scheduledDeliveryAt: ord.scheduledDeliveryAt || null,
      courierName: ord.courierName || null,
    },
    items,
    totals: {
      subtotalAmount,
      birthdayExtrasTotal,
      birthdayExtras: Array.isArray(ord.birthdayExtrasJson) ? ord.birthdayExtrasJson : [],
      cakeInscription: ord.cakeInscription || null,
      deliveryFee,
      serviceFee,
      promoCode: ord.promoCode || null,
      promoDiscount,
      bonusUsed,
      totalAmount,
      vatRate,
      vatAmount,
      pickupBonusAwarded,
      paymentMethod: ord.paymentMethod || "TolovGo",
      paymentStatus: ord.paymentStatus || "pending",
      status: ord.status,
    },
    settlement: {
      partnerGrossShare,
      platformServiceFee: serviceFee,
      courierDeliveryFee: ord.deliverySpeed === "scheduled" ? 0 : deliveryFee,
      netPartnerPayout,
    },
    qrPayload,
  };
}
