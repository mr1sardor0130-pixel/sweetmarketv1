import PptxGenJS from "pptxgenjs";
import { jsPDF } from "jspdf";
import type { PitchDeckContact, PitchSlide } from "../types/pitchDeck";
import { DEFAULT_DECK_CONTACT, formatContactLine } from "./pitchDeckDefaults";

interface ExportOptions {
  slides: PitchSlide[];
  title: string;
  storeName: string;
  contact?: PitchDeckContact;
  onProgress?: (current: number, total: number, label: string) => void;
}

const SLIDE_W_IN = 13.333;
const SLIDE_H_IN = 7.5;
const PDF_CANVAS_W = 1920;
const PDF_CANVAS_H = 1080;

function stripHash(hex: string | undefined, fallback: string): string {
  const clean = (hex || "").trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return clean.toUpperCase();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return clean
      .split("")
      .map((c) => c + c)
      .join("")
      .toUpperCase();
  }
  return fallback;
}

function safeFilename(raw: string, ext: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9\u0400-\u04FF_-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 60);
  return `${cleaned || "sweetmarket_taqdimot"}.${ext}`;
}

function getThemeColors(slide: PitchSlide) {
  const hasImg = Boolean(slide.backgroundImage);
  const isCocoa = slide.theme === "cocoa";
  const isDark = hasImg || slide.theme === "obsidian" || isCocoa;
  if (isCocoa) {
    return {
      isDark: true,
      bg: "#261409",
      surface: "rgba(38, 20, 9, 0.78)",
      surfaceHex: "2C180C",
      text: "#FAF6F0",
      textHex: "FAF6F0",
      muted: "#E2CEBA",
      mutedHex: "E2CEBA",
      border: "rgba(214, 194, 174, 0.30)",
      borderHex: "5C412E",
      headHex: "3E2212",
      accent: `#${stripHash(slide.accentColor, "F59E0B")}`,
      accentHex: stripHash(slide.accentColor, "F59E0B"),
    };
  }
  if (isDark) {
    return {
      isDark: true,
      bg: "#0F172A",
      surface: "rgba(15, 23, 42, 0.76)",
      surfaceHex: "152036",
      text: "#F8FAFC",
      textHex: "F8FAFC",
      muted: "#CBD5E1",
      mutedHex: "CBD5E1",
      border: "rgba(148, 163, 184, 0.30)",
      borderHex: "3B4A62",
      headHex: "1E293B",
      accent: `#${stripHash(slide.accentColor, "D97706")}`,
      accentHex: stripHash(slide.accentColor, "D97706"),
    };
  }
  return {
    isDark: false,
    bg: "#FFFFFF",
    surface: "#F8FAFC",
    surfaceHex: "F8FAFC",
    text: "#0F172A",
    textHex: "0F172A",
    muted: "#475569",
    mutedHex: "475569",
    border: "#CBD5E1",
    borderHex: "CBD5E1",
    headHex: "E2E8F0",
    accent: `#${stripHash(slide.accentColor, "5B2E10")}`,
    accentHex: stripHash(slide.accentColor, "5B2E10"),
  };
}

function loadImageElement(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    const timer = window.setTimeout(() => resolve(null), 9000);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

async function imageUrlToBase64Jpeg(
  url: string | undefined,
  maxWidth = 1600,
  quality = 0.86
): Promise<string | null> {
  if (!url) return null;
  const img = await loadImageElement(url);
  if (!img || !img.naturalWidth || !img.naturalHeight) return null;
  try {
    const targetW = Math.min(maxWidth, img.naturalWidth);
    const targetH = Math.round((targetW * 9) / 16);
    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    drawCoverImage(ctx, img, 0, 0, targetW, targetH);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    return null;
  }
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number
) {
  const imgRatio = img.naturalWidth / img.naturalHeight;
  const boxRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = img.naturalWidth;
  let sh = img.naturalHeight;
  if (imgRatio > boxRatio) {
    sw = img.naturalHeight * boxRatio;
    sx = (img.naturalWidth - sw) / 2;
  } else {
    sh = img.naturalWidth / boxRatio;
    sy = (img.naturalHeight - sh) / 2;
  }
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 4
): string[] {
  const words = (text || "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (let i = 0; i < words.length; i++) {
    const test = current ? `${current} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) {
        const rest = words.slice(i + 1);
        let last = current;
        for (const w of rest) {
          const t = `${last} ${w}`;
          if (ctx.measureText(t).width <= maxWidth) last = t;
          else {
            while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
              last = last.slice(0, -1);
            }
            last = `${last}…`;
            break;
          }
        }
        lines.push(last);
        return lines;
      }
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function fitTextSingleLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  const clean = text || "";
  if (ctx.measureText(clean).width <= maxWidth) return clean;
  let cut = clean;
  while (cut.length > 2 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

/**
 * Generates an identical 1920x1080 16:9 multi-page crisp PDF directly in-browser.
 */
export async function exportPitchDeckPdf({
  slides,
  title,
  storeName,
  contact,
  onProgress,
}: ExportOptions): Promise<void> {
  const c = contact || DEFAULT_DECK_CONTACT;
  const pdf = new jsPDF({
    orientation: "landscape",
    unit: "in",
    format: [SLIDE_W_IN, SLIDE_H_IN],
    compress: true,
  });

  if (document.fonts?.ready) {
    await document.fonts.ready.catch(() => {});
  }

  const canvas = document.createElement("canvas");
  canvas.width = PDF_CANVAS_W;
  canvas.height = PDF_CANVAS_H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas muhiti ishga tushmadi.");

  const fontDisplay = '"Plus Jakarta Sans", "Inter", system-ui, sans-serif';
  const fontBody = '"Inter", system-ui, sans-serif';
  const fontMono = '"JetBrains Mono", ui-monospace, monospace';
  const padX = 104;
  const topY = 60;
  const footerY = PDF_CANVAS_H - 64;
  const contentW = PDF_CANVAS_W - padX * 2;
  const contactLine = formatContactLine(c);

  for (let i = 0; i < slides.length; i++) {
    onProgress?.(i + 1, slides.length, `PDF slayd ${i + 1}/${slides.length}`);
    const s = slides[i];
    const tc = getThemeColors(s);
    const isLast = i === slides.length - 1;
    const scrim =
      typeof s.overlayOpacity === "number"
        ? Math.max(0.18, Math.min(0.92, s.overlayOpacity))
        : s.layout === "cover"
        ? 0.44
        : 0.74;

    // Background fill
    ctx.fillStyle = tc.bg;
    ctx.fillRect(0, 0, PDF_CANVAS_W, PDF_CANVAS_H);

    // Background 16:9 photo + directional scrim
    if (s.backgroundImage) {
      const img = await loadImageElement(s.backgroundImage);
      if (img) {
        drawCoverImage(ctx, img, 0, 0, PDF_CANVAS_W, PDF_CANVAS_H);
        const grad = ctx.createLinearGradient(0, 0, PDF_CANVAS_W, PDF_CANVAS_H * 0.25);
        grad.addColorStop(0, `rgba(10, 12, 18, ${Math.min(0.94, scrim + 0.14)})`);
        grad.addColorStop(0.56, `rgba(10, 12, 18, ${scrim})`);
        grad.addColorStop(1, `rgba(10, 12, 18, ${Math.max(0.16, scrim - 0.24)})`);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, PDF_CANVAS_W, PDF_CANVAS_H);
      }
    }

    // Top bar
    ctx.font = `600 20px ${fontBody}`;
    ctx.fillStyle = tc.muted;
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(
      `${(s.sectionLabel || String(i + 1).padStart(2, "0")).toUpperCase()}  ·  ${storeName.toUpperCase()}`,
      padX,
      topY
    );
    ctx.font = `600 20px ${fontMono}`;
    ctx.textAlign = "right";
    ctx.fillText(
      `${String(i + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`,
      PDF_CANVAS_W - padX,
      topY
    );

    // Content area
    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    if (s.layout === "cover") {
      // Accent bar
      ctx.fillStyle = tc.accent;
      ctx.fillRect(padX, 270, 108, 6);

      ctx.font = `700 108px ${fontDisplay}`;
      ctx.fillStyle = tc.text;
      const tLines = wrapTextLines(ctx, s.title, contentW * 0.68, 2);
      let cy = 304;
      for (const ln of tLines) {
        ctx.fillText(ln, padX, cy);
        cy += 116;
      }

      if (s.subtitle) {
        ctx.font = `400 32px ${fontBody}`;
        ctx.fillStyle = tc.muted;
        const subLines = wrapTextLines(ctx, s.subtitle, contentW * 0.62, 4);
        cy += 18;
        for (const ln of subLines) {
          ctx.fillText(ln, padX, cy);
          cy += 46;
        }
      }

      // 4 Cover Metrics
      if (s.metrics.length > 0) {
        const barY = footerY - 148;
        ctx.strokeStyle = tc.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(padX, barY);
        ctx.lineTo(PDF_CANVAS_W - padX, barY);
        ctx.stroke();

        const cols = Math.min(4, s.metrics.length);
        const colW = contentW / cols;
        for (let mi = 0; mi < cols; mi++) {
          const mx = padX + mi * colW;
          const m = s.metrics[mi];
          ctx.font = `500 20px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(fitTextSingleLine(ctx, m.label, colW - 30), mx, barY + 26);
          ctx.font = `700 30px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(fitTextSingleLine(ctx, m.value, colW - 30), mx, barY + 62);
        }
      }
    } else {
      // Standard slide heading
      ctx.font = `700 58px ${fontDisplay}`;
      ctx.fillStyle = tc.text;
      ctx.fillText(fitTextSingleLine(ctx, s.title, contentW), padX, 118);

      let bodyTop = 198;
      if (s.subtitle) {
        ctx.font = `400 25px ${fontBody}`;
        ctx.fillStyle = tc.muted;
        const subLines = wrapTextLines(ctx, s.subtitle, contentW * 0.88, 2);
        let sy = 192;
        for (const ln of subLines) {
          ctx.fillText(ln, padX, sy);
          sy += 35;
        }
        bodyTop = sy + 28;
      }
      const bodyBottom = isLast ? footerY - 126 : footerY - 38;
      const bodyH = Math.max(240, bodyBottom - bodyTop);

      // Market TAM / SAM / SOM
      if (s.layout === "market" && s.marketSizing) {
        const ms = s.marketSizing;
        const cx = padX + 275;
        const cy = bodyTop + bodyH / 2 + 6;
        const rTam = Math.min(245, bodyH / 2 - 10);
        const rSam = rTam * 0.72;
        const rSom = rTam * 0.44;

        ctx.beginPath();
        ctx.arc(cx, cy, rTam, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(148,163,184,0.16)";
        ctx.fill();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = tc.border;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy + (rTam - rSam) * 0.72, rSam, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(217,119,6,0.22)";
        ctx.fill();
        ctx.strokeStyle = tc.accent;
        ctx.stroke();

        const somCy = cy + (rTam - rSom) * 0.8;
        ctx.beginPath();
        ctx.arc(cx, somCy, rSom, 0, Math.PI * 2);
        ctx.fillStyle = tc.accent;
        ctx.fill();

        ctx.textAlign = "center";
        ctx.font = `700 22px ${fontMono}`;
        ctx.fillStyle = tc.text;
        ctx.fillText(`TAM · ${ms.tam.valuePrimary}`, cx, cy - rTam + 54);
        ctx.fillText(`SAM · ${ms.sam.valuePrimary}`, cx, cy - rSam + 98);
        ctx.fillStyle = "#FFFFFF";
        ctx.fillText("SOM", cx, somCy - 24);
        ctx.font = `700 28px ${fontMono}`;
        ctx.fillText(ms.som.valuePrimary, cx, somCy + 8);
        ctx.textAlign = "left";

        // 3 tier cards on right
        const rightX = padX + 610;
        const rightW = contentW - 610;
        const cardH = 148;
        const tiers = [ms.tam, ms.sam, ms.som];
        tiers.forEach((tier, ti) => {
          const y = bodyTop + 18 + ti * (cardH + 24);
          drawRoundedRect(ctx, rightX, y, rightW, cardH, 16);
          ctx.fillStyle = ti === 2 ? tc.accent : tc.surface;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = ti === 2 ? tc.accent : tc.border;
          ctx.stroke();

          ctx.fillStyle = ti === 2 ? "#FFFFFF" : tc.text;
          ctx.font = `700 25px ${fontDisplay}`;
          ctx.fillText(`${tier.code} · ${fitTextSingleLine(ctx, tier.title, rightW - 280)}`, rightX + 30, y + 26);

          ctx.textAlign = "right";
          ctx.font = `700 32px ${fontMono}`;
          ctx.fillText(tier.valuePrimary, rightX + rightW - 30, y + 22);
          ctx.font = `600 20px ${fontMono}`;
          ctx.fillStyle = ti === 2 ? "rgba(255,255,255,0.9)" : tc.muted;
          ctx.fillText(tier.valueSecondary, rightX + rightW - 30, y + 70);
          ctx.textAlign = "left";

          ctx.font = `400 20px ${fontBody}`;
          ctx.fillStyle = ti === 2 ? "rgba(255,255,255,0.92)" : tc.muted;
          const dl = wrapTextLines(ctx, tier.description, rightW - 290, 2);
          dl.forEach((ln, li) => ctx.fillText(ln, rightX + 30, y + 70 + li * 26));
        });

        if (ms.methodologyNote) {
          ctx.font = `400 18px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(fitTextSingleLine(ctx, ms.methodologyNote, rightW), rightX, bodyTop + 18 + 3 * (cardH + 24) + 6);
        }
      }

      // Forecast layout
      else if (s.layout === "forecast") {
        const leftW = Math.round(contentW * 0.42);
        const rightX = padX + leftW + 56;
        const rightW = contentW - leftW - 56;

        // Bar chart on left
        if (s.chartTitle) {
          ctx.font = `600 20px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(s.chartTitle, padX, bodyTop + 8);
        }
        const chartBaseY = bodyBottom - 54;
        const chartMaxH = bodyH - 120;
        const bars = s.chartBars.slice(0, 4);
        const maxVal = Math.max(...bars.map((b) => b.value || 0), 1);
        ctx.strokeStyle = tc.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(padX, chartBaseY);
        ctx.lineTo(padX + leftW, chartBaseY);
        ctx.stroke();

        const bw = (leftW - (bars.length - 1) * 40) / Math.max(bars.length, 1);
        bars.forEach((b, bi) => {
          const bh = Math.max(36, Math.round(((b.value || 0) / maxVal) * chartMaxH));
          const bx = padX + bi * (bw + 40);
          const by = chartBaseY - bh;
          ctx.save();
          ctx.globalAlpha = 0.52 + (bi / Math.max(bars.length - 1, 1)) * 0.48;
          drawRoundedRect(ctx, bx, by, bw, bh, 12);
          ctx.fillStyle = tc.accent;
          ctx.fill();
          ctx.restore();

          ctx.textAlign = "center";
          ctx.font = `700 22px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(b.displayValue, bx + bw / 2, by - 34);
          ctx.font = `500 20px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(b.label, bx + bw / 2, chartBaseY + 18);
        });
        ctx.textAlign = "left";

        // Right KPI 2x2 grid
        const metrics = s.metrics.slice(0, 4);
        const kW = (rightW - 24) / 2;
        const kH = 128;
        metrics.forEach((m, mi) => {
          const col = mi % 2;
          const row = Math.floor(mi / 2);
          const mx = rightX + col * (kW + 24);
          const my = bodyTop + row * (kH + 20);
          drawRoundedRect(ctx, mx, my, kW, kH, 14);
          ctx.fillStyle = tc.surface;
          ctx.fill();
          ctx.strokeStyle = tc.border;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.font = `500 18px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(fitTextSingleLine(ctx, m.label, kW - 36), mx + 22, my + 20);
          ctx.font = `700 30px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(fitTextSingleLine(ctx, m.value, kW - 36), mx + 22, my + 52);
          if (m.note) {
            ctx.font = `400 17px ${fontBody}`;
            ctx.fillStyle = tc.muted;
            ctx.fillText(fitTextSingleLine(ctx, m.note, kW - 36), mx + 22, my + 94);
          }
        });

        // Table below KPIs
        if (s.table.headers.length > 0) {
          drawCanvasTable(
            ctx,
            s.table.headers,
            s.table.rows.slice(0, 4),
            rightX,
            bodyTop + 298,
            rightW,
            Math.max(190, bodyBottom - (bodyTop + 298)),
            tc,
            fontBody,
            fontMono,
            -1
          );
        }
      }

      // KPIs layout
      else if (s.layout === "kpis") {
        const metrics = s.metrics.slice(0, 4);
        const cols = Math.max(1, metrics.length);
        const gap = 28;
        const cardW = (contentW - gap * (cols - 1)) / cols;
        const cardH = 210;
        const cardY = bodyTop + 18;
        metrics.forEach((m, mi) => {
          const x = padX + mi * (cardW + gap);
          drawRoundedRect(ctx, x, cardY, cardW, cardH, 16);
          ctx.fillStyle = tc.surface;
          ctx.fill();
          ctx.strokeStyle = tc.border;
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.font = `500 21px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(fitTextSingleLine(ctx, m.label, cardW - 44), x + 26, cardY + 34);
          ctx.font = `700 38px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(fitTextSingleLine(ctx, m.value, cardW - 44), x + 26, cardY + 86);
          if (m.note) {
            ctx.font = `400 19px ${fontBody}`;
            ctx.fillStyle = tc.muted;
            ctx.fillText(fitTextSingleLine(ctx, m.note, cardW - 44), x + 26, cardY + 148);
          }
        });

        if (s.bullets.length > 0) {
          const byStart = cardY + cardH + 54;
          ctx.strokeStyle = tc.border;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(padX, byStart - 22);
          ctx.lineTo(PDF_CANVAS_W - padX, byStart - 22);
          ctx.stroke();

          let ly = byStart + 14;
          s.bullets.slice(0, 5).forEach((b) => {
            ctx.fillStyle = tc.accent;
            ctx.beginPath();
            ctx.arc(padX + 9, ly + 15, 7, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = `400 27px ${fontBody}`;
            ctx.fillStyle = tc.text;
            const lines = wrapTextLines(ctx, b, contentW - 44, 2);
            lines.forEach((ln) => {
              ctx.fillText(ln, padX + 34, ly);
              ly += 38;
            });
            ly += 18;
          });
        }
      }

      // Chart layout
      else if (s.layout === "chart") {
        const leftW = Math.round(contentW * 0.64);
        const rightX = padX + leftW + 58;
        const rightW = contentW - leftW - 58;
        const chartBaseY = bodyBottom - 54;
        const chartMaxH = bodyH - 126;

        if (s.chartTitle) {
          ctx.font = `600 22px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(s.chartTitle, padX, bodyTop + 10);
        }

        ctx.strokeStyle = tc.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(padX, chartBaseY);
        ctx.lineTo(padX + leftW, chartBaseY);
        ctx.stroke();

        const bars = s.chartBars.slice(0, 8);
        const maxVal = Math.max(...bars.map((b) => b.value || 0), 1);
        const gap = 26;
        const bw = (leftW - gap * Math.max(bars.length - 1, 0)) / Math.max(bars.length, 1);
        bars.forEach((b, bi) => {
          const bh = Math.max(30, Math.round(((b.value || 0) / maxVal) * chartMaxH));
          const bx = padX + bi * (bw + gap);
          const by = chartBaseY - bh;
          ctx.save();
          ctx.globalAlpha = bi === bars.length - 1 ? 1 : 0.62;
          drawRoundedRect(ctx, bx, by, bw, bh, 10);
          ctx.fillStyle = bi === bars.length - 1 ? tc.accent : tc.muted;
          ctx.fill();
          ctx.restore();

          ctx.textAlign = "center";
          ctx.font = `700 20px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(fitTextSingleLine(ctx, b.displayValue, bw + 18), bx + bw / 2, by - 32);
          ctx.font = `500 19px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(fitTextSingleLine(ctx, b.label, bw + 18), bx + bw / 2, chartBaseY + 18);
        });
        ctx.textAlign = "left";

        let ry = bodyTop + 26;
        s.metrics.slice(0, 3).forEach((m) => {
          ctx.font = `500 20px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(m.label, rightX, ry);
          ctx.font = `700 38px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(m.value, rightX, ry + 32);
          ctx.strokeStyle = tc.border;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(rightX, ry + 92);
          ctx.lineTo(rightX + rightW, ry + 92);
          ctx.stroke();
          ry += 116;
        });

        s.table.rows.slice(-4).forEach((r) => {
          if (ry > bodyBottom - 36) return;
          ctx.font = `400 19px ${fontBody}`;
          ctx.fillStyle = tc.muted;
          ctx.fillText(fitTextSingleLine(ctx, r[0] || "", rightW * 0.58), rightX, ry);
          ctx.textAlign = "right";
          ctx.font = `600 20px ${fontMono}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(r[2] || r[1] || "", rightX + rightW, ry);
          ctx.textAlign = "left";
          ry += 38;
        });
      }

      // Table / Comparison layout
      else if (s.layout === "table" || s.layout === "comparison") {
        let tTop = bodyTop + 12;
        if (s.layout === "table" && s.metrics.length > 0) {
          const cols = Math.min(4, s.metrics.length);
          const cw = contentW / cols;
          s.metrics.slice(0, cols).forEach((m, mi) => {
            ctx.font = `500 20px ${fontBody}`;
            ctx.fillStyle = tc.muted;
            ctx.fillText(m.label, padX + mi * cw, tTop);
            ctx.font = `700 34px ${fontMono}`;
            ctx.fillStyle = tc.text;
            ctx.fillText(fitTextSingleLine(ctx, m.value, cw - 28), padX + mi * cw, tTop + 30);
          });
          tTop += 98;
        }
        drawCanvasTable(
          ctx,
          s.table.headers,
          s.table.rows.slice(0, 8),
          padX,
          tTop,
          contentW,
          Math.max(200, bodyBottom - tTop),
          tc,
          fontBody,
          fontMono,
          s.layout === "comparison" ? 1 : -1
        );
      }

      // Split layout
      else if (s.layout === "split") {
        const halfW = (contentW - 88) / 2;
        const bars = s.chartBars.slice(0, 6);
        const maxVal = Math.max(...bars.map((b) => b.value || 0), 1);
        let ly = bodyTop + 26;
        bars.forEach((b) => {
          ctx.font = `600 23px ${fontBody}`;
          ctx.fillStyle = tc.text;
          ctx.fillText(fitTextSingleLine(ctx, b.label, halfW - 140), padX, ly);
          ctx.textAlign = "right";
          ctx.font = `700 23px ${fontMono}`;
          ctx.fillText(b.displayValue, padX + halfW, ly);
          ctx.textAlign = "left";

          drawRoundedRect(ctx, padX, ly + 40, halfW, 16, 8);
          ctx.fillStyle = tc.surface;
          ctx.fill();

          const pw = Math.max(20, Math.round(((b.value || 0) / maxVal) * halfW));
          drawRoundedRect(ctx, padX, ly + 40, pw, 16, 8);
          ctx.fillStyle = tc.accent;
          ctx.fill();
          ly += 88;
        });

        const rx = padX + halfW + 88;
        ctx.strokeStyle = tc.border;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(rx - 44, bodyTop + 18);
        ctx.lineTo(rx - 44, bodyBottom - 16);
        ctx.stroke();

        ctx.font = `700 22px ${fontBody}`;
        ctx.fillStyle = tc.muted;
        ctx.fillText("Asosiy pozitsiyalar", rx, bodyTop + 18);
        let ry = bodyTop + 68;
        s.bullets.slice(0, 6).forEach((b, bi) => {
          ctx.font = `700 24px ${fontMono}`;
          ctx.fillStyle = tc.accent;
          ctx.fillText(String(bi + 1).padStart(2, "0"), rx, ry);
          ctx.font = `400 24px ${fontBody}`;
          ctx.fillStyle = tc.text;
          const lines = wrapTextLines(ctx, b, halfW - 56, 2);
          lines.forEach((ln) => {
            ctx.fillText(ln, rx + 52, ry);
            ry += 34;
          });
          ry += 24;
        });
      }

      // Bullets layout
      else if (s.layout === "bullets") {
        let ly = bodyTop + 56;
        s.bullets.slice(0, 7).forEach((b) => {
          ctx.fillStyle = tc.accent;
          ctx.beginPath();
          ctx.arc(padX + 12, ly + 20, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.font = `400 32px ${fontBody}`;
          ctx.fillStyle = tc.text;
          const lines = wrapTextLines(ctx, b, contentW * 0.72, 2);
          lines.forEach((ln) => {
            ctx.fillText(ln, padX + 46, ly);
            ly += 46;
          });
          ly += 34;
        });
      }
    }

    // Free Canvas overlay elements
    for (const el of s.elements) {
      const ex = (el.x / 100) * PDF_CANVAS_W;
      const ey = (el.y / 100) * PDF_CANVAS_H;
      const ew = (el.w / 100) * PDF_CANVAS_W;
      if (el.type === "divider") {
        ctx.fillStyle = el.color || tc.accent;
        ctx.fillRect(ex, ey, ew, 4);
      } else if (el.type === "metric") {
        drawRoundedRect(ctx, ex, ey, ew, 118, 12);
        ctx.fillStyle = el.bgColor || tc.surface;
        ctx.fill();
        ctx.strokeStyle = tc.border;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.font = `500 18px ${fontBody}`;
        ctx.fillStyle = tc.muted;
        ctx.fillText(el.label || "Ko'rsatkich", ex + 20, ey + 20);
        ctx.font = `700 ${Math.round((el.fontSize || 24) * 1.9)}px ${fontMono}`;
        ctx.fillStyle = el.color || tc.text;
        ctx.fillText(fitTextSingleLine(ctx, el.text, ew - 40), ex + 20, ey + 52);
      } else {
        if (el.type === "note") {
          drawRoundedRect(ctx, ex, ey, ew, 94, 12);
          ctx.fillStyle = el.bgColor || tc.surface;
          ctx.fill();
          ctx.strokeStyle = tc.border;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        ctx.font = `${el.bold ? "700" : "400"} ${Math.round((el.fontSize || 16) * 1.85)}px ${fontBody}`;
        ctx.fillStyle = el.color || tc.text;
        const lines = wrapTextLines(ctx, el.text, ew - 32, 3);
        lines.forEach((ln, li) => ctx.fillText(ln, ex + 16, ey + 18 + li * 36));
      }
    }

    // Dedicated Closing Slide Contact Card (Slide 11)
    if (isLast) {
      const cardY = footerY - 108;
      drawRoundedRect(ctx, padX, cardY, contentW, 84, 14);
      ctx.fillStyle = tc.surface;
      ctx.fill();
      ctx.strokeStyle = tc.accent;
      ctx.lineWidth = 2;
      ctx.stroke();

      const items = [
        { k: "Asoschi", v: c.founderName },
        { k: "Telefon", v: c.phone },
        { k: "Telegram", v: c.telegramHandle },
        { k: "Email", v: c.email },
        { k: "Rasmiy sayt", v: c.websiteUrl.replace(/^https?:\/\//i, "") },
      ];
      const cw = contentW / items.length;
      items.forEach((it, ii) => {
        const ix = padX + ii * cw + 22;
        ctx.font = `600 15px ${fontBody}`;
        ctx.fillStyle = tc.accent;
        ctx.fillText(it.k.toUpperCase(), ix, cardY + 18);
        ctx.font = `600 19px ${fontMono}`;
        ctx.fillStyle = tc.text;
        ctx.fillText(fitTextSingleLine(ctx, it.v, cw - 34), ix, cardY + 46);
      });
    }

    // Quiet Bottom Footer Bar (every slide)
    ctx.strokeStyle = tc.border;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(padX, footerY - 14);
    ctx.lineTo(PDF_CANVAS_W - padX, footerY - 14);
    ctx.stroke();

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = `500 19px ${fontMono}`;
    ctx.fillStyle = tc.muted;
    ctx.fillText(contactLine, padX, footerY + 16);

    ctx.textAlign = "right";
    ctx.font = `500 18px ${fontBody}`;
    ctx.fillText(c.companyName ? `${c.companyName} · ${storeName}` : storeName, PDF_CANVAS_W - padX, footerY + 16);

    const imgData = canvas.toDataURL("image/jpeg", 0.92);
    if (i > 0) pdf.addPage([SLIDE_W_IN, SLIDE_H_IN], "landscape");
    pdf.addImage(imgData, "JPEG", 0, 0, SLIDE_W_IN, SLIDE_H_IN, undefined, "FAST");
  }

  pdf.save(safeFilename(title, "pdf"));
}

function drawCanvasTable(
  ctx: CanvasRenderingContext2D,
  headers: string[],
  rows: string[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tc: ReturnType<typeof getThemeColors>,
  fontBody: string,
  fontMono: string,
  highlightCol: number
) {
  if (headers.length === 0) return;
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.fillStyle = tc.surface;
  ctx.fill();
  ctx.strokeStyle = tc.border;
  ctx.lineWidth = 2;
  ctx.stroke();

  const totalRows = rows.length + 1;
  const rowH = Math.min(72, Math.max(42, h / Math.max(totalRows, 1)));
  const colW = w / headers.length;

  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, 14);
  ctx.clip();

  // Header row
  ctx.fillStyle = tc.isDark ? "rgba(30, 41, 59, 0.92)" : "#E2E8F0";
  ctx.fillRect(x, y, w, rowH);
  if (highlightCol >= 0 && highlightCol < headers.length) {
    ctx.fillStyle = tc.accent;
    ctx.fillRect(x + highlightCol * colW, y, colW, rowH);
  }

  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  headers.forEach((hd, ci) => {
    ctx.font = `700 20px ${fontBody}`;
    ctx.fillStyle = ci === highlightCol ? "#FFFFFF" : tc.text;
    ctx.fillText(fitTextSingleLine(ctx, hd, colW - 28), x + ci * colW + 18, y + rowH / 2);
  });

  rows.forEach((row, ri) => {
    const ry = y + (ri + 1) * rowH;
    if (highlightCol >= 0 && highlightCol < headers.length) {
      ctx.fillStyle = tc.isDark ? "rgba(217,119,6,0.16)" : "rgba(91,46,16,0.06)";
      ctx.fillRect(x + highlightCol * colW, ry, colW, rowH);
    }
    ctx.strokeStyle = tc.border;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, ry);
    ctx.lineTo(x + w, ry);
    ctx.stroke();

    row.forEach((cell, ci) => {
      const isNum = /^\d/.test(cell || "");
      ctx.font = `${ci === 0 || ci === highlightCol ? "700" : "400"} 19px ${isNum ? fontMono : fontBody}`;
      ctx.fillStyle = ci === highlightCol ? tc.text : ci === 0 ? tc.text : tc.muted;
      ctx.fillText(fitTextSingleLine(ctx, cell || "", colW - 28), x + ci * colW + 18, ry + rowH / 2);
    });
  });

  ctx.restore();
}

/**
 * Generates an editable native widescreen 16:9 PowerPoint (.pptx) with embedded backdrops.
 */
export async function exportPitchDeckPptx({
  slides,
  title,
  storeName,
  contact,
  onProgress,
}: ExportOptions): Promise<void> {
  const c = contact || DEFAULT_DECK_CONTACT;
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "SM_16x9", width: SLIDE_W_IN, height: SLIDE_H_IN });
  pptx.layout = "SM_16x9";
  pptx.author = c.founderName || storeName;
  pptx.company = c.companyName || storeName;
  pptx.title = title;

  const fontFace = "Arial";
  const padX = 0.72;
  const contentW = SLIDE_W_IN - padX * 2;
  const footerY = SLIDE_H_IN - 0.44;
  const contactLine = formatContactLine(c);

  for (let i = 0; i < slides.length; i++) {
    onProgress?.(i + 1, slides.length, `PPTX slayd ${i + 1}/${slides.length}`);
    const s = slides[i];
    const tc = getThemeColors(s);
    const isLast = i === slides.length - 1;
    const scrimPct = Math.round(
      Math.max(
        18,
        Math.min(
          92,
          (typeof s.overlayOpacity === "number"
            ? s.overlayOpacity
            : s.layout === "cover"
            ? 0.46
            : 0.74) * 100
        )
      )
    );

    const slide = pptx.addSlide();
    slide.background = { color: stripHash(tc.bg, "0F172A") };

    if (s.backgroundImage) {
      const b64 = await imageUrlToBase64Jpeg(s.backgroundImage, 1600, 0.84);
      if (b64) {
        slide.addImage({
          data: b64,
          x: 0,
          y: 0,
          w: SLIDE_W_IN,
          h: SLIDE_H_IN,
        });
        slide.addShape("rect", {
          x: 0,
          y: 0,
          w: SLIDE_W_IN,
          h: SLIDE_H_IN,
          fill: { color: "0A0C12", transparency: 100 - scrimPct },
          line: { type: "none" },
        });
      }
    }

    // Top quiet header
    slide.addText(
      `${(s.sectionLabel || String(i + 1).padStart(2, "0")).toUpperCase()}  ·  ${storeName.toUpperCase()}`,
      {
        x: padX,
        y: 0.28,
        w: 8,
        h: 0.28,
        fontFace,
        fontSize: 10,
        bold: true,
        color: tc.mutedHex,
      }
    );
    slide.addText(
      `${String(i + 1).padStart(2, "0")} / ${String(slides.length).padStart(2, "0")}`,
      {
        x: SLIDE_W_IN - padX - 1.5,
        y: 0.28,
        w: 1.5,
        h: 0.28,
        fontFace: "Courier New",
        fontSize: 10,
        bold: true,
        align: "right",
        color: tc.mutedHex,
      }
    );

    if (s.layout === "cover") {
      slide.addShape("rect", {
        x: padX,
        y: 1.95,
        w: 0.85,
        h: 0.05,
        fill: { color: tc.accentHex },
        line: { type: "none" },
      });
      slide.addText(s.title, {
        x: padX,
        y: 2.15,
        w: contentW * 0.68,
        h: 1.2,
        fontFace,
        fontSize: 54,
        bold: true,
        color: tc.textHex,
      });
      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x: padX,
          y: 3.45,
          w: contentW * 0.62,
          h: 1.35,
          fontFace,
          fontSize: 16,
          color: tc.mutedHex,
          lineSpacingMultiple: 1.25,
        });
      }
      if (s.metrics.length > 0) {
        const barY = 5.75;
        slide.addShape("rect", {
          x: padX,
          y: barY,
          w: contentW,
          h: 0.015,
          fill: { color: tc.borderHex },
          line: { type: "none" },
        });
        const cols = Math.min(4, s.metrics.length);
        const colW = contentW / cols;
        s.metrics.slice(0, cols).forEach((m, mi) => {
          slide.addText(m.label, {
            x: padX + mi * colW,
            y: barY + 0.16,
            w: colW - 0.2,
            h: 0.25,
            fontFace,
            fontSize: 10,
            color: tc.mutedHex,
          });
          slide.addText(m.value, {
            x: padX + mi * colW,
            y: barY + 0.42,
            w: colW - 0.2,
            h: 0.4,
            fontFace,
            fontSize: 15,
            bold: true,
            color: tc.textHex,
          });
        });
      }
    } else {
      slide.addText(s.title, {
        x: padX,
        y: 0.72,
        w: contentW,
        h: 0.56,
        fontFace,
        fontSize: 28,
        bold: true,
        color: tc.textHex,
      });
      if (s.subtitle) {
        slide.addText(s.subtitle, {
          x: padX,
          y: 1.28,
          w: contentW * 0.9,
          h: 0.52,
          fontFace,
          fontSize: 12.5,
          color: tc.mutedHex,
        });
      }
      const bodyTop = 1.96;
      const bodyBottom = isLast ? 6.08 : 6.72;
      const bodyH = bodyBottom - bodyTop;

      if (s.layout === "market" && s.marketSizing) {
        const ms = s.marketSizing;
        // Concentric TAM/SAM/SOM circles
        slide.addShape("ellipse", {
          x: padX + 0.35,
          y: bodyTop + 0.1,
          w: 3.9,
          h: 3.9,
          fill: { color: "94A3B8", transparency: 82 },
          line: { color: tc.borderHex, width: 1.5 },
        });
        slide.addShape("ellipse", {
          x: padX + 0.9,
          y: bodyTop + 1.0,
          w: 2.8,
          h: 2.8,
          fill: { color: tc.accentHex, transparency: 76 },
          line: { color: tc.accentHex, width: 1.5 },
        });
        slide.addShape("ellipse", {
          x: padX + 1.45,
          y: bodyTop + 1.95,
          w: 1.7,
          h: 1.7,
          fill: { color: tc.accentHex, transparency: 8 },
          line: { type: "none" },
        });
        slide.addText(`TAM · ${ms.tam.valuePrimary}`, {
          x: padX + 0.65,
          y: bodyTop + 0.42,
          w: 3.3,
          h: 0.32,
          fontFace,
          fontSize: 11,
          bold: true,
          align: "center",
          color: tc.textHex,
        });
        slide.addText(`SAM · ${ms.sam.valuePrimary}`, {
          x: padX + 0.95,
          y: bodyTop + 1.32,
          w: 2.7,
          h: 0.32,
          fontFace,
          fontSize: 11,
          bold: true,
          align: "center",
          color: tc.textHex,
        });
        slide.addText(`SOM\n${ms.som.valuePrimary}`, {
          x: padX + 1.45,
          y: bodyTop + 2.48,
          w: 1.7,
          h: 0.7,
          fontFace,
          fontSize: 13,
          bold: true,
          align: "center",
          color: "FFFFFF",
        });

        const rx = padX + 4.75;
        const rw = contentW - 4.75;
        [ms.tam, ms.sam, ms.som].forEach((tier, ti) => {
          const y = bodyTop + 0.1 + ti * 1.24;
          slide.addShape("roundRect", {
            x: rx,
            y,
            w: rw,
            h: 1.06,
            rectRadius: 0.08,
            fill: { color: ti === 2 ? tc.accentHex : tc.surfaceHex, transparency: ti === 2 ? 0 : 18 },
            line: { color: ti === 2 ? tc.accentHex : tc.borderHex, width: 1 },
          });
          slide.addText(`${tier.code} · ${tier.title}`, {
            x: rx + 0.22,
            y: y + 0.14,
            w: rw - 2.3,
            h: 0.32,
            fontFace,
            fontSize: 12.5,
            bold: true,
            color: ti === 2 ? "FFFFFF" : tc.textHex,
          });
          slide.addText(tier.valuePrimary, {
            x: rx + rw - 2.2,
            y: y + 0.12,
            w: 1.98,
            h: 0.34,
            fontFace,
            fontSize: 15,
            bold: true,
            align: "right",
            color: ti === 2 ? "FFFFFF" : tc.textHex,
          });
          slide.addText(tier.description, {
            x: rx + 0.22,
            y: y + 0.5,
            w: rw - 2.3,
            h: 0.46,
            fontFace,
            fontSize: 10,
            color: ti === 2 ? "FFFFFF" : tc.mutedHex,
          });
          slide.addText(tier.valueSecondary, {
            x: rx + rw - 2.2,
            y: y + 0.52,
            w: 1.98,
            h: 0.28,
            fontFace,
            fontSize: 10.5,
            align: "right",
            color: ti === 2 ? "FFFFFF" : tc.mutedHex,
          });
        });
        if (ms.methodologyNote) {
          slide.addText(ms.methodologyNote, {
            x: rx,
            y: bodyTop + 3.88,
            w: rw,
            h: 0.36,
            fontFace,
            fontSize: 9.5,
            color: tc.mutedHex,
          });
        }
      } else if (s.layout === "forecast") {
        const leftW = 5.0;
        const rx = padX + leftW + 0.4;
        const rw = contentW - leftW - 0.4;
        if (s.chartBars.length > 0) {
          slide.addChart(
            pptx.ChartType.bar,
            [
              {
                name: s.chartTitle || "GMV",
                labels: s.chartBars.map((b) => b.label),
                values: s.chartBars.map((b) => Math.max(0, b.value)),
              },
            ],
            {
              x: padX,
              y: bodyTop + 0.15,
              w: leftW,
              h: bodyH - 0.45,
              chartColors: [tc.accentHex],
              showValue: true,
              valAxisHidden: true,
              catAxisLabelColor: tc.mutedHex,
              catAxisLabelFontSize: 10,
              dataLabelColor: tc.textHex,
              dataLabelFontSize: 9,
              showLegend: false,
            }
          );
        }
        s.metrics.slice(0, 4).forEach((m, mi) => {
          const col = mi % 2;
          const row = Math.floor(mi / 2);
          const cw = (rw - 0.2) / 2;
          const cx = rx + col * (cw + 0.2);
          const cy = bodyTop + row * 1.05;
          slide.addShape("roundRect", {
            x: cx,
            y: cy,
            w: cw,
            h: 0.9,
            rectRadius: 0.06,
            fill: { color: tc.surfaceHex, transparency: 16 },
            line: { color: tc.borderHex, width: 1 },
          });
          slide.addText(m.label, { x: cx + 0.16, y: cy + 0.12, w: cw - 0.3, h: 0.22, fontFace, fontSize: 9.5, color: tc.mutedHex });
          slide.addText(m.value, { x: cx + 0.16, y: cy + 0.34, w: cw - 0.3, h: 0.34, fontFace, fontSize: 14, bold: true, color: tc.textHex });
        });
        if (s.table.headers.length > 0) {
          addPptxTable(slide, s.table.headers, s.table.rows.slice(0, 4), rx, bodyTop + 2.25, rw, Math.max(1.4, bodyH - 2.3), tc, fontFace, -1);
        }
      } else if (s.layout === "kpis") {
        const metrics = s.metrics.slice(0, 4);
        const cols = Math.max(1, metrics.length);
        const gap = 0.22;
        const cw = (contentW - gap * (cols - 1)) / cols;
        metrics.forEach((m, mi) => {
          const x = padX + mi * (cw + gap);
          slide.addShape("roundRect", {
            x,
            y: bodyTop + 0.15,
            w: cw,
            h: 1.5,
            rectRadius: 0.08,
            fill: { color: tc.surfaceHex, transparency: 16 },
            line: { color: tc.borderHex, width: 1 },
          });
          slide.addText(m.label, { x: x + 0.2, y: bodyTop + 0.36, w: cw - 0.4, h: 0.26, fontFace, fontSize: 10.5, color: tc.mutedHex });
          slide.addText(m.value, { x: x + 0.2, y: bodyTop + 0.68, w: cw - 0.4, h: 0.48, fontFace, fontSize: 18, bold: true, color: tc.textHex });
          if (m.note) {
            slide.addText(m.note, { x: x + 0.2, y: bodyTop + 1.22, w: cw - 0.4, h: 0.24, fontFace, fontSize: 9.5, color: tc.mutedHex });
          }
        });
        if (s.bullets.length > 0) {
          slide.addText(
            s.bullets.slice(0, 5).map((b) => ({ text: b, options: { bullet: { code: "2022" }, breakLine: true } })),
            {
              x: padX,
              y: bodyTop + 2.05,
              w: contentW,
              h: Math.max(1.5, bodyH - 2.15),
              fontFace,
              fontSize: 14,
              color: tc.textHex,
              paraSpaceAfter: 10,
            }
          );
        }
      } else if (s.layout === "chart") {
        const leftW = 7.4;
        const rx = padX + leftW + 0.45;
        const rw = contentW - leftW - 0.45;
        if (s.chartBars.length > 0) {
          slide.addChart(
            pptx.ChartType.bar,
            [
              {
                name: s.chartTitle || "GMV",
                labels: s.chartBars.map((b) => b.label),
                values: s.chartBars.map((b) => Math.max(0, b.value)),
              },
            ],
            {
              x: padX,
              y: bodyTop + 0.1,
              w: leftW,
              h: bodyH - 0.3,
              chartColors: [tc.accentHex],
              showValue: true,
              valAxisHidden: true,
              catAxisLabelColor: tc.mutedHex,
              catAxisLabelFontSize: 10,
              dataLabelColor: tc.textHex,
              dataLabelFontSize: 9,
              showLegend: false,
            }
          );
        }
        let ry = bodyTop + 0.2;
        s.metrics.slice(0, 3).forEach((m) => {
          slide.addText(m.label, { x: rx, y: ry, w: rw, h: 0.25, fontFace, fontSize: 10.5, color: tc.mutedHex });
          slide.addText(m.value, { x: rx, y: ry + 0.24, w: rw, h: 0.44, fontFace, fontSize: 18, bold: true, color: tc.textHex });
          ry += 0.88;
        });
        if (s.table.rows.length > 0) {
          addPptxTable(slide, s.table.headers, s.table.rows.slice(0, 5), rx, ry + 0.08, rw, Math.max(1.2, bodyBottom - ry - 0.1), tc, fontFace, -1);
        }
      } else if (s.layout === "table" || s.layout === "comparison") {
        let tTop = bodyTop + 0.1;
        if (s.layout === "table" && s.metrics.length > 0) {
          const cols = Math.min(4, s.metrics.length);
          const cw = contentW / cols;
          s.metrics.slice(0, cols).forEach((m, mi) => {
            slide.addText(m.label, { x: padX + mi * cw, y: tTop, w: cw - 0.2, h: 0.24, fontFace, fontSize: 10, color: tc.mutedHex });
            slide.addText(m.value, { x: padX + mi * cw, y: tTop + 0.22, w: cw - 0.2, h: 0.4, fontFace, fontSize: 16, bold: true, color: tc.textHex });
          });
          tTop += 0.78;
        }
        if (s.table.headers.length > 0) {
          addPptxTable(
            slide,
            s.table.headers,
            s.table.rows.slice(0, 8),
            padX,
            tTop,
            contentW,
            Math.max(1.6, bodyBottom - tTop - 0.1),
            tc,
            fontFace,
            s.layout === "comparison" ? 1 : -1
          );
        }
      } else if (s.layout === "split") {
        const hw = (contentW - 0.6) / 2;
        const maxVal = Math.max(...s.chartBars.map((b) => b.value || 0), 1);
        s.chartBars.slice(0, 6).forEach((b, bi) => {
          const y = bodyTop + 0.2 + bi * 0.64;
          slide.addText(b.label, { x: padX, y, w: hw - 1.7, h: 0.25, fontFace, fontSize: 11.5, bold: true, color: tc.textHex });
          slide.addText(b.displayValue, { x: padX + hw - 1.65, y, w: 1.65, h: 0.25, fontFace, fontSize: 11.5, bold: true, align: "right", color: tc.textHex });
          slide.addShape("roundRect", { x: padX, y: y + 0.3, w: hw, h: 0.12, rectRadius: 0.06, fill: { color: tc.surfaceHex, transparency: 25 }, line: { type: "none" } });
          slide.addShape("roundRect", { x: padX, y: y + 0.3, w: Math.max(0.18, (b.value / maxVal) * hw), h: 0.12, rectRadius: 0.06, fill: { color: tc.accentHex }, line: { type: "none" } });
        });
        const rx = padX + hw + 0.6;
        slide.addText("Asosiy pozitsiyalar", { x: rx, y: bodyTop + 0.15, w: hw, h: 0.28, fontFace, fontSize: 11, bold: true, color: tc.mutedHex });
        slide.addText(
          s.bullets.slice(0, 6).map((b, bi) => ({
            text: `${String(bi + 1).padStart(2, "0")}  ${b}`,
            options: { breakLine: true },
          })),
          { x: rx, y: bodyTop + 0.55, w: hw, h: bodyH - 0.7, fontFace, fontSize: 12.5, color: tc.textHex, paraSpaceAfter: 10 }
        );
      } else if (s.layout === "bullets") {
        slide.addText(
          s.bullets.slice(0, 7).map((b) => ({
            text: b,
            options: { bullet: { code: "2022" }, breakLine: true },
          })),
          {
            x: padX,
            y: bodyTop + 0.35,
            w: contentW * 0.75,
            h: bodyH - 0.5,
            fontFace,
            fontSize: 17,
            color: tc.textHex,
            paraSpaceAfter: 14,
            lineSpacingMultiple: 1.25,
          }
        );
      }
    }

    // Free canvas elements
    for (const el of s.elements) {
      const ex = (el.x / 100) * SLIDE_W_IN;
      const ey = (el.y / 100) * SLIDE_H_IN;
      const ew = (el.w / 100) * SLIDE_W_IN;
      if (el.type === "divider") {
        slide.addShape("rect", { x: ex, y: ey, w: ew, h: 0.03, fill: { color: stripHash(el.color, tc.accentHex) }, line: { type: "none" } });
      } else if (el.type === "metric") {
        slide.addShape("roundRect", { x: ex, y: ey, w: ew, h: 0.85, rectRadius: 0.06, fill: { color: stripHash(el.bgColor, tc.surfaceHex), transparency: 14 }, line: { color: tc.borderHex, width: 1 } });
        slide.addText(el.label || "Ko'rsatkich", { x: ex + 0.14, y: ey + 0.1, w: ew - 0.28, h: 0.22, fontFace, fontSize: 9.5, color: tc.mutedHex });
        slide.addText(el.text, { x: ex + 0.14, y: ey + 0.34, w: ew - 0.28, h: 0.38, fontFace, fontSize: Math.max(10, Math.round((el.fontSize || 24) * 0.72)), bold: true, color: stripHash(el.color, tc.textHex) });
      } else {
        if (el.type === "note") {
          slide.addShape("roundRect", { x: ex, y: ey, w: ew, h: 0.7, rectRadius: 0.06, fill: { color: stripHash(el.bgColor, tc.surfaceHex), transparency: 14 }, line: { color: tc.borderHex, width: 1 } });
        }
        slide.addText(el.text, {
          x: ex + 0.08,
          y: ey + 0.08,
          w: ew - 0.16,
          h: 0.6,
          fontFace,
          fontSize: Math.max(9, Math.round((el.fontSize || 16) * 0.75)),
          bold: Boolean(el.bold),
          color: stripHash(el.color, tc.textHex),
        });
      }
    }

    // Closing slide Contact Card
    if (isLast) {
      const cy = 6.2;
      slide.addShape("roundRect", {
        x: padX,
        y: cy,
        w: contentW,
        h: 0.64,
        rectRadius: 0.06,
        fill: { color: tc.surfaceHex, transparency: 12 },
        line: { color: tc.accentHex, width: 1.2 },
      });
      const items = [
        { k: "ASOSCHI", v: c.founderName },
        { k: "TELEFON", v: c.phone },
        { k: "TELEGRAM", v: c.telegramHandle },
        { k: "EMAIL", v: c.email },
        { k: "SAYT", v: c.websiteUrl.replace(/^https?:\/\//i, "") },
      ];
      const cw = contentW / items.length;
      items.forEach((it, ii) => {
        slide.addText(it.k, {
          x: padX + ii * cw + 0.16,
          y: cy + 0.09,
          w: cw - 0.24,
          h: 0.18,
          fontFace,
          fontSize: 7.5,
          bold: true,
          color: tc.accentHex,
        });
        slide.addText(it.v, {
          x: padX + ii * cw + 0.16,
          y: cy + 0.28,
          w: cw - 0.24,
          h: 0.26,
          fontFace,
          fontSize: 9.5,
          bold: true,
          color: tc.textHex,
        });
      });
    }

    // Bottom quiet hairline + contact bar on every slide
    slide.addShape("rect", {
      x: padX,
      y: footerY - 0.08,
      w: contentW,
      h: 0.012,
      fill: { color: tc.borderHex },
      line: { type: "none" },
    });
    slide.addText(contactLine, {
      x: padX,
      y: footerY,
      w: contentW * 0.78,
      h: 0.26,
      fontFace,
      fontSize: 9,
      color: tc.mutedHex,
    });
    slide.addText(c.companyName ? `${c.companyName} · ${storeName}` : storeName, {
      x: SLIDE_W_IN - padX - 2.6,
      y: footerY,
      w: 2.6,
      h: 0.26,
      fontFace,
      fontSize: 9,
      align: "right",
      color: tc.mutedHex,
    });

    if (s.notes) {
      slide.addNotes(s.notes);
    }
  }

  await pptx.writeFile({ fileName: safeFilename(title, "pptx") });
}

function addPptxTable(
  slide: PptxGenJS.Slide,
  headers: string[],
  rows: string[][],
  x: number,
  y: number,
  w: number,
  h: number,
  tc: ReturnType<typeof getThemeColors>,
  fontFace: string,
  highlightCol: number
) {
  const tableRows: PptxGenJS.TableRow[] = [
    headers.map((hd, ci) => ({
      text: hd,
      options: {
        bold: true,
        fontSize: 10,
        fontFace,
        color: ci === highlightCol ? "FFFFFF" : tc.textHex,
        fill: { color: ci === highlightCol ? tc.accentHex : tc.headHex },
        border: { type: "solid" as const, color: tc.borderHex, pt: 0.75 },
        valign: "middle" as const,
      },
    })),
    ...rows.map((r) =>
      r.map((cell, ci) => ({
        text: cell || "",
        options: {
          bold: ci === 0 || ci === highlightCol,
          fontSize: 9.5,
          fontFace,
          color: ci === 0 || ci === highlightCol ? tc.textHex : tc.mutedHex,
          fill: {
            color: ci === highlightCol ? (tc.isDark ? "3B2814" : "F3EAE3") : tc.surfaceHex,
            transparency: ci === highlightCol ? 8 : 16,
          },
          border: { type: "solid" as const, color: tc.borderHex, pt: 0.5 },
          valign: "middle" as const,
        },
      }))
    ),
  ];

  const rowH = Math.min(0.54, Math.max(0.32, h / Math.max(tableRows.length, 1)));
  slide.addTable(tableRows, {
    x,
    y,
    w,
    rowH,
    margin: 0.08,
  });
}
