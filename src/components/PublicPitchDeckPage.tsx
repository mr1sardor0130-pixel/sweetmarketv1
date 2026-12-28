import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileText,
  Grid,
  Loader2,
  Maximize2,
  Minimize2,
  Presentation,
  StickyNote,
} from "lucide-react";
import type { PublicPitchDeckResponse } from "../types/pitchDeck";
import { SlideSurface } from "./AdminPresentationStudio";
import { exportPitchDeckPdf } from "../lib/pitchDeckExport";

interface PublicPitchDeckPageProps {
  onBackToMarket?: () => void;
}

function isSafeHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export const PublicPitchDeckPage: React.FC<PublicPitchDeckPageProps> = ({
  onBackToMarket,
}) => {
  const [loading, setLoading] = useState(true);
  const [deck, setDeck] = useState<PublicPitchDeckResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [slideIndex, setSlideIndex] = useState(0);
  const [showThumbs, setShowThumbs] = useState(false);
  const [showNotes, setShowNotes] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);

  const loadPublicDeck = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/pitch-deck/public", {
        cache: "no-store",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        setDeck(null);
        setErrorMsg(data?.error || "Bu taqdimot hali nashr qilinmagan.");
        return;
      }
      setDeck(data as PublicPitchDeckResponse);
      setSlideIndex(0);
      if (data?.title) {
        document.title = `${data.title} | SweetMarket`;
      }
    } catch {
      setDeck(null);
      setErrorMsg("Taqdimotni yuklashda xatolik yuz berdi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicDeck();
  }, [loadPublicDeck]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => document.removeEventListener("fullscreenchange", onFsChange);
  }, []);

  useEffect(() => {
    if (!deck || deck.mode !== "slides" || deck.slides.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === "ArrowRight" || e.key === " ") {
        e.preventDefault();
        setSlideIndex((i) => Math.min(deck.slides.length - 1, i + 1));
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSlideIndex((i) => Math.max(0, i - 1));
      } else if (e.key.toLowerCase() === "n" && deck.showNotes) {
        setShowNotes((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [deck]);

  const handleToggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside some iframes
    }
  };

  const handleDownloadGeneratedPdf = async () => {
    if (!deck || deck.mode !== "slides" || exportStatus) return;
    setExportStatus(`PDF 1/${deck.slides.length}`);
    try {
      await exportPitchDeckPdf({
        slides: deck.slides,
        title: deck.title || "SweetMarket_Pitch_Deck",
        storeName: deck.storeName || "SweetMarket",
        contact: deck.contact,
        onProgress: (_cur, _tot, label) => setExportStatus(label),
      });
    } catch {
      setExportStatus("Xatolik");
      window.setTimeout(() => setExportStatus(null), 2000);
      return;
    }
    setExportStatus(null);
  };

  const goHome = () => {
    if (onBackToMarket) {
      onBackToMarket();
    } else if (typeof window !== "undefined") {
      window.location.href = "/";
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-200 flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-7 h-7 animate-spin text-amber-400" />
        <p className="text-sm font-medium text-slate-300">Taqdimot yuklanmoqda…</p>
      </div>
    );
  }

  if (!deck || errorMsg) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-slate-900 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-xs space-y-4">
          <div className="w-12 h-12 rounded-xl bg-[#5B2E10]/10 text-[#5B2E10] flex items-center justify-center mx-auto">
            <Presentation className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h1 className="text-lg font-bold text-slate-900">
              SweetMarket Pitch Deck
            </h1>
            <p className="text-sm text-slate-600">
              {errorMsg || "Bu taqdimot hozircha ommaga nashr qilinmagan."}
            </p>
          </div>
          <button
            type="button"
            onClick={goHome}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#5B2E10] hover:bg-[#4D2409] rounded-xl transition cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>SweetMarket sahifasiga qaytish</span>
          </button>
        </div>
      </div>
    );
  }

  const publishedDateLabel = deck.publishedAt
    ? new Date(deck.publishedAt).toLocaleDateString("uz-UZ", {
        year: "numeric",
        month: "short",
        day: "numeric",
      })
    : null;

  // Mode 1: Uploaded custom PDF viewer
  if (deck.mode === "pdf") {
    const safePdfUrl = isSafeHttpsUrl(deck.pdfUrl);
    return (
      <div className="min-h-screen h-screen bg-slate-950 text-slate-100 flex flex-col">
        <header className="shrink-0 px-4 sm:px-6 py-3 bg-slate-900/95 border-b border-white/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={goHome}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
              title="SweetMarket"
              aria-label="SweetMarket"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="w-8 h-8 rounded-lg bg-[#5B2E10] text-amber-100 flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-white truncate">{deck.title}</h1>
              <p className="text-[11px] text-slate-400 truncate">
                {deck.storeName}
                {publishedDateLabel ? ` · Yangilangan: ${publishedDateLabel}` : ""}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {safePdfUrl && (
              <a
                href={safePdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1.5 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-lg inline-flex items-center gap-1.5 transition"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Yangi oynada</span>
              </a>
            )}
            {safePdfUrl && deck.allowDownload && (
              <a
                href={safePdfUrl}
                download={deck.pdfName || "SweetMarket_Pitch_Deck.pdf"}
                className="px-3.5 py-1.5 text-xs font-semibold text-slate-950 bg-amber-300 hover:bg-amber-200 rounded-lg inline-flex items-center gap-1.5 transition"
              >
                <Download className="w-3.5 h-3.5" />
                <span>PDF yuklab olish</span>
              </a>
            )}
          </div>
        </header>

        <main className="flex-1 min-h-0 bg-slate-900">
          {safePdfUrl ? (
            <iframe
              src={safePdfUrl}
              title={deck.title}
              className="w-full h-full border-0 bg-slate-900"
            />
          ) : (
            <div className="h-full flex items-center justify-center p-6 text-slate-400 text-sm">
              PDF havolasi topilmadi.
            </div>
          )}
        </main>
      </div>
    );
  }

  // Mode 2: Interactive 16:9 SweetMarket Slides
  const total = deck.slides.length;
  const currentSlide = deck.slides[slideIndex] || deck.slides[0];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col justify-between">
      {/* Top Bar */}
      <header className="px-4 sm:px-6 py-3 bg-slate-950/90 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={goHome}
            className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer shrink-0"
            title="SweetMarket"
            aria-label="SweetMarket"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <h1 className="text-sm font-bold text-white truncate">{deck.title}</h1>
            <p className="text-[11px] text-slate-400 truncate">
              {deck.storeName}
              {publishedDateLabel ? ` · ${publishedDateLabel}` : ""}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowThumbs((v) => !v)}
            className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
              showThumbs
                ? "bg-white/20 text-white"
                : "bg-white/10 text-slate-200 hover:bg-white/15"
            }`}
            title="Slaydlar ro'yxati"
          >
            <Grid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Slaydlar</span>
          </button>

          {deck.showNotes && (
            <button
              type="button"
              onClick={() => setShowNotes((v) => !v)}
              className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer transition ${
                showNotes
                  ? "bg-amber-400/20 text-amber-200"
                  : "bg-white/10 text-slate-200 hover:bg-white/15"
              }`}
              title="Spiker izohi (N)"
            >
              <StickyNote className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Izoh</span>
            </button>
          )}

          {deck.allowDownload && (
            <button
              type="button"
              disabled={Boolean(exportStatus)}
              onClick={handleDownloadGeneratedPdf}
              className="px-3 py-1.5 text-xs font-semibold text-slate-950 bg-amber-300 hover:bg-amber-200 rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 transition"
            >
              {exportStatus ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>{exportStatus || "PDF"}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleToggleFullscreen}
            className="p-2 rounded-lg text-slate-200 bg-white/10 hover:bg-white/15 cursor-pointer transition hidden sm:inline-flex"
            title={isFullscreen ? "Oddiy ko'rinish" : "To'liq ekran"}
            aria-label={isFullscreen ? "Oddiy ko'rinish" : "To'liq ekran"}
          >
            {isFullscreen ? (
              <Minimize2 className="w-4 h-4" />
            ) : (
              <Maximize2 className="w-4 h-4" />
            )}
          </button>
        </div>
      </header>

      {/* Main Slide Canvas */}
      <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-6 min-h-0">
        {currentSlide && (
          <div className="w-full max-w-[1280px] shadow-2xl rounded-xl overflow-hidden">
            <SlideSurface
              slide={currentSlide}
              slideIndex={slideIndex}
              totalSlides={total}
              storeName={deck.storeName || "SweetMarket"}
              contact={deck.contact}
            />
          </div>
        )}

        {showNotes && currentSlide?.notes && (
          <div className="w-full max-w-[1280px] mt-3 px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-xs text-slate-300">
            <span className="font-semibold text-amber-300 mr-2">Izoh:</span>
            {currentSlide.notes}
          </div>
        )}

        {showThumbs && (
          <div className="w-full max-w-[1280px] mt-4 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2.5">
            {deck.slides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSlideIndex(idx)}
                className={`text-left rounded-lg overflow-hidden border transition cursor-pointer ${
                  idx === slideIndex
                    ? "border-amber-300 ring-2 ring-amber-300/30"
                    : "border-white/10 opacity-75 hover:opacity-100"
                }`}
              >
                <div className="pointer-events-none">
                  <SlideSurface
                    slide={s}
                    slideIndex={idx}
                    totalSlides={total}
                    storeName={deck.storeName || "SweetMarket"}
                    contact={deck.contact}
                    compact
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </main>

      {/* Bottom Controls */}
      <footer className="px-4 sm:px-6 py-3 bg-slate-950/90 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="text-[11px] text-slate-400 truncate max-w-[60vw]">
          {deck.contact?.websiteUrl ? (
            <a
              href={deck.contact.websiteUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-white transition"
            >
              {deck.contact.websiteUrl.replace(/^https?:\/\//, "")}
            </a>
          ) : (
            deck.storeName
          )}
          {deck.contact?.email ? ` · ${deck.contact.email}` : ""}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={slideIndex === 0}
            onClick={() => setSlideIndex((i) => Math.max(0, i - 1))}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 inline-flex items-center gap-1 cursor-pointer transition"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Oldingi</span>
          </button>
          <span className="font-mono tabular-nums text-xs text-slate-200 min-w-[54px] text-center">
            {slideIndex + 1} / {total}
          </span>
          <button
            type="button"
            disabled={slideIndex >= total - 1}
            onClick={() => setSlideIndex((i) => Math.min(total - 1, i + 1))}
            className="px-3 py-1.5 text-xs font-semibold rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-30 inline-flex items-center gap-1 cursor-pointer transition"
          >
            <span>Keyingi</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      </footer>
    </div>
  );
};

export default PublicPitchDeckPage;
