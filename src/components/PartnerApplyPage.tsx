import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  Loader2,
  Lock,
  MapPin,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
  UserCheck,
} from "lucide-react";
import RealInteractiveMap, { type LocationSelection } from "./RealInteractiveMap";

const SPECIALTY_OPTIONS = [
  "Tug'ilgan kun tortlari",
  "Bento tortlar",
  "To'y va tantana tortlari",
  "Pirojniy va desertlar",
  "Shokolad va sovg'a to'plamlari",
  "Shakarssiz / parhez shirinliklar",
];

interface VerifiedTelegramUser {
  id: number;
  telegramId: string;
  telegramUsername?: string | null;
  firstName?: string | null;
  phone?: string | null;
}

type WizardStep = 0 | 1 | 2 | 3 | 4;

const STEP_META: Array<{ id: WizardStep; title: string; short: string }> = [
  { id: 0, title: "Telegram orqali kirish", short: "Telegram" },
  { id: 1, title: "Hamkor turi", short: "Turi" },
  { id: 2, title: "Biznes ma'lumotlari", short: "Biznes" },
  { id: 3, title: "Aloqa va Joylashuv (Maps)", short: "Xarita" },
  { id: 4, title: "Yo'nalishlar va tasdiqlash", short: "Tasdiq" },
];

export const PartnerApplyPage: React.FC<{
  onBackToMarket?: () => void;
  sellerDomainMode?: boolean;
}> = ({ onBackToMarket, sellerDomainMode = false }) => {
  // Wizard step state (0: Telegram Auth -> 1 -> 2 -> 3 (Maps) -> 4 (Review & Submit))
  const [step, setStep] = useState<WizardStep>(0);
  const [stepError, setStepError] = useState<string | null>(null);

  // Telegram Auth state
  const [checkingSession, setCheckingSession] = useState(true);
  const [authUser, setAuthUser] = useState<VerifiedTelegramUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [tgCodeLoading, setTgCodeLoading] = useState(false);
  const [tgCodeData, setTgCodeData] = useState<{
    code: string;
    sessionToken: string;
    deepLink: string | null;
    botUsername: string | null;
  } | null>(null);
  const [tgAuthError, setTgAuthError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  // Application form fields
  const [partnerCategory, setPartnerCategory] = useState<"Pishiriqchi" | "Restoran" | "Sexchi">(
    "Pishiriqchi"
  );
  const [entityType, setEntityType] = useState<"YaTT" | "MChJ" | "Oilaviy">("YaTT");
  const [businessName, setBusinessName] = useState("");
  const [legalName, setLegalName] = useState("");
  const [stirInn, setStirInn] = useState("");
  const [mfo, setMfo] = useState("");
  const [bankAccount, setBankAccount] = useState("");
  const [ownerName, setOwnerName] = useState("");
  const [phone, setPhone] = useState("+998 ");
  const [cityAddress, setCityAddress] = useState("");
  const [latitude, setLatitude] = useState<number | null>(null);
  const [longitude, setLongitude] = useState<number | null>(null);
  const [description, setDescription] = useState("");
  const [specialties, setSpecialties] = useState<string[]>(["Tug'ilgan kun tortlari"]);

  // Submit & result state
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [submittedBrand, setSubmittedBrand] = useState<string | null>(null);
  const [submittedCoords, setSubmittedCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Lookup state
  const [lookupCode, setLookupCode] = useState("");
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState<{
    applicationCode: string;
    businessName: string;
    partnerCategory?: string;
    entityType: string;
    status: string;
    createdAt: string;
  } | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);

  // Dynamic SEO Head Sync for /hamkor-bolish or seller.sweetmarket.uz
  useEffect(() => {
    void import("../lib/seoClient").then(({ applyPageSeo, buildPartnerApplyJsonLd }) => {
      applyPageSeo({
        title: sellerDomainMode
          ? "Hamkor (Seller) bo'lish – Qandolatxonalar | SweetMarket"
          : "Hamkor bo'lish – Qandolatxonalar | SweetMarket",
        description:
          "SweetMarket hamkori bo'ling: Telegram orqali kiring, xaritadan joylashuvingizni belgilang va bosqichma-bosqich ariza topshiring.",
        canonicalPath: sellerDomainMode ? "/" : "/hamkor-bolish",
        keywords:
          "SweetMarket hamkorlik, seller sweetmarket, qandolatxona hamkor, pishiriqchilar, restoranlar, qandolat sexi, AI tort buyurtma",
        ogType: "website",
        jsonLd: buildPartnerApplyJsonLd({
          canonicalPath: sellerDomainMode ? "/" : "/hamkor-bolish",
          pageName: sellerDomainMode ? "Hamkor (Seller) bo'lish" : "Hamkor bo'lish",
          mainSiteOrigin: sellerDomainMode ? "https://www.sweetmarket.uz" : undefined,
        }),
      });
    });
  }, [sellerDomainMode]);

  // Apply verified Telegram user and prefill contact details cleanly
  const applyVerifiedUser = (user: any, token?: string | null, autoAdvance = false) => {
    if (!user?.telegramId) return;
    setAuthUser({
      id: Number(user.id || 0),
      telegramId: String(user.telegramId),
      telegramUsername: user.telegramUsername || null,
      firstName: user.firstName || null,
      phone: user.phone || null,
    });
    if (token) {
      setAuthToken(token);
      try {
        window.localStorage.removeItem("sweetmarket_auth_token");
      } catch {
        // Ignore storage errors
      }
    }
    if (user.firstName) {
      setOwnerName((prev) => prev.trim() || String(user.firstName).trim());
    }
    if (user.phone && String(user.phone).replace(/\D/g, "").length >= 7) {
      setPhone((prev) => (prev.replace(/\D/g, "").length <= 3 ? String(user.phone) : prev));
    }
    if (autoAdvance) {
      setStep((prev) => (prev === 0 ? 1 : prev));
    }
  };

  // Detect existing session OR Telegram Mini App initData on load
  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      try {
        try {
          window.localStorage.removeItem("sweetmarket_auth_token");
        } catch {
          // Ignore storage errors
        }

        const res = await fetch("/api/bootstrap", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (!cancelled && data?.user?.telegramId) {
            applyVerifiedUser(data.user, null, true);
            return;
          }
        }

        const tgWebApp = (window as any)?.Telegram?.WebApp;
        const initData = typeof tgWebApp?.initData === "string" ? tgWebApp.initData.trim() : "";
        if (initData) {
          const waRes = await fetch("/api/auth/telegram-webapp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({ initData }),
          });
          if (waRes.ok) {
            const waData = await waRes.json();
            if (!cancelled && waData?.user?.telegramId) {
              applyVerifiedUser(waData.user, waData.token || null, true);
            }
          }
        }
      } catch {
        // User can start manual Telegram bot login below
      } finally {
        if (!cancelled) setCheckingSession(false);
      }
    };
    void init();
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll Telegram Bot Auth code status
  useEffect(() => {
    if (!tgCodeData?.sessionToken || authUser) return;
    if (pollRef.current) window.clearInterval(pollRef.current);

    pollRef.current = window.setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/telegram-code/status?sessionToken=${encodeURIComponent(tgCodeData.sessionToken)}`,
          { credentials: "include" }
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "verified" && data.user?.telegramId) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          setTgCodeData(null);
          setTgAuthError(null);
          applyVerifiedUser(data.user, data.token || null, true);
        } else if (data.status === "expired") {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          setTgCodeData(null);
          setTgAuthError("Kod muddati tugadi. Qaytadan yangi kod oling.");
        } else if (data.status === "blocked") {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
          setTgCodeData(null);
          setTgAuthError(data.error || "Hisobingiz bloklangan.");
        }
      } catch {
        // Keep polling on transient network drops
      }
    }, 2500);

    return () => {
      if (pollRef.current) {
        window.clearInterval(pollRef.current);
        pollRef.current = null;
      }
    };
  }, [tgCodeData?.sessionToken, authUser]);

  const startTelegramLogin = async () => {
    setTgAuthError(null);
    setTgCodeLoading(true);
    try {
      const res = await fetch("/api/auth/telegram-code/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ purpose: "auth" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Telegram kodini yaratib bo'lmadi.");
      }
      setTgCodeData({
        code: data.code,
        sessionToken: data.sessionToken,
        deepLink: data.deepLink || null,
        botUsername: data.botUsername || null,
      });
    } catch (err: any) {
      setTgAuthError(err.message || "Telegram orqali kirishda xatolik yuz berdi.");
    } finally {
      setTgCodeLoading(false);
    }
  };

  const handleMapSelect = (loc: LocationSelection) => {
    setLatitude(loc.latitude);
    setLongitude(loc.longitude);
    const resolved = (loc.resolvedAddress || loc.address || "").trim();
    if (resolved) {
      setCityAddress(resolved);
    }
    setStepError(null);
  };

  const toggleSpecialty = (item: string) => {
    setSpecialties((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : prev.length < 6 ? [...prev, item] : prev
    );
  };

  const validateAndNext = () => {
    setStepError(null);
    if (step === 0) {
      if (!authUser?.telegramId) {
        setStepError("Davom etish uchun avval Telegram orqali kiring.");
        return;
      }
      setStep(1);
      return;
    }
    if (step === 1) {
      setStep(2);
      return;
    }
    if (step === 2) {
      if (businessName.trim().length < 2) {
        setStepError("Brend yoki qandolatxona nomini kiriting.");
        return;
      }
      if (legalName.trim().length < 3) {
        setStepError("Rasmiy yuridik nomni (YaTT / MChJ) kiriting.");
        return;
      }
      const digits = stirInn.replace(/\D/g, "");
      if (digits.length !== 9 && digits.length !== 14) {
        setStepError("STIR (INN) 9 ta raqam yoki JSHSHIR 14 ta raqam bo'lishi kerak.");
        return;
      }
      const mfoDigits = mfo.replace(/\D/g, "");
      if (mfoDigits && mfoDigits.length !== 5) {
        setStepError("Bank MFO kodi 5 ta raqamdan iborat bo'lishi kerak.");
        return;
      }
      setStep(3);
      return;
    }
    if (step === 3) {
      if (ownerName.trim().length < 2) {
        setStepError("Mas'ul shaxs ism-familiyasini kiriting.");
        return;
      }
      if (phone.replace(/\D/g, "").length < 7) {
        setStepError("Telefon raqamingizni to'liq kiriting.");
        return;
      }
      if (latitude === null || longitude === null) {
        setStepError("Muhim: Xaritadan aniq joylashuvingizni (pin) belgilang!");
        return;
      }
      if (cityAddress.trim().length < 4) {
        setStepError("Shahar va do'kon manzilini kiriting.");
        return;
      }
      setStep(4);
    }
  };

  const handleSubmit = async () => {
    setErrorMsg(null);
    if (!authUser?.telegramId) {
      setStep(0);
      setStepError("Telegram sessiyasi tugadi. Qaytadan kiring.");
      return;
    }
    if (latitude === null || longitude === null) {
      setStep(3);
      setStepError("Xaritadan aniq joylashuvni belgilang.");
      return;
    }

    setSubmitting(true);
    try {
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (authToken) headers.Authorization = `Bearer ${authToken}`;

      const res = await fetch("/api/partner-applications", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          partnerCategory,
          entityType,
          businessName: businessName.trim(),
          legalName: legalName.trim(),
          stirInn: stirInn.replace(/\D/g, ""),
          mfo: mfo.replace(/\D/g, ""),
          bankAccount: bankAccount.trim(),
          ownerName: ownerName.trim(),
          phone: phone.trim(),
          telegramUsername: authUser.telegramUsername || undefined,
          cityAddress: cityAddress.trim(),
          latitude,
          longitude,
          description: description.trim(),
          specialties,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 401 && data.requiresTelegramAuth) {
          setAuthUser(null);
          setStep(0);
        }
        throw new Error(data.error || "Arizani yuborishda xatolik yuz berdi.");
      }
      setSubmittedCode(data.applicationCode);
      setSubmittedBrand(data.businessName);
      setSubmittedCoords({ lat: latitude, lng: longitude });
      setLookupCode(data.applicationCode);
    } catch (err: any) {
      setErrorMsg(err.message || "Arizani yuborib bo'lmadi.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setLookupError(null);
    setLookupResult(null);
    const code = lookupCode.trim().toUpperCase();
    if (!code) return;
    setLookupLoading(true);
    try {
      const res = await fetch(`/api/partner-applications/status/${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Ariza topilmadi.");
      setLookupResult(data.application);
    } catch (err: any) {
      setLookupError(err.message || "Ariza holatini tekshirib bo'lmadi.");
    } finally {
      setLookupLoading(false);
    }
  };

  const scrollToForm = () => {
    document.getElementById("hamkor-ariza-form")?.scrollIntoView({ behavior: "smooth" });
  };

  const progressPct = submittedCode ? 100 : Math.round(((step + 1) / STEP_META.length) * 100);

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#23140B] selection:bg-[#4B2510] selection:text-white">
      {/* Clean Top Bar */}
      <header className="sticky top-0 z-30 border-b border-[#E6DCD0] bg-[#FAF6F0]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a
            href={sellerDomainMode ? "https://www.sweetmarket.uz/" : "/"}
            onClick={(e) => {
              if (!sellerDomainMode && onBackToMarket) {
                e.preventDefault();
                onBackToMarket();
              }
            }}
            className="flex items-center gap-2.5 text-left transition-opacity hover:opacity-80"
          >
            <img
              src="/assets/aistudio/sweetmarket_icon_trimmed.png"
              alt="SweetMarket"
              className="h-9 w-9 rounded-xl object-contain"
            />
            <div>
              <span
                className="block text-lg font-bold tracking-tight text-[#4B2510]"
                style={{ fontFamily: "'Fraunces', serif" }}
              >
                SweetMarket
              </span>
              <span className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8E735E]">
                {sellerDomainMode ? "Seller & Hamkor Portali" : "Hamkorlik Platformasi"}
              </span>
            </div>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-[#5A4232] md:flex">
            <a href="#hamkor-ariza-form" className="hover:text-[#4B2510]">
              Ariza topshirish
            </a>
            <a href="#imkoniyatlar" className="hover:text-[#4B2510]">
              Imkoniyatlar
            </a>
            <a href="#holat-tekshirish" className="hover:text-[#4B2510]">
              Ariza holati
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            {authUser && (
              <span className="hidden sm:inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-1.5 text-[11px] font-bold text-emerald-800">
                <UserCheck className="h-3.5 w-3.5" />
                {authUser.telegramUsername
                  ? `@${authUser.telegramUsername}`
                  : authUser.firstName || "Telegram ulangan"}
              </span>
            )}
            <a
              href={sellerDomainMode ? "https://www.sweetmarket.uz/" : "/"}
              onClick={(e) => {
                if (!sellerDomainMode && onBackToMarket) {
                  e.preventDefault();
                  onBackToMarket();
                }
              }}
              className="hidden items-center gap-1.5 rounded-xl border border-[#DFD3C5] bg-white px-3.5 py-2 text-xs font-bold text-[#4B2510] hover:bg-[#F5EFE6] sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              {sellerDomainMode ? "SweetMarket Bozor" : "Bozorga qaytish"}
            </a>
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4B2510] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#3A1B0A]"
            >
              Boshlash
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Step-by-Step Application Wizard First (Clean, Focused, Uncluttered) */}
      <section id="hamkor-ariza-form" className="mx-auto max-w-3xl px-4 pb-12 pt-8 sm:px-6 sm:pt-12">
        <div className="mb-6 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#8E5B37]">
            Hamkor bo&apos;lish • Bosqichma-bosqich ariza
          </p>
          <h1
            className="mt-2 text-3xl font-bold tracking-tight text-[#23140B] sm:text-4xl"
            style={{ fontFamily: "'Fraunces', serif" }}
          >
            5 daqiqada SweetMarket hamkoriga aylaning
          </h1>
          <p className="mx-auto mt-2.5 max-w-lg text-sm leading-relaxed text-[#5A4232]">
            Har bir qadam alohida chiqadi. Arizangiz odatda 24 soat ichida (zarur hollarda
            qo&apos;shimcha tekshiruv bilan 7 ish kunigacha) ko&apos;rib chiqilib, natija va kabinet
            havolasi Telegram botingizga keladi.
          </p>
        </div>

        {/* Minimal Progress Bar */}
        {!submittedCode && (
          <div className="mb-5">
            <div className="mb-2.5 flex items-center justify-between gap-1">
              {STEP_META.map((m) => {
                const isDone = m.id < step;
                const isCurrent = m.id === step;
                return (
                  <button
                    key={m.id}
                    type="button"
                    disabled={m.id > step && !(m.id === 1 && authUser)}
                    onClick={() => {
                      if (m.id <= step) {
                        setStepError(null);
                        setStep(m.id);
                      }
                    }}
                    className={`flex items-center gap-1.5 text-[11px] font-bold transition ${
                      isCurrent
                        ? "text-[#4B2510]"
                        : isDone
                        ? "text-emerald-700 cursor-pointer hover:underline"
                        : "text-[#A79281] cursor-default"
                    }`}
                  >
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold ${
                        isCurrent
                          ? "bg-[#4B2510] text-white shadow-sm"
                          : isDone
                          ? "bg-emerald-600 text-white"
                          : "bg-[#EAE0D5] text-[#8E735E]"
                      }`}
                    >
                      {isDone ? <Check className="h-3.5 w-3.5" /> : m.id + 1}
                    </span>
                    <span className="hidden sm:inline">{m.short}</span>
                  </button>
                );
              })}
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E8DDD1]">
              <div
                className="h-full rounded-full bg-[#4B2510] transition-all duration-300"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        )}

        {/* Focused Wizard Card */}
        <div className="rounded-3xl border border-[#DFD3C5] bg-white p-6 shadow-sm sm:p-8">
          {submittedCode ? (
            <div className="py-6 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                <CheckCircle2 className="h-9 w-9" />
              </div>
              <h2
                className="mt-4 text-2xl font-bold text-[#23140B] sm:text-3xl"
                style={{ fontFamily: "'Fraunces', serif" }}
              >
                Arizangiz muvaffaqiyatli yuborildi!
              </h2>
              <p className="mx-auto mt-2.5 max-w-md text-sm leading-relaxed text-[#5A4232]">
                <b>{submittedBrand}</b> arizangiz ko&apos;rib chiqishga yuborildi. Tekshiruv odatda{" "}
                <b>24 soat ichida</b> (zarur hollarda qo&apos;shimcha tekshiruv bilan{" "}
                <b>7 ish kunigacha</b>) yakunlanadi va kabinet ma&apos;lumotlari{" "}
                <b>
                  {authUser?.telegramUsername
                    ? `@${authUser.telegramUsername}`
                    : "Telegram botingizga"}
                </b>{" "}
                keladi.
              </p>

              <div className="mx-auto mt-6 max-w-xs rounded-2xl border border-[#DFD3C5] bg-[#FAF6F0] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#8E735E]">
                  Ariza kuzatuv kodingiz
                </p>
                <p className="mt-1 font-mono text-2xl font-bold tracking-wider text-[#4B2510]">
                  {submittedCode}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(submittedCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#4B2510] hover:underline cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                  {copiedCode ? "Nusxa olindi ✓" : "Kodni nusxalash"}
                </button>
              </div>

              {submittedCoords && (
                <div className="mt-4 flex flex-wrap justify-center gap-2 text-xs">
                  <a
                    href={`https://maps.google.com/?q=${submittedCoords.lat},${submittedCoords.lng}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-xl bg-[#FAF6F0] border border-[#E6DCD0] px-3 py-1.5 font-semibold text-[#4B2510] hover:bg-[#F3ECE2]"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Google Mapsda ko&apos;rish
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              )}

              <div className="mt-7 flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedCode(null);
                    setSubmittedCoords(null);
                    setBusinessName("");
                    setLegalName("");
                    setStirInn("");
                    setMfo("");
                    setBankAccount("");
                    setDescription("");
                    setStep(1);
                  }}
                  className="rounded-xl border border-[#DFD3C5] px-4 py-2.5 text-xs font-bold text-[#4B2510] hover:bg-[#FAF6F0] cursor-pointer"
                >
                  Yangi ariza topshirish
                </button>
                <a
                  href={sellerDomainMode ? "https://www.sweetmarket.uz/" : "/"}
                  className="rounded-xl bg-[#4B2510] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#3A1B0A]"
                >
                  SweetMarket sahifasiga o&apos;tish
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-6">
              {/* Step Title */}
              <div className="border-b border-[#F0E8DE] pb-4">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#8E5B37]">
                  {step + 1}-qadam / {STEP_META.length}
                </p>
                <h2
                  className="mt-1 text-xl font-bold text-[#23140B] sm:text-2xl"
                  style={{ fontFamily: "'Fraunces', serif" }}
                >
                  {STEP_META[step].title}
                </h2>
              </div>

              {/* STEP 0: TELEGRAM LOGIN */}
              {step === 0 && (
                <div className="space-y-5">
                  {checkingSession ? (
                    <div className="flex flex-col items-center justify-center py-10 text-center">
                      <Loader2 className="h-7 w-7 animate-spin text-[#4B2510]" />
                      <p className="mt-3 text-sm font-medium text-[#5A4232]">
                        Telegram sessiyangiz tekshirilmoqda...
                      </p>
                    </div>
                  ) : authUser ? (
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-6 text-center">
                      <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white">
                        <BadgeCheck className="h-6 w-6" />
                      </div>
                      <h3 className="mt-3 text-lg font-bold text-emerald-950">
                        Telegram hisobingiz tasdiqlangan!
                      </h3>
                      <p className="mt-1 text-sm text-emerald-800">
                        {authUser.firstName ? <b>{authUser.firstName}</b> : null}
                        {authUser.telegramUsername ? ` (@${authUser.telegramUsername})` : ""} • ID:{" "}
                        <span className="font-mono">{authUser.telegramId}</span>
                      </p>
                      <p className="mt-2 text-xs text-emerald-700">
                        Ariza tasdiqlanganda barcha holatlar va kabinet havolasi shu Telegramga
                        keladi.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-5 text-sm text-sky-950">
                        <div className="flex items-start gap-3">
                          <MessageCircle className="mt-0.5 h-5 w-5 shrink-0 text-sky-600" />
                          <div>
                            <p className="font-bold">Nega avval Telegram orqali kirish kerak?</p>
                            <p className="mt-1 text-xs leading-relaxed text-sky-800">
                              Arizangiz ko&apos;rib chiqilgach, <b>tasdiqlanganlik holati</b>,{" "}
                              <b>hamkor kabineti havolasi</b>, login va parolingiz avtomatik ravishda
                              aynan shu Telegram botga yuboriladi.
                            </p>
                          </div>
                        </div>
                      </div>

                      {!tgCodeData ? (
                        <button
                          type="button"
                          onClick={startTelegramLogin}
                          disabled={tgCodeLoading}
                          className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-[#229ED9] hover:bg-[#1A8BC2] px-6 py-4 text-sm font-bold text-white shadow-sm transition cursor-pointer disabled:opacity-60"
                        >
                          {tgCodeLoading ? (
                            <Loader2 className="h-5 w-5 animate-spin" />
                          ) : (
                            <Send className="h-5 w-5" />
                          )}
                          <span>
                            {tgCodeLoading
                              ? "Kod yaratilmoqda..."
                              : "Telegram orqali kirish va boshlash"}
                          </span>
                        </button>
                      ) : (
                        <div className="rounded-2xl border border-[#DFD3C5] bg-[#FAF6F0] p-5 text-center space-y-4">
                          <p className="text-xs font-semibold uppercase tracking-wider text-[#6E5645]">
                            Tasdiqlash kodingiz
                          </p>
                          <p className="font-mono text-4xl font-bold tracking-[0.22em] text-[#4B2510]">
                            {tgCodeData.code}
                          </p>
                          {tgCodeData.deepLink && (
                            <a
                              href={tgCodeData.deepLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-[#229ED9] hover:bg-[#1A8BC2] px-5 py-3.5 text-sm font-bold text-white shadow-sm transition"
                            >
                              <Send className="h-4 w-4" />
                              Telegram botda tasdiqlash
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <div className="flex items-center justify-center gap-2 text-xs text-[#6E5645]">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#4B2510]" />
                            <span>
                              {tgCodeData.botUsername
                                ? `@${tgCodeData.botUsername} da tasdiqlashingiz kutilmoqda...`
                                : "Telegram botda tasdiqlashingiz kutilmoqda..."}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={startTelegramLogin}
                            className="text-xs font-semibold text-[#6E5645] underline hover:text-[#4B2510] cursor-pointer"
                          >
                            Yangi kod olish
                          </button>
                        </div>
                      )}

                      {tgAuthError && (
                        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                          {tgAuthError}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* STEP 1: PARTNER TYPE & LEGAL FORM */}
              {step === 1 && (
                <div className="space-y-6">
                  <div>
                    <label className="mb-2.5 block text-xs font-bold uppercase tracking-wider text-[#6E5645]">
                      Kim sifatida qo&apos;shilasiz? *
                    </label>
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                      {[
                        {
                          id: "Pishiriqchi" as const,
                          title: "Pishiriqchi",
                          desc: "Uyda yoki studiyada pishiruvchi usta",
                        },
                        {
                          id: "Restoran" as const,
                          title: "Restoran / Kafe",
                          desc: "Restoran va kafe shirinlik bo'limi",
                        },
                        {
                          id: "Sexchi" as const,
                          title: "Qandolat sexi",
                          desc: "Qandolat sexi va ishlab chiqarish",
                        },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setPartnerCategory(cat.id)}
                          className={`rounded-2xl border p-4 text-left transition cursor-pointer ${
                            partnerCategory === cat.id
                              ? "border-[#4B2510] bg-[#4B2510] text-white shadow-sm"
                              : "border-[#DFD3C5] bg-[#FAF6F0] text-[#4B2510] hover:bg-[#F3ECE2]"
                          }`}
                        >
                          <span className="block text-sm font-bold">{cat.title}</span>
                          <span
                            className={`mt-1 block text-xs leading-snug ${
                              partnerCategory === cat.id ? "text-amber-100" : "text-[#6E5645]"
                            }`}
                          >
                            {cat.desc}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2.5 block text-xs font-bold uppercase tracking-wider text-[#6E5645]">
                      Huquqiy shaklingiz *
                    </label>
                    <div className="grid grid-cols-3 gap-3">
                      {(["YaTT", "MChJ", "Oilaviy"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setEntityType(t)}
                          className={`rounded-2xl border px-3 py-3.5 text-sm font-bold transition cursor-pointer ${
                            entityType === t
                              ? "border-[#4B2510] bg-[#4B2510] text-white shadow-sm"
                              : "border-[#DFD3C5] bg-[#FAF6F0] text-[#4B2510] hover:bg-[#F3ECE2]"
                          }`}
                        >
                          {t === "YaTT" ? "YaTT" : t === "MChJ" ? "MChJ / XK" : "Oilaviy"}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* STEP 2: BUSINESS & LEGAL INFO */}
              {step === 2 && (
                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Brend / Qandolatxona nomi *
                      </label>
                      <input
                        type="text"
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Masalan: La Creme Patisserie"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Rasmiy Yuridik Nomi ({entityType}) *
                      </label>
                      <input
                        type="text"
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        placeholder={
                          entityType === "MChJ" ? '"Sweet Artisans" MChJ' : "YaTT Karimova Aziza"
                        }
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                      STIR (INN 9 ta raqam) yoki JSHSHIR (14 ta raqam) *
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      value={stirInn}
                      onChange={(e) => setStirInn(e.target.value.replace(/\D/g, "").slice(0, 14))}
                      placeholder="123456789"
                      className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Bank MFO (ixtiyoriy)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={mfo}
                        onChange={(e) => setMfo(e.target.value.replace(/\D/g, "").slice(0, 5))}
                        placeholder="00440"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Hisob raqam H/R (ixtiyoriy)
                      </label>
                      <input
                        type="text"
                        value={bankAccount}
                        onChange={(e) => setBankAccount(e.target.value.slice(0, 28))}
                        placeholder="20208000..."
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <p className="inline-flex items-center gap-1.5 text-xs text-emerald-700 font-medium">
                    <Lock className="h-3.5 w-3.5" />
                    Yuridik va bank ma&apos;lumotlaringiz serverda shifrlanib saqlanadi.
                  </p>
                </div>
              )}

              {/* STEP 3: CONTACT + REQUIRED INTERACTIVE MAPS */}
              {step === 3 && (
                <div className="space-y-5">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Mas&apos;ul shaxs (F.I.Sh.) *
                      </label>
                      <input
                        type="text"
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Ism Familiya"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Aloqa telefon raqami *
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+998 90 123 45 67"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                      Do&apos;kon / Ustaxona joylashuvi (Xaritadan belgilang) *
                    </label>
                    <RealInteractiveMap
                      latitude={latitude}
                      longitude={longitude}
                      onSelectLocation={handleMapSelect}
                      mode="pick"
                      title="Xaritadan aniq nuqtani tanlang"
                      heightClass="h-[300px]"
                    />
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      {latitude !== null && longitude !== null ? (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700">
                          <CheckCircle2 className="h-4 w-4" />
                          Lokatsiya belgilandi: {latitude.toFixed(5)}, {longitude.toFixed(5)}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 font-semibold text-amber-700">
                          <MapPin className="h-4 w-4" />
                          Xaritani bosing, qidiring yoki GPS tugmasini bosing
                        </span>
                      )}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                      Shahar, ko&apos;cha va mo&apos;ljal *
                    </label>
                    <input
                      type="text"
                      value={cityAddress}
                      onChange={(e) => setCityAddress(e.target.value)}
                      placeholder="Toshkent sh., Yunusobod 4-kvartal, 12-uy"
                      className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-3 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>
              )}

              {/* STEP 4: SPECIALTIES, NOTE & FINAL REVIEW */}
              {step === 4 && (
                <div className="space-y-5">
                  <div>
                    <label className="mb-2 block text-xs font-bold text-[#4B2510]">
                      Asosiy yo&apos;nalishlaringiz
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {SPECIALTY_OPTIONS.map((opt) => {
                        const selected = specialties.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleSpecialty(opt)}
                            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                              selected
                                ? "border-[#4B2510] bg-[#4B2510] text-white"
                                : "border-[#DFD3C5] bg-[#FAF6F0] text-[#5A4232] hover:bg-[#F1E9DF]"
                            }`}
                          >
                            {opt}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                      Qisqacha izoh (ixtiyoriy)
                    </label>
                    <textarea
                      rows={2}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Kunlik quvvatingiz, maxsus shartlar yoki qo'shimcha ma'lumot..."
                      className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                    />
                  </div>

                  {/* Clean Summary */}
                  <div className="rounded-2xl border border-[#E6DCD0] bg-[#FAF6F0] p-4 space-y-2 text-xs">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8E5B37]">
                      Tekshiruv (Yuborishdan oldin)
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2 text-[#3B2618]">
                      <div>
                        <span className="text-[#7D6655]">Telegram:</span>{" "}
                        <b>
                          {authUser?.telegramUsername
                            ? `@${authUser.telegramUsername}`
                            : authUser?.telegramId}
                        </b>
                      </div>
                      <div>
                        <span className="text-[#7D6655]">Turi:</span>{" "}
                        <b>
                          {partnerCategory} · {entityType}
                        </b>
                      </div>
                      <div>
                        <span className="text-[#7D6655]">Brend:</span> <b>{businessName}</b>
                      </div>
                      <div>
                        <span className="text-[#7D6655]">STIR:</span>{" "}
                        <b className="font-mono">{stirInn}</b>
                      </div>
                      <div>
                        <span className="text-[#7D6655]">Aloqa:</span>{" "}
                        <b>
                          {ownerName} · {phone}
                        </b>
                      </div>
                      <div>
                        <span className="text-[#7D6655]">Xarita:</span>{" "}
                        <b className="text-emerald-700">
                          {latitude !== null && longitude !== null
                            ? `${latitude.toFixed(4)}, ${longitude.toFixed(4)} ✓`
                            : "—"}
                        </b>
                      </div>
                    </div>
                    <p className="text-[#5A4232] pt-1 border-t border-[#E6DCD0]">
                      <span className="text-[#7D6655]">Manzil:</span> <b>{cityAddress}</b>
                    </p>
                  </div>

                  <p className="text-[11px] text-[#7D6655] leading-relaxed">
                    Ariza yuborish orqali siz{" "}
                    <a href="/offer" className="font-bold text-[#4B2510] underline">
                      Ommaviy oferta
                    </a>{" "}
                    va{" "}
                    <a href="/privacy" className="font-bold text-[#4B2510] underline">
                      Maxfiylik siyosati
                    </a>{" "}
                    shartlariga rozilik bildirasiz.
                  </p>
                </div>
              )}

              {(stepError || errorMsg) && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                  {stepError || errorMsg}
                </div>
              )}

              {/* Wizard Navigation Footer */}
              <div className="flex items-center justify-between gap-3 border-t border-[#EFE7DC] pt-5">
                {step > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStepError(null);
                      setErrorMsg(null);
                      setStep((prev) => Math.max(0, prev - 1) as WizardStep);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD3C5] bg-white px-4 py-2.5 text-xs font-bold text-[#4B2510] hover:bg-[#FAF6F0] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Ortga
                  </button>
                ) : (
                  <span className="text-xs text-[#8E735E]">1-qadam: Telegram tasdig&apos;i</span>
                )}

                {step < 4 ? (
                  <button
                    type="button"
                    onClick={validateAndNext}
                    disabled={step === 0 && !authUser}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#4B2510] px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#3A1B0A] disabled:opacity-45 cursor-pointer"
                  >
                    <span>Keyingi qadam</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={submitting}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-emerald-700 px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Store className="h-4 w-4" />
                    )}
                    <span>{submitting ? "Yuborilmoqda..." : "Arizani yuborish"}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Application Status Lookup */}
        <div
          id="holat-tekshirish"
          className="mt-6 rounded-2xl border border-[#E6DCD0] bg-white p-5"
        >
          <h3 className="text-sm font-bold text-[#23140B]">
            Yuborilgan ariza holatini tekshirish
          </h3>
          <form onSubmit={handleLookup} className="mt-3 flex gap-2">
            <input
              type="text"
              value={lookupCode}
              onChange={(e) => setLookupCode(e.target.value)}
              placeholder="Masalan: HMK-A1B2C3"
              className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2 text-sm font-mono uppercase text-[#23140B] focus:border-[#4B2510] focus:outline-none"
            />
            <button
              type="submit"
              disabled={lookupLoading}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#4B2510] px-4 py-2 text-xs font-bold text-white hover:bg-[#3A1B0A] disabled:opacity-60 cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" />
              Tekshirish
            </button>
          </form>
          {lookupError && <p className="mt-2 text-xs text-rose-600">{lookupError}</p>}
          {lookupResult && (
            <div className="mt-3 rounded-xl border border-[#E6DCD0] bg-[#FAF6F0] p-3 text-xs">
              <div className="flex items-center justify-between font-bold text-[#23140B]">
                <span>
                  {lookupResult.businessName} ({lookupResult.partnerCategory || "Hamkor"} ·{" "}
                  {lookupResult.entityType})
                </span>
                <span className="font-mono text-[#4B2510]">
                  {lookupResult.status === "approved"
                    ? "Tasdiqlandi ✓"
                    : lookupResult.status === "contacted"
                    ? "Bog'lanilmoqda"
                    : lookupResult.status === "rejected"
                    ? "Rad etildi"
                    : "Ko'rib chiqilmoqda"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#6E5645]">
                Kod: {lookupResult.applicationCode} • Sana:{" "}
                {new Date(lookupResult.createdAt).toLocaleDateString("uz-UZ")}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Compact Value Highlights */}
      <section id="imkoniyatlar" className="border-t border-[#E6DCD0] bg-white py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid gap-8 md:grid-cols-3">
            <div className="border-t-2 border-[#4B2510] pt-4">
              <div className="flex items-center gap-2 text-[#8E5B37]">
                <Sparkles className="h-4 w-4" />
                <span className="font-mono text-xs font-bold">01</span>
              </div>
              <h3 className="mt-2 text-base font-bold text-[#23140B]">
                AI Tort Arizalari va Tayyor Katalog
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5A4232]">
                Mijozlar AI studiyada tort tanlab ariza yuboradi, siz o&apos;zingizning real narx va
                vaqtingizni taklif qilasiz.
              </p>
            </div>

            <div className="border-t-2 border-[#4B2510] pt-4">
              <div className="flex items-center gap-2 text-[#8E5B37]">
                <FileCheck2 className="h-4 w-4" />
                <span className="font-mono text-xs font-bold">02</span>
              </div>
              <h3 className="mt-2 text-base font-bold text-[#23140B]">
                Rasmiy QR Chek va Xarita ko&apos;rinishi
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5A4232]">
                Xaritada belgilangan manzilingiz mijozlarga yetkazib berish va olib ketishda aniq
                ko&apos;rinadi.
              </p>
            </div>

            <div className="border-t-2 border-[#4B2510] pt-4">
              <div className="flex items-center gap-2 text-[#8E5B37]">
                <ShieldCheck className="h-4 w-4" />
                <span className="font-mono text-xs font-bold">03</span>
              </div>
              <h3 className="mt-2 text-base font-bold text-[#23140B]">
                Telegram Bot Orqali Tezkor Holat
              </h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#5A4232]">
                Arizangiz tasdiqlangan zahoti himoyalangan kabinet havolasi va login-parol Telegram
                botingizga boradi.
              </p>
            </div>
          </div>

          <div className="mt-8 grid gap-4 rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0] p-5 sm:grid-cols-3 text-xs text-[#5A4232]">
            <div className="flex items-center gap-2.5">
              <TrendingUp className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>24/7 Telegram va Web buyurtmalar</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Building2 className="h-4 w-4 text-[#4B2510] shrink-0" />
              <span>Alohida himoyalangan hamkor kabineti</span>
            </div>
            <div className="flex items-center gap-2.5">
              <Lock className="h-4 w-4 text-emerald-700 shrink-0" />
              <span>2FA OTP himoya va shifrlangan hujjatlar</span>
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E6DCD0] bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#6E5645] sm:px-6">
          <span>
            © {new Date().getFullYear()} SweetMarket. O&apos;zbekiston qandolatxonalar ekotizimi.
          </span>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="/privacy"
              className="font-semibold text-[#5A4232] hover:text-[#4B2510] hover:underline"
            >
              Maxfiylik siyosati
            </a>
            <a
              href="/offer"
              className="font-semibold text-[#5A4232] hover:text-[#4B2510] hover:underline"
            >
              Ommaviy oferta
            </a>
            <a href="/" className="font-semibold text-[#4B2510] hover:underline">
              SweetMarket Do&apos;koniga o&apos;tish
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PartnerApplyPage;
