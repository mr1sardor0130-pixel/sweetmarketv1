import React, { useCallback, useEffect, useRef, useState } from "react";
import { Loader2, Minus, Plus, RotateCcw, Sparkles, X } from "lucide-react";

export type LogoBgMode = "auto" | "black" | "white" | "transparent";

export interface PreparedLogoResult {
  dataBase64: string;
  contentType: string;
  originalName: string;
}

interface SmartAnalysis {
  bgColor: string;
  bgAlpha: number;
  autoScale: number;
  autoOffsetX: number;
  autoOffsetY: number;
  naturalWidth: number;
  naturalHeight: number;
}

interface SmartLogoCropModalProps {
  open: boolean;
  sourceUrl: string | null;
  originalName?: string;
  saving?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (prepared: PreparedLogoResult) => void | Promise<void>;
}

const PREVIEW_SIZE = 224;
const EXPORT_SIZE = 512;
const MIN_ZOOM = 0.6;
const MAX_ZOOM = 4.0;

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    "#" +
    [clamp(r), clamp(g), clamp(b)]
      .map((n) => n.toString(16).padStart(2, "0"))
      .join("")
  );
}

function analyzeImageForCircle(img: HTMLImageElement): SmartAnalysis {
  const nw = img.naturalWidth || img.width || 1;
  const nh = img.naturalHeight || img.height || 1;
  const sampleMax = 256;
  const factor = Math.min(1, sampleMax / Math.max(nw, nh));
  const sw = Math.max(1, Math.round(nw * factor));
  const sh = Math.max(1, Math.round(nh * factor));

  const fallback: SmartAnalysis = {
    bgColor: "#ffffff",
    bgAlpha: 255,
    autoScale: 1,
    autoOffsetX: 0,
    autoOffsetY: 0,
    naturalWidth: nw,
    naturalHeight: nh,
  };

  try {
    const canvas = document.createElement("canvas");
    canvas.width = sw;
    canvas.height = sh;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return fallback;
    ctx.drawImage(img, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh).data;

    // Sample corners (3x3 patch each) to robustly detect edge/background color
    const patch = Math.max(1, Math.min(4, Math.floor(Math.min(sw, sh) * 0.04)));
    const cornerSamples: Array<[number, number, number, number]> = [];
    const samplePatch = (sx: number, sy: number) => {
      for (let y = sy; y < Math.min(sh, sy + patch); y++) {
        for (let x = sx; x < Math.min(sw, sx + patch); x++) {
          const i = (y * sw + x) * 4;
          cornerSamples.push([data[i], data[i + 1], data[i + 2], data[i + 3]]);
        }
      }
    };
    samplePatch(0, 0);
    samplePatch(Math.max(0, sw - patch), 0);
    samplePatch(0, Math.max(0, sh - patch));
    samplePatch(Math.max(0, sw - patch), Math.max(0, sh - patch));

    let sumR = 0;
    let sumG = 0;
    let sumB = 0;
    let sumA = 0;
    for (const [r, g, b, a] of cornerSamples) {
      sumR += r;
      sumG += g;
      sumB += b;
      sumA += a;
    }
    const count = cornerSamples.length || 1;
    const bgR = sumR / count;
    const bgG = sumG / count;
    const bgB = sumB / count;
    const bgA = sumA / count;

    // Find tight bounding box of foreground pixels differing from background
    const isTransparentBg = bgA < 40;
    let minX = sw;
    let minY = sh;
    let maxX = -1;
    let maxY = -1;
    const threshold = 34;

    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        const i = (y * sw + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        const a = data[i + 3];

        let isFg = false;
        if (isTransparentBg) {
          isFg = a > 36;
        } else if (a > 36) {
          const dr = r - bgR;
          const dg = g - bgG;
          const db = b - bgB;
          const dist = Math.sqrt(dr * dr + dg * dg + db * db);
          isFg = dist > threshold;
        }

        if (isFg) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const coverBase = Math.max(1 / nw, 1 / nh);
    const detectedColor = isTransparentBg
      ? "#000000"
      : rgbToHex(bgR, bgG, bgB);

    if (maxX <= minX || maxY <= minY) {
      return {
        bgColor: detectedColor,
        bgAlpha: bgA,
        autoScale: 1,
        autoOffsetX: 0,
        autoOffsetY: 0,
        naturalWidth: nw,
        naturalHeight: nh,
      };
    }

    // Map foreground bbox back to natural image coords
    const fgW = (maxX - minX + 1) / factor;
    const fgH = (maxY - minY + 1) / factor;
    const fgCenterX = ((minX + maxX + 1) / 2) / factor;
    const fgCenterY = ((minY + maxY + 1) / 2) / factor;

    // Fit foreground cleanly inside ~64% of the circle diameter so corners never clip
    const diag = Math.sqrt(fgW * fgW + fgH * fgH);
    const targetDiag = 0.72; // relative to circle diameter
    const desiredScaleFromFg = targetDiag / Math.max(0.01, diag * coverBase);
    const clampedZoom = Math.max(1, Math.min(3.4, desiredScaleFromFg));

    // Normalized offset in [-0.5..0.5] units relative to PREVIEW_SIZE
    const totalScaleAtZoom = coverBase * clampedZoom;
    const offsetX = (nw / 2 - fgCenterX) * totalScaleAtZoom;
    const offsetY = (nh / 2 - fgCenterY) * totalScaleAtZoom;

    return {
      bgColor: detectedColor,
      bgAlpha: bgA,
      autoScale: Number(clampedZoom.toFixed(2)),
      autoOffsetX: Math.max(-0.85, Math.min(0.85, offsetX)),
      autoOffsetY: Math.max(-0.85, Math.min(0.85, offsetY)),
      naturalWidth: nw,
      naturalHeight: nh,
    };
  } catch {
    return fallback;
  }
}

export default function SmartLogoCropModal({
  open,
  sourceUrl,
  originalName = "wentric-logo.png",
  saving = false,
  error = null,
  onClose,
  onConfirm,
}: SmartLogoCropModalProps) {
  const [imgEl, setImgEl] = useState<HTMLImageElement | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingImg, setLoadingImg] = useState(false);
  const [analysis, setAnalysis] = useState<SmartAnalysis | null>(null);

  const [zoom, setZoom] = useState(1);
  // Offset is stored normalized relative to the circle diameter so preview & 512px export match identically
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [bgMode, setBgMode] = useState<LogoBgMode>("auto");

  const dragRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
  }>({ active: false, startX: 0, startY: 0, origX: 0, origY: 0 });

  const mainCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const resolvedBg =
    bgMode === "transparent"
      ? null
      : bgMode === "black"
      ? "#000000"
      : bgMode === "white"
      ? "#ffffff"
      : analysis && analysis.bgAlpha >= 40
      ? analysis.bgColor
      : "#000000";

  useEffect(() => {
    if (!open || !sourceUrl) {
      setImgEl(null);
      setAnalysis(null);
      setLoadError(null);
      return;
    }

    let cancelled = false;
    setLoadingImg(true);
    setLoadError(null);
    const img = new Image();
    if (!sourceUrl.startsWith("data:") && !sourceUrl.startsWith("blob:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (cancelled) return;
      const result = analyzeImageForCircle(img);
      setImgEl(img);
      setAnalysis(result);
      setZoom(result.autoScale);
      setOffset({ x: result.autoOffsetX, y: result.autoOffsetY });
      setBgMode(result.bgAlpha < 40 ? "transparent" : "auto");
      setLoadingImg(false);
    };
    img.onerror = () => {
      if (cancelled) return;
      setLoadingImg(false);
      setImgEl(null);
      setLoadError(
        "Rasmni ochib bo‘lmadi. Agar rasm tashqi havolada bo‘lsa, uni qurilmadan yuklang."
      );
    };
    img.src = sourceUrl;

    return () => {
      cancelled = true;
    };
  }, [open, sourceUrl]);

  const drawCircleLogo = useCallback(
    (canvas: HTMLCanvasElement | null, size: number, clipCircle: boolean) => {
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = size;
      canvas.height = size;
      ctx.clearRect(0, 0, size, size);

      if (clipCircle) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(size / 2, size / 2, size / 2, 0, Math.PI * 2);
        ctx.closePath();
        ctx.clip();
      }

      if (resolvedBg) {
        ctx.fillStyle = resolvedBg;
        ctx.fillRect(0, 0, size, size);
      }

      if (imgEl) {
        const nw = imgEl.naturalWidth || imgEl.width || 1;
        const nh = imgEl.naturalHeight || imgEl.height || 1;
        const coverScale = Math.max(size / nw, size / nh);
        const drawW = nw * coverScale * zoom;
        const drawH = nh * coverScale * zoom;
        const dx = (size - drawW) / 2 + offset.x * size;
        const dy = (size - drawH) / 2 + offset.y * size;
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(imgEl, dx, dy, drawW, drawH);
      }

      if (clipCircle) {
        ctx.restore();
      }
    },
    [imgEl, offset.x, offset.y, resolvedBg, zoom]
  );

  useEffect(() => {
    if (!open) return;
    drawCircleLogo(mainCanvasRef.current, PREVIEW_SIZE * 2, true);
    drawCircleLogo(miniCanvasRef.current, 80, true);
  }, [open, drawCircleLogo]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!imgEl || saving) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      origX: offset.x,
      origY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = (e.clientX - dragRef.current.startX) / PREVIEW_SIZE;
    const dy = (e.clientY - dragRef.current.startY) / PREVIEW_SIZE;
    setOffset({
      x: Math.max(-1, Math.min(1, dragRef.current.origX + dx)),
      y: Math.max(-1, Math.min(1, dragRef.current.origY + dy)),
    });
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  const handleSmartAutoFit = () => {
    if (!imgEl) return;
    const result = analysis || analyzeImageForCircle(imgEl);
    setZoom(result.autoScale);
    setOffset({ x: result.autoOffsetX, y: result.autoOffsetY });
    setBgMode(result.bgAlpha < 40 ? "transparent" : "auto");
  };

  const handleCenterReset = () => {
    setZoom(1);
    setOffset({ x: 0, y: 0 });
  };

  const handleConfirmClick = () => {
    if (!imgEl || saving) return;
    try {
      const exportCanvas = document.createElement("canvas");
      drawCircleLogo(exportCanvas, EXPORT_SIZE, true);
      let outMime = "image/png";
      let outUrl = exportCanvas.toDataURL("image/png");
      if (outUrl.length > 520_000) {
        const webpUrl = exportCanvas.toDataURL("image/webp", 0.9);
        if (webpUrl.startsWith("data:image/webp") && webpUrl.length <= 520_000) {
          outMime = "image/webp";
          outUrl = webpUrl;
        }
      }
      const cleanName = originalName.replace(/\.[^.]+$/, "") + (outMime === "image/webp" ? ".webp" : ".png");
      void onConfirm({
        dataBase64: outUrl,
        contentType: outMime,
        originalName: cleanName,
      });
    } catch {
      setLoadError("Logoni qayta ishlab bo‘lmadi. Iltimos, faylni qurilmadan tanlang.");
    }
  };

  const bgSwatches: Array<{ mode: LogoBgMode; label: string; styleClass: string }> = [
    {
      mode: "auto",
      label: "Avto",
      styleClass: "border-slate-300",
    },
    { mode: "black", label: "Qora", styleClass: "bg-black border-slate-300" },
    { mode: "white", label: "Oq", styleClass: "bg-white border-slate-300" },
    {
      mode: "transparent",
      label: "Shaffof",
      styleClass:
        "bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:6px_6px] bg-white border-slate-300",
    },
  ];

  return (
    <div className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-sm bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-xl">
        {/* Compact Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900">Dumaloq logo sozlagich</h3>
            <p className="text-[11px] text-slate-500">Surib markazga keltiring va kattalashtiring</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="p-1.5 rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
            aria-label="Yopish"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Interactive Round Preview */}
        <div className="flex flex-col items-center gap-3">
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative rounded-full border-2 border-slate-200 shadow-inner overflow-hidden select-none touch-none cursor-grab active:cursor-grabbing bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:10px_10px]"
            style={{ width: PREVIEW_SIZE, height: PREVIEW_SIZE }}
          >
            {loadingImg ? (
              <div className="w-full h-full flex items-center justify-center bg-slate-50">
                <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
              </div>
            ) : (
              <canvas
                ref={mainCanvasRef}
                className="w-full h-full block pointer-events-none"
              />
            )}
            {/* Subtle safe-circle guide */}
            <div className="pointer-events-none absolute inset-0 rounded-full ring-1 ring-inset ring-black/10" />
          </div>

          {/* Mini live preview strip */}
          <div className="flex items-center gap-2.5 text-[11px] text-slate-500">
            <canvas
              ref={miniCanvasRef}
              className="w-8 h-8 rounded-full border border-slate-200 shrink-0 bg-slate-100"
            />
            <span>Panelda shunday dumaloq ko‘rinadi</span>
          </div>
        </div>

        {/* Zoom Slider */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-medium text-slate-700">
            <span>Kattalashtirish</span>
            <span className="font-mono tabular-nums text-slate-900">{Math.round(zoom * 100)}%</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(MIN_ZOOM, Number((z - 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Kichraytirish"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={MIN_ZOOM}
              max={MAX_ZOOM}
              step={0.02}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="flex-1 accent-slate-900 cursor-pointer"
            />
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(MAX_ZOOM, Number((z + 0.15).toFixed(2))))}
              className="p-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              aria-label="Kattalashtirish"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Smart Fit & Background Row */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-1.5">
            {bgSwatches.map((s) => {
              const active = bgMode === s.mode;
              return (
                <button
                  key={s.mode}
                  type="button"
                  onClick={() => setBgMode(s.mode)}
                  title={`Fon: ${s.label}`}
                  className={`px-2 py-1 rounded-full text-[10px] font-medium border flex items-center gap-1 cursor-pointer transition ${
                    active
                      ? "border-slate-900 bg-slate-900 text-white"
                      : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span
                    className={`w-2.5 h-2.5 rounded-full border shrink-0 ${s.styleClass}`}
                    style={
                      s.mode === "auto"
                        ? { backgroundColor: analysis?.bgColor || "#000000" }
                        : undefined
                    }
                  />
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!imgEl || saving}
            onClick={handleSmartAutoFit}
            className="flex-1 px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-700 text-xs font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Aqlli moslash</span>
          </button>
          <button
            type="button"
            disabled={!imgEl || saving}
            onClick={handleCenterReset}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium inline-flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Markazga</span>
          </button>
        </div>

        {(loadError || error) && (
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-700">
            {loadError || error}
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Bekor qilish
          </button>
          <button
            type="button"
            onClick={handleConfirmClick}
            disabled={!imgEl || saving || loadingImg}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>Dumaloq saqlash</span>
          </button>
        </div>
      </div>
    </div>
  );
}
