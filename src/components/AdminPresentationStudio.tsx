import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileDown,
  FileSpreadsheet,
  FileText,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Maximize2,
  Minus,
  Plus,
  Presentation,
  RotateCcw,
  Save,
  Square,
  StickyNote,
  Table2,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import type {
  PitchCanvasElement,
  PitchCanvasElementType,
  PitchDeckContact,
  PitchDeckPublishInfo,
  PitchDeckResponse,
  PitchDeckSnapshot,
  PitchMarketSizing,
  PitchPublishMode,
  PitchSlide,
  PitchSlideLayout,
  PitchSlideTheme,
} from "../types/pitchDeck";
import {
  DECK_BACKDROP_PRESETS,
  DEFAULT_DECK_CONTACT,
  buildDefaultExecutiveSlides,
  createBlankSlide,
  formatContactLine,
  formatMoneyCompact,
  formatMoneyFull,
  formatNumber,
} from "../lib/pitchDeckDefaults";
import { exportPitchDeckPdf, exportPitchDeckPptx } from "../lib/pitchDeckExport";
import { downloadProfessionalCsv } from "../lib/csvExport";

interface AdminPresentationStudioProps {
  apiFetch: (url: string, options?: RequestInit) => Promise<any>;
}

const THEME_STYLES: Record<
  PitchSlideTheme,
  {
    label: string;
    bg: string;
    surface: string;
    text: string;
    muted: string;
    border: string;
    tableHeadBg: string;
    defaultAccent: string;
    isDark: boolean;
  }
> = {
  editorial: {
    label: "Oq tahririyat",
    bg: "#FFFFFF",
    surface: "#F8FAFC",
    text: "#0F172A",
    muted: "#475569",
    border: "#E2E8F0",
    tableHeadBg: "#F1F5F9",
    defaultAccent: "#5B2E10",
    isDark: false,
  },
  obsidian: {
    label: "Obsidian qorong'i",
    bg: "#0F172A",
    surface: "rgba(15, 23, 42, 0.72)",
    text: "#F8FAFC",
    muted: "#CBD5E1",
    border: "rgba(148, 163, 184, 0.28)",
    tableHeadBg: "rgba(30, 41, 59, 0.85)",
    defaultAccent: "#D97706",
    isDark: true,
  },
  cocoa: {
    label: "To'q kakao",
    bg: "#261409",
    surface: "rgba(38, 20, 9, 0.74)",
    text: "#FAF6F0",
    muted: "#E2CEBA",
    border: "rgba(214, 194, 174, 0.28)",
    tableHeadBg: "rgba(56, 31, 16, 0.86)",
    defaultAccent: "#F59E0B",
    isDark: true,
  },
  slate: {
    label: "Slate kengash",
    bg: "#F8FAFC",
    surface: "#FFFFFF",
    text: "#0F172A",
    muted: "#475569",
    border: "#CBD5E1",
    tableHeadBg: "#E2E8F0",
    defaultAccent: "#0F172A",
    isDark: false,
  },
};

const LAYOUT_LABELS: Record<PitchSlideLayout, string> = {
  cover: "Muqova",
  kpis: "Ko'rsatkichlar",
  chart: "Grafik va jadval",
  table: "Jadval",
  bullets: "Tezislar",
  split: "Ikki ustun",
  market: "TAM · SAM · SOM",
  forecast: "Moliyaviy prognoz",
  comparison: "Raqobat matritsasi",
  blank: "Erkin canvas",
};

const STATUS_LABELS: Record<PitchSlide["status"], string> = {
  tayyor: "Tayyor",
  jarayonda: "Jarayonda",
  reja: "Reja",
};

const DEFAULT_MARKET_SIZING: PitchMarketSizing = {
  tam: {
    code: "TAM",
    title: "Umumiy bozor (O'zbekiston)",
    valuePrimary: "$820 mln",
    valueSecondary: "100% · +6% CAGR",
    shareLabel: "100%",
    description: "37,8 mln aholi uchun qandolat, tort va shirinlik chakana bozori (55% mustaqil sexlar).",
  },
  sam: {
    code: "SAM",
    title: "Onlayn tort va desert segmenti",
    valuePrimary: "$95 mln",
    valueSecondary: "11,6% TAM",
    shareLabel: "11,6% TAM",
    description: "Toshkent va yirik shaharlarda internet orqali buyurtma beruvchi oilalar va B2B tadbirlar.",
  },
  som: {
    code: "SOM",
    title: "36 oylik maqsadli ulush",
    valuePrimary: "$4,2 mln",
    valueSecondary: "4,4% SAM",
    shareLabel: "4,4% SAM",
    description: "400+ faol hamkor sex/restoran va oyiga ~18 000 buyurtma orqali maqsadli GMV.",
  },
  methodologyNote: "Manbalar: StrategyH (2026), Euromonitor International, ECDB, UzDaily.",
};

interface SlideSurfaceProps {
  slide: PitchSlide;
  slideIndex: number;
  totalSlides: number;
  storeName: string;
  contact?: PitchDeckContact;
  compact?: boolean;
  interactive?: boolean;
  selectedElementId?: string | null;
  onSelectElement?: (id: string | null) => void;
  onUpdateElement?: (id: string, patch: Partial<PitchCanvasElement>) => void;
}

export const SlideSurface: React.FC<SlideSurfaceProps> = ({
  slide,
  slideIndex,
  totalSlides,
  storeName,
  contact,
  compact = false,
  interactive = false,
  selectedElementId = null,
  onSelectElement,
  onUpdateElement,
}) => {
  const effectiveContact = contact || DEFAULT_DECK_CONTACT;
  const isClosingSlide = slideIndex === totalSlides - 1;
  const baseTheme = THEME_STYLES[slide.theme] || THEME_STYLES.editorial;
  const hasBgImage = Boolean(slide.backgroundImage);
  // Ensure crisp readable contrast whenever a 16:9 background image is active
  const theme =
    hasBgImage && !baseTheme.isDark ? THEME_STYLES.obsidian : baseTheme;
  const scrimOpacity =
    typeof slide.overlayOpacity === "number"
      ? Math.max(0.15, Math.min(0.86, slide.overlayOpacity))
      : slide.layout === "cover"
      ? 0.34
      : 0.5;
  const accent = slide.accentColor || theme.defaultAccent;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    id: string;
    mode: "move" | "resize";
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
  } | null>(null);

  useEffect(() => {
    if (!interactive) return;
    const onMove = (ev: PointerEvent) => {
      const ds = dragRef.current;
      const box = containerRef.current;
      if (!ds || !box || !onUpdateElement) return;
      const rect = box.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const dxPct = ((ev.clientX - ds.startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - ds.startY) / rect.height) * 100;
      if (ds.mode === "move") {
        onUpdateElement(ds.id, {
          x: Math.max(0, Math.min(92, Math.round((ds.origX + dxPct) * 10) / 10)),
          y: Math.max(0, Math.min(90, Math.round((ds.origY + dyPct) * 10) / 10)),
        });
      } else {
        onUpdateElement(ds.id, {
          w: Math.max(8, Math.min(96 - ds.origX, Math.round((ds.origW + dxPct) * 10) / 10)),
        });
      }
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [interactive, onUpdateElement]);

  const maxBar = Math.max(...slide.chartBars.map((b) => Number(b.value || 0)), 1);
  const market = slide.marketSizing || DEFAULT_MARKET_SIZING;

  return (
    <div
      ref={containerRef}
      onPointerDown={() => interactive && onSelectElement?.(null)}
      style={{
        backgroundColor: theme.bg,
        color: theme.text,
        borderColor: theme.border,
        containerType: "inline-size",
      }}
      className={`relative w-full aspect-[16/9] overflow-hidden select-none flex flex-col justify-between border ${
        compact ? "p-[4cqw] rounded-md" : "px-[4.2cqw] py-[2.8cqw]"
      }`}
    >
      {/* Full-bleed 16:9 Background Image + Directional Scrim */}
      {hasBgImage && (
        <>
          <img
            src={slide.backgroundImage}
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-center pointer-events-none"
          />
          <div
            style={{
              background: `linear-gradient(105deg, rgba(10, 12, 18, ${Math.min(
                0.78,
                scrimOpacity + 0.12
              )}) 0%, rgba(10, 12, 18, ${scrimOpacity}) 52%, rgba(10, 12, 18, ${Math.max(
                0.08,
                scrimOpacity - 0.26
              )}) 100%)`,
            }}
            className="absolute inset-0 pointer-events-none"
          />
        </>
      )}

      {/* Top quiet bar */}
      <div className="flex items-center justify-between gap-[2cqw] relative z-10 shrink-0 leading-none">
        <div
          style={{ color: theme.muted }}
          className={
            compact
              ? "text-[3.4cqw] font-medium tracking-wider uppercase truncate"
              : "text-[0.95cqw] font-medium tracking-[0.08em] uppercase truncate"
          }
        >
          <span>{slide.sectionLabel || String(slideIndex + 1).padStart(2, "0")}</span>
          <span className="mx-[0.6em] opacity-50">·</span>
          <span>{storeName}</span>
        </div>
        <div
          style={{ color: theme.muted }}
          className={
            compact
              ? "text-[3.4cqw] font-mono tabular-nums shrink-0"
              : "text-[0.92cqw] font-mono tabular-nums shrink-0"
          }
        >
          {String(slideIndex + 1).padStart(2, "0")} / {String(totalSlides).padStart(2, "0")}
        </div>
      </div>

      {/* Main Slide Content */}
      <div
        className={`flex-1 flex flex-col justify-center min-h-0 relative z-10 overflow-hidden ${
          compact ? "py-[2cqw] gap-[2cqw]" : "py-[1.35cqw] gap-[1.5cqw]"
        }`}
      >
        {slide.layout === "cover" ? (
          <div className="flex flex-col justify-between h-full">
            <div className={`flex-1 flex flex-col justify-center ${compact ? "gap-[2.5cqw]" : "gap-[1.8cqw] max-w-[68%]"}`}>
              <div
                style={{ backgroundColor: accent }}
                className={compact ? "w-[14cqw] h-[1cqw]" : "w-[5.2cqw] h-[0.26cqw]"}
              />
              <h2
                style={hasBgImage ? { textShadow: "0 2px 18px rgba(0,0,0,0.65)" } : undefined}
                className={`font-display font-bold tracking-tight leading-[1.05] [text-wrap:balance] ${
                  compact ? "text-[9cqw]" : "text-[4.2cqw]"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  style={{ color: theme.muted }}
                  className={
                    compact
                      ? "text-[3.4cqw] leading-snug line-clamp-2"
                      : "text-[1.42cqw] leading-[1.42] max-w-[54ch] line-clamp-3"
                  }
                >
                  {slide.subtitle}
                </p>
              )}
            </div>
            {slide.metrics.length > 0 && (
              <div
                style={{ borderColor: theme.border }}
                className={`grid grid-cols-4 border-t shrink-0 ${compact ? "pt-[2.2cqw] gap-[2cqw]" : "pt-[1.5cqw] gap-[2.2cqw]"}`}
              >
                {slide.metrics.slice(0, 4).map((m, i) => (
                  <div key={i} className="min-w-0">
                    <div
                      style={{ color: theme.muted }}
                      className={compact ? "text-[2.8cqw] truncate" : "text-[0.9cqw] truncate"}
                    >
                      {m.label}
                    </div>
                    <div
                      className={`font-mono font-semibold tabular-nums truncate ${
                        compact ? "text-[4cqw] mt-[0.6cqw]" : "text-[1.42cqw] mt-[0.35cqw]"
                      }`}
                    >
                      {m.value}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className={`shrink-0 ${compact ? "space-y-[0.8cqw]" : "space-y-[0.45cqw]"}`}>
              <h2
                style={hasBgImage ? { textShadow: "0 2px 14px rgba(0,0,0,0.62)" } : undefined}
                className={`font-display font-bold tracking-tight leading-[1.1] [text-wrap:balance] ${
                  compact ? "text-[5.8cqw] truncate" : "text-[2.38cqw] truncate"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  style={{ color: theme.muted }}
                  className={
                    compact
                      ? "text-[3cqw] truncate"
                      : "text-[1.06cqw] leading-[1.3] max-w-[78ch] line-clamp-2"
                  }
                >
                  {slide.subtitle}
                </p>
              )}
            </div>

            {/* TAM / SAM / SOM Concentric Market Sizing */}
            {slide.layout === "market" && (
              <div className={`flex-1 grid grid-cols-12 items-center min-h-0 ${compact ? "gap-[2.5cqw]" : "gap-[2.8cqw]"}`}>
                <div className="col-span-5 h-full flex items-center justify-center min-h-0">
                  <svg
                    viewBox="0 0 320 320"
                    className={compact ? "w-[28cqw] h-[28cqw]" : "w-full max-w-[29cqw] max-h-[30cqw] aspect-square"}
                  >
                    <circle cx="160" cy="160" r="146" fill="rgba(148,163,184,0.12)" stroke={theme.border} strokeWidth="1.5" />
                    <circle cx="160" cy="190" r="106" fill="rgba(217,119,6,0.18)" stroke={accent} strokeWidth="1.5" strokeOpacity="0.65" />
                    <circle cx="160" cy="224" r="64" fill={accent} fillOpacity="0.88" />
                    <text x="160" y="64" textAnchor="middle" fill={theme.text} fontSize="13" fontWeight="700" fontFamily="monospace">
                      TAM · {market.tam.valuePrimary}
                    </text>
                    <text x="160" y="132" textAnchor="middle" fill={theme.text} fontSize="13" fontWeight="700" fontFamily="monospace">
                      SAM · {market.sam.valuePrimary}
                    </text>
                    <text x="160" y="218" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700" fontFamily="monospace">
                      SOM
                    </text>
                    <text x="160" y="238" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="700" fontFamily="monospace">
                      {market.som.valuePrimary}
                    </text>
                  </svg>
                </div>
                <div className={`col-span-7 flex flex-col justify-center min-h-0 ${compact ? "gap-[1.6cqw]" : "gap-[1.1cqw]"}`}>
                  {[market.tam, market.sam, market.som].map((tier, idx) => (
                    <div
                      key={tier.code}
                      style={{
                        backgroundColor: idx === 2 ? accent : theme.surface,
                        borderColor: idx === 2 ? accent : theme.border,
                        color: idx === 2 ? "#FFFFFF" : theme.text,
                      }}
                      className={`border backdrop-blur-xs ${compact ? "px-[2cqw] py-[1.2cqw] rounded-sm" : "px-[1.6cqw] py-[1.05cqw] rounded-[0.65cqw]"}`}
                    >
                      <div className="flex items-baseline justify-between gap-[1cqw]">
                        <div className="min-w-0 truncate">
                          <span className={`font-mono font-bold ${compact ? "text-[3.4cqw]" : "text-[0.96cqw]"}`}>
                            {tier.code}
                          </span>
                          <span className={`mx-[0.45em] opacity-60 ${compact ? "hidden" : ""}`}>·</span>
                          <span className={`font-semibold ${compact ? "hidden" : "text-[1.08cqw]"}`}>
                            {tier.title}
                          </span>
                        </div>
                        <div className="text-right shrink-0 font-mono tabular-nums">
                          <div className={`font-bold ${compact ? "text-[3.6cqw]" : "text-[1.34cqw]"}`}>
                            {tier.valuePrimary}
                          </div>
                        </div>
                      </div>
                      {!compact && (
                        <div className="flex items-start justify-between gap-[1.2cqw] mt-[0.35cqw] text-[0.88cqw] leading-[1.3] opacity-85">
                          <span className="line-clamp-2">{tier.description}</span>
                          <span className="font-mono shrink-0">{tier.valueSecondary}</span>
                        </div>
                      )}
                    </div>
                  ))}
                  {!compact && market.methodologyNote && (
                    <p style={{ color: theme.muted }} className="text-[0.8cqw] leading-snug line-clamp-1">
                      {market.methodologyNote}
                    </p>
                  )}
                </div>
              </div>
            )}

            {/* 3-Year Forecast Layout */}
            {slide.layout === "forecast" && (
              <div className={`flex-1 grid grid-cols-12 min-h-0 ${compact ? "gap-[2.5cqw]" : "gap-[2.4cqw] items-end"}`}>
                <div className="col-span-5 h-full flex flex-col justify-end min-h-0">
                  {!compact && slide.chartTitle && (
                    <div style={{ color: theme.muted }} className="text-[0.92cqw] font-medium mb-[0.9cqw] truncate">
                      {slide.chartTitle}
                    </div>
                  )}
                  <div
                    style={{ borderColor: theme.border }}
                    className={`flex items-end border-b ${compact ? "gap-[2.5cqw] h-[24cqw] pb-[0.8cqw]" : "gap-[2cqw] h-[76%] pb-[0.8cqw]"}`}
                  >
                    {slide.chartBars.slice(0, 4).map((bar, i) => {
                      const hPct = Math.max(14, Math.round((Number(bar.value || 0) / maxBar) * 100));
                      return (
                        <div key={i} className="flex-1 h-full flex flex-col items-center justify-end min-w-0">
                          {!compact && (
                            <div className="font-mono font-bold tabular-nums text-[0.88cqw] mb-[0.4cqw] truncate max-w-full">
                              {bar.displayValue}
                            </div>
                          )}
                          <div
                            style={{
                              height: `${hPct}%`,
                              backgroundColor: accent,
                              opacity: 0.48 + (i / Math.max(slide.chartBars.length - 1, 1)) * 0.52,
                            }}
                            className="w-full rounded-t-[0.4cqw]"
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className={`flex ${compact ? "gap-[2.5cqw] mt-[0.8cqw]" : "gap-[2cqw] mt-[0.55cqw]"}`}>
                    {slide.chartBars.slice(0, 4).map((bar, i) => (
                      <div
                        key={i}
                        style={{ color: theme.muted }}
                        className={`flex-1 text-center truncate ${compact ? "text-[2.6cqw]" : "text-[0.88cqw]"}`}
                      >
                        {bar.label}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="col-span-7 flex flex-col justify-center h-full min-h-0 gap-[1.15cqw]">
                  {!compact && slide.metrics.length > 0 && (
                    <div className="grid grid-cols-2 gap-[1cqw]">
                      {slide.metrics.slice(0, 4).map((m, i) => (
                        <div
                          key={i}
                          style={{ backgroundColor: theme.surface, borderColor: theme.border }}
                          className="border rounded-[0.6cqw] px-[1.3cqw] py-[0.9cqw] backdrop-blur-xs min-w-0"
                        >
                          <div style={{ color: theme.muted }} className="text-[0.82cqw] truncate">
                            {m.label}
                          </div>
                          <div className="font-mono font-bold tabular-nums text-[1.32cqw] mt-[0.2cqw] truncate">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {slide.table.headers.length > 0 && (
                    <div
                      style={{ borderColor: theme.border, backgroundColor: theme.surface }}
                      className="border rounded-[0.6cqw] overflow-hidden backdrop-blur-xs"
                    >
                      <table className={`w-full border-collapse ${compact ? "text-[2.6cqw]" : "text-[0.86cqw]"}`}>
                        <thead>
                          <tr style={{ backgroundColor: theme.tableHeadBg }}>
                            {slide.table.headers.map((h, i) => (
                              <th key={i} className={`text-left font-semibold border-b truncate ${compact ? "px-[1cqw] py-[0.6cqw]" : "px-[0.95cqw] py-[0.65cqw]"}`} style={{ borderColor: theme.border }}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {slide.table.rows.slice(0, 4).map((row, ri) => (
                            <tr key={ri} className="border-b last:border-b-0" style={{ borderColor: theme.border }}>
                              {row.map((cell, ci) => (
                                <td key={ci} className={`${compact ? "px-[1cqw] py-[0.55cqw]" : "px-[0.95cqw] py-[0.62cqw]"} ${ci > 0 ? "font-mono tabular-nums" : "font-medium"}`}>
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Comparison Matrix Layout */}
            {slide.layout === "comparison" && (
              <div className="flex-1 flex flex-col justify-center min-h-0">
                <div
                  style={{ borderColor: theme.border, backgroundColor: theme.surface }}
                  className={`border overflow-hidden backdrop-blur-xs ${compact ? "rounded-sm" : "rounded-[0.65cqw]"}`}
                >
                  <table className={`w-full border-collapse ${compact ? "text-[2.9cqw]" : "text-[0.98cqw]"}`}>
                    <thead>
                      <tr style={{ backgroundColor: theme.tableHeadBg }}>
                        {slide.table.headers.map((h, i) => (
                          <th
                            key={i}
                            style={{
                              borderColor: theme.border,
                              backgroundColor: i === 1 ? accent : undefined,
                              color: i === 1 ? "#FFFFFF" : undefined,
                            }}
                            className={`text-left font-semibold border-b ${compact ? "px-[1.2cqw] py-[0.7cqw]" : "px-[1.35cqw] py-[0.88cqw]"}`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {slide.table.rows.slice(0, compact ? 4 : 7).map((row, ri) => (
                        <tr key={ri} className="border-b last:border-b-0" style={{ borderColor: theme.border }}>
                          {row.map((cell, ci) => (
                            <td
                              key={ci}
                              style={{
                                backgroundColor:
                                  ci === 1
                                    ? theme.isDark
                                      ? "rgba(217,119,6,0.16)"
                                      : "rgba(91,46,16,0.06)"
                                    : undefined,
                              }}
                              className={`${compact ? "px-[1.2cqw] py-[0.65cqw]" : "px-[1.35cqw] py-[0.78cqw]"} leading-[1.22] ${
                                ci === 0 ? "font-medium" : ci === 1 ? "font-bold" : "opacity-85"
                              }`}
                            >
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* KPIs Layout */}
            {slide.layout === "kpis" && (
              <div className={`flex-1 flex flex-col justify-center min-h-0 ${compact ? "gap-[2cqw]" : "gap-[1.8cqw]"}`}>
                <div
                  className={`grid ${
                    slide.metrics.length <= 2
                      ? "grid-cols-2"
                      : slide.metrics.length === 3
                      ? "grid-cols-3"
                      : "grid-cols-4"
                  } ${compact ? "gap-[1.8cqw]" : "gap-[1.4cqw]"}`}
                >
                  {slide.metrics.slice(0, 4).map((m, i) => (
                    <div
                      key={i}
                      style={{ backgroundColor: theme.surface, borderColor: theme.border }}
                      className={`border backdrop-blur-xs min-w-0 ${compact ? "p-[1.6cqw] rounded-sm" : "p-[1.45cqw] rounded-[0.65cqw]"}`}
                    >
                      <div style={{ color: theme.muted }} className={compact ? "text-[2.6cqw] truncate" : "text-[0.88cqw] truncate"}>
                        {m.label}
                      </div>
                      <div className={`font-mono font-bold tabular-nums truncate ${compact ? "text-[4cqw] mt-[0.5cqw]" : "text-[1.62cqw] mt-[0.45cqw]"}`}>
                        {m.value}
                      </div>
                      {m.note && !compact && (
                        <div style={{ color: theme.muted }} className="text-[0.82cqw] mt-[0.3cqw] truncate">
                          {m.note}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {slide.bullets.length > 0 && !compact && (
                  <ul style={{ borderColor: theme.border }} className="grid grid-cols-1 gap-[0.95cqw] border-t pt-[1.35cqw]">
                    {slide.bullets.slice(0, 5).map((b, i) => (
                      <li key={i} className="flex items-start gap-[0.85cqw] text-[1.12cqw] leading-[1.34]">
                        <span style={{ backgroundColor: accent }} className="w-[0.48cqw] h-[0.48cqw] rounded-full shrink-0 mt-[0.48em]" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Chart Layout */}
            {slide.layout === "chart" && (
              <div className={`flex-1 grid grid-cols-12 min-h-0 ${compact ? "gap-[2.5cqw]" : "gap-[2.4cqw] items-end"}`}>
                <div className="col-span-8 h-full flex flex-col justify-end min-h-0">
                  {slide.chartTitle && !compact && (
                    <div style={{ color: theme.muted }} className="text-[0.92cqw] font-medium mb-[0.9cqw] truncate">
                      {slide.chartTitle}
                    </div>
                  )}
                  <div style={{ borderColor: theme.border }} className={`flex items-end border-b ${compact ? "gap-[1.6cqw] h-[25cqw] pb-[0.8cqw]" : "gap-[1.2cqw] h-[76%] pb-[0.75cqw]"}`}>
                    {slide.chartBars.slice(0, 8).map((bar, i) => {
                      const heightPct = Math.max(10, Math.round((Number(bar.value || 0) / maxBar) * 100));
                      return (
                        <div key={i} className="flex-1 h-full flex flex-col items-center justify-end min-w-0">
                          {!compact && (
                            <div className="text-[0.8cqw] font-mono tabular-nums font-semibold mb-[0.35cqw] truncate max-w-full">
                              {bar.displayValue}
                            </div>
                          )}
                          <div
                            style={{
                              height: `${heightPct}%`,
                              backgroundColor: i === slide.chartBars.length - 1 ? accent : theme.muted,
                              opacity: i === slide.chartBars.length - 1 ? 1 : 0.45,
                            }}
                            className={`w-full ${compact ? "rounded-t-[1px]" : "rounded-t-[0.35cqw]"}`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className={`flex ${compact ? "gap-[1.6cqw] mt-[0.8cqw]" : "gap-[1.2cqw] mt-[0.55cqw]"}`}>
                    {slide.chartBars.slice(0, 8).map((bar, i) => (
                      <div key={i} style={{ color: theme.muted }} className={`flex-1 text-center truncate ${compact ? "text-[2.4cqw]" : "text-[0.82cqw]"}`}>
                        {bar.label}
                      </div>
                    ))}
                  </div>
                </div>
                <div className="col-span-4 flex flex-col justify-between h-full min-h-0">
                  {!compact && slide.metrics.length > 0 && (
                    <div className="space-y-[0.95cqw]">
                      {slide.metrics.slice(0, 3).map((m, i) => (
                        <div key={i} style={{ borderColor: theme.border }} className="border-b pb-[0.7cqw]">
                          <div style={{ color: theme.muted }} className="text-[0.84cqw] truncate">
                            {m.label}
                          </div>
                          <div className="font-mono font-bold tabular-nums text-[1.45cqw] mt-[0.15cqw] truncate">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {!compact && slide.table.rows.length > 0 && (
                    <div className="text-[0.8cqw] space-y-[0.38cqw] pt-[0.6cqw]">
                      {slide.table.rows.slice(-4).map((r, ri) => (
                        <div key={ri} className="flex items-center justify-between gap-[0.8cqw] tabular-nums">
                          <span style={{ color: theme.muted }} className="truncate">{r[0]}</span>
                          <span className="font-mono font-medium shrink-0">{r[2] || r[1]}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Table Layout */}
            {slide.layout === "table" && (
              <div className={`flex-1 flex flex-col justify-center min-h-0 ${compact ? "gap-[1.4cqw]" : "gap-[1.15cqw]"}`}>
                {!compact && slide.metrics.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-x-[3cqw] gap-y-[0.6cqw] pb-[0.8cqw] border-b shrink-0" style={{ borderColor: theme.border }}>
                    {slide.metrics.slice(0, 4).map((m, i) => (
                      <div key={i} className="min-w-0">
                        <div style={{ color: theme.muted }} className="text-[0.82cqw] truncate">{m.label}</div>
                        <div className="font-mono font-bold tabular-nums text-[1.32cqw] truncate">{m.value}</div>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ borderColor: theme.border, backgroundColor: theme.surface }} className={`overflow-hidden border backdrop-blur-xs min-h-0 ${compact ? "rounded-sm" : "rounded-[0.65cqw]"}`}>
                  <table className={`w-full border-collapse ${compact ? "text-[2.7cqw]" : "text-[0.88cqw]"}`}>
                    <thead>
                      <tr style={{ backgroundColor: theme.tableHeadBg }}>
                        {slide.table.headers.map((h, i) => (
                          <th key={i} style={{ borderColor: theme.border }} className={`text-left font-semibold border-b truncate ${compact ? "px-[1cqw] py-[0.6cqw]" : "px-[1.15cqw] py-[0.68cqw]"}`}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {slide.table.rows.slice(0, compact ? 4 : 7).map((row, ri) => (
                        <tr key={ri} style={{ borderColor: theme.border }} className="border-b last:border-b-0">
                          {row.map((cell, ci) => (
                            <td key={ci} className={`align-top ${compact ? "px-[1cqw] py-[0.55cqw] truncate max-w-[30cqw]" : "px-[1.15cqw] py-[0.62cqw] leading-[1.24]"} ${ci === 0 ? "font-semibold" : ""} ${/^\d/.test(cell) ? "font-mono tabular-nums" : ""}`}>
                              {cell}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Split Layout */}
            {slide.layout === "split" && (
              <div className={`flex-1 flex flex-col justify-center min-h-0 ${compact ? "gap-[1.4cqw]" : "gap-[1.3cqw]"}`}>
                {!compact && slide.metrics.length > 0 && (
                  <div className="flex flex-wrap items-baseline gap-x-[3cqw] gap-y-[0.5cqw] pb-[0.8cqw] border-b shrink-0" style={{ borderColor: theme.border }}>
                    {slide.metrics.slice(0, 4).map((m, i) => (
                      <div key={i} className="min-w-0">
                        <div style={{ color: theme.muted }} className="text-[0.82cqw] truncate">{m.label}</div>
                        <div className="flex items-baseline gap-[0.5cqw]">
                          <span className="font-mono font-bold tabular-nums text-[1.42cqw] truncate">{m.value}</span>
                          {m.note && (
                            <span style={{ color: accent }} className="font-mono text-[0.86cqw] font-semibold shrink-0">
                              {m.note}
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className={`grid grid-cols-12 min-h-0 items-center ${compact ? "gap-[2.5cqw]" : "gap-[2.8cqw]"}`}>
                  <div className={`col-span-6 ${compact ? "space-y-[1.4cqw]" : "space-y-[1.18cqw]"}`}>
                    {slide.chartBars.slice(0, compact ? 4 : 6).map((bar, i) => {
                      const pct = Math.max(4, Math.round((Number(bar.value || 0) / maxBar) * 100));
                      return (
                        <div key={i} className={compact ? "space-y-[0.5cqw]" : "space-y-[0.38cqw]"}>
                          <div className={`flex justify-between gap-[1cqw] leading-none ${compact ? "text-[2.8cqw]" : "text-[0.98cqw]"}`}>
                            <span className="truncate font-medium">{bar.label}</span>
                            <span className="font-mono font-semibold tabular-nums shrink-0">{bar.displayValue}</span>
                          </div>
                          <div style={{ backgroundColor: theme.surface }} className={`w-full overflow-hidden rounded-full ${compact ? "h-[1.2cqw]" : "h-[0.65cqw]"}`}>
                            <div style={{ width: `${pct}%`, backgroundColor: accent }} className="h-full rounded-full" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div style={{ borderColor: theme.border }} className={`col-span-6 border-l min-w-0 ${compact ? "pl-[2.5cqw] space-y-[1.2cqw]" : "pl-[2.4cqw] space-y-[0.95cqw]"}`}>
                    {!compact && (
                      <div style={{ color: theme.muted }} className="text-[0.88cqw] font-semibold uppercase tracking-wider">
                        Asosiy pozitsiyalar
                      </div>
                    )}
                    <ul className={compact ? "space-y-[1cqw]" : "space-y-[0.92cqw]"}>
                      {slide.bullets.slice(0, compact ? 3 : 6).map((b, i) => (
                        <li key={i} className={`flex items-start gap-[0.8cqw] leading-[1.28] ${compact ? "text-[2.8cqw] truncate" : "text-[0.96cqw]"}`}>
                          <span style={{ color: accent }} className="font-mono font-semibold shrink-0">{String(i + 1).padStart(2, "0")}</span>
                          <span className={compact ? "truncate" : "line-clamp-2"}>{b}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            )}

            {/* Bullets Layout */}
            {slide.layout === "bullets" && (
              <div className="flex-1 flex flex-col justify-center min-h-0">
                <ul className={compact ? "space-y-[1.6cqw]" : "space-y-[1.6cqw] max-w-[76%]"}>
                  {slide.bullets.slice(0, compact ? 4 : 7).map((b, i) => (
                    <li key={i} className={`flex items-start gap-[1.05cqw] leading-[1.35] ${compact ? "text-[3.3cqw] truncate" : "text-[1.3cqw]"}`}>
                      <span style={{ backgroundColor: accent }} className={`${compact ? "w-[1.2cqw] h-[1.2cqw] mt-[0.45em]" : "w-[0.55cqw] h-[0.55cqw] mt-[0.48em]"} rounded-full shrink-0`} />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {slide.layout === "blank" && <div className="flex-1" />}
          </>
        )}
      </div>

      {/* Free-positioned Canvas Elements */}
      {slide.elements.map((el) => {
        const isSelected = interactive && selectedElementId === el.id;
        return (
          <div
            key={el.id}
            style={{
              left: `${el.x}%`,
              top: `${el.y}%`,
              width: `${el.w}%`,
              color: el.color || theme.text,
              backgroundColor:
                el.type === "note" || el.type === "metric" ? el.bgColor || theme.surface : "transparent",
              borderColor: isSelected
                ? "#2563EB"
                : el.type === "note" || el.type === "metric"
                ? theme.border
                : "transparent",
            }}
            onPointerDown={(e) => {
              if (!interactive) return;
              e.stopPropagation();
              onSelectElement?.(el.id);
              dragRef.current = {
                id: el.id,
                mode: "move",
                startX: e.clientX,
                startY: e.clientY,
                origX: el.x,
                origY: el.y,
                origW: el.w,
              };
            }}
            className={`absolute z-20 ${interactive ? "cursor-move" : ""} ${
              isSelected ? "ring-2 ring-blue-500/60" : ""
            } ${el.type === "note" || el.type === "metric" ? (compact ? "p-[1.5cqw] border rounded-sm" : "p-[1.1cqw] border rounded-[0.6cqw] backdrop-blur-xs") : ""}`}
          >
            {el.type === "divider" ? (
              <div style={{ backgroundColor: el.color || accent }} className={compact ? "h-[0.7cqw] w-full" : "h-[0.18cqw] w-full"} />
            ) : el.type === "metric" ? (
              <div style={{ textAlign: el.align || "left" }}>
                <div style={{ color: theme.muted }} className={compact ? "text-[2.6cqw] truncate" : "text-[0.82cqw] truncate"}>
                  {el.label || "Ko'rsatkich"}
                </div>
                <div style={{ fontSize: compact ? "4cqw" : `${Math.max(1.0, (el.fontSize || 24) / 14)}cqw` }} className={`font-mono tabular-nums leading-tight mt-[0.2cqw] ${el.bold !== false ? "font-bold" : "font-medium"}`}>
                  {el.text}
                </div>
              </div>
            ) : (
              <div style={{ fontSize: compact ? "3cqw" : `${Math.max(0.85, (el.fontSize || 15) / 14)}cqw`, textAlign: el.align || "left" }} className={`leading-snug whitespace-pre-wrap break-words ${el.bold ? "font-bold" : "font-normal"}`}>
                {el.text}
              </div>
            )}
            {isSelected && !compact && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragRef.current = {
                    id: el.id,
                    mode: "resize",
                    startX: e.clientX,
                    startY: e.clientY,
                    origX: el.x,
                    origY: el.y,
                    origW: el.w,
                  };
                }}
                title="Enini o'zgartirish"
                className="w-3 h-3 rounded-full bg-blue-600 border-2 border-white absolute -right-1.5 top-1/2 -translate-y-1/2 cursor-ew-resize"
              />
            )}
          </div>
        );
      })}

      {/* Closing Slide Contact Strip */}
      {isClosingSlide && !compact && (
        <div
          style={{
            backgroundColor: theme.surface,
            borderColor: accent,
          }}
          className="relative z-10 border rounded-[0.6cqw] px-[1.6cqw] py-[0.85cqw] mb-[0.85cqw] grid grid-cols-5 gap-[1.2cqw] backdrop-blur-xs shrink-0"
        >
          {[
            { label: "Asoschi", value: effectiveContact.founderName },
            { label: "Telefon", value: effectiveContact.phone },
            { label: "Telegram", value: effectiveContact.telegramHandle },
            { label: "Email", value: effectiveContact.email },
            {
              label: "Rasmiy sayt",
              value: effectiveContact.websiteUrl.replace(/^https?:\/\//i, ""),
            },
          ].map((item) => (
            <div key={item.label} className="min-w-0">
              <div
                style={{ color: accent }}
                className="text-[0.68cqw] font-bold uppercase tracking-wider truncate"
              >
                {item.label}
              </div>
              <div className="font-mono font-semibold text-[0.84cqw] truncate mt-[0.15cqw]">
                {item.value}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Bottom hairline with Website URL & Contact Details */}
      <div
        style={{ borderColor: theme.border, color: theme.muted }}
        className={`flex items-center justify-between gap-[1.5cqw] relative z-10 border-t shrink-0 leading-none ${
          compact ? "pt-[1.2cqw] text-[2.4cqw]" : "pt-[0.9cqw] text-[0.78cqw]"
        }`}
      >
        <span className="font-mono truncate max-w-[76%]">
          {formatContactLine(effectiveContact)}
        </span>
        <span className="shrink-0 truncate">
          {effectiveContact.companyName
            ? `${effectiveContact.companyName} · ${storeName}`
            : storeName}
        </span>
      </div>
    </div>
  );
};

export const AdminPresentationStudio: React.FC<AdminPresentationStudioProps> = ({ apiFetch }) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<PitchDeckSnapshot | null>(null);
  const [deckTitle, setDeckTitle] = useState("SweetMarket — Investor Taqdimoti");
  const [slides, setSlides] = useState<PitchSlide[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isCustomSaved, setIsCustomSaved] = useState(false);
  const [isDirty, setIsDirty] = useState(false);

  const [viewMode, setViewMode] = useState<"canvas" | "table">("canvas");
  const [activeSlideId, setActiveSlideId] = useState("");
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"slide" | "elements">("slide");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PitchSlide["status"]>("all");

  const [presentOpen, setPresentOpen] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);
  const [showPresentNotes, setShowPresentNotes] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishInfo, setPublishInfo] = useState<PitchDeckPublishInfo>({
    isPublished: false,
    publishMode: "slides",
    publishedTitle: null,
    publishedPdfUrl: null,
    publishedPdfName: null,
    allowDownload: true,
    showNotes: false,
    publishedAt: null,
    publishedBy: null,
    publicViews: 0,
    publicPath: "/pitch",
  });
  const [publishModeDraft, setPublishModeDraft] = useState<PitchPublishMode>("slides");
  const [publishAllowDownload, setPublishAllowDownload] = useState(true);
  const [publishShowNotes, setPublishShowNotes] = useState(false);
  const [publishPdfUrlDraft, setPublishPdfUrlDraft] = useState("");
  const [publishPdfNameDraft, setPublishPdfNameDraft] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  const pdfFileInputRef = useRef<HTMLInputElement | null>(null);

  const publicPitchUrl = useMemo(() => {
    if (typeof window === "undefined") return "https://www.sweetmarket.uz/pitch";
    return `${window.location.origin}/pitch`;
  }, []);

  const showNotice = useCallback((msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  }, []);

  const loadDeck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await apiFetch("/api/admin/pitch-deck")) as PitchDeckResponse;
      setSnapshot(data.snapshot);
      setDeckTitle(data.deck.title || `${data.snapshot.storeName} — Investor Taqdimoti`);
      const freshDefaults = buildDefaultExecutiveSlides(data.snapshot);
      const savedSlides =
        data.deck.slides && data.deck.slides.length > 0 ? data.deck.slides : [];
      const isStartupPitchDeck =
        savedSlides.some((s) => s.id === "slide-why-now") &&
        savedSlides.some((s) => s.id === "slide-business-model") &&
        savedSlides.some((s) => s.id === "slide-team") &&
        savedSlides.some((s) => s.id === "slide-ask");
      const shouldUpgradeToStartupDeck = data.deck.isCustomSaved && !isStartupPitchDeck;
      const nextSlides =
        savedSlides.length > 0 && !shouldUpgradeToStartupDeck
          ? savedSlides
          : freshDefaults;
      setSlides(nextSlides);
      setActiveSlideId((prev) =>
        !shouldUpgradeToStartupDeck && nextSlides.some((s) => s.id === prev)
          ? prev
          : nextSlides[0]?.id || ""
      );
      setUpdatedAt(data.deck.updatedAt);
      setIsCustomSaved(Boolean(data.deck.isCustomSaved));
      setIsDirty(false);
      if (data.deck.publish) {
        setPublishInfo(data.deck.publish);
        setPublishModeDraft(data.deck.publish.publishMode || "slides");
        setPublishAllowDownload(data.deck.publish.allowDownload !== false);
        setPublishShowNotes(Boolean(data.deck.publish.showNotes));
        setPublishPdfUrlDraft(data.deck.publish.publishedPdfUrl || "");
        setPublishPdfNameDraft(data.deck.publish.publishedPdfName || "");
      }
      if (shouldUpgradeToStartupDeck) {
        apiFetch("/api/admin/pitch-deck", {
          method: "PUT",
          body: JSON.stringify({
            title: `${data.snapshot.storeName} — Startup Pitch Deck`,
            slides: freshDefaults,
          }),
        })
          .then((res: any) => {
            if (res?.updatedAt) setUpdatedAt(res.updatedAt);
            setDeckTitle(`${data.snapshot.storeName} — Startup Pitch Deck`);
            setIsCustomSaved(true);
            setIsDirty(false);
          })
          .catch(() => {
            setIsDirty(true);
          });
        showNotice("12 slaydli Startup Pitch Deck (Sequoia/YC qoidalarida) yangilandi.");
      }
    } catch (err: any) {
      setError(err?.message || "Taqdimotni yuklab bo'lmadi.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadDeck();
  }, [loadDeck]);

  useEffect(() => {
    if (!presentOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPresentOpen(false);
      else if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setPresentIndex((i) => Math.min(slides.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setPresentIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === "n") {
        setShowPresentNotes((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [presentOpen, slides.length]);

  const activeSlideIndex = useMemo(() => {
    const idx = slides.findIndex((s) => s.id === activeSlideId);
    return idx >= 0 ? idx : 0;
  }, [slides, activeSlideId]);

  const activeSlide = slides[activeSlideIndex] || slides[0] || null;
  const selectedElement = useMemo(
    () => activeSlide?.elements.find((el) => el.id === selectedElementId) || null,
    [activeSlide, selectedElementId]
  );

  const filteredTableSlides = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return slides
      .map((s, idx) => ({ slide: s, idx }))
      .filter(({ slide }) => {
        if (statusFilter !== "all" && slide.status !== statusFilter) return false;
        if (!q) return true;
        return (
          slide.title.toLowerCase().includes(q) ||
          slide.subtitle.toLowerCase().includes(q) ||
          LAYOUT_LABELS[slide.layout].toLowerCase().includes(q)
        );
      });
  }, [slides, searchQuery, statusFilter]);

  const mutateSlide = useCallback((id: string, patch: Partial<PitchSlide>) => {
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, ...patch } : s)));
    setIsDirty(true);
  }, []);

  const updateCanvasElement = useCallback(
    (elementId: string, patch: Partial<PitchCanvasElement>) => {
      if (!activeSlide) return;
      setSlides((prev) =>
        prev.map((s) =>
          s.id !== activeSlide.id
            ? s
            : {
                ...s,
                elements: s.elements.map((el) =>
                  el.id === elementId ? { ...el, ...patch } : el
                ),
              }
        )
      );
      setIsDirty(true);
    },
    [activeSlide]
  );

  const addCanvasElement = (type: PitchCanvasElementType) => {
    if (!activeSlide) return;
    const newEl: PitchCanvasElement = {
      id: `el-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      type,
      x: 12,
      y: type === "divider" ? 48 : 30,
      w: type === "divider" ? 42 : type === "metric" ? 24 : 32,
      label: type === "metric" ? "Yangi ko'rsatkich" : undefined,
      text:
        type === "divider"
          ? ""
          : type === "metric"
          ? "125 mln"
          : type === "note"
          ? "Strategik izoh"
          : "Erkin matn bloki",
      fontSize: type === "metric" ? 24 : type === "note" ? 13 : 16,
      bold: type === "metric",
      align: "left",
    };
    mutateSlide(activeSlide.id, { elements: [...activeSlide.elements, newEl] });
    setSelectedElementId(newEl.id);
    setInspectorTab("elements");
  };

  const deleteCanvasElement = (elementId: string) => {
    if (!activeSlide) return;
    mutateSlide(activeSlide.id, {
      elements: activeSlide.elements.filter((el) => el.id !== elementId),
    });
    if (selectedElementId === elementId) setSelectedElementId(null);
  };

  const handleAddSlide = () => {
    const next = createBlankSlide(slides.length);
    setSlides((prev) => [...prev, next]);
    setActiveSlideId(next.id);
    setSelectedElementId(null);
    setIsDirty(true);
    setViewMode("canvas");
  };

  const handleDuplicateSlide = (id: string) => {
    const idx = slides.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const copy: PitchSlide = {
      ...JSON.parse(JSON.stringify(slides[idx])),
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: `${slides[idx].title} (nusxa)`,
    };
    const next = [...slides];
    next.splice(idx + 1, 0, copy);
    setSlides(next);
    setActiveSlideId(copy.id);
    setIsDirty(true);
  };

  const handleMoveSlide = (id: string, dir: -1 | 1) => {
    const idx = slides.findIndex((s) => s.id === id);
    const target = idx + dir;
    if (idx < 0 || target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    setSlides(next);
    setIsDirty(true);
  };

  const handleDeleteSlide = (id: string) => {
    if (slides.length <= 1) {
      setError("Taqdimotda kamida bitta slayd bo'lishi kerak.");
      return;
    }
    const next = slides.filter((s) => s.id !== id);
    setSlides(next);
    if (activeSlideId === id) {
      setActiveSlideId(next[0].id);
      setSelectedElementId(null);
    }
    setIsDirty(true);
  };

  const handleSaveDeck = async () => {
    setSaving(true);
    setError(null);
    try {
      const res = await apiFetch("/api/admin/pitch-deck", {
        method: "PUT",
        body: JSON.stringify({ title: deckTitle, slides }),
      });
      setUpdatedAt(res.updatedAt || new Date().toISOString());
      setIsCustomSaved(true);
      setIsDirty(false);
      showNotice("Taqdimot saqlandi.");
    } catch (err: any) {
      setError(err?.message || "Saqlashda xatolik yuz berdi.");
    } finally {
      setSaving(false);
    }
  };

  const handleOpenPublishModal = () => {
    setPublishError(null);
    setPublishModeDraft(publishInfo.publishMode || "slides");
    setPublishAllowDownload(publishInfo.allowDownload !== false);
    setPublishShowNotes(Boolean(publishInfo.showNotes));
    setPublishPdfUrlDraft(publishInfo.publishedPdfUrl || "");
    setPublishPdfNameDraft(publishInfo.publishedPdfName || "");
    setPublishOpen(true);
  };

  const handleCopyPublicLink = async () => {
    try {
      await navigator.clipboard.writeText(publicPitchUrl);
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      setPublishError("Havolani nusxalab bo'lmadi — qo'lda belgilab nusxalang.");
    }
  };

  const handlePdfFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setPublishError(null);
    if (file.type !== "application/pdf" && !file.name.toLowerCase().endsWith(".pdf")) {
      setPublishError("Faqat PDF (.pdf) fayl yuklash mumkin.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setPublishError("PDF hajmi 5 MB dan oshmasligi kerak.");
      return;
    }
    setUploadingPdf(true);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi."));
        reader.readAsDataURL(file);
      });
      const res = await apiFetch("/api/admin/pitch-deck/upload-pdf", {
        method: "POST",
        body: JSON.stringify({
          dataBase64,
          filename: file.name,
          contentType: "application/pdf",
        }),
      });
      setPublishPdfUrlDraft(String(res.url || ""));
      setPublishPdfNameDraft(String(res.filename || file.name));
      setPublishModeDraft("pdf");
      showNotice("PDF fayl yuklandi. Endi «Nashr qilish / Yangilash» tugmasini bosing.");
    } catch (err: any) {
      setPublishError(err?.message || "PDF faylni yuklab bo'lmadi.");
    } finally {
      setUploadingPdf(false);
    }
  };

  const handlePublishDeck = async () => {
    setPublishing(true);
    setPublishError(null);
    try {
      if (publishModeDraft === "pdf" && !publishPdfUrlDraft.trim()) {
        setPublishError("Avval PDF fayl yuklang yoki HTTPS havola kiriting.");
        setPublishing(false);
        return;
      }
      const res = await apiFetch("/api/admin/pitch-deck/publish", {
        method: "POST",
        body: JSON.stringify({
          mode: publishModeDraft,
          title: deckTitle,
          slides: publishModeDraft === "slides" ? slides : undefined,
          pdfUrl: publishModeDraft === "pdf" ? publishPdfUrlDraft.trim() : undefined,
          pdfName: publishModeDraft === "pdf" ? publishPdfNameDraft.trim() || "SweetMarket_Pitch_Deck.pdf" : undefined,
          allowDownload: publishAllowDownload,
          showNotes: publishModeDraft === "slides" ? publishShowNotes : false,
        }),
      });
      if (res?.publish) {
        setPublishInfo(res.publish);
      }
      if (publishModeDraft === "slides") {
        setIsCustomSaved(true);
        setIsDirty(false);
      }
      showNotice(
        publishModeDraft === "pdf"
          ? "PDF taqdimot /pitch havolasida nashr qilindi."
          : "Interaktiv slaydlar /pitch havolasida nashr qilindi."
      );
    } catch (err: any) {
      setPublishError(err?.message || "Nashr qilishda xatolik yuz berdi.");
    } finally {
      setPublishing(false);
    }
  };

  const handleUnpublishDeck = async () => {
    setPublishing(true);
    setPublishError(null);
    try {
      const res = await apiFetch("/api/admin/pitch-deck/unpublish", {
        method: "POST",
      });
      if (res?.publish) {
        setPublishInfo(res.publish);
      } else {
        setPublishInfo((prev) => ({ ...prev, isPublished: false }));
      }
      showNotice("Taqdimot nashrdan olindi (/pitch yopildi).");
    } catch (err: any) {
      setPublishError(err?.message || "Nashrdan olishda xatolik yuz berdi.");
    } finally {
      setPublishing(false);
    }
  };

  const handleResetToFreshDeck = async () => {
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/admin/pitch-deck", { method: "DELETE" }).catch(() => {});
      const data = (await apiFetch("/api/admin/pitch-deck")) as PitchDeckResponse;
      setSnapshot(data.snapshot);
      const freshSlides = buildDefaultExecutiveSlides(data.snapshot);
      setDeckTitle(`${data.snapshot.storeName} — Startup Pitch Deck`);
      setSlides(freshSlides);
      setActiveSlideId(freshSlides[0]?.id || "");
      setSelectedElementId(null);
      setUpdatedAt(null);
      setIsCustomSaved(false);
      setIsDirty(false);
      showNotice("12 slaydli Startup Pitch Deck qayta tuzildi.");
    } catch (err: any) {
      setError(err?.message || "Yangilashda xatolik yuz berdi.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadProfessionalCsv({
      title: deckTitle || "SweetMarket — Investor Taqdimoti",
      filename: "sweetmarket_taqdimot_jadvali",
      columns: [
        { header: "Tartib", value: (r: any) => r.order },
        { header: "Bo'lim", value: (r: any) => r.section },
        { header: "Sarlavha", value: (r: any) => r.title },
        { header: "Shakl", value: (r: any) => r.layout },
        { header: "Asosiy ko'rsatkichlar", value: (r: any) => r.metrics },
        { header: "Holat", value: (r: any) => r.status },
        { header: "Izoh", value: (r: any) => r.notes },
      ],
      rows: slides.map((s, idx) => ({
        order: idx + 1,
        section: s.sectionLabel,
        title: s.title,
        layout: LAYOUT_LABELS[s.layout],
        metrics: s.metrics.map((m) => `${m.label}: ${m.value}`).join(" | "),
        status: STATUS_LABELS[s.status],
        notes: s.notes,
      })),
    });
  };

  const handleAutoAssignUniqueBackdrops = () => {
    setSlides((prev) =>
      prev.map((s, idx) => ({
        ...s,
        backgroundImage: DECK_BACKDROP_PRESETS[idx % DECK_BACKDROP_PRESETS.length].url,
        overlayOpacity: s.layout === "cover" ? 0.44 : 0.74,
        theme: THEME_STYLES[s.theme].isDark ? s.theme : "obsidian",
      }))
    );
    setIsDirty(true);
    showNotice("Barcha slaydlarga takrorlanmagan 16:9 fon rasmlari biriktirildi.");
  };

  const handleExportPdfFile = async () => {
    if (exportStatus) return;
    setError(null);
    setExportStatus("PDF 1/" + slides.length);
    try {
      await exportPitchDeckPdf({
        slides,
        title: deckTitle || "SweetMarket_Investor_Taqdimoti",
        storeName,
        contact: snapshot?.contact,
        onProgress: (_cur, _tot, label) => setExportStatus(label),
      });
      showNotice("16:9 PDF taqdimot yuklab olindi.");
    } catch (err: any) {
      setError(err?.message || "PDF faylini yaratishda xatolik yuz berdi.");
    } finally {
      setExportStatus(null);
    }
  };

  const handleExportPptxFile = async () => {
    if (exportStatus) return;
    setError(null);
    setExportStatus("PPTX 1/" + slides.length);
    try {
      await exportPitchDeckPptx({
        slides,
        title: deckTitle || "SweetMarket_Investor_Taqdimoti",
        storeName,
        contact: snapshot?.contact,
        onProgress: (_cur, _tot, label) => setExportStatus(label),
      });
      showNotice("16:9 PowerPoint (.pptx) taqdimot yuklab olindi.");
    } catch (err: any) {
      setError(err?.message || "PPTX faylini yaratishda xatolik yuz berdi.");
    } finally {
      setExportStatus(null);
    }
  };

  const storeName = snapshot?.storeName || "SweetMarket";
  const deckContact = snapshot?.contact || DEFAULT_DECK_CONTACT;

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 space-y-4">
        <div className="h-5 w-52 bg-slate-100 rounded animate-pulse" />
        <div className="grid grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
        <div className="h-72 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-4 min-w-0">
          <div className="min-w-0">
            <input
              type="text"
              value={deckTitle}
              onChange={(e) => {
                setDeckTitle(e.target.value);
                setIsDirty(true);
              }}
              aria-label="Taqdimot nomi"
              className="text-sm font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-slate-300 focus:outline-none truncate max-w-[300px]"
            />
            <div className="text-[11px] text-slate-500 flex items-center gap-2 mt-0.5">
              <span className="tabular-nums">{slides.length} ta slayd</span>
              <span aria-hidden="true">·</span>
              <span>
                {isDirty
                  ? "Saqlanmagan o'zgarishlar"
                  : updatedAt
                  ? `Saqlangan: ${new Date(updatedAt).toLocaleDateString("uz-UZ")}`
                  : "Startup Deck · 12 slayd"}
              </span>
            </div>
          </div>

          <div className="flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("canvas")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                viewMode === "canvas" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Slayd muhiti</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                viewMode === "table" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Jadval</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAddSlide}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yangi slayd</span>
          </button>
          <button
            type="button"
            onClick={handleResetToFreshDeck}
            disabled={saving}
            title="12 slaydli Startup Pitch Deck (Sequoia/YC tartibida: Problem, Solution, Why Now, TAM/SAM/SOM, Traction, Business Model, GTM, Competition, Financials, Team, The Ask $50 000)"
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{isCustomSaved ? "Yangilash (12 slayd)" : "Qayta tuzish"}</span>
          </button>
          <button
            type="button"
            onClick={handleAutoAssignUniqueBackdrops}
            title="Har bir slaydga takrorlanmagan 16:9 fon rasmini biriktirish"
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Fonlar</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="hidden 2xl:inline">CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportPdfFile}
            disabled={Boolean(exportStatus)}
            title="16:9 aniq PDF fayl sifatida yuklab olish"
            className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {exportStatus?.startsWith("PDF") ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            <span>{exportStatus?.startsWith("PDF") ? exportStatus : "PDF"}</span>
          </button>
          <button
            type="button"
            onClick={handleExportPptxFile}
            disabled={Boolean(exportStatus)}
            title="PowerPoint (.pptx) formatida yuklab olish"
            className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {exportStatus?.startsWith("PPTX") ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Presentation className="w-3.5 h-3.5" />
            )}
            <span>{exportStatus?.startsWith("PPTX") ? exportStatus : "PPTX"}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPresentIndex(activeSlideIndex);
              setPresentOpen(true);
            }}
            className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Taqdimot</span>
          </button>
          <button
            type="button"
            onClick={handleOpenPublishModal}
            title="Ommaviy /pitch havolasida nashr qilish yoki PDF almashtirish"
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap border transition ${
              publishInfo.isPublished
                ? "bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100"
                : "bg-white border-slate-200 text-slate-800 hover:bg-slate-50"
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                publishInfo.isPublished ? "bg-emerald-500" : "bg-slate-300"
              }`}
            />
            <Globe className="w-3.5 h-3.5" />
            <span>{publishInfo.isPublished ? "Nashrda (/pitch)" : "Nashr qilish"}</span>
          </button>
          <button
            type="button"
            onClick={handleSaveDeck}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Saqlash</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {feedback && (
        <div className="px-4 py-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          {feedback}
        </div>
      )}

      {/* VIEW 1: Interactive 16:9 Canvas Studio */}
      {viewMode === "canvas" && activeSlide && (
        <div className="grid grid-cols-1 xl:grid-cols-[156px_minmax(0,1fr)_280px] gap-4 items-start">
          {/* Thumbnails */}
          <div className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-2 max-h-[780px] overflow-y-auto">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-bold text-slate-700 uppercase tracking-wider">
                Slaydlar
              </span>
              <button
                type="button"
                onClick={handleAddSlide}
                className="p-1 text-slate-600 hover:text-[#5B2E10] hover:bg-slate-100 rounded cursor-pointer"
                title="Yangi slayd"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>
            {slides.map((s, idx) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveSlideId(s.id);
                  setSelectedElementId(null);
                }}
                className={`group rounded-lg p-1.5 border cursor-pointer transition ${
                  s.id === activeSlide.id
                    ? "border-[#5B2E10] bg-amber-50/40"
                    : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                }`}
              >
                <div className="pointer-events-none">
                  <SlideSurface slide={s} slideIndex={idx} totalSlides={slides.length} storeName={storeName} contact={deckContact} compact />
                </div>
                <div className="flex items-center justify-between gap-1 mt-1 px-0.5">
                  <span className="text-[10.5px] font-medium text-slate-700 truncate">
                    {idx + 1}. {s.title}
                  </span>
                  <div className="flex items-center opacity-0 group-hover:opacity-100 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveSlide(s.id, -1);
                      }}
                      disabled={idx === 0}
                      className="p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleMoveSlide(s.id, 1);
                      }}
                      disabled={idx === slides.length - 1}
                      className="p-0.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Center 16:9 Stage */}
          <div className="min-w-0 space-y-3">
            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">Qo'shish:</span>
                <button type="button" onClick={() => addCanvasElement("text")} className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer">
                  <Type className="w-3.5 h-3.5" /> Matn
                </button>
                <button type="button" onClick={() => addCanvasElement("metric")} className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer">
                  <Square className="w-3.5 h-3.5" /> Ko'rsatkich
                </button>
                <button type="button" onClick={() => addCanvasElement("note")} className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer">
                  <StickyNote className="w-3.5 h-3.5" /> Izoh
                </button>
                <button type="button" onClick={() => addCanvasElement("divider")} className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer">
                  <Minus className="w-3.5 h-3.5" /> Chiziq
                </button>
              </div>
              <div className="flex items-center gap-1">
                <button type="button" onClick={() => handleDuplicateSlide(activeSlide.id)} className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer" title="Nusxalash">
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => handleDeleteSlide(activeSlide.id)} className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer" title="O'chirish">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="bg-slate-900/5 border border-slate-200 rounded-xl p-3 sm:p-5">
              <div className="shadow-xl overflow-hidden">
                <SlideSurface
                  slide={activeSlide}
                  slideIndex={activeSlideIndex}
                  totalSlides={slides.length}
                  storeName={storeName}
                  contact={deckContact}
                  interactive
                  selectedElementId={selectedElementId}
                  onSelectElement={(id) => {
                    setSelectedElementId(id);
                    if (id) setInspectorTab("elements");
                  }}
                  onUpdateElement={updateCanvasElement}
                />
              </div>
              <div className="flex items-center justify-between mt-3 text-[11px] text-slate-500">
                <span>
                  Slayd {activeSlideIndex + 1} / {slides.length} · {LAYOUT_LABELS[activeSlide.layout]}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={activeSlideIndex === 0}
                    onClick={() => {
                      setActiveSlideId(slides[activeSlideIndex - 1].id);
                      setSelectedElementId(null);
                    }}
                    className="p-1 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    disabled={activeSlideIndex === slides.length - 1}
                    onClick={() => {
                      setActiveSlideId(slides[activeSlideIndex + 1].id);
                      setSelectedElementId(null);
                    }}
                    className="p-1 rounded hover:bg-slate-200 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                Ma'ruzachi izohi (taqdimot paytida N tugmasi)
              </label>
              <textarea
                rows={2}
                value={activeSlide.notes}
                onChange={(e) => mutateSlide(activeSlide.id, { notes: e.target.value })}
                placeholder="Slayd bo'yicha asosiy tezislar va raqamlar izohi..."
                className="w-full text-xs text-slate-800 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-slate-400 resize-none"
              />
            </div>
          </div>

          {/* Right Inspector */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[780px] flex flex-col">
            <div className="p-2 border-b border-slate-200 flex items-center gap-1 bg-slate-50">
              <button
                type="button"
                onClick={() => setInspectorTab("slide")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                  inspectorTab === "slide" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Slayd
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("elements")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                  inspectorTab === "elements" ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                Qatlamlar ({activeSlide.elements.length})
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
              {inspectorTab === "slide" ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Bo'lim</label>
                      <input
                        type="text"
                        value={activeSlide.sectionLabel}
                        onChange={(e) => mutateSlide(activeSlide.id, { sectionLabel: e.target.value })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Holat</label>
                      <select
                        value={activeSlide.status}
                        onChange={(e) => mutateSlide(activeSlide.id, { status: e.target.value as PitchSlide["status"] })}
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="tayyor">Tayyor</option>
                        <option value="jarayonda">Jarayonda</option>
                        <option value="reja">Reja</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Sarlavha</label>
                    <input
                      type="text"
                      value={activeSlide.title}
                      onChange={(e) => mutateSlide(activeSlide.id, { title: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Qisqa tavsif</label>
                    <textarea
                      rows={2}
                      value={activeSlide.subtitle}
                      onChange={(e) => mutateSlide(activeSlide.id, { subtitle: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">Shakl (Layout)</label>
                    <select
                      value={activeSlide.layout}
                      onChange={(e) => {
                        const nextLayout = e.target.value as PitchSlideLayout;
                        mutateSlide(activeSlide.id, {
                          layout: nextLayout,
                          ...(nextLayout === "market" && !activeSlide.marketSizing
                            ? { marketSizing: DEFAULT_MARKET_SIZING }
                            : {}),
                        });
                      }}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {(Object.keys(LAYOUT_LABELS) as PitchSlideLayout[]).map((key) => (
                        <option key={key} value={key}>{LAYOUT_LABELS[key]}</option>
                      ))}
                    </select>
                  </div>

                  {/* 16:9 Background Image Picker */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-bold text-slate-700 flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-slate-500" />
                        Orqa fon rasmi (16:9)
                      </label>
                      {activeSlide.backgroundImage && (
                        <button
                          type="button"
                          onClick={() => mutateSlide(activeSlide.id, { backgroundImage: undefined })}
                          className="text-[11px] text-rose-600 hover:underline cursor-pointer"
                        >
                          Olib tashlash
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-1.5">
                      {DECK_BACKDROP_PRESETS.map((preset) => {
                        const active = activeSlide.backgroundImage === preset.url;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              mutateSlide(activeSlide.id, {
                                backgroundImage: preset.url,
                                overlayOpacity: activeSlide.overlayOpacity ?? (activeSlide.layout === "cover" ? 0.44 : 0.72),
                                theme: THEME_STYLES[activeSlide.theme].isDark ? activeSlide.theme : "obsidian",
                              })
                            }
                            title={preset.label}
                            className={`relative aspect-[16/9] rounded-md overflow-hidden border-2 cursor-pointer transition ${
                              active ? "border-[#5B2E10] ring-1 ring-[#5B2E10]" : "border-slate-200 hover:border-slate-400"
                            }`}
                          >
                            <img src={preset.url} alt={preset.label} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="url"
                      value={activeSlide.backgroundImage || ""}
                      onChange={(e) => mutateSlide(activeSlide.id, { backgroundImage: e.target.value || undefined })}
                      placeholder="Yoki HTTPS rasm havolasi..."
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg text-[11px]"
                    />
                    {activeSlide.backgroundImage && (
                      <div>
                        <div className="flex justify-between text-[10.5px] text-slate-600 mb-1">
                          <span>Fon qorong'iligi</span>
                          <span className="font-mono tabular-nums">
                            {Math.round((activeSlide.overlayOpacity ?? 0.72) * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.18}
                          max={0.9}
                          step={0.02}
                          value={activeSlide.overlayOpacity ?? 0.72}
                          onChange={(e) => mutateSlide(activeSlide.id, { overlayOpacity: Number(e.target.value) })}
                          className="w-full accent-[#5B2E10]"
                        />
                      </div>
                    )}
                  </div>

                  {/* Theme & Accent */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <label className="block text-[11px] font-semibold text-slate-600">Mavzu va aksent</label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(THEME_STYLES) as PitchSlideTheme[]).map((tKey) => {
                        const t = THEME_STYLES[tKey];
                        return (
                          <button
                            key={tKey}
                            type="button"
                            onClick={() => mutateSlide(activeSlide.id, { theme: tKey, accentColor: t.defaultAccent })}
                            className={`px-2 py-1.5 rounded-lg border text-left flex items-center gap-2 cursor-pointer ${
                              activeSlide.theme === tKey ? "border-[#5B2E10] bg-amber-50/40" : "border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <span style={{ backgroundColor: t.bg, borderColor: t.border }} className="w-3.5 h-3.5 rounded border shrink-0" />
                            <span className="truncate text-[11px] font-medium">{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      {["#D97706", "#F59E0B", "#5B2E10", "#0F172A", "#0F766E", "#1D4ED8"].map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          onClick={() => mutateSlide(activeSlide.id, { accentColor: hex })}
                          style={{ backgroundColor: hex }}
                          className={`w-6 h-6 rounded-md cursor-pointer border-2 ${
                            activeSlide.accentColor === hex ? "border-slate-900 scale-110" : "border-transparent"
                          }`}
                        />
                      ))}
                    </div>
                  </div>

                  {/* TAM / SAM / SOM Editor */}
                  {activeSlide.layout === "market" && (
                    <div className="space-y-2.5 pt-2 border-t border-slate-100">
                      <div className="text-[11px] font-bold text-slate-700">TAM · SAM · SOM qiymatlari</div>
                      {(["tam", "sam", "som"] as const).map((tierKey) => {
                        const current = activeSlide.marketSizing || DEFAULT_MARKET_SIZING;
                        const tier = current[tierKey];
                        return (
                          <div key={tierKey} className="p-2.5 bg-slate-50 rounded-lg border border-slate-200 space-y-1.5">
                            <div className="font-mono font-bold text-[10.5px] text-slate-700">{tier.code}</div>
                            <input
                              type="text"
                              value={tier.title}
                              onChange={(e) =>
                                mutateSlide(activeSlide.id, {
                                  marketSizing: { ...current, [tierKey]: { ...tier, title: e.target.value } },
                                })
                              }
                              className="w-full px-2 py-1 border border-slate-200 bg-white rounded text-[11px]"
                              placeholder="Nomi"
                            />
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                type="text"
                                value={tier.valuePrimary}
                                onChange={(e) =>
                                  mutateSlide(activeSlide.id, {
                                    marketSizing: { ...current, [tierKey]: { ...tier, valuePrimary: e.target.value } },
                                  })
                                }
                                className="px-2 py-1 border border-slate-200 bg-white rounded font-mono text-[11px]"
                                placeholder="$480 mln"
                              />
                              <input
                                type="text"
                                value={tier.valueSecondary}
                                onChange={(e) =>
                                  mutateSlide(activeSlide.id, {
                                    marketSizing: { ...current, [tierKey]: { ...tier, valueSecondary: e.target.value } },
                                  })
                                }
                                className="px-2 py-1 border border-slate-200 bg-white rounded font-mono text-[11px]"
                                placeholder="6,1 trln so'm"
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Metrics editor */}
                  {activeSlide.layout !== "market" && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">Ko'rsatkichlar ({activeSlide.metrics.length})</span>
                        <button
                          type="button"
                          onClick={() => mutateSlide(activeSlide.id, { metrics: [...activeSlide.metrics, { label: "Ko'rsatkich", value: "0" }] })}
                          className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                        >
                          + Qo'shish
                        </button>
                      </div>
                      {activeSlide.metrics.map((m, i) => (
                        <div key={i} className="grid grid-cols-12 gap-1.5 items-center">
                          <input
                            type="text"
                            value={m.label}
                            onChange={(e) => {
                              const next = [...activeSlide.metrics];
                              next[i] = { ...next[i], label: e.target.value };
                              mutateSlide(activeSlide.id, { metrics: next });
                            }}
                            className="col-span-6 px-2 py-1 border border-slate-200 rounded text-[11px]"
                          />
                          <input
                            type="text"
                            value={m.value}
                            onChange={(e) => {
                              const next = [...activeSlide.metrics];
                              next[i] = { ...next[i], value: e.target.value };
                              mutateSlide(activeSlide.id, { metrics: next });
                            }}
                            className="col-span-5 px-2 py-1 border border-slate-200 rounded font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => mutateSlide(activeSlide.id, { metrics: activeSlide.metrics.filter((_, idx) => idx !== i) })}
                            className="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Bullets editor */}
                  {(activeSlide.layout === "bullets" || activeSlide.layout === "kpis" || activeSlide.layout === "split") && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">Tezislar ({activeSlide.bullets.length})</span>
                        <button
                          type="button"
                          onClick={() => mutateSlide(activeSlide.id, { bullets: [...activeSlide.bullets, "Yangi band"] })}
                          className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                        >
                          + Qo'shish
                        </button>
                      </div>
                      {activeSlide.bullets.map((b, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={b}
                            onChange={(e) => {
                              const next = [...activeSlide.bullets];
                              next[i] = e.target.value;
                              mutateSlide(activeSlide.id, { bullets: next });
                            }}
                            className="flex-1 px-2 py-1 border border-slate-200 rounded text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() => mutateSlide(activeSlide.id, { bullets: activeSlide.bullets.filter((_, idx) => idx !== i) })}
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Table rows editor */}
                  {(activeSlide.layout === "table" || activeSlide.layout === "forecast" || activeSlide.layout === "comparison") && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">Jadval qatorlari ({activeSlide.table.rows.length})</span>
                        <button
                          type="button"
                          onClick={() => {
                            const cols = Math.max(activeSlide.table.headers.length, 3);
                            mutateSlide(activeSlide.id, {
                              table: {
                                headers: activeSlide.table.headers.length > 0 ? activeSlide.table.headers : ["Ustun 1", "Ustun 2", "Ustun 3"],
                                rows: [...activeSlide.table.rows, Array(cols).fill("—")],
                              },
                            });
                          }}
                          className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                        >
                          + Qator
                        </button>
                      </div>
                      {activeSlide.table.rows.slice(0, 8).map((row, ri) => (
                        <div key={ri} className="p-2 bg-slate-50 rounded-lg border border-slate-200 space-y-1">
                          <div className="flex items-center justify-between text-[10px] text-slate-500">
                            <span>Qator #{ri + 1}</span>
                            <button
                              type="button"
                              onClick={() => mutateSlide(activeSlide.id, { table: { ...activeSlide.table, rows: activeSlide.table.rows.filter((_, idx) => idx !== ri) } })}
                              className="text-rose-600 cursor-pointer"
                            >
                              O'chirish
                            </button>
                          </div>
                          <div className="grid grid-cols-2 gap-1">
                            {row.map((cell, ci) => (
                              <input
                                key={ci}
                                type="text"
                                value={cell}
                                placeholder={activeSlide.table.headers[ci] || `Ustun ${ci + 1}`}
                                onChange={(e) => {
                                  const nextRows = activeSlide.table.rows.map((r, rIdx) =>
                                    rIdx === ri ? r.map((cVal, cIdx) => (cIdx === ci ? e.target.value : cVal)) : r
                                  );
                                  mutateSlide(activeSlide.id, { table: { ...activeSlide.table, rows: nextRows } });
                                }}
                                className="px-2 py-1 border border-slate-200 bg-white rounded text-[11px]"
                              />
                            ))}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  {activeSlide.elements.length === 0 ? (
                    <div className="text-center py-6 text-slate-500 space-y-2">
                      <p>Erkin qatlamlar qo'shilmagan.</p>
                      <button
                        type="button"
                        onClick={() => addCanvasElement("text")}
                        className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-lg font-semibold cursor-pointer"
                      >
                        + Matn bloki qo'shish
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1">
                        {activeSlide.elements.map((el) => (
                          <div
                            key={el.id}
                            onClick={() => setSelectedElementId(el.id)}
                            className={`px-2.5 py-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer ${
                              selectedElementId === el.id ? "border-[#5B2E10] bg-amber-50/40" : "border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate font-medium">
                              {el.type === "divider" ? "Ajratuvchi chiziq" : el.label || el.text || "Blok"}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                deleteCanvasElement(el.id);
                              }}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>

                      {selectedElement && (
                        <div className="pt-3 border-t border-slate-200 space-y-3">
                          {selectedElement.type === "metric" && (
                            <input
                              type="text"
                              value={selectedElement.label || ""}
                              onChange={(e) => updateCanvasElement(selectedElement.id, { label: e.target.value })}
                              placeholder="Ko'rsatkich nomi"
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                            />
                          )}
                          {selectedElement.type !== "divider" && (
                            <textarea
                              rows={2}
                              value={selectedElement.text}
                              onChange={(e) => updateCanvasElement(selectedElement.id, { text: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg resize-none"
                            />
                          )}
                          {selectedElement.type !== "divider" && (
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="number"
                                min={10}
                                max={56}
                                value={selectedElement.fontSize || 16}
                                onChange={(e) => updateCanvasElement(selectedElement.id, { fontSize: Number(e.target.value) || 16 })}
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                              />
                              <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
                                {(["left", "center", "right"] as const).map((al) => (
                                  <button
                                    key={al}
                                    type="button"
                                    onClick={() => updateCanvasElement(selectedElement.id, { align: al })}
                                    className={`flex-1 py-1.5 flex items-center justify-center cursor-pointer ${
                                      (selectedElement.align || "left") === al ? "bg-slate-900 text-white" : "bg-white text-slate-600"
                                    }`}
                                  >
                                    {al === "left" ? <AlignLeft className="w-3.5 h-3.5" /> : al === "center" ? <AlignCenter className="w-3.5 h-3.5" /> : <AlignRight className="w-3.5 h-3.5" />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                          <div className="grid grid-cols-3 gap-2">
                            <input
                              type="number"
                              min={0}
                              max={92}
                              value={Math.round(selectedElement.x)}
                              onChange={(e) => updateCanvasElement(selectedElement.id, { x: Math.max(0, Math.min(92, Number(e.target.value) || 0)) })}
                              className="px-2 py-1 border border-slate-200 rounded font-mono"
                              aria-label="X"
                            />
                            <input
                              type="number"
                              min={0}
                              max={90}
                              value={Math.round(selectedElement.y)}
                              onChange={(e) => updateCanvasElement(selectedElement.id, { y: Math.max(0, Math.min(90, Number(e.target.value) || 0)) })}
                              className="px-2 py-1 border border-slate-200 rounded font-mono"
                              aria-label="Y"
                            />
                            <input
                              type="number"
                              min={8}
                              max={96}
                              value={Math.round(selectedElement.w)}
                              onChange={(e) => updateCanvasElement(selectedElement.id, { w: Math.max(8, Math.min(96, Number(e.target.value) || 24)) })}
                              className="px-2 py-1 border border-slate-200 rounded font-mono"
                              aria-label="Eni"
                            />
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            {selectedElement.type !== "divider" && (
                              <button
                                type="button"
                                onClick={() => updateCanvasElement(selectedElement.id, { bold: !selectedElement.bold })}
                                className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                  selectedElement.bold ? "bg-slate-900 text-white border-slate-900" : "bg-white text-slate-700 border-slate-200"
                                }`}
                              >
                                Bold
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => deleteCanvasElement(selectedElement.id)}
                              className="px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 font-semibold cursor-pointer"
                            >
                              O'chirish
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Clean Executive Tabular Sheet */}
      {viewMode === "table" && snapshot && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Jami aylanma (GMV)", value: formatMoneyCompact(snapshot.financials.totalRevenue), sub: `${formatNumber(snapshot.financials.totalOrders)} ta buyurtma` },
              { label: "O'rtacha chek", value: formatMoneyFull(snapshot.financials.avgOrderValue), sub: `${formatNumber(snapshot.financials.completedOrders)} ta yakunlangan` },
              { label: "Hamkor tarmoq", value: formatNumber(snapshot.marketplace.activeRestaurants), sub: `${formatNumber(snapshot.marketplace.verifiedRestaurants)} tasi tasdiqlangan` },
              { label: "Mijozlar va AI", value: formatNumber(snapshot.customers.totalUsers), sub: `${formatNumber(snapshot.customers.aiCakesCount)} ta AI tort` },
            ].map((item, i) => (
              <div key={i} className="bg-white border border-slate-200 rounded-xl px-5 py-4">
                <div className="text-xs text-slate-500 font-medium">{item.label}</div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">{item.value}</div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">{item.sub}</div>
              </div>
            ))}
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Taqdimot slaydlari jadvali</h2>
                <p className="text-xs text-slate-500">Barcha slaydlar tuzilmasi, fon rasmlari va maqsad holati</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Slayd qidirish..."
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 w-44"
                />
                <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
                  {(["all", "tayyor", "jarayonda", "reja"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                        statusFilter === st ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                      }`}
                    >
                      {st === "all" ? "Barchasi" : STATUS_LABELS[st]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-semibold text-slate-600">
                    <th className="px-4 py-2.5 w-14">№</th>
                    <th className="px-4 py-2.5 w-24">Fon</th>
                    <th className="px-4 py-2.5">Sarlavha</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Shakl</th>
                    <th className="px-4 py-2.5">Asosiy ko'rsatkichlar</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Holat</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {filteredTableSlides.map(({ slide, idx }) => (
                    <tr key={slide.id} className="hover:bg-slate-50">
                      <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-500">{String(idx + 1).padStart(2, "0")}</td>
                      <td className="px-4 py-2">
                        <div className="w-16 pointer-events-none">
                          <SlideSurface slide={slide} slideIndex={idx} totalSlides={slides.length} storeName={storeName} contact={deckContact} compact />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveSlideId(slide.id);
                            setViewMode("canvas");
                          }}
                          className="text-left cursor-pointer group"
                        >
                          <div className="font-semibold text-slate-900 group-hover:text-[#5B2E10]">{slide.title}</div>
                          <div className="text-[11px] text-slate-500 truncate max-w-[280px]">{slide.subtitle || "—"}</div>
                        </button>
                      </td>
                      <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">{LAYOUT_LABELS[slide.layout]}</td>
                      <td className="px-4 py-2.5 text-xs font-mono tabular-nums text-slate-600 max-w-[240px] truncate">
                        {slide.metrics.length > 0 ? slide.metrics.slice(0, 2).map((m) => `${m.label}: ${m.value}`).join(" · ") : "—"}
                      </td>
                      <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                        <span className={slide.status === "tayyor" ? "text-emerald-700 font-medium" : slide.status === "jarayonda" ? "text-amber-700 font-medium" : "text-slate-600 font-medium"}>
                          {STATUS_LABELS[slide.status]}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          <button type="button" onClick={() => handleMoveSlide(slide.id, -1)} disabled={idx === 0} className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"><ArrowUp className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => handleMoveSlide(slide.id, 1)} disabled={idx === slides.length - 1} className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"><ArrowDown className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => handleDuplicateSlide(slide.id)} className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"><Copy className="w-3.5 h-3.5" /></button>
                          <button type="button" onClick={() => { setActiveSlideId(slide.id); setViewMode("canvas"); }} className="px-2.5 py-1 text-xs font-semibold text-[#5B2E10] hover:bg-amber-50 rounded cursor-pointer">Ochish</button>
                          <button type="button" onClick={() => handleDeleteSlide(slide.id)} className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-2"><BarChart3 className="w-3.5 h-3.5 text-slate-500" /> Oylik savdo kesimi</h3>
                <span className="text-[11px] text-slate-500">Oxirgi 6 oy</span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="px-4 py-2">Oy</th>
                    <th className="px-4 py-2 text-right">Buyurtmalar</th>
                    <th className="px-4 py-2 text-right">Aylanma</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.financials.monthlySeries.map((r) => (
                    <tr key={r.month}>
                      <td className="px-4 py-2 font-medium text-slate-800">{r.label}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums">{formatNumber(r.orders)}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">{formatMoneyFull(r.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">Kategoriyalar bo'yicha ulush</h3>
                <span className="text-[11px] text-slate-500 tabular-nums">{formatNumber(snapshot.marketplace.totalProducts)} SKU</span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="px-4 py-2">Kategoriya</th>
                    <th className="px-4 py-2 text-right">Soni</th>
                    <th className="px-4 py-2 text-right">Ulush</th>
                    <th className="px-4 py-2 text-right">Qiymat</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.marketplace.categoryBreakdown.length === 0 ? (
                    <tr><td colSpan={4} className="px-4 py-6 text-center text-slate-500">Ma'lumot yo'q.</td></tr>
                  ) : (
                    snapshot.marketplace.categoryBreakdown.slice(0, 6).map((cat) => (
                      <tr key={cat.category}>
                        <td className="px-4 py-2 font-medium text-slate-800 truncate max-w-[160px]">{cat.category}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{formatNumber(cat.count)}</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums">{cat.sharePercent}%</td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold">{formatMoneyCompact(cat.salesValue)}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Fullscreen Presenter */}
      {presentOpen && slides[presentIndex] && (
        <div className="fixed inset-0 z-[100] bg-slate-950 flex flex-col justify-between p-4 sm:p-8">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate font-medium text-slate-200">{deckTitle}</span>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setShowPresentNotes((v) => !v)} className="hover:text-white cursor-pointer">
                {showPresentNotes ? "Izohni yashirish" : "Izoh (N)"}
              </button>
              <button type="button" onClick={() => setPresentOpen(false)} className="p-1.5 hover:text-white rounded-md hover:bg-white/10 cursor-pointer" aria-label="Yopish">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div className="flex-1 flex items-center justify-center min-h-0 my-4">
            <div className="w-full max-w-[1280px] shadow-2xl">
              <SlideSurface slide={slides[presentIndex]} slideIndex={presentIndex} totalSlides={slides.length} storeName={storeName} contact={deckContact} />
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4 text-slate-300 text-xs">
            <div className="max-w-xl text-slate-400 truncate">
              {showPresentNotes && slides[presentIndex].notes ? slides[presentIndex].notes : ""}
            </div>
            <div className="flex items-center gap-2.5">
              <button type="button" disabled={presentIndex === 0} onClick={() => setPresentIndex((i) => Math.max(0, i - 1))} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center gap-1 cursor-pointer">
                <ChevronLeft className="w-4 h-4" /> Oldingi
              </button>
              <span className="font-mono tabular-nums text-slate-200 min-w-[54px] text-center">
                {presentIndex + 1} / {slides.length}
              </span>
              <button type="button" disabled={presentIndex === slides.length - 1} onClick={() => setPresentIndex((i) => Math.min(slides.length - 1, i + 1))} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center gap-1 cursor-pointer">
                Keyingi <ChevronRight className="w-4 h-4" />
              </button>
              <button type="button" disabled={Boolean(exportStatus)} onClick={handleExportPdfFile} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-50 flex items-center gap-1 cursor-pointer">
                <Download className="w-3.5 h-3.5" /> {exportStatus?.startsWith("PDF") ? exportStatus : "PDF"}
              </button>
              <button type="button" disabled={Boolean(exportStatus)} onClick={handleExportPptxFile} className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-50 flex items-center gap-1 cursor-pointer">
                <Presentation className="w-3.5 h-3.5" /> {exportStatus?.startsWith("PPTX") ? exportStatus : "PPTX"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Public /pitch Publish & Replace Modal */}
      {publishOpen && (
        <div
          className="fixed inset-0 z-[110] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          onClick={() => setPublishOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#5B2E10]" />
                  <span>Ommaviy Pitch Deck (/pitch)</span>
                </h3>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Investorlar kirish (login) talab qilmasdan ochiq ko'radi. Ichki baza va buyurtmalar yashirin qoladi.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="p-1.5 text-slate-500 hover:text-slate-900 rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Public URL bar */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span
                    className={`inline-flex items-center gap-1.5 font-semibold ${
                      publishInfo.isPublished ? "text-emerald-700" : "text-slate-600"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full ${
                        publishInfo.isPublished ? "bg-emerald-500" : "bg-slate-300"
                      }`}
                    />
                    {publishInfo.isPublished ? "Ommaga ochiq" : "Hali nashr qilinmagan"}
                  </span>
                  {publishInfo.publicViews > 0 && (
                    <span className="text-slate-500 font-mono tabular-nums flex items-center gap-1">
                      <Eye className="w-3 h-3" />
                      {formatNumber(publishInfo.publicViews)} ko'rish
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={publicPitchUrl}
                    className="flex-1 min-w-0 px-3 py-2 text-xs font-mono text-slate-800 bg-white border border-slate-200 rounded-lg"
                  />
                  <button
                    type="button"
                    onClick={handleCopyPublicLink}
                    className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    {linkCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{linkCopied ? "Nusxalandi" : "Nusxa"}</span>
                  </button>
                  <a
                    href="/pitch"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-2 text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg shrink-0"
                    title="Yangi oynada ochish"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
                {publishInfo.publishedAt && (
                  <p className="text-[11px] text-slate-500">
                    Oxirgi nashr: {new Date(publishInfo.publishedAt).toLocaleString("uz-UZ")} (
                    {publishInfo.publishMode === "pdf" ? "PDF fayl" : "Interaktiv slaydlar"})
                  </p>
                )}
              </div>

              {/* Mode selector */}
              <div className="space-y-2">
                <label className="text-[11px] font-semibold text-slate-700 uppercase tracking-wider block">
                  Nashr formati
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPublishModeDraft("slides")}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      publishModeDraft === "slides"
                        ? "border-[#5B2E10] bg-[#5B2E10]/5 ring-1 ring-[#5B2E10]/20"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <Presentation className="w-4 h-4 text-[#5B2E10]" />
                      <span>Interaktiv slaydlar</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Hozirgi {slides.length} ta 16:9 slaydning muzlatilgan nusxasi.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPublishModeDraft("pdf")}
                    className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                      publishModeDraft === "pdf"
                        ? "border-[#5B2E10] bg-[#5B2E10]/5 ring-1 ring-[#5B2E10]/20"
                        : "border-slate-200 hover:border-slate-300 bg-white"
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <FileText className="w-4 h-4 text-[#5B2E10]" />
                      <span>PDF fayl yuklash</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      Canva/PowerPoint PDF faylini yuklab almashtiring (max 5 MB).
                    </p>
                  </button>
                </div>
              </div>

              {/* PDF upload panel */}
              {publishModeDraft === "pdf" && (
                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 space-y-3">
                  <input
                    ref={pdfFileInputRef}
                    type="file"
                    accept="application/pdf,.pdf"
                    onChange={handlePdfFileChange}
                    className="hidden"
                  />
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-slate-800 truncate">
                        {publishPdfNameDraft || "PDF fayl tanlanmagan"}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {publishPdfUrlDraft
                          ? "Fayl tayyor — «Nashr qilish / Yangilash» bilan jonli havolani almashtiring."
                          : "Kompyuterdan PDF yuklang (maks. 5 MB)."}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={uploadingPdf}
                      onClick={() => pdfFileInputRef.current?.click()}
                      className="px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap disabled:opacity-60"
                    >
                      {uploadingPdf ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>{publishPdfUrlDraft ? "Almashtirish" : "PDF tanlash"}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Privacy & Download options */}
              <div className="space-y-2 pt-1">
                <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
                  <span>PDF yuklab olish tugmasini ko'rsatish</span>
                  <input
                    type="checkbox"
                    checked={publishAllowDownload}
                    onChange={(e) => setPublishAllowDownload(e.target.checked)}
                    className="w-4 h-4 accent-[#5B2E10] rounded cursor-pointer"
                  />
                </label>
                {publishModeDraft === "slides" && (
                  <label className="flex items-center justify-between gap-3 text-xs text-slate-700 cursor-pointer">
                    <span>Spiker izohlarini (notes) ommaga ko'rsatish</span>
                    <input
                      type="checkbox"
                      checked={publishShowNotes}
                      onChange={(e) => setPublishShowNotes(e.target.checked)}
                      className="w-4 h-4 accent-[#5B2E10] rounded cursor-pointer"
                    />
                  </label>
                )}
              </div>

              {publishError && (
                <div className="px-3 py-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{publishError}</span>
                </div>
              )}
            </div>

            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2">
              {publishInfo.isPublished ? (
                <button
                  type="button"
                  disabled={publishing}
                  onClick={handleUnpublishDeck}
                  className="px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 border border-rose-200 bg-white rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <EyeOff className="w-3.5 h-3.5" />
                  <span>Nashrdan olish</span>
                </button>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Havola: <span className="font-mono">sweetmarket.uz/pitch</span>
                </span>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  className="px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200/70 rounded-lg cursor-pointer"
                >
                  Yopish
                </button>
                <button
                  type="button"
                  disabled={publishing || uploadingPdf}
                  onClick={handlePublishDeck}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  {publishing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Globe className="w-3.5 h-3.5" />
                  )}
                  <span>{publishInfo.isPublished ? "Yangilab nashr qilish" : "Nashr qilish"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPresentationStudio;
