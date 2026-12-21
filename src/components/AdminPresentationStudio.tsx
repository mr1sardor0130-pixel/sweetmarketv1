import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileSpreadsheet,
  Maximize2,
  Minus,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Square,
  Table2,
  Trash2,
  Type,
  X,
  BarChart3,
  Layers,
  StickyNote,
  Loader2,
  Check,
  AlertCircle,
} from "lucide-react";
import type {
  PitchCanvasElement,
  PitchCanvasElementType,
  PitchDeckResponse,
  PitchDeckSnapshot,
  PitchSlide,
  PitchSlideLayout,
  PitchSlideTheme,
} from "../types/pitchDeck";
import {
  buildDefaultExecutiveSlides,
  createBlankSlide,
  formatMoneyCompact,
  formatMoneyFull,
  formatNumber,
} from "../lib/pitchDeckDefaults";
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
  },
  obsidian: {
    label: "Obsidian qorong'i",
    bg: "#0F172A",
    surface: "#1E293B",
    text: "#F8FAFC",
    muted: "#94A3B8",
    border: "#334155",
    tableHeadBg: "#1E293B",
    defaultAccent: "#D97706",
  },
  cocoa: {
    label: "To'q kakao",
    bg: "#261409",
    surface: "#381F10",
    text: "#FAF6F0",
    muted: "#D6C2AE",
    border: "#53311B",
    tableHeadBg: "#381F10",
    defaultAccent: "#F59E0B",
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
  },
};

const LAYOUT_LABELS: Record<PitchSlideLayout, string> = {
  cover: "Muqova",
  kpis: "Ko'rsatkichlar",
  chart: "Grafik va jadval",
  table: "Jadval",
  bullets: "Tezislar",
  split: "Ikki ustun",
  blank: "Erkin canvas",
};

const STATUS_LABELS: Record<PitchSlide["status"], string> = {
  tayyor: "Tayyor",
  jarayonda: "Jarayonda",
  reja: "Reja",
};

interface SlideSurfaceProps {
  slide: PitchSlide;
  slideIndex: number;
  totalSlides: number;
  storeName: string;
  compact?: boolean;
  interactive?: boolean;
  selectedElementId?: string | null;
  onSelectElement?: (id: string | null) => void;
  onUpdateElement?: (id: string, patch: Partial<PitchCanvasElement>) => void;
}

const SlideSurface: React.FC<SlideSurfaceProps> = ({
  slide,
  slideIndex,
  totalSlides,
  storeName,
  compact = false,
  interactive = false,
  selectedElementId = null,
  onSelectElement,
  onUpdateElement,
}) => {
  const theme = THEME_STYLES[slide.theme] || THEME_STYLES.editorial;
  const accent = slide.accentColor || theme.defaultAccent;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef<{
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
    const handlePointerMove = (ev: PointerEvent) => {
      const ds = dragStateRef.current;
      const box = containerRef.current;
      if (!ds || !box || !onUpdateElement) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dxPct = ((ev.clientX - ds.startX) / rect.width) * 100;
      const dyPct = ((ev.clientY - ds.startY) / rect.height) * 100;

      if (ds.mode === "move") {
        const nextX = Math.max(0, Math.min(92, Math.round((ds.origX + dxPct) * 10) / 10));
        const nextY = Math.max(0, Math.min(90, Math.round((ds.origY + dyPct) * 10) / 10));
        onUpdateElement(ds.id, { x: nextX, y: nextY });
      } else {
        const nextW = Math.max(8, Math.min(96 - ds.origX, Math.round((ds.origW + dxPct) * 10) / 10));
        onUpdateElement(ds.id, { w: nextW });
      }
    };

    const handlePointerUp = () => {
      dragStateRef.current = null;
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    return () => {
      window.removeEventListener("pointermove", handlePointerMove);
      window.removeEventListener("pointerup", handlePointerUp);
    };
  }, [interactive, onUpdateElement]);

  const maxChartValue = Math.max(...slide.chartBars.map((b) => Number(b.value || 0)), 1);

  return (
    <div
      ref={containerRef}
      onPointerDown={() => {
        if (interactive && onSelectElement) onSelectElement(null);
      }}
      style={{
        backgroundColor: theme.bg,
        color: theme.text,
        borderColor: theme.border,
      }}
      className={`relative w-full aspect-[16/9] overflow-hidden select-none flex flex-col justify-between ${
        compact ? "p-3 text-[7px] rounded-md border" : "p-[5.5%] text-[14px] border"
      }`}
    >
      {/* Top quiet header */}
      <div className="flex items-center justify-between gap-4 z-10">
        <div
          style={{ color: theme.muted }}
          className={
            compact
              ? "text-[5.5px] font-medium tracking-wider uppercase truncate"
              : "text-[clamp(10px,0.9vw,12px)] font-medium tracking-wider uppercase"
          }
        >
          <span>{slide.sectionLabel || String(slideIndex + 1).padStart(2, "0")}</span>
          <span className="mx-2 opacity-50">·</span>
          <span>{storeName}</span>
        </div>
        <div
          style={{ color: theme.muted }}
          className={
            compact
              ? "text-[5.5px] font-mono tabular-nums"
              : "text-[clamp(10px,0.85vw,12px)] font-mono tabular-nums"
          }
        >
          {String(slideIndex + 1).padStart(2, "0")} / {String(totalSlides).padStart(2, "0")}
        </div>
      </div>

      {/* Main content layout */}
      <div className={`flex-1 flex flex-col justify-center min-h-0 z-10 ${compact ? "py-1.5 gap-1.5" : "py-[3%] gap-[4%]"}`}>
        {slide.layout === "cover" ? (
          <div className="flex flex-col justify-between h-full">
            <div className={`flex-1 flex flex-col justify-center ${compact ? "gap-1" : "gap-4 max-w-[78%]"}`}>
              <div
                style={{ backgroundColor: accent }}
                className={compact ? "w-5 h-[2px]" : "w-12 h-[3px]"}
              />
              <h2
                className={`font-display font-bold tracking-tight leading-[1.08] [text-wrap:balance] ${
                  compact ? "text-[11px]" : "text-[clamp(26px,3.6vw,52px)]"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  style={{ color: theme.muted }}
                  className={
                    compact
                      ? "text-[5.5px] leading-snug line-clamp-2"
                      : "text-[clamp(12px,1.25vw,18px)] leading-relaxed max-w-[60ch]"
                  }
                >
                  {slide.subtitle}
                </p>
              )}
            </div>

            {slide.metrics.length > 0 && (
              <div
                style={{ borderColor: theme.border }}
                className={`grid grid-cols-4 border-t ${compact ? "pt-1.5 gap-1.5" : "pt-5 gap-6"}`}
              >
                {slide.metrics.slice(0, 4).map((m, i) => (
                  <div key={i} className="min-w-0">
                    <div
                      style={{ color: theme.muted }}
                      className={compact ? "text-[4.5px] truncate" : "text-[clamp(9px,0.8vw,11px)] truncate"}
                    >
                      {m.label}
                    </div>
                    <div
                      className={`font-mono font-semibold tabular-nums truncate ${
                        compact ? "text-[6.5px] mt-0.5" : "text-[clamp(12px,1.2vw,17px)] mt-1"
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
            {/* Slide Title Block */}
            <div className={compact ? "space-y-0.5" : "space-y-1.5"}>
              <h2
                className={`font-display font-bold tracking-tight leading-[1.15] [text-wrap:balance] ${
                  compact ? "text-[8.5px] truncate" : "text-[clamp(18px,2.3vw,32px)]"
                }`}
              >
                {slide.title}
              </h2>
              {slide.subtitle && (
                <p
                  style={{ color: theme.muted }}
                  className={
                    compact
                      ? "text-[5px] truncate"
                      : "text-[clamp(11px,1.05vw,15px)] leading-snug max-w-[68ch]"
                  }
                >
                  {slide.subtitle}
                </p>
              )}
            </div>

            {/* KPIs Layout */}
            {slide.layout === "kpis" && (
              <div className={`flex-1 flex flex-col justify-between min-h-0 ${compact ? "gap-1" : "gap-5"}`}>
                {slide.metrics.length > 0 && (
                  <div
                    className={`grid ${
                      slide.metrics.length <= 2
                        ? "grid-cols-2"
                        : slide.metrics.length === 3
                        ? "grid-cols-3"
                        : "grid-cols-4"
                    } ${compact ? "gap-1.5" : "gap-4"}`}
                  >
                    {slide.metrics.slice(0, 4).map((m, i) => (
                      <div
                        key={i}
                        style={{ backgroundColor: theme.surface, borderColor: theme.border }}
                        className={`border min-w-0 ${compact ? "p-1 rounded-sm" : "p-4 rounded-lg"}`}
                      >
                        <div
                          style={{ color: theme.muted }}
                          className={compact ? "text-[4.5px] truncate" : "text-[clamp(9px,0.8vw,12px)] truncate"}
                        >
                          {m.label}
                        </div>
                        <div
                          className={`font-mono font-bold tabular-nums truncate ${
                            compact ? "text-[7px] mt-0.5" : "text-[clamp(15px,1.65vw,24px)] mt-1.5"
                          }`}
                        >
                          {m.value}
                        </div>
                        {m.note && !compact && (
                          <div
                            style={{ color: theme.muted }}
                            className="text-[clamp(9px,0.75vw,11px)] mt-1 truncate"
                          >
                            {m.note}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {slide.bullets.length > 0 && !compact && (
                  <ul
                    style={{ borderColor: theme.border }}
                    className="grid grid-cols-1 gap-2 border-t pt-4"
                  >
                    {slide.bullets.slice(0, 5).map((b, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-[clamp(11px,0.95vw,14px)] leading-snug">
                        <span
                          style={{ backgroundColor: accent }}
                          className="w-1.5 h-1.5 rounded-full shrink-0 mt-[0.5em]"
                        />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                )}

                {slide.table.headers.length > 0 && slide.table.rows.length > 0 && !compact && slide.bullets.length === 0 && (
                  <div className="overflow-hidden border rounded-lg" style={{ borderColor: theme.border }}>
                    <table className="w-full border-collapse text-[clamp(10px,0.85vw,12px)]">
                      <thead>
                        <tr style={{ backgroundColor: theme.tableHeadBg }}>
                          {slide.table.headers.map((h, i) => (
                            <th key={i} className="text-left font-semibold px-3 py-2 border-b" style={{ borderColor: theme.border }}>
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {slide.table.rows.slice(0, 5).map((row, ri) => (
                          <tr key={ri} className="border-b last:border-b-0" style={{ borderColor: theme.border }}>
                            {row.map((cell, ci) => (
                              <td
                                key={ci}
                                className={`px-3 py-1.5 ${ci === 1 ? "font-mono tabular-nums font-semibold" : ""}`}
                              >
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
            )}

            {/* Chart Layout */}
            {slide.layout === "chart" && (
              <div className={`flex-1 grid grid-cols-12 min-h-0 ${compact ? "gap-1.5" : "gap-6 items-end"}`}>
                <div className="col-span-8 h-full flex flex-col justify-end min-h-0">
                  {slide.chartTitle && !compact && (
                    <div
                      style={{ color: theme.muted }}
                      className="text-[clamp(10px,0.85vw,12px)] font-medium mb-3"
                    >
                      {slide.chartTitle}
                    </div>
                  )}
                  <div
                    style={{ borderColor: theme.border }}
                    className={`flex items-end border-b ${compact ? "gap-1 h-12 pb-0.5" : "gap-3 h-[78%] pb-2"}`}
                  >
                    {slide.chartBars.slice(0, 8).map((bar, i) => {
                      const heightPct =
                        maxChartValue > 0
                          ? Math.max(6, Math.round((Number(bar.value || 0) / maxChartValue) * 100))
                          : 6;
                      return (
                        <div key={i} className="flex-1 h-full flex flex-col items-center justify-end min-w-0">
                          {!compact && (
                            <div
                              style={{ color: theme.text }}
                              className="text-[clamp(9px,0.75vw,11px)] font-mono tabular-nums font-semibold mb-1 truncate max-w-full"
                            >
                              {bar.displayValue}
                            </div>
                          )}
                          <div
                            style={{
                              height: `${heightPct}%`,
                              backgroundColor: i === slide.chartBars.length - 1 ? accent : theme.muted,
                              opacity: i === slide.chartBars.length - 1 ? 1 : 0.45,
                            }}
                            className={`w-full ${compact ? "rounded-t-[1px]" : "rounded-t-md"} transition-all`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className={`flex ${compact ? "gap-1 mt-0.5" : "gap-3 mt-2"}`}>
                    {slide.chartBars.slice(0, 8).map((bar, i) => (
                      <div
                        key={i}
                        style={{ color: theme.muted }}
                        className={`flex-1 text-center truncate ${
                          compact ? "text-[4px]" : "text-[clamp(9px,0.8vw,11px)]"
                        }`}
                      >
                        {bar.label}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="col-span-4 flex flex-col justify-between h-full min-h-0">
                  {slide.metrics.length > 0 && !compact && (
                    <div className="space-y-3">
                      {slide.metrics.slice(0, 3).map((m, i) => (
                        <div
                          key={i}
                          style={{ borderColor: theme.border }}
                          className="border-b pb-2.5"
                        >
                          <div style={{ color: theme.muted }} className="text-[clamp(9px,0.8vw,11px)]">
                            {m.label}
                          </div>
                          <div className="font-mono font-bold tabular-nums text-[clamp(14px,1.4vw,21px)] mt-0.5">
                            {m.value}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {slide.table.rows.length > 0 && !compact && (
                    <div className="text-[clamp(9px,0.75vw,11px)] space-y-1 pt-2">
                      {slide.table.rows.slice(-4).map((r, ri) => (
                        <div key={ri} className="flex items-center justify-between gap-2 tabular-nums">
                          <span style={{ color: theme.muted }}>{r[0]}</span>
                          <span className="font-mono font-medium">{r[2] || r[1]}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Table Layout */}
            {slide.layout === "table" && (
              <div className={`flex-1 flex flex-col justify-between min-h-0 ${compact ? "gap-1" : "gap-4"}`}>
                {slide.metrics.length > 0 && !compact && (
                  <div className="flex flex-wrap gap-8 pb-2 border-b" style={{ borderColor: theme.border }}>
                    {slide.metrics.slice(0, 4).map((m, i) => (
                      <div key={i}>
                        <div style={{ color: theme.muted }} className="text-[clamp(9px,0.8vw,11px)]">
                          {m.label}
                        </div>
                        <div className="font-mono font-bold tabular-nums text-[clamp(14px,1.35vw,20px)]">
                          {m.value}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div
                  style={{ borderColor: theme.border }}
                  className={`flex-1 overflow-hidden border ${compact ? "rounded-sm" : "rounded-lg"}`}
                >
                  <table className={`w-full border-collapse ${compact ? "text-[4.5px]" : "text-[clamp(10px,0.85vw,13px)]"}`}>
                    <thead>
                      <tr style={{ backgroundColor: theme.tableHeadBg }}>
                        {slide.table.headers.map((h, i) => (
                          <th
                            key={i}
                            style={{ borderColor: theme.border }}
                            className={`text-left font-semibold border-b truncate ${compact ? "px-1 py-0.5" : "px-3.5 py-2.5"}`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {slide.table.rows.slice(0, compact ? 4 : 8).map((row, ri) => (
                        <tr
                          key={ri}
                          style={{ borderColor: theme.border }}
                          className="border-b last:border-b-0"
                        >
                          {row.map((cell, ci) => (
                            <td
                              key={ci}
                              className={`truncate max-w-[240px] ${compact ? "px-1 py-0.5" : "px-3.5 py-2"} ${
                                ci === 0 ? "font-medium" : ""
                              } ${/^\d/.test(cell) ? "font-mono tabular-nums" : ""}`}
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

            {/* Split Layout */}
            {slide.layout === "split" && (
              <div className={`flex-1 grid grid-cols-12 min-h-0 ${compact ? "gap-2" : "gap-7 items-start"}`}>
                <div className="col-span-6 space-y-2.5">
                  {slide.chartBars.slice(0, compact ? 4 : 6).map((bar, i) => {
                    const pct =
                      maxChartValue > 0
                        ? Math.max(4, Math.round((Number(bar.value || 0) / maxChartValue) * 100))
                        : 4;
                    return (
                      <div key={i} className={compact ? "space-y-0.5" : "space-y-1"}>
                        <div className={`flex justify-between gap-2 ${compact ? "text-[4.5px]" : "text-[clamp(10px,0.85vw,12px)]"}`}>
                          <span className="truncate font-medium">{bar.label}</span>
                          <span className="font-mono tabular-nums shrink-0">{bar.displayValue}</span>
                        </div>
                        <div
                          style={{ backgroundColor: theme.surface }}
                          className={`w-full overflow-hidden rounded-full ${compact ? "h-1" : "h-2"}`}
                        >
                          <div
                            style={{ width: `${pct}%`, backgroundColor: accent }}
                            className="h-full rounded-full"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div
                  style={{ borderColor: theme.border }}
                  className={`col-span-6 border-l ${compact ? "pl-2 space-y-1" : "pl-6 space-y-2.5"}`}
                >
                  {!compact && (
                    <div style={{ color: theme.muted }} className="text-[clamp(10px,0.85vw,12px)] font-semibold">
                      Asosiy pozitsiyalar
                    </div>
                  )}
                  <ul className={compact ? "space-y-0.5" : "space-y-2.5"}>
                    {slide.bullets.slice(0, compact ? 3 : 6).map((b, i) => (
                      <li
                        key={i}
                        className={`flex items-start gap-2 leading-snug ${
                          compact ? "text-[4.5px] truncate" : "text-[clamp(10.5px,0.9vw,13px)]"
                        }`}
                      >
                        <span
                          style={{ color: accent }}
                          className="font-mono font-semibold shrink-0"
                        >
                          {String(i + 1).padStart(2, "0")}
                        </span>
                        <span className={compact ? "truncate" : ""}>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}

            {/* Bullets Layout */}
            {slide.layout === "bullets" && (
              <div className="flex-1 flex flex-col justify-center min-h-0">
                <ul className={compact ? "space-y-1" : "space-y-3.5 max-w-[78%]"}>
                  {slide.bullets.slice(0, compact ? 4 : 8).map((b, i) => (
                    <li
                      key={i}
                      className={`flex items-start gap-3 leading-snug ${
                        compact ? "text-[5.5px]" : "text-[clamp(12px,1.25vw,18px)]"
                      }`}
                    >
                      <span
                        style={{ backgroundColor: accent }}
                        className={`${compact ? "w-1 h-1 mt-1" : "w-2 h-2 mt-[0.5em]"} rounded-full shrink-0`}
                      />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Blank Canvas Layout */}
            {slide.layout === "blank" && (
              <div className="flex-1" />
            )}
          </>
        )}
      </div>

      {/* Free-positioned Canvas Layers */}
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
                el.type === "note" || el.type === "metric"
                  ? el.bgColor || theme.surface
                  : "transparent",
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
              dragStateRef.current = {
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
              isSelected ? "ring-2 ring-blue-600/40" : ""
            } ${
              el.type === "note" || el.type === "metric"
                ? compact
                  ? "p-1 border rounded-sm"
                  : "p-3 border rounded-lg"
                : ""
            }`}
          >
            {el.type === "divider" ? (
              <div
                style={{ backgroundColor: el.color || accent }}
                className={compact ? "h-[1.5px] w-full" : "h-[2px] w-full"}
              />
            ) : el.type === "metric" ? (
              <div style={{ textAlign: el.align || "left" }}>
                <div
                  style={{ color: theme.muted }}
                  className={compact ? "text-[4px] truncate" : "text-[clamp(9px,0.8vw,11px)] truncate"}
                >
                  {el.label || "Ko'rsatkich"}
                </div>
                <div
                  style={{
                    fontSize: compact ? "7px" : `${Math.max(12, el.fontSize || 24)}px`,
                  }}
                  className={`font-mono tabular-nums leading-tight mt-0.5 ${
                    el.bold !== false ? "font-bold" : "font-medium"
                  }`}
                >
                  {el.text}
                </div>
              </div>
            ) : (
              <div
                style={{
                  fontSize: compact ? "5px" : `${Math.max(10, el.fontSize || 15)}px`,
                  textAlign: el.align || "left",
                }}
                className={`leading-snug whitespace-pre-wrap break-words ${
                  el.bold ? "font-bold" : "font-normal"
                }`}
              >
                {el.text}
              </div>
            )}

            {isSelected && !compact && (
              <div
                onPointerDown={(e) => {
                  e.stopPropagation();
                  dragStateRef.current = {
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

      {/* Bottom hairline rule */}
      <div
        style={{ borderColor: theme.border, color: theme.muted }}
        className={`flex items-center justify-between z-10 border-t ${
          compact ? "pt-1 text-[4.5px]" : "pt-2.5 text-[clamp(9px,0.75vw,11px)]"
        }`}
      >
        <span>{storeName} · Taqdimot</span>
        <span className="truncate max-w-[60%]">{LAYOUT_LABELS[slide.layout]}</span>
      </div>
    </div>
  );
};

export const AdminPresentationStudio: React.FC<AdminPresentationStudioProps> = ({
  apiFetch,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [snapshot, setSnapshot] = useState<PitchDeckSnapshot | null>(null);
  const [deckTitle, setDeckTitle] = useState("SweetMarket — Loyiha Taqdimoti");
  const [slides, setSlides] = useState<PitchSlide[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);

  const [viewMode, setViewMode] = useState<"table" | "canvas">("table");
  const [activeSlideId, setActiveSlideId] = useState<string>("");
  const [selectedElementId, setSelectedElementId] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<"slide" | "elements">("slide");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | PitchSlide["status"]>("all");

  const [presentOpen, setPresentOpen] = useState(false);
  const [presentIndex, setPresentIndex] = useState(0);
  const [showPresentNotes, setShowPresentNotes] = useState(false);

  const showNotice = useCallback((msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3000);
  }, []);

  const loadDeck = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = (await apiFetch("/api/admin/pitch-deck")) as PitchDeckResponse;
      setSnapshot(data.snapshot);
      setDeckTitle(data.deck.title || `${data.snapshot.storeName} — Loyiha Taqdimoti`);
      const nextSlides =
        data.deck.slides && data.deck.slides.length > 0
          ? data.deck.slides
          : buildDefaultExecutiveSlides(data.snapshot);
      setSlides(nextSlides);
      setActiveSlideId((prev) =>
        nextSlides.some((s) => s.id === prev) ? prev : nextSlides[0]?.id || ""
      );
      setUpdatedAt(data.deck.updatedAt);
      setIsDirty(false);
    } catch (err: any) {
      setError(err?.message || "Taqdimotni yuklab bo'lmadi.");
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadDeck();
  }, [loadDeck]);

  // Keyboard navigation in Fullscreen presentation mode
  useEffect(() => {
    if (!presentOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPresentOpen(false);
      } else if (e.key === "ArrowRight" || e.key === " ") {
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
          slide.sectionLabel.toLowerCase().includes(q) ||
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
          ? "Muhim izoh yoki strategik eslatma"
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
    const source = slides[idx];
    const copy: PitchSlide = {
      ...JSON.parse(JSON.stringify(source)),
      id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      title: `${source.title} (nusxa)`,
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
      setIsDirty(false);
      showNotice("Taqdimot saqlandi.");
    } catch (err: any) {
      setError(err?.message || "Saqlashda xatolik yuz berdi.");
    } finally {
      setSaving(false);
    }
  };

  const handleResetToFreshMetrics = async () => {
    if (!snapshot) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/api/admin/pitch-deck", { method: "DELETE" }).catch(() => {});
      const data = (await apiFetch("/api/admin/pitch-deck")) as PitchDeckResponse;
      setSnapshot(data.snapshot);
      const freshSlides = buildDefaultExecutiveSlides(data.snapshot);
      setDeckTitle(`${data.snapshot.storeName} — Loyiha Taqdimoti`);
      setSlides(freshSlides);
      setActiveSlideId(freshSlides[0]?.id || "");
      setSelectedElementId(null);
      setUpdatedAt(null);
      setIsDirty(false);
      showNotice("Slaydlar joriy ko'rsatkichlar bo'yicha yangilandi.");
    } catch (err: any) {
      setError(err?.message || "Yangilashda xatolik yuz berdi.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportCsv = () => {
    downloadProfessionalCsv({
      title: deckTitle || "SweetMarket — Loyiha Taqdimoti",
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

  const handlePrintPdf = () => {
    const styleId = "sm-pitch-print-style";
    const existing = document.getElementById(styleId);
    if (existing) existing.remove();
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      @media print {
        @page { size: landscape; margin: 0; }
        body * { visibility: hidden !important; }
        #sm-pitch-print-root, #sm-pitch-print-root * { visibility: visible !important; }
        #sm-pitch-print-root {
          display: block !important;
          position: fixed !important;
          inset: 0 !important;
          width: 100% !important;
          background: #fff !important;
          z-index: 99999 !important;
        }
        .sm-pitch-print-page {
          page-break-after: always !important;
          break-after: page !important;
          width: 100vw !important;
          height: 100vh !important;
          display: flex !important;
          align-items: center !important;
          justify-content: center !important;
        }
      }
    `;
    document.head.appendChild(style);
    window.print();
    window.setTimeout(() => style.remove(), 1200);
  };

  const storeName = snapshot?.storeName || "SweetMarket";

  if (loading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 space-y-4">
        <div className="h-5 w-52 bg-slate-100 rounded animate-pulse" />
        <div className="h-10 w-full bg-slate-100 rounded animate-pulse" />
        <div className="grid grid-cols-4 gap-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-slate-100 rounded animate-pulse" />
          ))}
        </div>
        <div className="h-64 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-3.5 flex flex-wrap items-center justify-between gap-4">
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
                  ? `Oxirgi saqlash: ${new Date(updatedAt).toLocaleDateString("uz-UZ")}`
                  : "Standart tuzilma"}
              </span>
            </div>
          </div>

          {/* Interactive View Switcher */}
          <div className="flex items-center p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                viewMode === "table"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              <span>Jadval</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("canvas")}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                viewMode === "canvas"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Slayd muhiti</span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleAddSlide}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Yangi slayd</span>
          </button>
          <button
            type="button"
            onClick={handleResetToFreshMetrics}
            disabled={saving}
            title="Slaydlarni joriy ko'rsatkichlardan qayta tuzish"
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">Qayta tuzish</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">CSV</span>
          </button>
          <button
            type="button"
            onClick={handlePrintPdf}
            className="px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-3.5 h-3.5" />
            <span className="hidden xl:inline">PDF</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPresentIndex(activeSlideIndex);
              setPresentOpen(true);
            }}
            className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            <span>Taqdimot</span>
          </button>
          <button
            type="button"
            onClick={handleSaveDeck}
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-lg flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Saqlash</span>
          </button>
        </div>
      </div>

      {/* Notices */}
      {error && (
        <div className="px-4 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} className="text-rose-600 cursor-pointer">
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

      {/* VIEW 1: Clean Executive Tabular Sheet */}
      {viewMode === "table" && snapshot && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: "Jami aylanma (GMV)",
                value: formatMoneyCompact(snapshot.financials.totalRevenue),
                sub: `${formatNumber(snapshot.financials.totalOrders)} ta buyurtma`,
              },
              {
                label: "O'rtacha chek",
                value: formatMoneyFull(snapshot.financials.avgOrderValue),
                sub: `${formatNumber(snapshot.financials.completedOrders)} ta yakunlangan`,
              },
              {
                label: "Hamkor tarmoq",
                value: formatNumber(snapshot.marketplace.activeRestaurants),
                sub: `${formatNumber(snapshot.marketplace.verifiedRestaurants)} tasi tasdiqlangan`,
              },
              {
                label: "Mijozlar va AI",
                value: formatNumber(snapshot.customers.totalUsers),
                sub: `${formatNumber(snapshot.customers.aiCakesCount)} ta AI tort`,
              },
            ].map((item, i) => (
              <div
                key={i}
                className="bg-white border border-slate-200 rounded-xl px-5 py-4"
              >
                <div className="text-xs text-slate-500 font-medium">{item.label}</div>
                <div className="text-xl font-bold text-slate-900 font-mono tabular-nums mt-1">
                  {item.value}
                </div>
                <div className="text-[11px] text-slate-500 mt-1 tabular-nums">{item.sub}</div>
              </div>
            ))}
          </div>

          {/* Slides Structure Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Taqdimot slaydlari jadvali</h2>
                <p className="text-xs text-slate-500">
                  Tartibni boshqarish, ma'lumotlarni ko'zdan kechirish va canvas muhitiga o'tish
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Slayd qidirish..."
                  className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400 w-48"
                />
                <div className="flex items-center p-0.5 bg-slate-100 rounded-lg">
                  {(
                    [
                      { id: "all", label: "Barchasi" },
                      { id: "tayyor", label: "Tayyor" },
                      { id: "jarayonda", label: "Jarayonda" },
                      { id: "reja", label: "Reja" },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setStatusFilter(f.id)}
                      className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition cursor-pointer whitespace-nowrap ${
                        statusFilter === f.id
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {f.label}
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
                    <th className="px-4 py-2.5">Sarlavha</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Shakl</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Mavzu</th>
                    <th className="px-4 py-2.5">Asosiy ko'rsatkichlar</th>
                    <th className="px-4 py-2.5 whitespace-nowrap">Holat</th>
                    <th className="px-4 py-2.5 text-right whitespace-nowrap">Amallar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-[13px]">
                  {filteredTableSlides.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-10 text-center text-xs text-slate-500">
                        Mos slayd topilmadi.
                      </td>
                    </tr>
                  ) : (
                    filteredTableSlides.map(({ slide, idx }) => (
                      <tr key={slide.id} className="hover:bg-slate-50 transition-colors">
                        <td className="px-4 py-2.5 font-mono tabular-nums text-xs text-slate-500">
                          {String(idx + 1).padStart(2, "0")}
                        </td>
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveSlideId(slide.id);
                              setSelectedElementId(null);
                              setViewMode("canvas");
                            }}
                            className="text-left group cursor-pointer"
                          >
                            <div className="font-semibold text-slate-900 group-hover:text-[#5B2E10] transition-colors">
                              {slide.title}
                            </div>
                            <div className="text-[11px] text-slate-500 truncate max-w-[300px]">
                              {slide.subtitle || "—"}
                            </div>
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          {LAYOUT_LABELS[slide.layout]}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 whitespace-nowrap">
                          {THEME_STYLES[slide.theme].label}
                        </td>
                        <td className="px-4 py-2.5 text-xs text-slate-600 max-w-[260px]">
                          {slide.metrics.length > 0 ? (
                            <span className="truncate block font-mono tabular-nums text-[11.5px]">
                              {slide.metrics
                                .slice(0, 2)
                                .map((m) => `${m.label}: ${m.value}`)
                                .join(" · ")}
                            </span>
                          ) : slide.table.rows.length > 0 ? (
                            <span className="text-slate-500">
                              {slide.table.rows.length} qatorli jadval
                            </span>
                          ) : (
                            <span className="text-slate-400">
                              {slide.elements.length > 0
                                ? `${slide.elements.length} ta erkin blok`
                                : "—"}
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              slide.status === "tayyor"
                                ? "text-emerald-700"
                                : slide.status === "jarayonda"
                                ? "text-amber-700"
                                : "text-slate-600"
                            }`}
                          >
                            {STATUS_LABELS[slide.status]}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 whitespace-nowrap">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => handleMoveSlide(slide.id, -1)}
                              disabled={idx === 0}
                              title="Yuqoriga"
                              className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleMoveSlide(slide.id, 1)}
                              disabled={idx === slides.length - 1}
                              title="Pastga"
                              className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDuplicateSlide(slide.id)}
                              title="Nusxalash"
                              className="p-1.5 text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActiveSlideId(slide.id);
                                setSelectedElementId(null);
                                setViewMode("canvas");
                              }}
                              className="px-2.5 py-1 text-xs font-semibold text-[#5B2E10] hover:bg-amber-50 rounded-md cursor-pointer"
                            >
                              Ochish
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSlide(slide.id)}
                              title="O'chirish"
                              className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Structured Annex Tables */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Monthly Revenue Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 flex items-center gap-2">
                  <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
                  Oylik savdo kesimi
                </h3>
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
                  {snapshot.financials.monthlySeries.map((row) => (
                    <tr key={row.month}>
                      <td className="px-4 py-2 font-medium text-slate-800">{row.label}</td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                        {formatNumber(row.orders)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {formatMoneyFull(row.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Category Breakdown Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900">Kategoriyalar bo'yicha ulush</h3>
                <span className="text-[11px] text-slate-500 tabular-nums">
                  {formatNumber(snapshot.marketplace.totalProducts)} SKU
                </span>
              </div>
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <th className="px-4 py-2">Kategoriya</th>
                    <th className="px-4 py-2 text-right">Soni</th>
                    <th className="px-4 py-2 text-right">Ulush</th>
                    <th className="px-4 py-2 text-right">Savdo qiymati</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {snapshot.marketplace.categoryBreakdown.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-4 py-6 text-center text-slate-500">
                        Ma'lumot mavjud emas.
                      </td>
                    </tr>
                  ) : (
                    snapshot.marketplace.categoryBreakdown.slice(0, 6).map((cat) => (
                      <tr key={cat.category}>
                        <td className="px-4 py-2 font-medium text-slate-800 truncate max-w-[160px]">
                          {cat.category}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                          {formatNumber(cat.count)}
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums text-slate-700">
                          {cat.sharePercent}%
                        </td>
                        <td className="px-4 py-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                          {formatMoneyCompact(cat.salesValue)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: Interactive 16:9 Canvas Studio */}
      {viewMode === "canvas" && activeSlide && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left Slide Thumbnails Rail */}
          <div className="xl:col-span-2 bg-white border border-slate-200 rounded-xl p-3 space-y-2.5 max-h-[760px] overflow-y-auto">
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
            {slides.map((s, idx) => {
              const isActive = s.id === activeSlide.id;
              return (
                <div
                  key={s.id}
                  onClick={() => {
                    setActiveSlideId(s.id);
                    setSelectedElementId(null);
                  }}
                  className={`group rounded-lg p-1.5 border cursor-pointer transition ${
                    isActive
                      ? "border-[#5B2E10] bg-amber-50/40"
                      : "border-transparent hover:border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="pointer-events-none">
                    <SlideSurface
                      slide={s}
                      slideIndex={idx}
                      totalSlides={slides.length}
                      storeName={storeName}
                      compact
                    />
                  </div>
                  <div className="flex items-center justify-between gap-1 mt-1 px-0.5">
                    <span className="text-[10.5px] font-medium text-slate-700 truncate">
                      {idx + 1}. {s.title}
                    </span>
                    <div className="flex items-center opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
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
              );
            })}
          </div>

          {/* Center 16:9 Canvas Stage */}
          <div className="xl:col-span-7 space-y-3">
            {/* Quick Insert Toolbar */}
            <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">Qo'shish:</span>
                <button
                  type="button"
                  onClick={() => addCanvasElement("text")}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Type className="w-3.5 h-3.5" />
                  <span>Matn</span>
                </button>
                <button
                  type="button"
                  onClick={() => addCanvasElement("metric")}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" />
                  <span>Ko'rsatkich</span>
                </button>
                <button
                  type="button"
                  onClick={() => addCanvasElement("note")}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <StickyNote className="w-3.5 h-3.5" />
                  <span>Izoh bloki</span>
                </button>
                <button
                  type="button"
                  onClick={() => addCanvasElement("divider")}
                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded-md flex items-center gap-1.5 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                  <span>Chiziq</span>
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => handleDuplicateSlide(activeSlide.id)}
                  className="p-1.5 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded cursor-pointer"
                  title="Slaydni nusxalash"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteSlide(activeSlide.id)}
                  className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                  title="Slaydni o'chirish"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Active 16:9 Canvas */}
            <div className="bg-slate-100 border border-slate-200 rounded-xl p-4 sm:p-6">
              <div className="shadow-lg rounded-sm overflow-hidden">
                <SlideSurface
                  slide={activeSlide}
                  slideIndex={activeSlideIndex}
                  totalSlides={slides.length}
                  storeName={storeName}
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
                  Slayd {activeSlideIndex + 1} / {slides.length} · Erkin bloklarni sichqoncha bilan surish mumkin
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

            {/* Speaker Notes */}
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <label className="block text-[11px] font-bold text-slate-600 mb-1.5">
                Ma'ruzachi izohi (taqdimot paytida N tugmasi bilan ko'rinadi)
              </label>
              <textarea
                rows={2}
                value={activeSlide.notes}
                onChange={(e) => mutateSlide(activeSlide.id, { notes: e.target.value })}
                placeholder="Ushbu slayd bo'yicha asosiy tezislar va raqamlar izohi..."
                className="w-full text-xs text-slate-800 border border-slate-200 rounded-lg px-3 py-2 focus:outline-none focus:border-slate-400 resize-none"
              />
            </div>
          </div>

          {/* Right Inspector Panel */}
          <div className="xl:col-span-3 bg-white border border-slate-200 rounded-xl overflow-hidden max-h-[760px] flex flex-col">
            <div className="p-2 border-b border-slate-200 flex items-center gap-1 bg-slate-50">
              <button
                type="button"
                onClick={() => setInspectorTab("slide")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                  inspectorTab === "slide"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Slayd
              </button>
              <button
                type="button"
                onClick={() => setInspectorTab("elements")}
                className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition cursor-pointer ${
                  inspectorTab === "elements"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Qatlamlar ({activeSlide.elements.length})
              </button>
            </div>

            <div className="p-4 space-y-4 overflow-y-auto flex-1 text-xs">
              {inspectorTab === "slide" ? (
                <>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="col-span-1">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Bo'lim
                      </label>
                      <input
                        type="text"
                        value={activeSlide.sectionLabel}
                        onChange={(e) =>
                          mutateSlide(activeSlide.id, { sectionLabel: e.target.value })
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                      />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Holat
                      </label>
                      <select
                        value={activeSlide.status}
                        onChange={(e) =>
                          mutateSlide(activeSlide.id, {
                            status: e.target.value as PitchSlide["status"],
                          })
                        }
                        className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="tayyor">Tayyor</option>
                        <option value="jarayonda">Jarayonda</option>
                        <option value="reja">Reja</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Sarlavha
                    </label>
                    <input
                      type="text"
                      value={activeSlide.title}
                      onChange={(e) => mutateSlide(activeSlide.id, { title: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-medium"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Qisqa tavsif
                    </label>
                    <textarea
                      rows={2}
                      value={activeSlide.subtitle}
                      onChange={(e) => mutateSlide(activeSlide.id, { subtitle: e.target.value })}
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg resize-none"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Joylashtirish (Layout)
                    </label>
                    <select
                      value={activeSlide.layout}
                      onChange={(e) =>
                        mutateSlide(activeSlide.id, {
                          layout: e.target.value as PitchSlideLayout,
                        })
                      }
                      className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                    >
                      {(Object.keys(LAYOUT_LABELS) as PitchSlideLayout[]).map((key) => (
                        <option key={key} value={key}>
                          {LAYOUT_LABELS[key]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1.5">
                      Mavzu
                    </label>
                    <div className="grid grid-cols-2 gap-1.5">
                      {(Object.keys(THEME_STYLES) as PitchSlideTheme[]).map((tKey) => {
                        const t = THEME_STYLES[tKey];
                        return (
                          <button
                            key={tKey}
                            type="button"
                            onClick={() =>
                              mutateSlide(activeSlide.id, {
                                theme: tKey,
                                accentColor: t.defaultAccent,
                              })
                            }
                            className={`px-2 py-2 rounded-lg border text-left flex items-center gap-2 cursor-pointer transition ${
                              activeSlide.theme === tKey
                                ? "border-[#5B2E10] bg-amber-50/40"
                                : "border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <span
                              style={{ backgroundColor: t.bg, borderColor: t.border }}
                              className="w-4 h-4 rounded border shrink-0"
                            />
                            <span className="truncate text-[11px] font-medium">{t.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Aksent rangi
                    </label>
                    <div className="flex items-center gap-2">
                      {["#5B2E10", "#0F172A", "#D97706", "#0F766E", "#1D4ED8", "#9F1239"].map(
                        (hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => mutateSlide(activeSlide.id, { accentColor: hex })}
                            style={{ backgroundColor: hex }}
                            className={`w-6 h-6 rounded-md cursor-pointer border-2 ${
                              activeSlide.accentColor === hex
                                ? "border-slate-900 scale-110"
                                : "border-transparent"
                            }`}
                          />
                        )
                      )}
                    </div>
                  </div>

                  {/* Metrics editor */}
                  {(activeSlide.layout === "cover" ||
                    activeSlide.layout === "kpis" ||
                    activeSlide.layout === "chart" ||
                    activeSlide.layout === "table" ||
                    activeSlide.layout === "split") && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">
                          Ko'rsatkichlar ({activeSlide.metrics.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            mutateSlide(activeSlide.id, {
                              metrics: [
                                ...activeSlide.metrics,
                                { label: "Ko'rsatkich", value: "0" },
                              ],
                            })
                          }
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
                            placeholder="Nomi"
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
                            placeholder="Qiymat"
                            className="col-span-5 px-2 py-1 border border-slate-200 rounded font-mono text-[11px]"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              mutateSlide(activeSlide.id, {
                                metrics: activeSlide.metrics.filter((_, idx) => idx !== i),
                              })
                            }
                            className="col-span-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Bullets editor */}
                  {(activeSlide.layout === "bullets" ||
                    activeSlide.layout === "kpis" ||
                    activeSlide.layout === "split") && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">
                          Tezislar ({activeSlide.bullets.length})
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            mutateSlide(activeSlide.id, {
                              bullets: [...activeSlide.bullets, "Yangi band"],
                            })
                          }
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
                            onClick={() =>
                              mutateSlide(activeSlide.id, {
                                bullets: activeSlide.bullets.filter((_, idx) => idx !== i),
                              })
                            }
                            className="text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Table rows editor */}
                  {activeSlide.layout === "table" && (
                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-700">
                          Jadval qatorlari ({activeSlide.table.rows.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const colCount = Math.max(activeSlide.table.headers.length, 3);
                            const nextRows = [
                              ...activeSlide.table.rows,
                              Array(colCount).fill("—"),
                            ];
                            mutateSlide(activeSlide.id, {
                              table: {
                                headers:
                                  activeSlide.table.headers.length > 0
                                    ? activeSlide.table.headers
                                    : ["Ustun 1", "Ustun 2", "Ustun 3"],
                                rows: nextRows,
                              },
                            });
                          }}
                          className="text-[11px] font-semibold text-[#5B2E10] hover:underline cursor-pointer"
                        >
                          + Qator
                        </button>
                      </div>
                      <div className="space-y-2">
                        {activeSlide.table.rows.slice(0, 10).map((row, ri) => (
                          <div
                            key={ri}
                            className="p-2 bg-slate-50 rounded-lg border border-slate-200 space-y-1"
                          >
                            <div className="flex items-center justify-between text-[10px] text-slate-500">
                              <span>Qator #{ri + 1}</span>
                              <button
                                type="button"
                                onClick={() =>
                                  mutateSlide(activeSlide.id, {
                                    table: {
                                      ...activeSlide.table,
                                      rows: activeSlide.table.rows.filter((_, idx) => idx !== ri),
                                    },
                                  })
                                }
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
                                      rIdx === ri
                                        ? r.map((cVal, cIdx) =>
                                            cIdx === ci ? e.target.value : cVal
                                          )
                                        : r
                                    );
                                    mutateSlide(activeSlide.id, {
                                      table: { ...activeSlide.table, rows: nextRows },
                                    });
                                  }}
                                  className="px-2 py-1 border border-slate-200 bg-white rounded text-[11px]"
                                />
                              ))}
                            </div>
                          </div>
                        ))}
                      </div>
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
                              selectedElementId === el.id
                                ? "border-[#5B2E10] bg-amber-50/40"
                                : "border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            <span className="truncate font-medium">
                              {el.type === "divider"
                                ? "Ajratuvchi chiziq"
                                : el.label || el.text || "Blok"}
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
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Ko'rsatkich nomi
                              </label>
                              <input
                                type="text"
                                value={selectedElement.label || ""}
                                onChange={(e) =>
                                  updateCanvasElement(selectedElement.id, {
                                    label: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg"
                              />
                            </div>
                          )}

                          {selectedElement.type !== "divider" && (
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Matn / Qiymat
                              </label>
                              <textarea
                                rows={2}
                                value={selectedElement.text}
                                onChange={(e) =>
                                  updateCanvasElement(selectedElement.id, {
                                    text: e.target.value,
                                  })
                                }
                                className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg resize-none"
                              />
                            </div>
                          )}

                          {selectedElement.type !== "divider" && (
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Shrift (px)
                                </label>
                                <input
                                  type="number"
                                  min={10}
                                  max={56}
                                  value={selectedElement.fontSize || 16}
                                  onChange={(e) =>
                                    updateCanvasElement(selectedElement.id, {
                                      fontSize: Number(e.target.value) || 16,
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 border border-slate-200 rounded-lg font-mono"
                                />
                              </div>
                              <div>
                                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                  Tekislash
                                </label>
                                <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden">
                                  {(["left", "center", "right"] as const).map((al) => (
                                    <button
                                      key={al}
                                      type="button"
                                      onClick={() =>
                                        updateCanvasElement(selectedElement.id, { align: al })
                                      }
                                      className={`flex-1 py-1.5 flex items-center justify-center cursor-pointer ${
                                        (selectedElement.align || "left") === al
                                          ? "bg-slate-900 text-white"
                                          : "bg-white text-slate-600 hover:bg-slate-50"
                                      }`}
                                    >
                                      {al === "left" ? (
                                        <AlignLeft className="w-3.5 h-3.5" />
                                      ) : al === "center" ? (
                                        <AlignCenter className="w-3.5 h-3.5" />
                                      ) : (
                                        <AlignRight className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            </div>
                          )}

                          <div className="grid grid-cols-3 gap-2">
                            <div>
                              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                                X (%)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={92}
                                value={Math.round(selectedElement.x)}
                                onChange={(e) =>
                                  updateCanvasElement(selectedElement.id, {
                                    x: Math.max(0, Math.min(92, Number(e.target.value) || 0)),
                                  })
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                                Y (%)
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={90}
                                value={Math.round(selectedElement.y)}
                                onChange={(e) =>
                                  updateCanvasElement(selectedElement.id, {
                                    y: Math.max(0, Math.min(90, Number(e.target.value) || 0)),
                                  })
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded font-mono"
                              />
                            </div>
                            <div>
                              <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                                Eni (%)
                              </label>
                              <input
                                type="number"
                                min={8}
                                max={96}
                                value={Math.round(selectedElement.w)}
                                onChange={(e) =>
                                  updateCanvasElement(selectedElement.id, {
                                    w: Math.max(8, Math.min(96, Number(e.target.value) || 24)),
                                  })
                                }
                                className="w-full px-2 py-1 border border-slate-200 rounded font-mono"
                              />
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1">
                            {selectedElement.type !== "divider" && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateCanvasElement(selectedElement.id, {
                                    bold: !selectedElement.bold,
                                  })
                                }
                                className={`px-3 py-1.5 rounded-lg border font-semibold cursor-pointer ${
                                  selectedElement.bold
                                    ? "bg-slate-900 text-white border-slate-900"
                                    : "bg-white text-slate-700 border-slate-200"
                                }`}
                              >
                                Qalin (Bold)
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

      {/* Fullscreen Presentation Modal */}
      {presentOpen && slides[presentIndex] && (
        <div className="fixed inset-0 z-[100] bg-slate-950 flex flex-col justify-between p-4 sm:p-8">
          <div className="flex items-center justify-between text-slate-400 text-xs">
            <span className="truncate font-medium text-slate-200">{deckTitle}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowPresentNotes((v) => !v)}
                className="hover:text-white cursor-pointer"
              >
                {showPresentNotes ? "Izohni yashirish" : "Izoh (N)"}
              </button>
              <button
                type="button"
                onClick={() => setPresentOpen(false)}
                className="p-1.5 hover:text-white rounded-md hover:bg-white/10 cursor-pointer"
                aria-label="Yopish"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div className="flex-1 flex items-center justify-center min-h-0 my-4">
            <div className="w-full max-w-[1280px] shadow-2xl">
              <SlideSurface
                slide={slides[presentIndex]}
                slideIndex={presentIndex}
                totalSlides={slides.length}
                storeName={storeName}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 text-slate-300 text-xs">
            <div className="max-w-xl text-slate-400 truncate">
              {showPresentNotes && slides[presentIndex].notes
                ? slides[presentIndex].notes
                : ""}
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={presentIndex === 0}
                onClick={() => setPresentIndex((i) => Math.max(0, i - 1))}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
                <span>Oldingi</span>
              </button>
              <span className="font-mono tabular-nums text-slate-200 min-w-[54px] text-center">
                {presentIndex + 1} / {slides.length}
              </span>
              <button
                type="button"
                disabled={presentIndex === slides.length - 1}
                onClick={() => setPresentIndex((i) => Math.min(slides.length - 1, i + 1))}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 flex items-center gap-1 cursor-pointer"
              >
                <span>Keyingi</span>
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handlePrintPdf}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 flex items-center gap-1 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden Scoped Print / PDF Container */}
      <div id="sm-pitch-print-root" className="hidden">
        {slides.map((s, idx) => (
          <div key={s.id} className="sm-pitch-print-page">
            <div className="w-full h-full">
              <SlideSurface
                slide={s}
                slideIndex={idx}
                totalSlides={slides.length}
                storeName={storeName}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default AdminPresentationStudio;
