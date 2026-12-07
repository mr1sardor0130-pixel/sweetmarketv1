import React from "react";
import { computeCakeVolumeAndWeight, INSCRIPTION_COLORS } from "../lib/cakeRules";

interface CakeDesignerPreviewProps {
  flavor: string;
  shape: string;
  heightCm: number;
  widthCm: number;
  inscriptionText: string;
  inscriptionColor: string;
  sizeMode: "preset" | "custom";
  presetSize: string;
  compact?: boolean;
}

function resolveFlavorPalette(flavor: string) {
  const f = flavor.toLowerCase();
  if (f.includes("shokolad")) {
    return { base: "#4A2511", frosting: "#613318", border: "#8A4F2B", garnish: "#D99B52" };
  }
  if (f.includes("pista")) {
    return { base: "#8FB273", frosting: "#A9C88E", border: "#739457", garnish: "#E9C46A" };
  }
  if (f.includes("meva")) {
    return { base: "#F6DCE0", frosting: "#FBEBED", border: "#D98A99", garnish: "#C93B5B" };
  }
  if (f.includes("asal") || f.includes("medovik")) {
    return { base: "#D89A48", frosting: "#E9B96D", border: "#B2772C", garnish: "#FFF4DC" };
  }
  return { base: "#F5E9DA", frosting: "#FFFDF9", border: "#DFC9AE", garnish: "#C88A1E" };
}

export default function CakeDesignerPreview({
  flavor,
  shape,
  heightCm,
  widthCm,
  inscriptionText,
  inscriptionColor,
  sizeMode,
  presetSize,
  compact = false,
}: CakeDesignerPreviewProps) {
  const palette = resolveFlavorPalette(flavor);
  const colorMeta =
    INSCRIPTION_COLORS.find((c) => c.id === inscriptionColor) || INSCRIPTION_COLORS[0];

  const calc = computeCakeVolumeAndWeight({ shape, heightCm, widthCm });

  // Proportional SVG dimensions for side 1-tier diagram (fits comfortably inside viewBox 0..250)
  const sideWidthPx = Math.round(64 + ((calc.widthCm - 16) / (65 - 16)) * 90);
  const sideHeightPx = Math.round(16 + ((calc.heightCm - 5) / (22 - 5)) * 42);
  const displayText = inscriptionText.trim() || "Tug'ilgan kuning bilan!";
  const isPlaceholder = inscriptionText.trim().length === 0;

  return (
    <div
      className={`bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl overflow-hidden min-w-0 ${
        compact ? "p-3 space-y-2.5" : "p-4 space-y-3"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-[11px] font-bold text-[#4B2510]">
        <span className="min-w-0">Jonli 1 qatli tort maketi va yozuv ko&apos;rinishi</span>
        <span className="text-[#6E5647] tabular-nums shrink-0">
          {sizeMode === "custom"
            ? `${calc.heightCm} × ${calc.widthCm} sm · ~${calc.estimatedKg} kg`
            : `${presetSize} · 1 qatli`}
        </span>
      </div>

      <div className={`grid ${compact ? "grid-cols-1 gap-3" : "grid-cols-12 gap-4 items-center"}`}>
        {/* Top View: Cake Top + Live Piped Inscription */}
        <div className={`${compact ? "" : "col-span-6"} flex flex-col items-center justify-center`}>
          <svg
            viewBox="0 0 220 140"
            className="w-full max-w-[220px] h-auto"
            role="img"
            aria-label="Tort ustki ko'rinishi va yozuv"
          >
            {/* Plate shadow */}
            <ellipse cx="110" cy="74" rx="92" ry="56" fill="#E8DCCB" opacity="0.65" />
            <ellipse cx="110" cy="70" rx="88" ry="52" fill="#FFFFFF" stroke="#DFD2C0" strokeWidth="1.5" />

            {calc.shape === "To'rtburchak" ? (
              <>
                <rect
                  x="38"
                  y="26"
                  width="144"
                  height="88"
                  rx="12"
                  fill={palette.frosting}
                  stroke={palette.border}
                  strokeWidth="3"
                />
                <rect
                  x="46"
                  y="34"
                  width="128"
                  height="72"
                  rx="8"
                  fill="none"
                  stroke={palette.garnish}
                  strokeWidth="1"
                  strokeDasharray="4 4"
                  opacity="0.7"
                />
              </>
            ) : calc.shape === "Yurakcha" ? (
              <path
                d="M110 112 C110 112 46 78 46 47 C46 31 59 22 74 22 C90 22 103 33 110 43 C117 33 130 22 146 22 C161 22 174 31 174 47 C174 78 110 112 110 112 Z"
                fill={palette.frosting}
                stroke={palette.border}
                strokeWidth="3"
              />
            ) : (
              <>
                <circle
                  cx="110"
                  cy="70"
                  r="52"
                  fill={palette.frosting}
                  stroke={palette.border}
                  strokeWidth="3"
                />
                <circle
                  cx="110"
                  cy="70"
                  r="44"
                  fill="none"
                  stroke={palette.garnish}
                  strokeWidth="1.2"
                  strokeDasharray="3 5"
                  opacity="0.75"
                />
              </>
            )}

            {/* Corner / edge berries or gold pearls */}
            {[
              [72, 36],
              [148, 36],
              [74, 102],
              [146, 102],
            ].map(([cx, cy], idx) => (
              <circle key={idx} cx={cx} cy={cy} r="3.2" fill={palette.garnish} opacity="0.85" />
            ))}

            {/* Piped Inscription Text */}
            <text
              x="110"
              y={calc.shape === "Yurakcha" ? "66" : "73"}
              textAnchor="middle"
              fill={colorMeta.hex}
              stroke={colorMeta.stroke}
              strokeWidth="0.45"
              fontSize={displayText.length > 24 ? "9.5" : displayText.length > 15 ? "11.5" : "13"}
              fontWeight="700"
              fontStyle="italic"
              opacity={isPlaceholder ? 0.55 : 1}
            >
              {displayText.slice(0, 22)}
            </text>
            {displayText.length > 22 && (
              <text
                x="110"
                y={calc.shape === "Yurakcha" ? "80" : "88"}
                textAnchor="middle"
                fill={colorMeta.hex}
                stroke={colorMeta.stroke}
                strokeWidth="0.45"
                fontSize="10"
                fontWeight="700"
                fontStyle="italic"
                opacity={isPlaceholder ? 0.55 : 1}
              >
                {displayText.slice(22, 40)}
              </text>
            )}
          </svg>
          <span className="text-[10.5px] text-[#6E5647]">
            Ustki ko&apos;rinish ({calc.shape}) · Yozuv: {colorMeta.label}
          </span>
        </div>

        {/* Side View: True 1-tier proportion (Height cm vs Width cm) */}
        <div className={`${compact ? "" : "col-span-6"} flex flex-col items-center justify-center space-y-2 min-w-0`}>
          <svg
            viewBox="0 0 250 98"
            className="w-full max-w-[240px] h-auto"
            role="img"
            aria-label="1 qavatli tort o'lcham nisbati"
          >
            {/* Base Platter */}
            <line
              x1="18"
              y1="74"
              x2="212"
              y2="74"
              stroke="#B7A38E"
              strokeWidth="2.5"
              strokeLinecap="round"
            />

            {/* Single-Tier Cake Body */}
            <rect
              x={115 - sideWidthPx / 2}
              y={74 - sideHeightPx}
              width={sideWidthPx}
              height={sideHeightPx}
              rx="4"
              fill={palette.base}
              stroke={palette.border}
              strokeWidth="1.8"
            />
            {/* Top frosting cap */}
            <rect
              x={115 - sideWidthPx / 2}
              y={74 - sideHeightPx}
              width={sideWidthPx}
              height={Math.min(6, Math.max(3, sideHeightPx * 0.25))}
              rx="2"
              fill={palette.frosting}
            />

            {/* Width measurement arrow below platter */}
            <line
              x1={115 - sideWidthPx / 2}
              y1="84"
              x2={115 + sideWidthPx / 2}
              y2="84"
              stroke="#4B2510"
              strokeWidth="1.2"
            />
            <text
              x="115"
              y="95"
              textAnchor="middle"
              fill="#4B2510"
              fontSize="9.5"
              fontWeight="700"
            >
              Kenglik: {sizeMode === "custom" ? `${calc.widthCm} sm` : "Standart"}
            </text>

            {/* Height measurement line on right */}
            <line
              x1={115 + sideWidthPx / 2 + 8}
              y1={74 - sideHeightPx}
              x2={115 + sideWidthPx / 2 + 8}
              y2="74"
              stroke="#8A5127"
              strokeWidth="1.2"
            />
            <text
              x={115 + sideWidthPx / 2 + 13}
              y={74 - sideHeightPx / 2 + 3}
              fill="#8A5127"
              fontSize="9.5"
              fontWeight="700"
            >
              {sizeMode === "custom" ? `${calc.heightCm} sm` : "1 qat"}
            </text>
          </svg>

          {sizeMode === "custom" ? (
            <p className="text-[11px] font-semibold text-[#3B1B0B] text-center tabular-nums">
              Taxminiy vazn: ~{calc.estimatedKg} kg · {calc.minServings}–{calc.maxServings} kishiga yetadi
            </p>
          ) : (
            <p className="text-[11px] font-semibold text-[#3B1B0B] text-center">
              Faqat 1 qavatli qandolat formati
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
