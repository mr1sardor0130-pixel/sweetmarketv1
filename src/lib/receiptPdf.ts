import { jsPDF } from "jspdf";
import QRCode from "qrcode";

export interface OfficialReceiptData {
  orderId: number;
  receiptNumber: string;
  fiscalSign: string;
  issuedAt: string;
  issuedIso: string;
  seller: {
    brandName: string;
    legalName: string;
    stirInn: string | null;
    mfo: string | null;
    bankAccount: string | null;
    fiscalTerminalId: string;
    address: string;
    phone: string;
    cashierName: string;
    isVerified: boolean;
  };
  customer: {
    name: string;
    phone: string;
    address: string;
    deliveryMethod: string;
    deliveryMethodLabel: string;
    scheduledDeliveryAt: string | null;
    courierName: string | null;
  };
  items: Array<{
    index: number;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
  }>;
  totals: {
    subtotalAmount: number;
    birthdayExtrasTotal: number;
    birthdayExtras: string[];
    cakeInscription: string | null;
    deliveryFee: number;
    serviceFee: number;
    promoCode: string | null;
    promoDiscount: number;
    bonusUsed: number;
    totalAmount: number;
    vatRate: number;
    vatAmount: number;
    pickupBonusAwarded: number;
    paymentMethod: string;
    paymentStatus: string;
    status: string;
  };
  settlement: {
    partnerGrossShare: number;
    platformServiceFee: number;
    courierDeliveryFee: number;
    netPartnerPayout: number;
  };
  qrPayload: string;
}

function pdfText(raw: unknown): string {
  return String(raw ?? "")
    .replace(/[‘’`ʻʼ]/g, "'")
    .replace(/[“”«»]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/×/g, "x")
    .replace(/№/g, "No.")
    .replace(/[^\x20-\x7E\n]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function fmtMoney(amount: number): string {
  return `${Math.round(Number(amount || 0))
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, " ")} so'm`;
}

export async function downloadOfficialReceiptPdf(receipt: OfficialReceiptData): Promise<void> {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = 210;
  const margin = 15;
  const contentWidth = pageWidth - margin * 2;
  let y = 16;

  // Top Header Box
  doc.setDrawColor(75, 37, 16);
  doc.setFillColor(250, 248, 245);
  doc.roundedRect(margin, y, contentWidth, 34, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(120, 90, 70);
  doc.text("O'ZBEKISTON RESPUBLIKASI  |  RASMIY SAVDO VA FISKAL CHEK", margin + 5, y + 6.5);

  doc.setFontSize(14);
  doc.setTextColor(35, 20, 11);
  doc.text(pdfText(receipt.seller.legalName || receipt.seller.brandName), margin + 5, y + 14);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(80, 60, 48);
  doc.text(
    pdfText(
      `Brend: ${receipt.seller.brandName}${receipt.seller.isVerified ? " (Tasdiqlangan hamkor)" : ""}`
    ),
    margin + 5,
    y + 19.5
  );
  doc.text(pdfText(`Manzil: ${receipt.seller.address}`), margin + 5, y + 24.5);
  doc.text(
    pdfText(
      `STIR (INN): ${receipt.seller.stirInn || "Kiritilmagan"}   |   Tel: ${receipt.seller.phone}`
    ),
    margin + 5,
    y + 29.5
  );

  // Right-aligned Fiscal ID block inside header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(75, 37, 16);
  doc.text(pdfText(`CHEK No. ${receipt.receiptNumber}`), pageWidth - margin - 5, y + 13, {
    align: "right",
  });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(90, 70, 58);
  doc.text(pdfText(`Sana: ${receipt.issuedAt}`), pageWidth - margin - 5, y + 19, {
    align: "right",
  });
  doc.text(
    pdfText(`Fiskal ID: ${receipt.seller.fiscalTerminalId}`),
    pageWidth - margin - 5,
    y + 24,
    { align: "right" }
  );
  doc.text(pdfText(`Imzo: ${receipt.fiscalSign}`), pageWidth - margin - 5, y + 29, {
    align: "right",
  });

  y += 40;

  // Banking & Legal Line (if provided)
  if (receipt.seller.bankAccount || receipt.seller.mfo) {
    doc.setFontSize(8);
    doc.setTextColor(90, 70, 58);
    doc.text(
      pdfText(
        `H/R: ${receipt.seller.bankAccount || "-"}   |   MFO: ${
          receipt.seller.mfo || "-"
        }   |   Mas'ul/Kassir: ${receipt.seller.cashierName}`
      ),
      margin,
      y
    );
    y += 6;
  }

  // Customer & Delivery Info Box
  doc.setDrawColor(230, 223, 214);
  doc.setFillColor(255, 255, 255);
  const custBoxHeight = receipt.customer.scheduledDeliveryAt ? 28 : 23;
  doc.roundedRect(margin, y, contentWidth, custBoxHeight, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(35, 20, 11);
  doc.text("MIJOZ VA YETKAZIB BERISH MA'LUMOTLARI", margin + 4, y + 6);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(60, 45, 35);
  doc.text(
    pdfText(`Mijoz: ${receipt.customer.name}   |   Telefon: ${receipt.customer.phone}`),
    margin + 4,
    y + 12
  );
  const addrWrapped = doc.splitTextToSize(
    pdfText(
      `Usul: ${receipt.customer.deliveryMethodLabel}   |   Manzil: ${receipt.customer.address}`
    ),
    contentWidth - 8
  );
  doc.text(addrWrapped[0] || "", margin + 4, y + 17.5);
  if (receipt.customer.scheduledDeliveryAt) {
    doc.text(
      pdfText(
        `Belgilangan vaqt: ${receipt.customer.scheduledDeliveryAt}${
          receipt.customer.courierName ? `   |   Kuryer: ${receipt.customer.courierName}` : ""
        }`
      ),
      margin + 4,
      y + 23
    );
  }

  y += custBoxHeight + 6;

  // Itemized Products Table Header
  doc.setFillColor(75, 37, 16);
  doc.rect(margin, y, contentWidth, 8, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text("#", margin + 3, y + 5.5);
  doc.text("Mahsulot / Xizmat nomi", margin + 12, y + 5.5);
  doc.text("Soni", margin + 108, y + 5.5, { align: "right" });
  doc.text("Narxi", margin + 140, y + 5.5, { align: "right" });
  doc.text("Jami summa", margin + contentWidth - 3, y + 5.5, { align: "right" });
  y += 8;

  // Table Rows
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);

  const ensureSpace = (needed: number) => {
    if (y + needed > 270) {
      doc.addPage();
      y = 18;
    }
  };

  receipt.items.forEach((item, idx) => {
    const nameLines = doc.splitTextToSize(pdfText(item.name), 88);
    const rowHeight = Math.max(7.5, nameLines.length * 4.5 + 3);
    ensureSpace(rowHeight + 4);

    if (idx % 2 === 1) {
      doc.setFillColor(250, 248, 245);
      doc.rect(margin, y, contentWidth, rowHeight, "F");
    }
    doc.setDrawColor(236, 230, 222);
    doc.line(margin, y + rowHeight, margin + contentWidth, y + rowHeight);

    doc.setTextColor(35, 20, 11);
    doc.text(String(item.index), margin + 3, y + 5);
    doc.text(nameLines, margin + 12, y + 5);
    doc.text(`${item.quantity} dona`, margin + 108, y + 5, { align: "right" });
    doc.text(fmtMoney(item.unitPrice), margin + 140, y + 5, { align: "right" });
    doc.setFont("helvetica", "bold");
    doc.text(fmtMoney(item.lineTotal), margin + contentWidth - 3, y + 5, { align: "right" });
    doc.setFont("helvetica", "normal");
    y += rowHeight;
  });

  if (receipt.totals.birthdayExtrasTotal > 0 || receipt.totals.cakeInscription) {
    ensureSpace(12);
    doc.setFillColor(253, 249, 240);
    doc.rect(margin, y, contentWidth, 9, "F");
    doc.setDrawColor(236, 230, 222);
    doc.line(margin, y + 9, margin + contentWidth, y + 9);
    const extraLabel = [
      receipt.totals.cakeInscription ? `Yozuv: "${receipt.totals.cakeInscription}"` : null,
      receipt.totals.birthdayExtras.length
        ? `Qo'shimcha: ${receipt.totals.birthdayExtras.join(", ")}`
        : null,
    ]
      .filter(Boolean)
      .join(" | ");
    doc.text("+", margin + 3, y + 5.8);
    doc.text(pdfText(extraLabel || "Bayram qo'shimchalari").slice(0, 58), margin + 12, y + 5.8);
    doc.text("1", margin + 108, y + 5.8, { align: "right" });
    doc.text(fmtMoney(receipt.totals.birthdayExtrasTotal), margin + 140, y + 5.8, {
      align: "right",
    });
    doc.setFont("helvetica", "bold");
    doc.text(fmtMoney(receipt.totals.birthdayExtrasTotal), margin + contentWidth - 3, y + 5.8, {
      align: "right",
    });
    doc.setFont("helvetica", "normal");
    y += 9;
  }

  y += 6;
  ensureSpace(64);

  // Totals & Tax Breakdown Box
  const summaryLines: Array<{ label: string; value: string; bold?: boolean }> = [
    { label: "Mahsulotlar summasi:", value: fmtMoney(receipt.totals.subtotalAmount) },
  ];
  if (receipt.totals.birthdayExtrasTotal > 0) {
    summaryLines.push({
      label: "Tug'ilgan kun qo'shimchalari:",
      value: fmtMoney(receipt.totals.birthdayExtrasTotal),
    });
  }
  summaryLines.push({
    label: "Yetkazib berish xizmati:",
    value: receipt.totals.deliveryFee > 0 ? fmtMoney(receipt.totals.deliveryFee) : "Bepul (0 so'm)",
  });
  if (receipt.totals.serviceFee > 0) {
    summaryLines.push({
      label: "Platforma xizmat haqi:",
      value: fmtMoney(receipt.totals.serviceFee),
    });
  }
  if (receipt.totals.promoDiscount > 0) {
    summaryLines.push({
      label: `Promo chegirma${receipt.totals.promoCode ? ` (${receipt.totals.promoCode})` : ""}:`,
      value: `-${fmtMoney(receipt.totals.promoDiscount)}`,
    });
  }
  if (receipt.totals.bonusUsed > 0) {
    summaryLines.push({
      label: "Bonus tangalar ishlatildi:",
      value: `-${fmtMoney(receipt.totals.bonusUsed)}`,
    });
  }
  summaryLines.push({
    label:
      receipt.totals.vatRate > 0
        ? `Shundan QQS (${receipt.totals.vatRate}%):`
        : "QQS stavkasi:",
    value:
      receipt.totals.vatRate > 0
        ? fmtMoney(receipt.totals.vatAmount)
        : "0 so'm (QQSsiz / YaTT)",
  });

  const summaryHeight = summaryLines.length * 5.8 + 16;
  doc.setDrawColor(230, 223, 214);
  doc.setFillColor(250, 248, 245);
  doc.roundedRect(margin, y, contentWidth, summaryHeight, 2, 2, "FD");

  let sy = y + 6;
  doc.setFontSize(8.5);
  summaryLines.forEach((row) => {
    doc.setFont("helvetica", row.bold ? "bold" : "normal");
    doc.setTextColor(75, 55, 42);
    doc.text(pdfText(row.label), margin + 5, sy);
    doc.setTextColor(35, 20, 11);
    doc.text(pdfText(row.value), margin + contentWidth - 5, sy, { align: "right" });
    sy += 5.8;
  });

  doc.setDrawColor(75, 37, 16);
  doc.line(margin + 5, sy - 1, margin + contentWidth - 5, sy - 1);
  sy += 5.5;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(35, 20, 11);
  doc.text("JAMI TO'LANGAN SUMMA:", margin + 5, sy);
  doc.setTextColor(75, 37, 16);
  doc.text(fmtMoney(receipt.totals.totalAmount), margin + contentWidth - 5, sy, { align: "right" });

  y += summaryHeight + 5;

  // Payment status & Pickup gift note
  ensureSpace(24);
  const payStatusText =
    receipt.totals.paymentStatus === "paid"
      ? "TO'LANGAN (Tasdiqlangan)"
      : receipt.totals.paymentStatus === "refunded"
      ? "QAYTARILGAN"
      : "TO'LOV KUTILMOQDA";

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(60, 45, 35);
  doc.text(
    pdfText(`To'lov usuli: ${receipt.totals.paymentMethod}   |   Holat: ${payStatusText}`),
    margin,
    y + 4
  );
  y += 7;

  if (receipt.totals.pickupBonusAwarded > 0) {
    doc.setTextColor(15, 118, 70);
    doc.text(
      pdfText(
        `Sovg'a bonusi: "O'zim olib ketaman" uchun mijozga +${fmtMoney(
          receipt.totals.pickupBonusAwarded
        )} bonus berildi.`
      ),
      margin,
      y + 3
    );
    y += 7;
  }

  // Fair Settlement Block for Partner Accounting
  ensureSpace(30);
  doc.setDrawColor(210, 200, 188);
  doc.setFillColor(255, 255, 255);
  doc.roundedRect(margin, y, contentWidth, 24, 2, 2, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(75, 37, 16);
  doc.text("HAMKOR UCHUN SHAFFOF HISOB-KITOB (ADOLATLI TAQSIMOT)", margin + 4, y + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.2);
  doc.setTextColor(55, 42, 34);
  doc.text(
    pdfText(
      `Hamkor mahsulot/xizmat ulushi: ${fmtMoney(
        receipt.settlement.partnerGrossShare
      )}   |   Platforma xizmat haqi: ${fmtMoney(receipt.settlement.platformServiceFee)}`
    ),
    margin + 4,
    y + 12.5
  );
  doc.setFont("helvetica", "bold");
  doc.text(
    pdfText(`Hamkorga o'tkaziladigan sof summa: ${fmtMoney(receipt.settlement.netPartnerPayout)}`),
    margin + 4,
    y + 19
  );
  y += 30;

  // QR Code & Official Verification Stamp Footer
  ensureSpace(44);
  try {
    const qrDataUrl = await QRCode.toDataURL(receipt.qrPayload, {
      margin: 1,
      width: 240,
      color: { dark: "#23140B", light: "#FFFFFF" },
    });
    doc.setDrawColor(230, 223, 214);
    doc.roundedRect(margin, y, contentWidth, 38, 2, 2, "S");
    doc.addImage(qrDataUrl, "PNG", margin + 4, y + 4, 30, 30);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.setTextColor(35, 20, 11);
    doc.text("ELEKTRON FISKAL TASDIQ VA QR TEKSHIRUV", margin + 38, y + 10);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(80, 62, 50);
    doc.text(pdfText(`Chek raqami: ${receipt.receiptNumber}`), margin + 38, y + 16);
    doc.text(pdfText(`Elektron imzo: ${receipt.fiscalSign}`), margin + 38, y + 21);
    doc.text(
      pdfText(
        `Huquqiy asos: O'zbekiston Respublikasi Soliq kodeksi va elektron tijorat tartibi bo'yicha rasmiy hujjat.`
      ),
      margin + 38,
      y + 26.5,
      { maxWidth: contentWidth - 44 }
    );
    doc.text(
      pdfText(`Mas'ul shaxs: ${receipt.seller.cashierName}   |   M.O'. (Elektron muhr)`),
      margin + 38,
      y + 34
    );
  } catch {
    doc.setFontSize(8);
    doc.text(pdfText(`Elektron imzo: ${receipt.fiscalSign}`), margin, y + 8);
  }

  const safeOrderNum = receipt.receiptNumber.replace(/[^A-Za-z0-9_-]/g, "");
  doc.save(`Chek-${safeOrderNum || receipt.orderId}.pdf`);
}
