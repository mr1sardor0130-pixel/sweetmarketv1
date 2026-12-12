import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Eye,
  FileWarning,
  Globe2,
  Lock,
  Radio,
  RefreshCw,
  ShieldAlert,
  Terminal,
} from "lucide-react";
import type { SecurityIncidentClientPayload } from "../lib/securityLockdownClient";

interface SecurityLockdownScreenProps {
  incident: SecurityIncidentClientPayload;
  onUnlocked: () => void;
}

function formatCountdown(msLeft: number): string {
  const totalSec = Math.max(0, Math.floor(msLeft / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function SecurityLockdownScreen({
  incident,
  onUnlocked,
}: SecurityLockdownScreenProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamEndRef = useRef<HTMLDivElement | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [visibleLines, setVisibleLines] = useState<string[]>([]);
  const [checkingUnlock, setCheckingUnlock] = useState(false);
  const [unlockNotice, setUnlockNotice] = useState<string | null>(null);

  const blockedUntilMs = useMemo(() => {
    const parsed = new Date(incident.blockedUntil).getTime();
    return Number.isFinite(parsed) ? parsed : Date.now() + 15 * 60 * 1000;
  }, [incident.blockedUntil]);

  const msRemaining = Math.max(0, blockedUntilMs - nowMs);
  const locationSummary = [incident.country, incident.region, incident.city]
    .filter(Boolean)
    .join(" · ");

  // Precomputed rapid-fire forensic telemetry stream lines ("gich-gich" live output)
  const forensicLines = useMemo(() => {
    const hashShort = (incident.evidenceJson?.forensicHash || "a8f39c02d741e5b9881c3a90f4e2")
      .slice(0, 32)
      .toUpperCase();
    const coord = incident.evidenceJson?.coordinates || "41.2995, 69.2401 (Geo-Proxy)";
    const timeStr = new Date(incident.createdAt || Date.now()).toLocaleString("uz-UZ", {
      timeZone: "Asia/Tashkent",
    });

    return [
      `[00.014s] IDS-SHIELD: Kirish darvozasida 5/5 ketma-ket muvaffaqiyatsiz urinish aniqlandi`,
      `[00.042s] INTERCEPT: Nishon nuqta -> ${incident.targetEndpoint} (${incident.targetSurface})`,
      `[00.089s] IP-TRACE: Qoidabuzar IP manzili qayd etildi => ${incident.ipAddress}`,
      `[00.135s] GEO-LOCATE: Davlat/Hudud => ${locationSummary}`,
      `[00.190s] GEO-COORD: Koordinata tuguni => ${coord} | Vaqt mintaqasi: ${incident.timezone}`,
      `[00.244s] NET-ASN: Aloqa provayderi aniqlandi => ${incident.isp}`,
      `[00.312s] DEVICE-FP: Qurilma va brauzer izi => ${incident.userAgent}`,
      incident.attemptedIdentifier
        ? `[00.365s] PAYLOAD: Nishonga olingan identifikator => "${incident.attemptedIdentifier}"`
        : `[00.365s] PAYLOAD: Avtorizatsiya tokeni / parol brute-force urinishi rad etildi`,
      `[00.420s] FIREWALL-DROP: ${incident.ipAddress} manzilidan barcha kirish so'rovlari muzlatildi`,
      `[00.495s] EVIDENCE-SHA256: Dalil paketi imzolandi => 0x${hashShort}`,
      `[00.560s] WATCHLIST: QIDIRUV VA KUZATUV REESTRIGA KIRITILDI [HOLAT: FAOL QIDIRUVDA]`,
      `[00.625s] ADMIN-PATENT: SweetMarket Bosh Administratoriga shoshilinch Patent (${incident.incidentCode}) yuborildi`,
      `[00.710s] LEGAL-LOG: Kiberxavfsizlik bayonnomasi va vaqt muhrlari (${timeStr}) arxivlandi`,
      `[00.785s] DEFENSE-LOCK: Tizim himoyalandi. IP manzil qayta tekshiruvsiz kirishga yopildi.`,
    ];
  }, [incident, locationSummary]);

  // Matrix Green Code Rain Canvas Animation
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener("resize", resize);

    const fontSize = 15;
    const ipTokens = incident.ipAddress.replace(/[^0-9a-fA-F.:]/g, "") || "127001";
    const glyphs = `010101ABCDEF${ipTokens}SECUREDTRACKINGLOCKDOWN#@%$&*`.split("");
    let columns = Math.max(10, Math.floor(canvas.width / fontSize));
    let drops = Array.from({ length: columns }, () => Math.floor(Math.random() * 40));

    if (prefersReducedMotion) {
      ctx.fillStyle = "#030905";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      return () => window.removeEventListener("resize", resize);
    }

    const draw = () => {
      const nextCols = Math.max(10, Math.floor(canvas.width / fontSize));
      if (nextCols !== columns) {
        columns = nextCols;
        drops = Array.from({ length: columns }, (_, i) => drops[i] ?? Math.floor(Math.random() * 35));
      }

      ctx.fillStyle = "rgba(2, 8, 4, 0.085)";
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      ctx.font = `600 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;

      for (let i = 0; i < drops.length; i++) {
        const ch = glyphs[Math.floor(Math.random() * glyphs.length)];
        const x = i * fontSize;
        const y = drops[i] * fontSize;

        // Bright lead phosphor droplet + deep emerald trail
        ctx.fillStyle = Math.random() > 0.92 ? "#BBF7D0" : Math.random() > 0.5 ? "#00FF66" : "#10B981";
        ctx.fillText(ch, x, y);

        if (y > canvas.height && Math.random() > 0.968) {
          drops[i] = 0;
        } else {
          drops[i] += 1;
        }
      }
    };

    const intervalId = window.setInterval(draw, 45);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("resize", resize);
    };
  }, [incident.ipAddress]);

  // Rapid-fire streaming log feed + continuous live packet trace heartbeat
  useEffect(() => {
    setVisibleLines([]);
    let idx = 0;
    let pulseCount = 0;

    const timer = window.setInterval(() => {
      if (idx < forensicLines.length) {
        const nextLine = forensicLines[idx];
        idx += 1;
        setVisibleLines((prev) => [...prev, nextLine]);
      } else {
        pulseCount += 1;
        const hex = ((pulseCount * 2654435761) >>> 0).toString(16).padStart(8, "0").toUpperCase();
        const ts = new Date().toLocaleTimeString("uz-UZ", {
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        });
        const liveTrace = `[${ts}] WATCH-NODE-${pulseCount}: IP ${incident.ipAddress} (${incident.city}) | QIDIRUV KUZATUVI FAOL | SIG=0x${hex} | BLOK SAQLANMOQDA`;
        setVisibleLines((prev) => [...prev.slice(-26), liveTrace]);
      }
    }, 150);

    return () => window.clearInterval(timer);
  }, [forensicLines, incident.ipAddress, incident.city]);

  useEffect(() => {
    streamEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [visibleLines]);

  // Countdown tick & periodic server unlock polling (in case Admin unblocks IP remotely)
  useEffect(() => {
    const tick = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    const poll = window.setInterval(async () => {
      try {
        const res = await fetch("/api/security/lockdown-status", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          if (data && data.locked === false) {
            onUnlocked();
          }
        }
      } catch {
        // Keep lockdown UI active on network error
      }
    }, 10000);

    return () => {
      window.clearInterval(tick);
      window.clearInterval(poll);
    };
  }, [onUnlocked]);

  const handleManualRecheck = async () => {
    setCheckingUnlock(true);
    setUnlockNotice(null);
    try {
      const res = await fetch("/api/security/lockdown-status", { cache: "no-store" });
      const data = await res.json().catch(() => ({ locked: true }));
      if (res.ok && data.locked === false) {
        onUnlocked();
        return;
      }
      setUnlockNotice("Blok hali faol. Administrator ruxsat bermaguncha yoki muddat tugamaguncha kirish yopiq.");
    } catch {
      setUnlockNotice("Tarmoq javob bermadi. Bloklash kuchda qolmoqda.");
    } finally {
      setCheckingUnlock(false);
    }
  };

  return (
    <div
      role="alertdialog"
      aria-modal="true"
      aria-label="Tizim Xavfsizlik Himoyasi va Bloklash Sahifasi"
      className="fixed inset-0 z-[9999] bg-[#020804] text-[#4ADE80] overflow-y-auto font-mono selection:bg-emerald-500 selection:text-black"
    >
      {/* Animated Matrix Green Code Rain Canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 w-full h-full pointer-events-none opacity-80"
      />

      {/* Contrast Scrim */}
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-gradient-to-b from-black/75 via-[#020a05]/70 to-black/90 pointer-events-none"
      />

      <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-10 min-h-screen flex flex-col justify-between gap-6">
        {/* Top Critical Alert Header */}
        <header className="border border-emerald-500/50 bg-black/85 backdrop-blur-md rounded-xl p-5 sm:p-6">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-950 border border-emerald-400/60 flex items-center justify-center text-[#00FF66] shrink-0">
                <ShieldAlert className="w-7 h-7" />
              </div>
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-rose-400 font-bold">
                  <span className="inline-flex items-center gap-1.5">
                    <Radio className="w-3.5 h-3.5" />
                    KRITIK XAVFSIZLIK PROTOKOLI FAOL
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-emerald-300 tabular-nums">
                    PATENT: {incident.incidentCode}
                  </span>
                </div>
                <h1 className="text-xl sm:text-2xl font-extrabold text-[#00FF66] tracking-tight">
                  DASTUR HIMOYALANDI — NOQONUNIY KIRISH URINISHI BLOKLANDI
                </h1>
                <p className="text-xs sm:text-sm text-emerald-200/85 max-w-3xl leading-relaxed">
                  Tizimga {incident.attemptsCount} marta ketma-ket ruxsatsiz kirishga urinish
                  aniqlandi. Kiberxavfsizlik qalqoni sessiyani muzlatdi, barcha tarmoq izlari
                  yozib olindi va SweetMarket Bosh Administratoriga shoshilinch ogohlantirish patenti
                  yuborildi.
                </p>
              </div>
            </div>

            <div className="border border-rose-500/50 bg-rose-950/40 rounded-lg px-4 py-3 shrink-0 min-w-[200px]">
              <p className="text-[11px] text-rose-300 font-semibold">Bloklash muddati</p>
              <p className="text-2xl font-extrabold text-rose-400 tabular-nums mt-0.5">
                {msRemaining > 0 ? formatCountdown(msRemaining) : "00:00"}
              </p>
              <p className="text-[11px] text-emerald-300/80 mt-0.5">
                {incident.attemptsCount} / 5 xato urinish qayd etildi
              </p>
            </div>
          </div>
        </header>

        {/* Main 2-Column Cyber Forensic Viewport */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch flex-1">
          {/* Left Column: Real Attacker IP, Region, Search Status & Actions */}
          <section className="lg:col-span-5 border border-emerald-500/45 bg-black/85 backdrop-blur-md rounded-xl p-5 flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-emerald-500/25 pb-3">
                <h2 className="text-sm font-bold text-[#00FF66] flex items-center gap-2">
                  <Eye className="w-4 h-4" />
                  <span>ANIQLANGAN QOIDABUZAR DOSYESI</span>
                </h2>
                <span className="text-[11px] text-rose-400 font-bold">QIDIRUV RO&apos;YXATIDA</span>
              </div>

              <dl className="space-y-3 text-xs">
                <div className="flex items-start justify-between gap-3 border-b border-emerald-500/15 pb-2">
                  <dt className="text-emerald-400/75">IP Manzili:</dt>
                  <dd className="text-right font-bold text-[#00FF66] tabular-nums">
                    {incident.ipAddress}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-emerald-500/15 pb-2">
                  <dt className="text-emerald-400/75">Hudud / Joylashuv:</dt>
                  <dd className="text-right font-semibold text-emerald-100">
                    {locationSummary}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-emerald-500/15 pb-2">
                  <dt className="text-emerald-400/75">Tarmoq Provayderi (ISP):</dt>
                  <dd className="text-right font-semibold text-emerald-200 max-w-[230px] break-words">
                    {incident.isp}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-emerald-500/15 pb-2">
                  <dt className="text-emerald-400/75">Nishon Bo&apos;limi:</dt>
                  <dd className="text-right text-amber-300 font-semibold break-all">
                    {incident.targetEndpoint}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3 border-b border-emerald-500/15 pb-2">
                  <dt className="text-emerald-400/75">Qurilma / Brauzer:</dt>
                  <dd className="text-right text-emerald-200/85 max-w-[230px] break-words">
                    {incident.userAgent}
                  </dd>
                </div>
                <div className="flex items-start justify-between gap-3">
                  <dt className="text-emerald-400/75">Qidiruv Holati:</dt>
                  <dd className="text-right font-bold text-rose-400">
                    {incident.evidenceJson?.watchlistStatus ||
                      "FAOL KUZATUV VA QIDIRUV RO'YXATIGA KIRITILDI"}
                  </dd>
                </div>
              </dl>

              <div className="border border-emerald-500/30 bg-emerald-950/25 rounded-lg p-3.5 space-y-2">
                <div className="text-xs font-bold text-[#00FF66] flex items-center gap-1.5">
                  <FileWarning className="w-4 h-4 text-amber-400 shrink-0" />
                  <span>AVTOMATIK KO&apos;RILGAN CHORALAR:</span>
                </div>
                <ul className="space-y-1.5 text-[11px] text-emerald-100/90 leading-snug">
                  {(incident.evidenceJson?.actionsTaken &&
                  incident.evidenceJson.actionsTaken.length > 0
                    ? incident.evidenceJson.actionsTaken
                    : [
                        "IP manzil va joriy sessiya xavfsizlik devori orqali bloklandi",
                        "Qurilma barmoq izi va so'rovlar paketi dalil sifatida arxivlandi",
                        "Administrator paneliga shoshilinch Xavfsizlik Patenti (xabar) yuborildi",
                        "Qoidabuzar IP qidiruv va avtomatik bloklash monitoringiga kiritildi",
                      ]
                  ).map((act, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-[#00FF66] font-bold shrink-0">[{idx + 1}]</span>
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-emerald-500/25 pt-3 text-[11px] text-amber-300/90 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Tizimga ruxsatsiz kirishga urinish O&apos;zbekiston Respublikasi qonunchiligiga
                muvofiq kiberxavfsizlik qoidabuzarligi sifatida qayd etiladi.
              </span>
            </div>
          </section>

          {/* Right Column: Live Streaming Matrix Forensic Trace Feed */}
          <section className="lg:col-span-7 border border-emerald-500/45 bg-black/90 backdrop-blur-md rounded-xl p-5 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between border-b border-emerald-500/25 pb-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[#00FF66]">
                <Terminal className="w-4 h-4" />
                <span>JONLI TELEMETRIYA VA RAQAMLI DALIL OQIMI</span>
              </div>
              <span className="text-[11px] text-emerald-400 tabular-nums">
                LIVE STREAM · {incident.ipAddress}
              </span>
            </div>

            <div className="flex-1 min-h-[280px] max-h-[400px] overflow-y-auto space-y-1.5 pr-1 text-xs leading-relaxed">
              {visibleLines.map((line, i) => {
                const isCritical =
                  line.includes("WATCHLIST") ||
                  line.includes("FIREWALL-DROP") ||
                  line.includes("ADMIN-PATENT");
                return (
                  <div
                    key={`${i}-${line.slice(0, 18)}`}
                    className={`break-words ${
                      isCritical ? "text-amber-300 font-semibold" : "text-[#4ADE80]"
                    }`}
                  >
                    <span className="text-emerald-600 mr-2">&gt;</span>
                    <span>{line}</span>
                  </div>
                );
              })}
              <div ref={streamEndRef} />
            </div>

            <div className="border-t border-emerald-500/25 pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-[11px] text-emerald-300/80 flex items-center gap-2">
                <Globe2 className="w-4 h-4 text-[#00FF66] shrink-0" />
                <span className="truncate">
                  Dalil SHA-256: {(incident.evidenceJson?.forensicHash || "").slice(0, 28)}...
                </span>
              </div>
              <button
                type="button"
                onClick={handleManualRecheck}
                disabled={checkingUnlock}
                className="px-4 py-2 rounded-lg border border-emerald-400/60 bg-emerald-950/70 hover:bg-emerald-900/80 text-[#00FF66] text-xs font-bold inline-flex items-center justify-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingUnlock ? "animate-spin" : ""}`} />
                <span>Blok holatini tekshirish</span>
              </button>
            </div>
            {unlockNotice && (
              <p className="text-xs text-rose-400 font-medium">{unlockNotice}</p>
            )}
          </section>
        </div>

        {/* Footer */}
        <footer className="flex flex-wrap items-center justify-between gap-3 text-[11px] text-emerald-500/75 border-t border-emerald-500/20 pt-3">
          <span className="inline-flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            SweetMarket Intrusion Defense Shield · Barcha urinishlar serverda yozib olingan
          </span>
          <span className="tabular-nums">
            Hodisa: {incident.incidentCode} · {incident.ipAddress}
          </span>
        </footer>
      </div>
    </div>
  );
}
