import type { PitchDeckContact, PitchDeckSnapshot, PitchSlide } from "../types/pitchDeck";

export const DEFAULT_DECK_CONTACT: PitchDeckContact = {
  websiteUrl: "https://www.sweetmarket.uz",
  partnerUrl: "https://seller.sweetmarket.uz",
  cabinetUrl: "https://my.sweetmarket.uz",
  companyName: "Wentric",
  founderName: "Sardor Tuyg'unov",
  phone: "+998 71 200 45 45",
  email: "mr1sardor0130@gmail.com",
  telegramHandle: "@sweetmarket_uz",
  telegramUrl: "https://t.me/sweetmarket_uz",
  instagramUrl: "",
  address: "Toshkent, O'zbekiston",
  workingHours: "Har kuni 08:00 – 23:00",
};

/**
 * 12 unique, non-repeating 16:9 editorial backdrops matched 1-to-1 to the 12 startup pitch slides.
 */
export const DECK_BACKDROP_PRESETS: Array<{
  id: string;
  label: string;
  url: string;
}> = [
  {
    id: "hero_patisserie",
    label: "01 · Muqova — Shokolad atelyesi",
    url: "/src/assets/images/deck_hero_patisserie_1797844510702.jpg",
  },
  {
    id: "problem_seamless",
    label: "02 · Muammo — Tarqoq buyurtma qutisi",
    url: "/src/assets/images/deck_problem_seamless_1797849948340.jpg",
  },
  {
    id: "ai_cake_studio",
    label: "03 · Yechim — AI Tort studiyasi",
    url: "/src/assets/images/deck_ai_cake_studio_1797844511248.jpg",
  },
  {
    id: "competitors_city",
    label: "04 · Nega hozir — Toshkent shoh ko'chasi",
    url: "/src/assets/images/deck_competitors_city_1797883848349.jpg",
  },
  {
    id: "market_cityscape",
    label: "05 · Bozor — Toshkent panoramasi",
    url: "/src/assets/images/deck_market_cityscape_1797844512207.jpg",
  },
  {
    id: "onboarding_prep",
    label: "06 · Mahsulot va traction — Ustaxona",
    url: "/src/assets/images/deck_onboarding_prep_1797845334048.jpg",
  },
  {
    id: "catalog_macarons",
    label: "07 · Biznes model — Premium desertlar",
    url: "/src/assets/images/deck_catalog_macarons_1797845335897.jpg",
  },
  {
    id: "launch_delivery",
    label: "08 · Go-To-Market — Sovg'a va yetkazish",
    url: "/src/assets/images/deck_launch_delivery_1797845333681.jpg",
  },
  {
    id: "quality_craft",
    label: "09 · Raqobat — Ganash va sifat",
    url: "/src/assets/images/deck_quality_craft_1797845334383.jpg",
  },
  {
    id: "growth_abstract",
    label: "10 · Prognoz — Arxitektura va o'sish",
    url: "/src/assets/images/deck_growth_abstract_1797844512512.jpg",
  },
  {
    id: "roadmap_tashkent",
    label: "11 · Jamoa — Toshkent boshqaruv ofisi",
    url: "/src/assets/images/deck_roadmap_tashkent_1797845335661.jpg",
  },
  {
    id: "budget_executive",
    label: "12 · The Ask ($50 000) — Investitsiya",
    url: "/src/assets/images/deck_budget_executive_1797883832297.jpg",
  },
  {
    id: "partner_bakery",
    label: "Qo'shimcha — Butik qandolatxona",
    url: "/src/assets/images/deck_partner_bakery_1797845333049.jpg",
  },
];

export function formatMoneyCompact(amount: number): string {
  const n = Number(amount || 0);
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(2)} mlrd so'm`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)} mln so'm`;
  if (n >= 1_000) return `${Math.round(n / 1_000).toLocaleString("ru-RU")} ming so'm`;
  return `${Math.round(n).toLocaleString("ru-RU")} so'm`;
}

export function formatMoneyFull(amount: number): string {
  return `${Math.round(Number(amount || 0)).toLocaleString("ru-RU")} so'm`;
}

export function formatNumber(val: number): string {
  return Math.round(Number(val || 0)).toLocaleString("ru-RU");
}

function formatUzMonthYear(iso: string): string {
  const months = [
    "Yanvar",
    "Fevral",
    "Mart",
    "Aprel",
    "May",
    "Iyun",
    "Iyul",
    "Avgust",
    "Sentyabr",
    "Oktyabr",
    "Noyabr",
    "Dekabr",
  ];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "2026";
  return `${months[d.getMonth()]} ${d.getFullYear()}`;
}

export function formatContactLine(contact?: PitchDeckContact): string {
  const c = contact || DEFAULT_DECK_CONTACT;
  const parts = [
    c.websiteUrl.replace(/^https?:\/\//i, ""),
    c.phone,
    c.telegramHandle,
    c.email,
  ].filter(Boolean);
  return parts.join("  ·  ");
}

/**
 * 12-slide Sequoia / YC Startup Pitch Deck:
 * 01 Cover -> 02 Problem -> 03 Solution -> 04 Why Now -> 05 Market Size (TAM/SAM/SOM) ->
 * 06 Product & Traction -> 07 Business Model -> 08 Go-To-Market -> 09 Competition & Moat ->
 * 10 3-Year Financials -> 11 Team -> 12 The Ask ($50,000 / 12-Month Budget & Contact)
 */
export function buildDefaultExecutiveSlides(snapshot: PitchDeckSnapshot): PitchSlide[] {
  const storeName = snapshot.storeName || "SweetMarket";
  const periodLabel = formatUzMonthYear(snapshot.generatedAt);
  const f = snapshot.financials;
  const m = snapshot.marketplace;
  const c = snapshot.customers;
  const org = snapshot.organization;
  const contact = snapshot.contact || DEFAULT_DECK_CONTACT;

  const isPreLaunch = f.totalOrders < 10 || f.totalRevenue < 500_000;
  const commissionRate = 0.1;
  const effectiveAov = f.avgOrderValue >= 50_000 ? f.avgOrderValue : 240_000;
  const commissionPerOrder = Math.round(effectiveAov * commissionRate);

  const activePartners = m.activeRestaurants;
  const verifiedPartners = m.verifiedRestaurants;
  const totalPipeline = m.activeRestaurants + m.pendingApplications + m.approvedApplications;

  // 12-month GTM launch ramp (6 two-month stages)
  const launchStages = [
    { label: "1–2 oy", partners: 25, orders: 180 },
    { label: "3–4 oy", partners: 45, orders: 520 },
    { label: "5–6 oy", partners: 75, orders: 1_100 },
    { label: "7–8 oy", partners: 110, orders: 1_850 },
    { label: "9–10 oy", partners: 150, orders: 2_700 },
    { label: "11–12 oy", partners: 200, orders: 3_900 },
  ].map((st) => ({
    ...st,
    gmv: st.orders * effectiveAov,
  }));

  const launchYear1Orders = launchStages.reduce((s, x) => s + x.orders, 0);
  const launchYear1Gmv = launchYear1Orders * effectiveAov;

  const forecastYear1Orders = isPreLaunch
    ? launchYear1Orders
    : Math.max(Math.round((f.totalOrders / 3) * 12), launchYear1Orders);
  const forecastYear2Orders = isPreLaunch ? 40_000 : Math.round(forecastYear1Orders * 3.6);
  const forecastYear3Orders = isPreLaunch ? 120_000 : Math.round(forecastYear2Orders * 2.8);

  const forecastYear1Gmv = forecastYear1Orders * effectiveAov;
  const forecastYear2Gmv = forecastYear2Orders * effectiveAov;
  const forecastYear3Gmv = forecastYear3Orders * effectiveAov;

  return [
    // 01 · COVER
    {
      id: "slide-cover",
      sectionLabel: "01 · Pitch Deck",
      title: storeName,
      subtitle: "O'zbekistonning birinchi AI-yordamli qandolat marketpleysi.",
      layout: "cover",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[0].url,
      overlayOpacity: 0.34,
      metrics: [
        { label: "Bosqich", value: "Pre-Seed · MVP" },
        { label: "So'ralayotgan investitsiya", value: "$50,000" },
        { label: "Bozor (TAM)", value: "$820 mln" },
        { label: "Rasmiy sayt", value: contact.websiteUrl.replace(/^https?:\/\//i, "") },
      ],
      bullets: [],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: `Kirish (15 soniya): ${storeName} — qandolat sexlari, pishiriqchilar va mijozlarni AI dizayn orqali birlashtiruvchi marketpleys.`,
      status: "tayyor",
      elements: [],
    },

    // 02 · PROBLEM
    {
      id: "slide-problem",
      sectionLabel: "02 · Muammo",
      title: "Tort buyurtmasi hanuz tarqoq va ishonchsiz",
      subtitle: "O'zbekistonda bayram va individual shirinliklar bozori raqamlashtirilmagan.",
      layout: "bullets",
      theme: "cocoa",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[1].url,
      overlayOpacity: 0.42,
      metrics: [],
      bullets: [
        "Mijoz: Instagram DM da narx va muddatni so'rab soatlab vaqt yo'qotadi.",
        "Individual tort: yozishmada tushuntirilgan dizayn ko'pincha xato tayyorlanadi.",
        "Sexlar (~55% bozor): buyurtma hisobi, QR chek va mijozlar bazasi (CRM) yo'q.",
        "Agregatlar: Yandex va Uzum nozik tort logistikasi va oldindan bron uchun mos emas.",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Euromonitor: O'zbekiston qandolat bozorining 55%+ qismi mustaqil va kichik sexlar qo'lida.",
      status: "tayyor",
      elements: [],
    },

    // 03 · SOLUTION
    {
      id: "slide-solution",
      sectionLabel: "03 · Yechim",
      title: "AI eskizdan tayyor tortgacha — yagona platformada",
      subtitle: "Mijoz, pishiriqchi va restoran uchun to'liq ishlaydigan ekotizim.",
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[2].url,
      overlayOpacity: 0.46,
      metrics: [
        { label: "Yagona vitrina", value: "sweetmarket.uz", note: "Qidiruv va xarita" },
        { label: "AI Tort Studiyasi", value: "Eskiz → Narx", note: "Tender takliflari" },
        { label: "Hamkor kabineti", value: "my.sweetmarket.uz", note: "CRM va shaxsiy domen" },
        { label: "Onboarding", value: "seller.sweetmarket.uz", note: "5 daqiqada ariza" },
      ],
      bullets: [
        "Mijoz AI da tort eskizini chizadi va tasdiqlangan sexlardan aniq narx oladi.",
        "Hamkor buyurtma, narx, yetkazish vaqtini va shaxsiy domenini o'zi boshqaradi.",
        "Telegram auth, Google Maps manzil, TolovGo va QR chek tizimga ulangan.",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Asosiy farq: oddiy vitrina emas, balki AI dizayn + tender + hamkor CRM.",
      status: "tayyor",
      elements: [],
    },

    // 04 · WHY NOW?
    {
      id: "slide-why-now",
      sectionLabel: "04 · Nega hozir?",
      title: "2026 — O'zbekistonda bozor ochilgan lahza",
      subtitle: "Raqobat qayta taqsimlanmoqda, raqamli xarid esa rekord tezlikda o'smoqda.",
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[3].url,
      overlayOpacity: 0.50,
      metrics: [
        { label: "Wolt chiqdi", value: "5-mart 2026", note: "O'zbekiston bozoridan" },
        { label: "Internet qamrovi", value: "88%", note: "Onlayn buyurtma o'smoqda" },
        { label: "Yosh auditoriya", value: "60%", note: "30 yoshdan kichik aholi" },
        { label: "E-commerce ulushi", value: "4,6% → 10%+", note: "Ikki barobar o'sish" },
      ],
      bullets: [
        "Wolt 2026-yil 5-martda O'zbekistonni tark etdi; Express24 Yandex Eats ga qo'shildi.",
        "Kichik qandolat sexlari uchun mustaqil, adolatli komissiyali bozor o'rni bo'sh qoldi.",
        "Generativ AI yordamida individual tort dizaynini soniyalarda yaratish endi arzon va tezkor.",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Investor savoli: 'Nega 3 yil oldin emas?' Javob: bozor konsolidatsiyasi, 88% internet va arzon AI.",
      status: "tayyor",
      elements: [],
    },

    // 05 · MARKET SIZE (TAM / SAM / SOM)
    {
      id: "slide-market",
      sectionLabel: "05 · Bozor hajmi",
      title: "TAM · SAM · SOM",
      subtitle: "O'zbekiston qandolat bozori va 36 oylik real ulushimiz.",
      layout: "market",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[4].url,
      overlayOpacity: 0.48,
      metrics: [
        { label: "TAM", value: "$820 mln", note: "Yillik umumiy bozor" },
        { label: "SAM", value: "$95 mln", note: "11,6% · onlayn segment" },
        { label: "SOM (36 oy)", value: "$4,2 mln", note: "4,4% SAM ulushi" },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Daraja", "Segment", "Yillik hajm", "Ulush"],
        rows: [
          ["TAM", "O'zbekiston qandolat bozori (37,8 mln aholi)", "$820 mln", "+6% CAGR"],
          ["SAM", "Toshkent va yirik shaharlar onlayn desert", "$95 mln", "11,6% TAM"],
          ["SOM", "36 oylik maqsad (400+ hamkor)", "$4,2 mln", "4,4% SAM"],
        ],
      },
      marketSizing: {
        tam: {
          code: "TAM",
          title: "Umumiy bozor (O'zbekiston)",
          valuePrimary: "$820 mln",
          valueSecondary: "+6% CAGR",
          shareLabel: "100%",
          description: "37,8 mln aholi · qandolat, tort va shirinlik chakana bozori.",
        },
        sam: {
          code: "SAM",
          title: "Onlayn tort va desert",
          valuePrimary: "$95 mln",
          valueSecondary: "11,6% TAM",
          shareLabel: "11,6% TAM",
          description: "Toshkent (4,0 mln aglomeratsiya) va viloyat markazlari.",
        },
        som: {
          code: "SOM",
          title: "36 oylik maqsadli ulush",
          valuePrimary: "$4,2 mln",
          valueSecondary: "4,4% SAM",
          shareLabel: "4,4% SAM",
          description: "400+ faol hamkor · oyiga ~18 000 buyurtma.",
        },
        methodologyNote:
          "Manbalar: StrategyH (2026), Euromonitor, ECDB ($140 mln food e-commerce), UzDaily.",
      },
      notes: "Bottom-up tekshiruv: 400 hamkor × oyiga 45 buyurtma = oyiga 18 000 buyurtma (36-oy maqsadi).",
      status: "tayyor",
      elements: [],
    },

    // 06 · PRODUCT & TRACTION
    {
      id: "slide-traction",
      sectionLabel: "06 · Mahsulot & Traction",
      title: isPreLaunch
        ? "MVP tayyor — hamkorlar ulanmoqda"
        : "Traction va amaldagi ko'rsatkichlar",
      subtitle: `${periodLabel} holatiga ko'ra texnik platforma ishga tayyor va sinov bosqichida.`,
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[5].url,
      overlayOpacity: 0.44,
      metrics: isPreLaunch
        ? [
            { label: "Ulangan hamkorlar", value: formatNumber(activePartners), note: `${formatNumber(verifiedPartners)} tasdiqlangan` },
            { label: "Katalog mahsulotlari", value: formatNumber(m.activeProducts), note: `${formatNumber(m.categoriesCount)} kategoriya` },
            { label: "AI tort dizaynlari", value: formatNumber(c.aiCakesCount), note: "Sinov foydalanuvchilar" },
            { label: "Hamkorlik voronkasi", value: formatNumber(totalPipeline), note: `${formatNumber(m.pendingApplications)} yangi ariza` },
          ]
        : [
            { label: "Jami GMV", value: formatMoneyCompact(f.totalRevenue), note: `${formatNumber(f.totalOrders)} buyurtma` },
            { label: "O'rtacha chek", value: formatMoneyFull(effectiveAov), note: "Amaldagi o'rtacha" },
            { label: "Faol hamkorlar", value: formatNumber(activePartners), note: `${formatNumber(verifiedPartners)} tasdiqlangan` },
            { label: "Mijozlar bazasi", value: formatNumber(c.totalUsers), note: `${c.telegramRatePercent}% Telegram` },
          ],
      bullets: isPreLaunch
        ? [
            "To'liq MVP ishga tushgan: vitrina, AI Tort Studiyasi, partner kabineti va admin CRM.",
            "Xavfsizlik va to'lov: 2FA OTP, Telegram Auth, Google Maps, TolovGo va QR chek tayyor.",
            "Yuridik rasmiylashtirish yakunlanishi bilan tijorat savdosi ochiladi (maqsad: 25+ hamkor).",
          ]
        : [
            `Yakunlangan buyurtmalar: ${formatNumber(f.completedOrders)} ta (${formatMoneyCompact(f.completedRevenue)}).`,
            `Ro'yxatdan o'tgan mijozlar: ${formatNumber(c.totalUsers)} nafar.`,
            "2FA OTP, Telegram Auth, Google Maps va QR chek tizimi to'liq ishlamoqda.",
          ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Halol pre-launch status: mahsulot tayyor, tijorat savdosi yuridik rasmiylashtirishdan keyin ochiladi.",
      status: "tayyor",
      elements: [],
    },

    // 07 · BUSINESS MODEL & UNIT ECONOMICS
    {
      id: "slide-business-model",
      sectionLabel: "07 · Biznes model",
      title: "Komissiya + SaaS obuna = barqaror daromad",
      subtitle: "Har bir buyurtmadan 10% komissiya va hamkorlar uchun qo'shimcha raqamli xizmatlar.",
      layout: "split",
      theme: "cocoa",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[6].url,
      overlayOpacity: 0.44,
      metrics: [
        { label: "O'rtacha chek (AOV)", value: formatMoneyCompact(effectiveAov), note: "Toshkent" },
        { label: "Take rate", value: "10%", note: "Har buyurtmadan" },
        { label: "1 buyurtma daromadi", value: formatMoneyCompact(commissionPerOrder), note: "Sof komissiya" },
        { label: "Qo'shimcha kanal", value: "SaaS + Ads", note: "Obuna va domen" },
      ],
      chartTitle: "Daromad tarkibi (maqsadli model)",
      chartBars: [
        { label: "Buyurtma komissiyasi (10%)", value: 65, displayValue: "65%" },
        { label: "Hamkor SaaS obunasi", value: 15, displayValue: "15%" },
        { label: "Shaxsiy domen va brend", value: 10, displayValue: "10%" },
        { label: "Ichki reklama (Boost)", value: 10, displayValue: "10%" },
      ],
      bullets: [
        "Asosiy daromad: yakunlangan buyurtmadan 10% komissiya.",
        "Pro obuna: analitika, kengaytirilgan CRM va ustuvor joylashuv.",
        "Shaxsiy domen: hamkorga o'z brend sayti (my.sweetmarket.uz bazasida).",
        "B2B paketlar: ofis tadbirlari va korporativ bayram buyurtmalari.",
      ],
      table: { headers: [], rows: [] },
      notes: "Komissiya modeli Flowwow (5%+) dan ko'proq qiymat beradi: AI konstruktor + CRM + shaxsiy domen.",
      status: "tayyor",
      elements: [],
    },

    // 08 · GO-TO-MARKET (GTM)
    {
      id: "slide-gtm",
      sectionLabel: "08 · Go-To-Market",
      title: "12 oyda 25 dan 200 hamkorgacha chiqish rejasi",
      subtitle: "Ta'minot (sexlar) → Talab (AI + Telegram) → B2B korporativ kanallar.",
      layout: "chart",
      theme: "obsidian",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[7].url,
      overlayOpacity: 0.46,
      metrics: [
        { label: "1-yil maqsadli GMV", value: formatMoneyCompact(launchYear1Gmv) },
        { label: "1-yil buyurtmalar", value: `${formatNumber(launchYear1Orders)} ta` },
        { label: "12-oy hamkorlar", value: "200 ta" },
      ],
      bullets: [],
      chartTitle: "12 oylik bosqichma-bosqich GMV (so'm)",
      chartBars: launchStages.map((item) => ({
        label: item.label,
        value: item.gmv,
        displayValue: formatMoneyCompact(item.gmv),
        secondary: `${formatNumber(item.orders)} ta`,
      })),
      table: {
        headers: ["Bosqich", "Buyurtma", "GMV"],
        rows: launchStages.map((st) => [
          `${st.label} (${st.partners} hamkor)`,
          formatNumber(st.orders),
          formatMoneyCompact(st.gmv),
        ]),
      },
      notes: "O'sish dvigateli: 1) seller.sweetmarket.uz orqali tez ulash, 2) viral AI tort eskizlari, 3) bayram oldi B2B.",
      status: "reja",
      elements: [],
    },

    // 09 · COMPETITION & MOAT
    {
      id: "slide-comparison",
      sectionLabel: "09 · Raqobat",
      title: "Yagona AI + Tayyor Vitrina + Tender platformasi",
      subtitle: "Konstruktor-ilova va yirik tarmoqlar yopiq, agregatlar esa maxsus tortga moslashmagan.",
      layout: "comparison",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[8].url,
      overlayOpacity: 0.46,
      metrics: [],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Mezon", "SweetMarket", "Bonu / Marea", "Safia / CakeLab", "Flowwow", "Yandex / Uzum"],
        rows: [
          ["Ko'p hamkorli marketpleys", "Bor", "Yo'q (1 brend)", "Yo'q", "Bor", "Qisman"],
          ["Ilovasiz buyurtma (Web/TG)", "Bor", "Yo'q (Bonu)", "Qisman", "Bor", "Bor"],
          ["Tayyor vitrina (45 daq)", "Bor", "Yo'q (Bonu)", "Bor", "Bor", "Bor"],
          ["AI tort konstruktori", "Bor", "Shablon / 3D", "Yo'q", "Yo'q", "Yo'q"],
          ["Narx tenderi (solishtirish)", "Bor", "Yo'q", "Yo'q", "Yo'q", "Yo'q"],
          ["Hamkor shaxsiy domeni", "Bor", "Yo'q", "Yo'q", "Yo'q", "Yo'q"],
          ["Rasmiy QR chek & 2FA CRM", "Bor", "Yo'q", "Ichki", "Qisman", "Bazaviy"],
        ],
      },
      notes: "Bonu (bonu-bakery.uz — Toshkent/Samarqand, faqat ilova, 3 soat+), Marea Cake (mareacake.uz — 3D bento konstruktor), Bento City (bentocity.uz — 24/7 bento, Yandex yetkazish), Safia (150–180+ filial, @safia_uzbot), CakeLab, Lokko, Impreza va Merenga faqat o'z mahsulotini sotadi; Flowwow (5%+) gulga yo'nalgan; Uzum Tezkor/Yandex Eats tayyor desert yetkazadi (Wolt 2026-yil 5-martda chiqdi).",
      status: "tayyor",
      elements: [],
    },

    // 10 · 3-YEAR FINANCIALS
    {
      id: "slide-forecast",
      sectionLabel: "10 · Moliyaviy prognoz",
      title: "3 yillik GMV va daromad prognozi",
      subtitle: `O'rtacha chek ${formatMoneyFull(effectiveAov)} va 10% komissiya asosida.`,
      layout: "forecast",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[9].url,
      overlayOpacity: 0.48,
      metrics: [
        { label: "1-yil GMV (Asosiy)", value: formatMoneyCompact(forecastYear1Gmv), note: `${formatNumber(forecastYear1Orders)} buyurtma` },
        { label: "2-yil GMV (Asosiy)", value: formatMoneyCompact(forecastYear2Gmv), note: `${formatNumber(forecastYear2Orders)} buyurtma` },
        { label: "3-yil GMV (Asosiy)", value: formatMoneyCompact(forecastYear3Gmv), note: `${formatNumber(forecastYear3Orders)} buyurtma` },
        { label: "3-yil komissiya (10%)", value: formatMoneyCompact(forecastYear3Gmv * commissionRate), note: "Obunasiz" },
      ],
      bullets: [],
      chartTitle: "Yillik GMV (Asosiy ssenariy)",
      chartBars: [
        { label: "1-yil", value: forecastYear1Gmv, displayValue: formatMoneyCompact(forecastYear1Gmv) },
        { label: "2-yil", value: forecastYear2Gmv, displayValue: formatMoneyCompact(forecastYear2Gmv) },
        { label: "3-yil", value: forecastYear3Gmv, displayValue: formatMoneyCompact(forecastYear3Gmv) },
      ],
      table: {
        headers: ["Davr", "Konservativ", "Asosiy GMV", "Tez o'sish", "Daromad (10%)"],
        rows: [
          ["1-yil", formatMoneyCompact(forecastYear1Gmv * 0.65), formatMoneyCompact(forecastYear1Gmv), formatMoneyCompact(forecastYear1Gmv * 1.45), formatMoneyCompact(forecastYear1Gmv * commissionRate)],
          ["2-yil", formatMoneyCompact(forecastYear2Gmv * 0.65), formatMoneyCompact(forecastYear2Gmv), formatMoneyCompact(forecastYear2Gmv * 1.45), formatMoneyCompact(forecastYear2Gmv * commissionRate)],
          ["3-yil", formatMoneyCompact(forecastYear3Gmv * 0.65), formatMoneyCompact(forecastYear3Gmv), formatMoneyCompact(forecastYear3Gmv * 1.45), formatMoneyCompact(forecastYear3Gmv * commissionRate)],
        ],
      },
      notes: "SaaS obuna, shaxsiy domen va ichki reklama daromadlari ushbu 10% bazaviy hisob-kitobga qo'shimcha hisoblanadi.",
      status: "reja",
      elements: [],
    },

    // 11 · TEAM
    {
      id: "slide-team",
      sectionLabel: "11 · Jamoa",
      title: "Ijro etuvchi jamoa va kengayish rejasi",
      subtitle: `${contact.companyName} ekotizimida qurilmoqda — $50 000 asosiy jamoani kengaytirishga yo'naltiriladi.`,
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[10].url,
      overlayOpacity: 0.50,
      metrics: [
        { label: "Asoschi", value: contact.founderName, note: contact.telegramHandle },
        { label: "Bosh kompaniya", value: contact.companyName, note: "Mahsulot va texnologiya" },
        { label: "Joriy jamoa", value: `${formatNumber(org.teamMembersCount || 1)} nafar`, note: "MVP ni yaratgan tarkib" },
        { label: "Yangi o'rinlar", value: "3 rol", note: "12 oylik budjetda" },
      ],
      bullets: [
        "Product & Tech: platforma, AI studiya va xavfsizlikni kengaytirish.",
        "Partner Sales & Ops: 25 → 200 ta qandolat sexi va restoranni ulash.",
        "Growth & Marketing: ijtimoiy tarmoqlar, influencerlar va B2B sotuvlar.",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: `To'g'ridan-to'g'ri aloqa: ${contact.founderName} · ${contact.phone} · ${contact.email}.`,
      status: "tayyor",
      elements: [],
    },

    // 12 · THE ASK ($50,000 / 12-MONTH BUDGET) + CLOSING CONTACT
    {
      id: "slide-ask",
      sectionLabel: "12 · The Ask",
      title: "$50 000 — 12 oylik budjet",
      subtitle: "Pre-Seed raund: 12 oy runway, 200+ hamkor va Toshkentda rasmiy savdo ochilishi.",
      layout: "split",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[11].url,
      overlayOpacity: 0.44,
      metrics: [
        { label: "Investitsiya so'rovi", value: "$50,000", note: "100%" },
        { label: "Runway", value: "12 oy", note: "Toshkent launch" },
        { label: "Jamoa maoshlari", value: "$21,000", note: "42%" },
        { label: "Marketing va reklama", value: "$12,000", note: "24%" },
      ],
      bullets: [
        "Jamoa maoshlari — $21,000 (42%)",
        "Marketing va reklama — $12,000 (24%)",
        "Server, API va AI — $6,000 (12%)",
        "Logistika va hamkorlik — $5,000 (10%)",
        "Yuridik xarajatlar — $2,000 (4%)",
        "Zaxira mablag'i — $4,000 (8%)",
      ],
      chartTitle: "12 oylik budjet taqsimoti ($50 000 = 100%)",
      chartBars: [
        { label: "Jamoa maoshlari", value: 21000, displayValue: "$21,000 · 42%" },
        { label: "Marketing va reklama", value: 12000, displayValue: "$12,000 · 24%" },
        { label: "Server, API va AI", value: 6000, displayValue: "$6,000 · 12%" },
        { label: "Logistika va hamkorlik", value: 5000, displayValue: "$5,000 · 10%" },
        { label: "Yuridik xarajatlar", value: 2000, displayValue: "$2,000 · 4%" },
        { label: "Zaxira mablag'i", value: 4000, displayValue: "$4,000 · 8%" },
      ],
      table: {
        headers: ["Yo'nalish", "Summa (USD)", "Ulush"],
        rows: [
          ["Jamoa maoshlari", "$21,000", "42%"],
          ["Marketing va reklama", "$12,000", "24%"],
          ["Server, API va AI", "$6,000", "12%"],
          ["Logistika va hamkorlik", "$5,000", "10%"],
          ["Yuridik xarajatlar", "$2,000", "4%"],
          ["Zaxira mablag'i", "$4,000", "8%"],
        ],
      },
      notes: `Aloqa: ${contact.founderName} · ${contact.phone} · ${contact.telegramHandle} · ${contact.email} · ${contact.websiteUrl}`,
      status: "tayyor",
      elements: [],
    },
  ];
}

export function createBlankSlide(index: number): PitchSlide {
  return {
    id: `slide-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    sectionLabel: String(index + 1).padStart(2, "0"),
    title: "Yangi slayd sarlavhasi",
    subtitle: "Qisqa mazmun yoki asosiy xulosa",
    layout: "bullets",
    theme: "obsidian",
    accentColor: "#D97706",
    backgroundImage: DECK_BACKDROP_PRESETS[0].url,
    overlayOpacity: 0.44,
    metrics: [],
    bullets: ["Birinchi asosiy fikr", "Ikkinchi asosiy fikr", "Uchinchi asosiy fikr"],
    chartBars: [],
    table: {
      headers: ["Yo'nalish", "Ko'rsatkich", "Izoh"],
      rows: [["Namuna qator", "—", "Tahrirlash mumkin"]],
    },
    notes: "",
    status: "jarayonda",
    elements: [],
  };
}
