import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  CheckCircle2,
  Copy,
  FileCheck2,
  Lock,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
} from "lucide-react";

const SPECIALTY_OPTIONS = [
  "Tug'ilgan kun tortlari",
  "Bento tortlar",
  "To'y va tantana tortlari",
  "Pirojniy va desertlar",
  "Shokolad va sovg'a to'plamlari",
  "Shakarssiz / parhez shirinliklar",
];

export const PartnerApplyPage: React.FC<{ onBackToMarket?: () => void }> = ({
  onBackToMarket,
}) => {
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
  const [telegramUsername, setTelegramUsername] = useState("");
  const [cityAddress, setCityAddress] = useState("");
  const [description, setDescription] = useState("");
  const [specialties, setSpecialties] = useState<string[]>(["Tug'ilgan kun tortlari"]);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedCode, setSubmittedCode] = useState<string | null>(null);
  const [submittedBrand, setSubmittedBrand] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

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

  // Dynamic SEO Head Sync for /hamkor-bolish
  useEffect(() => {
    const prevTitle = document.title;
    document.title =
      "Hamkor bo'ling — Pishiriqchilar, Restoranlar va Qandolat Sexlari | SweetMarket";

    const canonicalHref = `${window.location.origin}/hamkor-bolish`;
    let canonical = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = canonicalHref;

    const metaDesc = document.querySelector('meta[name="description"]');
    const prevDesc = metaDesc?.getAttribute("content") || "";
    const applyDesc =
      "SweetMarket hamkori bo'ling: pishiriqchilar, restoranlar va qandolat sexlari uchun AI tort buyurtmalari, rasmiy QR cheklar va himoyalangan kabinet.";
    if (metaDesc) {
      metaDesc.setAttribute("content", applyDesc);
    }

    let ogUrl = document.querySelector('meta[property="og:url"]') as HTMLMetaElement | null;
    if (!ogUrl) {
      ogUrl = document.createElement("meta");
      ogUrl.setAttribute("property", "og:url");
      document.head.appendChild(ogUrl);
    }
    ogUrl.setAttribute("content", window.location.origin + window.location.pathname);

    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute("content", document.title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute("content", applyDesc);

    const faqScript = document.createElement("script");
    faqScript.type = "application/ld+json";
    faqScript.id = "partner-apply-jsonld";
    faqScript.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "SweetMarket hamkori bo'lish uchun YaTT yoki MChJ hujjatlari himoyalanganmi?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Ha. Barcha YaTT / MChJ, STIR (INN), bank MFO va hisob raqamlari bazaga AES-256-GCM shifrlash algoritmi bilan yoziladi va faqat vakolatli administrator tasdig'idan so'ng rasmiy cheklarda qo'llaniladi.",
          },
        },
        {
          "@type": "Question",
          name: "Ariza tasdiqlangandan keyin hamkor kabineti qanday beriladi?",
          acceptedAnswer: {
            "@type": "Answer",
            text: "Administrator arizani tekshirib tasdiqlagan zahoti sizning brendingiz uchun maxsus himoyalangan aralash havola, login va parol avtomatik yaratiladi hamda Telegram orqali yuboriladi.",
          },
        },
      ],
    });
    document.head.appendChild(faqScript);

    return () => {
      document.title = prevTitle;
      if (metaDesc && prevDesc) metaDesc.setAttribute("content", prevDesc);
      document.getElementById("partner-apply-jsonld")?.remove();
    };
  }, []);

  const toggleSpecialty = (item: string) => {
    setSpecialties((prev) =>
      prev.includes(item) ? prev.filter((x) => x !== item) : prev.length < 6 ? [...prev, item] : prev
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/partner-applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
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
          telegramUsername: telegramUsername.trim(),
          cityAddress: cityAddress.trim(),
          description: description.trim(),
          specialties,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Arizani yuborishda xatolik yuz berdi.");
      }
      setSubmittedCode(data.applicationCode);
      setSubmittedBrand(data.businessName);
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

  return (
    <div className="min-h-screen bg-[#FAF6F0] text-[#23140B] selection:bg-[#4B2510] selection:text-white">
      {/* Clean 3-zone top bar */}
      <header className="sticky top-0 z-30 border-b border-[#E6DCD0] bg-[#FAF6F0]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <a
            href="/"
            onClick={(e) => {
              if (onBackToMarket) {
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
                Hamkorlik Platformasi
              </span>
            </div>
          </a>

          <nav className="hidden items-center gap-7 text-sm font-semibold text-[#5A4232] md:flex">
            <a href="#imkoniyatlar" className="hover:text-[#4B2510]">
              Imkoniyatlar
            </a>
            <a href="#kabinet-demo" className="hover:text-[#4B2510]">
              Kabinet ko'rinishi
            </a>
            <a href="#holat-tekshirish" className="hover:text-[#4B2510]">
              Ariza holati
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <a
              href="/"
              onClick={(e) => {
                if (onBackToMarket) {
                  e.preventDefault();
                  onBackToMarket();
                }
              }}
              className="hidden items-center gap-1.5 rounded-xl border border-[#DFD3C5] bg-white px-3.5 py-2 text-xs font-bold text-[#4B2510] hover:bg-[#F5EFE6] sm:inline-flex"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Bozorga qaytish
            </a>
            <button
              type="button"
              onClick={scrollToForm}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#4B2510] px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-[#3A1B0A]"
            >
              Ariza yuborish
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero Section */}
      <section className="mx-auto max-w-6xl px-4 pb-12 pt-10 sm:px-6 lg:pt-16">
        <div className="grid items-center gap-10 lg:grid-cols-12">
          <div className="lg:col-span-6">
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.16em] text-[#8E5B37]">
              Pishiriqchilar, Restoranlar va Qandolat Sexlari uchun
            </p>
            <h1
              className="text-4xl font-bold leading-[1.08] tracking-tight text-[#23140B] sm:text-5xl"
              style={{ fontFamily: "'Fraunces', serif" }}
            >
              Pishiriqchilik, restoran va sex biznesingizni savdoga ulang
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-[#5A4232]">
              SweetMarket orqali uy pishiriqchilari, restoran va kafelar hamda qandolat sexlari
              (sexchilar) tayyor mahsulot sotuvi, mijozlar AI studiyada yaratgan tort buyurtmalari
              va QR-kodli rasmiy cheklarni bitta himoyalangan kabinetda boshqaradi.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={scrollToForm}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#4B2510] px-6 py-3.5 text-sm font-bold text-white shadow-md hover:bg-[#361A0B]"
              >
                Hamkorlikka ariza topshirish
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href="#kabinet-demo"
                className="inline-flex items-center gap-2 rounded-2xl border border-[#D8CBB8] bg-white px-5 py-3.5 text-sm font-bold text-[#4B2510] hover:bg-[#F5EFE6]"
              >
                Kabinet imkoniyatlari
              </a>
            </div>

            <div className="mt-8 grid grid-cols-3 gap-4 border-t border-[#E6DCD0] pt-6">
              <div>
                <p className="text-2xl font-bold tabular-nums text-[#4B2510]">24/7</p>
                <p className="mt-0.5 text-xs text-[#6E5645]">Telegram va Web buyurtmalar</p>
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums text-[#4B2510]">AES-256</p>
                <p className="mt-0.5 text-xs text-[#6E5645]">Shifrlangan YaTT / MChJ</p>
              </div>
              <div>
                <p className="text-2xl font-bold tabular-nums text-[#4B2510]">QR Chek</p>
                <p className="mt-0.5 text-xs text-[#6E5645]">Shaffof fiskal hisob</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-3xl border border-[#E6DCD0] bg-white p-2.5 shadow-lg">
              <img
                src="/src/assets/images/hero_partner_bakery_1796641045470.jpg"
                alt="SweetMarket hamkor qandolatxona ustaxonasi"
                className="aspect-[16/10] w-full rounded-2xl object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-3 text-xs text-[#5A4232]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[#4B2510]">
                  <BadgeCheck className="h-4 w-4 text-emerald-600" />
                  Tasdiqlangan hamkorlar belgisiga (✓) ega bo'ling
                </span>
                <span className="font-mono text-[11px] text-[#8E735E]">
                  Avtomatik kabinet • 2FA OTP
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 3 Core Outcomes (Numbered Editorial Steps — No Card Grid Clutter) */}
      <section id="imkoniyatlar" className="border-y border-[#E6DCD0] bg-white py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-10 max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#8E5B37]">
              Nega SweetMarket?
            </p>
            <h2
              className="mt-2 text-2xl font-bold text-[#23140B] sm:text-3xl"
              style={{ fontFamily: "'Fraunces', serif" }}
            >
              Har bir buyurtma qonuniy, tezkor va shaffof tizimda aylanadi
            </h2>
          </div>

          <div className="grid gap-8 md:grid-cols-3">
            <div className="border-t-2 border-[#4B2510] pt-5">
              <span className="font-mono text-xs font-bold text-[#8E5B37]">01.</span>
              <h3 className="mt-2 text-lg font-bold text-[#23140B]">
                AI Tort Arizalari va Tayyor Katalog
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5A4232]">
                Mijozlar AI studiyada tort o'lchami, ta'mi va ustki yozuvini tanlab ariza yuboradi.
                Siz o'zingizning real narx va tayyorlash vaqtingizni taklif qilasiz.
              </p>
            </div>

            <div className="border-t-2 border-[#4B2510] pt-5">
              <span className="font-mono text-xs font-bold text-[#8E5B37]">02.</span>
              <h3 className="mt-2 text-lg font-bold text-[#23140B]">
                Rasmiy QR Chek va Adolatli Taqsimot
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5A4232]">
                Har bir buyurtmada YaTT / MChJ STIR, QQS stavkasi, platforma haqi va hamkor sof
                ulushi aniq hisoblanib, QR-kodli PDF chek shakllanadi.
              </p>
            </div>

            <div className="border-t-2 border-[#4B2510] pt-5">
              <span className="font-mono text-xs font-bold text-[#8E5B37]">03.</span>
              <h3 className="mt-2 text-lg font-bold text-[#23140B]">
                Shifrlangan Profil va Himoyalangan Havola
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5A4232]">
                Tasdiqlangan hamkorlar aralash himoyali maxsus portal havolasi, Telegram OTP 2FA va
                parolni mustaqil tiklash imkoniyatiga ega bo'ladi.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Partner Kabinet Preview Demo */}
      <section id="kabinet-demo" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="rounded-3xl border border-[#DFD3C5] bg-white p-6 shadow-sm sm:p-10">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#EFE7DC] pb-6">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#8E5B37]">
                Kabinet Demo Ko'rinishi
              </p>
              <h2
                className="mt-1.5 text-2xl font-bold text-[#23140B]"
                style={{ fontFamily: "'Fraunces', serif" }}
              >
                Tasdiqlangandan so'ng sizga beriladigan ishchi muhit
              </h2>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-[#FAF6F0] px-3 py-1.5 text-xs font-semibold text-[#4B2510]">
              <Lock className="h-3.5 w-3.5 text-emerald-700" />
              Misol: /partner/bosh-qandolat-a9f2c1
            </span>
          </div>

          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0] p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#6E5645]">
                <span>Yangi AI Buyurtma</span>
                <Sparkles className="h-4 w-4 text-amber-600" />
              </div>
              <p className="mt-3 text-base font-bold text-[#23140B]">
                1 qavatli Shokoladli tort (12×35 sm)
              </p>
              <p className="mt-1 text-xs text-[#5A4232]">
                Yozuv: "Tug'ilgan kuning bilan!" • Oq krem
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-[#E6DCD0] pt-3 text-xs">
                <span className="font-semibold text-[#5A4232]">Hamkor narxi:</span>
                <span className="font-mono font-bold tabular-nums text-[#4B2510]">
                  320 000 so'm
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0] p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#6E5645]">
                <span>Rasmiy Fiskal Chek</span>
                <FileCheck2 className="h-4 w-4 text-[#4B2510]" />
              </div>
              <p className="mt-3 text-base font-bold text-[#23140B]">PDF + OFD QR-kod</p>
              <p className="mt-1 text-xs text-[#5A4232]">
                YaTT / MChJ nomi, STIR (INN), bank MFO va elektron imzo bilan.
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-[#E6DCD0] pt-3 text-xs">
                <span className="font-semibold text-[#5A4232]">Hamkor sof ulushi:</span>
                <span className="font-mono font-bold tabular-nums text-emerald-700">
                  100% mahsulot
                </span>
              </div>
            </div>

            <div className="rounded-2xl border border-[#EFE7DC] bg-[#FAF6F0] p-5">
              <div className="flex items-center justify-between text-xs font-bold text-[#6E5645]">
                <span>Savdo O'sishi</span>
                <TrendingUp className="h-4 w-4 text-emerald-600" />
              </div>
              <p className="mt-3 text-base font-bold text-[#23140B]">
                Tug'ilgan kun eslatmalari orqali
              </p>
              <p className="mt-1 text-xs text-[#5A4232]">
                Telegram bot mijozlarga yaqinlarining tug'ilgan kunini eslatib, do'koningizga
                yo'naltiradi.
              </p>
              <div className="mt-4 flex items-center justify-between border-t border-[#E6DCD0] pt-3 text-xs">
                <span className="font-semibold text-[#5A4232]">Himoya:</span>
                <span className="font-mono font-bold text-[#4B2510]">Telegram + TOTP 2FA</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Partner Onboarding Form Section */}
      <section id="hamkor-ariza-form" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-[#8E5B37]">
              Hamkorlik Arizasi
            </p>
            <h2
              className="mt-2 text-3xl font-bold text-[#23140B]"
              style={{ fontFamily: "'Fraunces', serif" }}
            >
              Faqat asosiy ma'lumotlarni to'ldiring
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#5A4232]">
              Arizangiz yuborilishi bilan administratorimizga Telegram bot orqali xabar boradi va
              biz siz bilan bog'lanamiz. Tasdiqlangach, sizga himoyalangan kabinet havolasi va
              kirish ma'lumotlari taqdim etiladi.
            </p>

            <div className="mt-6 space-y-3 rounded-2xl border border-[#E6DCD0] bg-white p-5">
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
                <div>
                  <p className="text-sm font-bold text-[#23140B]">
                    YaTT / MChJ Ma'lumotlari Shifrlanadi
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#5A4232]">
                    Yuridik nom, STIR (INN), bank MFO, hisob raqami va aloqa raqamingiz serverda
                    AES-256-GCM algoritmi bilan shifrlab saqlanadi.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 border-t border-[#F0E8DE] pt-3">
                <Building2 className="mt-0.5 h-5 w-5 shrink-0 text-[#4B2510]" />
                <div>
                  <p className="text-sm font-bold text-[#23140B]">
                    Alohida Himoyalangan Havola
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-[#5A4232]">
                    Hamkor kabinetingiz mijozlar sahifasidan alohida, taxmin qilib bo'lmaydigan
                    aralash havola ko'rinishida yaratiladi.
                  </p>
                </div>
              </div>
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
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-[#4B2510] px-4 py-2 text-xs font-bold text-white hover:bg-[#3A1B0A] disabled:opacity-60"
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
          </div>

          <div className="lg:col-span-7">
            <div className="rounded-3xl border border-[#DFD3C5] bg-white p-6 shadow-sm sm:p-8">
              {submittedCode ? (
                <div className="py-6 text-center">
                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
                    <CheckCircle2 className="h-8 w-8" />
                  </div>
                  <h3
                    className="mt-4 text-2xl font-bold text-[#23140B]"
                    style={{ fontFamily: "'Fraunces', serif" }}
                  >
                    Arizangiz muvaffaqiyatli yuborildi!
                  </h3>
                  <p className="mx-auto mt-2 max-w-md text-sm text-[#5A4232]">
                    <b>{submittedBrand}</b> uchun hamkorlik arizangiz Telegram bot orqali
                    administratorga yetkazildi va YaTT/MChJ ma'lumotlaringiz AES-256 bilan
                    shifrlandi. Tez orada siz bilan bog'lanamiz.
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
                      className="mt-2 inline-flex items-center gap-1.5 text-xs font-bold text-[#4B2510] hover:underline"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      {copiedCode ? "Nusxa olindi ✓" : "Kodni nusxalash"}
                    </button>
                  </div>

                  <div className="mt-6 flex flex-wrap justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedCode(null);
                        setBusinessName("");
                        setLegalName("");
                        setStirInn("");
                        setMfo("");
                        setBankAccount("");
                      }}
                      className="rounded-xl border border-[#DFD3C5] px-4 py-2.5 text-xs font-bold text-[#4B2510] hover:bg-[#FAF6F0]"
                    >
                      Yangi ariza topshirish
                    </button>
                    <a
                      href="/"
                      className="rounded-xl bg-[#4B2510] px-5 py-2.5 text-xs font-bold text-white hover:bg-[#3A1B0A]"
                    >
                      SweetMarket sahifasiga o'tish
                    </a>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-5">
                  <div>
                    <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#6E5645]">
                      Hamkor yo&apos;nalishi (Kim sifatida qo&apos;shilasiz?) *
                    </label>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
                          title: "Qandolat sexi (Sexchi)",
                          desc: "Qandolat sexi va ishlab chiqarish",
                        },
                      ].map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setPartnerCategory(cat.id)}
                          className={`rounded-xl border p-3 text-left transition ${
                            partnerCategory === cat.id
                              ? "border-[#4B2510] bg-[#4B2510] text-white"
                              : "border-[#DFD3C5] bg-[#FAF6F0] text-[#4B2510] hover:bg-[#F3ECE2]"
                          }`}
                        >
                          <span className="block text-xs font-bold">{cat.title}</span>
                          <span
                            className={`mt-0.5 block text-[10.5px] leading-snug ${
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
                    <label className="mb-2 block text-xs font-bold uppercase tracking-wider text-[#6E5645]">
                      Huquqiy shakl (YaTT / MChJ)
                    </label>
                    <div className="grid grid-cols-3 gap-2.5">
                      {(["YaTT", "MChJ", "Oilaviy"] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setEntityType(t)}
                          className={`rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                            entityType === t
                              ? "border-[#4B2510] bg-[#4B2510] text-white"
                              : "border-[#DFD3C5] bg-[#FAF6F0] text-[#4B2510] hover:bg-[#F3ECE2]"
                          }`}
                        >
                          {t === "YaTT"
                            ? "YaTT"
                            : t === "MChJ"
                            ? "MChJ / XK"
                            : "Oilaviy korxona"}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Brend / Qandolatxona nomi *
                      </label>
                      <input
                        type="text"
                        required
                        value={businessName}
                        onChange={(e) => setBusinessName(e.target.value)}
                        placeholder="Masalan: La Creme Patisserie"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Rasmiy Yuridik Nomi ({entityType}) *
                      </label>
                      <input
                        type="text"
                        required
                        value={legalName}
                        onChange={(e) => setLegalName(e.target.value)}
                        placeholder={
                          entityType === "MChJ"
                            ? '"Sweet Artisans" MChJ'
                            : "YaTT Karimova Aziza"
                        }
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        STIR (INN 9 yoki 14 raqam) *
                      </label>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        value={stirInn}
                        onChange={(e) => setStirInn(e.target.value.replace(/\D/g, "").slice(0, 14))}
                        placeholder="123456789"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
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
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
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
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Mas'ul shaxs (F.I.Sh.) *
                      </label>
                      <input
                        type="text"
                        required
                        value={ownerName}
                        onChange={(e) => setOwnerName(e.target.value)}
                        placeholder="Ism Familiya"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Aloqa telefon raqami *
                      </label>
                      <input
                        type="tel"
                        required
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+998 90 123 45 67"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 font-mono text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Telegram @username (bog'lanish uchun)
                      </label>
                      <input
                        type="text"
                        value={telegramUsername}
                        onChange={(e) => setTelegramUsername(e.target.value)}
                        placeholder="@qandolat_admin"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                        Shahar va do'kon manzili *
                      </label>
                      <input
                        type="text"
                        required
                        value={cityAddress}
                        onChange={(e) => setCityAddress(e.target.value)}
                        placeholder="Toshkent sh., Yunusobod 4-kvartal"
                        className="w-full rounded-xl border border-[#DFD3C5] bg-[#FAF6F0] px-3.5 py-2.5 text-sm text-[#23140B] focus:border-[#4B2510] focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold text-[#4B2510]">
                      Asosiy yo'nalishlar
                    </label>
                    <div className="flex flex-wrap gap-2">
                      {SPECIALTY_OPTIONS.map((opt) => {
                        const selected = specialties.includes(opt);
                        return (
                          <button
                            key={opt}
                            type="button"
                            onClick={() => toggleSpecialty(opt)}
                            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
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

                  {errorMsg && (
                    <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-700">
                      {errorMsg}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#EFE7DC] pt-4">
                    <div className="space-y-1 text-xs text-[#6E5645]">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-emerald-700" />
                        AES-256-GCM himoyasi bilan yuboriladi
                      </span>
                      <p className="text-[11px] text-[#7D6655]">
                        Ariza yuborish orqali siz{" "}
                        <a href="/offer" target="_blank" rel="noreferrer" className="font-bold text-[#4B2510] underline">
                          Ommaviy oferta
                        </a>{" "}
                        va{" "}
                        <a href="/privacy" target="_blank" rel="noreferrer" className="font-bold text-[#4B2510] underline">
                          Maxfiylik siyosati
                        </a>{" "}
                        shartlariga rozilik bildirasiz.
                      </p>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="inline-flex min-h-[44px] items-center gap-2 rounded-2xl bg-[#4B2510] px-6 py-3 text-sm font-bold text-white shadow-sm hover:bg-[#3A1B0A] disabled:opacity-60"
                    >
                      <Store className="h-4 w-4" />
                      {submitting ? "Shifrlanib yuborilmoqda..." : "Arizani yuborish"}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E6DCD0] bg-white py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-[#6E5645] sm:px-6">
          <span>© {new Date().getFullYear()} SweetMarket. O'zbekiston qandolatxonalar ekotizimi.</span>
          <div className="flex flex-wrap items-center gap-4">
            <a href="/privacy" className="font-semibold text-[#5A4232] hover:text-[#4B2510] hover:underline">
              Maxfiylik siyosati
            </a>
            <a href="/offer" className="font-semibold text-[#5A4232] hover:text-[#4B2510] hover:underline">
              Ommaviy oferta
            </a>
            <a href="/" className="font-semibold text-[#4B2510] hover:underline">
              SweetMarket Do'koniga o'tish
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PartnerApplyPage;
