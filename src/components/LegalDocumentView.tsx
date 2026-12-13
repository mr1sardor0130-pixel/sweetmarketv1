import React, { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Copy,
  FileText,
  Printer,
  ShieldCheck,
} from "lucide-react";
import {
  LegalDocumentsPayload,
  resolveLegalDocuments,
} from "../lib/legalDocuments";
import { StoreSettingsData } from "../types/storefront";

export type LegalDocKind = "privacy" | "offer";

interface LegalDocumentViewProps {
  initialDoc: LegalDocKind;
  storeSettings?: Partial<StoreSettingsData> | null;
  onBack?: () => void;
  onDocChange?: (doc: LegalDocKind) => void;
}

export const LegalDocumentView: React.FC<LegalDocumentViewProps> = ({
  initialDoc,
  storeSettings,
  onBack,
  onDocChange,
}) => {
  const [activeDoc, setActiveDoc] = useState<LegalDocKind>(initialDoc);
  const [fetchedLegal, setFetchedLegal] = useState<LegalDocumentsPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setActiveDoc(initialDoc);
  }, [initialDoc]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    fetch("/api/legal")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.privacyPolicyText === "string") {
          setFetchedLegal(data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const legal = useMemo(() => {
    if (fetchedLegal) return fetchedLegal;
    return resolveLegalDocuments(storeSettings || null);
  }, [fetchedLegal, storeSettings]);

  const currentText =
    activeDoc === "privacy" ? legal.privacyPolicyText : legal.publicOfferText;
  const currentTitle =
    activeDoc === "privacy" ? "Maxfiylik siyosati" : "Ommaviy oferta shartnomasi";
  const currentPath = activeDoc === "privacy" ? "/privacy" : "/offer";

  useEffect(() => {
    const storeName = legal.storeName || "SweetMarket";
    const fullTitle =
      activeDoc === "privacy"
        ? `Maxfiylik siyosati | ${storeName}`
        : `Ommaviy oferta shartnomasi | ${storeName}`;
    const desc =
      activeDoc === "privacy"
        ? `${storeName} ma'lumotlarini ISO 27001 va SOC 2 standartlariga mos bulutli ma'lumotlar markazlarida AES-256 shifrlash bilan saqlash va himoyalash siyosati.`
        : `${storeName} platformasida tort va shirinlik buyurtma berish, yetkazib berish va hamkorlik shartlari bo'yicha rasmiy ommaviy oferta.`;

    void import("../lib/seoClient").then(({ applyPageSeo, buildLegalJsonLd }) => {
      applyPageSeo({
        title: fullTitle,
        description: desc,
        canonicalPath: currentPath,
        keywords: `${storeName}, ${activeDoc === "privacy" ? "maxfiylik siyosati" : "ommaviy oferta"}`,
        ogType: "article",
        jsonLd: buildLegalJsonLd({
          doc: activeDoc,
          title: fullTitle,
          storeSettings: storeSettings || undefined,
        }),
      });
    });
  }, [activeDoc, currentPath, legal.storeName, storeSettings]);

  const handleSwitchDoc = (next: LegalDocKind) => {
    setActiveDoc(next);
    if (onDocChange) {
      onDocChange(next);
    } else if (typeof window !== "undefined") {
      window.history.replaceState(null, "", next === "privacy" ? "/privacy" : "/offer");
    }
  };

  const handleCopyLink = async () => {
    try {
      const fullUrl =
        typeof window !== "undefined"
          ? `${window.location.origin}${currentPath}`
          : currentPath;
      await navigator.clipboard.writeText(fullUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const lines = useMemo(() => currentText.split("\n"), [currentText]);

  const updatedLabel = useMemo(() => {
    if (!legal.legalUpdatedAt) return null;
    const d = new Date(legal.legalUpdatedAt);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString("uz-UZ", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  }, [legal.legalUpdatedAt]);

  const contentCard = (
    <div className="mx-auto w-full max-w-4xl overflow-hidden rounded-[26px] border border-[#E6DCD0] bg-white shadow-sm">
      <div className="border-b border-[#EFE7DC] bg-[#FAF6F0] px-5 py-5 sm:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href="/privacy"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                handleSwitchDoc("privacy");
              }}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                activeDoc === "privacy"
                  ? "bg-[#4B2510] text-white shadow-sm"
                  : "border border-[#DFD3C5] bg-white text-[#4B2510] hover:bg-[#F5EFE6]"
              }`}
            >
              <ShieldCheck className="h-4 w-4" />
              Maxfiylik siyosati
            </a>
            <a
              href="/offer"
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
                e.preventDefault();
                handleSwitchDoc("offer");
              }}
              className={`inline-flex min-h-[44px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold transition ${
                activeDoc === "offer"
                  ? "bg-[#4B2510] text-white shadow-sm"
                  : "border border-[#DFD3C5] bg-white text-[#4B2510] hover:bg-[#F5EFE6]"
              }`}
            >
              <FileText className="h-4 w-4" />
              Ommaviy oferta
            </a>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DFD3C5] bg-white px-3 py-2 text-xs font-semibold text-[#4B2510] hover:bg-[#F5EFE6] cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-700" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Nusxalandi" : "Havola"}
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#DFD3C5] bg-white px-3 py-2 text-xs font-semibold text-[#4B2510] hover:bg-[#F5EFE6] cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Chop etish / PDF
            </button>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8E6A52]">
              {legal.storeName} · Huquqiy hujjat
            </p>
            <h1 className="mt-1 font-serif text-2xl font-bold text-[#23140B] sm:text-3xl">
              {currentTitle}
            </h1>
          </div>
          {updatedLabel && (
            <span className="rounded-lg border border-[#E6DCD0] bg-white px-3 py-1 text-[11px] font-semibold text-[#6E5645]">
              Yangilangan: {updatedLabel}
            </span>
          )}
        </div>
      </div>

      <div className="px-5 py-6 sm:px-8 sm:py-8">
        {loading && !fetchedLegal ? (
          <div className="space-y-3 py-4">
            <div className="h-4 w-2/3 animate-pulse rounded bg-[#EFE7DC]" />
            <div className="h-4 w-full animate-pulse rounded bg-[#F5EFE6]" />
            <div className="h-4 w-5/6 animate-pulse rounded bg-[#F5EFE6]" />
          </div>
        ) : (
          <div className="space-y-2.5 text-[14px] leading-relaxed text-[#382315]">
            {lines.map((rawLine, idx) => {
              const line = rawLine.trim();
              if (!line) {
                return <div key={idx} className="h-2" />;
              }
              const isMainTitle = idx === 0 && line === line.toUpperCase();
              const isSectionHeader = /^\d+\.\s+[A-ZА-ЯЎҚҒҲO'G'\s,.-]{3,}$/.test(line);
              const isClauseHeader = /^\d+\.\d+\.\s/.test(line);
              const isBullet = line.startsWith("- ");

              if (isMainTitle) {
                return (
                  <p key={idx} className="text-base font-extrabold tracking-tight text-[#23140B]">
                    {line}
                  </p>
                );
              }
              if (isSectionHeader) {
                return (
                  <h2
                    key={idx}
                    className="pt-4 font-serif text-lg font-bold text-[#4B2510] border-b border-[#F3ECE3] pb-1.5"
                  >
                    {line}
                  </h2>
                );
              }
              if (isClauseHeader) {
                const spaceIdx = line.indexOf(" ");
                const numPart = spaceIdx > 0 ? line.slice(0, spaceIdx) : "";
                const bodyPart = spaceIdx > 0 ? line.slice(spaceIdx + 1) : line;
                return (
                  <p key={idx} className="text-[14px] leading-relaxed text-[#382315]">
                    <span className="font-bold text-[#4B2510]">{numPart} </span>
                    {bodyPart}
                  </p>
                );
              }
              if (isBullet) {
                return (
                  <p key={idx} className="pl-4 text-[14px] leading-relaxed text-[#4E3524]">
                    • {line.slice(2)}
                  </p>
                );
              }
              return (
                <p key={idx} className="text-[14px] leading-relaxed text-[#382315]">
                  {line}
                </p>
              );
            })}
          </div>
        )}

        <div className="mt-8 rounded-2xl border border-[#E6DCD0] bg-[#FAF6F0] p-4 text-xs text-[#5A4232]">
          <p className="font-bold text-[#23140B]">Aloqa va huquqiy murojaatlar:</p>
          <p className="mt-1">
            Platforma: <span className="font-semibold">{legal.storeName}</span> · Aloqa markazi:{" "}
            <span className="font-mono font-semibold text-[#4B2510]">{legal.supportPhone}</span> · Ish vaqti:{" "}
            {legal.workingHours}
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#23140B]">
      <header className="sticky top-0 z-30 border-b border-[#E6DCD0] bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              if (!onBack || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
              e.preventDefault();
              onBack();
            }}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2 text-xs font-bold text-[#4B2510] hover:bg-[#F2EAE0]"
          >
            <ArrowLeft className="h-4 w-4" />
            Do&apos;konga qaytish
          </a>
          <div className="flex items-center gap-3 text-xs font-bold text-[#6E5645]">
            <a href="/privacy" onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); handleSwitchDoc("privacy"); } }} className="hover:text-[#4B2510] hover:underline hidden sm:inline">
              Maxfiylik
            </a>
            <a href="/offer" onClick={(e) => { if (!e.metaKey && !e.ctrlKey) { e.preventDefault(); handleSwitchDoc("offer"); } }} className="hover:text-[#4B2510] hover:underline hidden sm:inline">
              Oferta
            </a>
            <a href="/hamkor-bolish" className="hover:text-[#4B2510] hover:underline">
              Hamkor bo&apos;lish
            </a>
          </div>
        </div>
      </header>
      <main className="px-4 py-6 sm:px-6 sm:py-10">{contentCard}</main>
    </div>
  );
};

export default LegalDocumentView;
