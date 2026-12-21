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
 * 12 unique, non-repeating 16:9 editorial backdrops — one bespoke image per slide.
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
    label: "02 · Muammo — Buyurtma qutisi",
    url: "/src/assets/images/deck_problem_seamless_1797849948340.jpg",
  },
  {
    id: "ai_cake_studio",
    label: "03 · Yechim — AI Tort studiyasi",
    url: "/src/assets/images/deck_ai_cake_studio_1797844511248.jpg",
  },
  {
    id: "market_cityscape",
    label: "04 · Bozor — Toshkent panoramasi",
    url: "/src/assets/images/deck_market_cityscape_1797844512207.jpg",
  },
  {
    id: "onboarding_prep",
    label: "05 · Tayyorgarlik — Qandolat ustaxonasi",
    url: "/src/assets/images/deck_onboarding_prep_1797845334048.jpg",
  },
  {
    id: "launch_delivery",
    label: "06 · Reja — Qadoq va yetkazish",
    url: "/src/assets/images/deck_launch_delivery_1797845333681.jpg",
  },
  {
    id: "partner_bakery",
    label: "07 · Hamkorlar — Butik qandolatxona",
    url: "/src/assets/images/deck_partner_bakery_1797845333049.jpg",
  },
  {
    id: "catalog_macarons",
    label: "08 · Katalog — Makaron va desertlar",
    url: "/src/assets/images/deck_catalog_macarons_1797845335897.jpg",
  },
  {
    id: "competitors_landscape",
    label: "09 · Raqobatchilar — Bozor panoramasi",
    url: "/src/assets/images/deck_competitors_landscape_1797849931332.jpg",
  },
  {
    id: "quality_craft",
    label: "10 · Ustunlik — Ganash va sifat",
    url: "/src/assets/images/deck_quality_craft_1797845334383.jpg",
  },
  {
    id: "growth_abstract",
    label: "11 · Prognoz — Arxitektura va o'sish",
    url: "/src/assets/images/deck_growth_abstract_1797844512512.jpg",
  },
  {
    id: "artisan_display",
    label: "12 · Budjet ($50 000) — Desertlar va tosh fon",
    url: "/src/assets/images/deck_artisan_display_1797844511660.jpg",
  },
  {
    id: "roadmap_tashkent",
    label: "13 · Yo'l xaritasi va aloqa — Toshkent",
    url: "/src/assets/images/deck_roadmap_tashkent_1797845335661.jpg",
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

  // Basket value anchored to live orders when present, else standard Tashkent celebration cake check
  const effectiveAov = f.avgOrderValue >= 50_000 ? f.avgOrderValue : 240_000;

  const activePartners = m.activeRestaurants;
  const verifiedPartners = m.verifiedRestaurants;
  const totalPipeline = m.activeRestaurants + m.pendingApplications + m.approvedApplications;

  // 12-month launch ramp (6 two-month stages)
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

  // 3-year projection in UZS (no arbitrary FX disclaimer)
  const forecastYear1Orders = isPreLaunch
    ? launchYear1Orders
    : Math.max(Math.round((f.totalOrders / 3) * 12), launchYear1Orders);
  const forecastYear2Orders = isPreLaunch ? 40_000 : Math.round(forecastYear1Orders * 3.6);
  const forecastYear3Orders = isPreLaunch ? 120_000 : Math.round(forecastYear2Orders * 2.8);

  const forecastYear1Gmv = forecastYear1Orders * effectiveAov;
  const forecastYear2Gmv = forecastYear2Orders * effectiveAov;
  const forecastYear3Gmv = forecastYear3Orders * effectiveAov;

  return [
    {
      id: "slide-cover",
      sectionLabel: "01",
      title: storeName,
      subtitle:
        "O'zbekiston bo'ylab qandolat sexlari, pishiriqchilar va restoranlarni yagona raqamli bozorda birlashtiruvchi platforma. Hozirda hamkor tarmog'i shakllantirilmoqda — rasmiy savdo ochilishiga tayyor.",
      layout: "cover",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[0].url,
      overlayOpacity: 0.44,
      metrics: [
        { label: "Platforma holati", value: isPreLaunch ? "Hamkor yig'imi" : periodLabel },
        { label: "Ulangan hamkorlar", value: formatNumber(activePartners) },
        { label: "Katalog pozitsiyalari", value: formatNumber(m.activeProducts) },
        { label: "Rasmiy sayt", value: contact.websiteUrl.replace(/^https?:\/\//i, "") },
      ],
      bullets: [],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: `Kirish slaydi. Hozirgi bosqich: hamkor sexlar va restoranlarni ulash. Rasmiy sayt: ${contact.websiteUrl}.`,
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-problem",
      sectionLabel: "02",
      title: "Bozordagi muammo",
      subtitle:
        "O'zbekistonda tort va shirinlik buyurtmalarining katta qismi hanuz tarqoq va qo'lda boshqariladi.",
      layout: "bullets",
      theme: "cocoa",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[1].url,
      overlayOpacity: 0.56,
      metrics: [
        { label: "Buyurtma kanali", value: "DM / qo'ng'iroq", note: "Standartlashmagan" },
        { label: "To'lov ishonchi", value: "Naqd / karta", note: "Kafolatsiz o'tkazma" },
      ],
      bullets: [
        "Mijozlar ishonchli qandolatxona topish, narx va yetkazish vaqtini solishtirish uchun o'nlab sahifalarni ko'rishga majbur",
        "Individual tort dizaynini yozishmada tushuntirish qiyin — natijada xatoliklar, kechikish va rad etishlar ko'p",
        "Mustaqil qandolat sexlari (bozorning ~55% ulushi) uchun buyurtma hisobi, rasmiy chek va CRM vositalari yetishmaydi",
        "Umumiy ovqat yetkazish ilovalari nozik tort logistikasi va oldindan buyurtma jarayoniga moslashmagan",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Euromonitor ma'lumotiga ko'ra pishiriq va qandolat bozorining 55%+ qismi hanuz tarqoq, mustaqil ishlab chiqaruvchilar qo'lida.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-solution",
      sectionLabel: "03",
      title: "SweetMarket yechimi",
      subtitle:
        "Mijoz, pishiriqchi, restoran va korporativ hamkorlarni birlashtiruvchi to'liq siklli raqamli ekotizim.",
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[2].url,
      overlayOpacity: 0.68,
      metrics: [
        { label: "Yagona vitrina", value: "sweetmarket.uz", note: "Katalog va do'konlar" },
        { label: "AI Konstruktor", value: "Eskiz → Narx", note: "Individual buyurtma" },
        { label: "Hamkor kabineti", value: "my.sweetmarket.uz", note: "Buyurtma va domen" },
        { label: "Ariza portali", value: "seller.sweetmarket.uz", note: "Avtomatik onboarding" },
      ],
      bullets: [
        "Mijoz AI Tort Studiyasida o'z tort eskizini yaratadi va tasdiqlangan qandolatxonalardan aniq narx taklifini oladi",
        "Har bir hamkor o'z katalogi, narx siyosati, yetkazish vaqti va shaxsiy domenini mustaqil boshqaradi",
        "Telegram bot, xarita orqali manzil tanlash, TolovGo + QR chek va 2FA bilan himoyalangan boshqaruv tayyor",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "To'rt tayanch blok: vitrina, AI dizayn studiyasi, hamkor kabineti va rasmiy to'lov tizimi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-market",
      sectionLabel: "04",
      title: "Bozor hajmi: TAM · SAM · SOM",
      subtitle:
        "Tadqiqot ma'lumotlari asosida O'zbekiston qandolat bozori ko'lami va 36 oylik maqsadli ulush.",
      layout: "market",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[3].url,
      overlayOpacity: 0.74,
      metrics: [
        { label: "TAM", value: "$820 mln", note: "Yillik umumiy bozor" },
        { label: "SAM", value: "$95 mln", note: "11,6% · yirik shaharlar" },
        { label: "SOM (36 oy)", value: "$4,2 mln", note: "4,4% SAM ulushi" },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Daraja", "Segment", "Yillik hajm", "Ulush / sur'at"],
        rows: [
          ["TAM", "O'zbekiston qandolat, tort va shirinlik bozori (37,8 mln aholi)", "$820 mln", "100% · +6% CAGR"],
          ["SAM", "Toshkent (3,2 mln) va yirik shaharlar onlayn desert segmenti", "$95 mln", "11,6% TAM"],
          ["SOM", "36 oylik maqsad (400+ hamkor, oyiga ~18 000 buyurtma)", "$4,2 mln", "4,4% SAM"],
        ],
      },
      marketSizing: {
        tam: {
          code: "TAM",
          title: "Umumiy bozor (O'zbekiston)",
          valuePrimary: "$820 mln",
          valueSecondary: "100% · +6% CAGR",
          shareLabel: "100%",
          description:
            "37,8 mln aholi uchun qandolat, tort va shirinlik chakana bozori (shakarli qandolat $288 mln, keng qandolat $800 mln+, 55% mustaqil sexlar).",
        },
        sam: {
          code: "SAM",
          title: "Onlayn tort va desert segmenti",
          valuePrimary: "$95 mln",
          valueSecondary: "11,6% TAM",
          shareLabel: "11,6% TAM",
          description:
            "Toshkent (3,2 mln / aglomeratsiya 4,0 mln) va viloyat markazlarida internet (88%) orqali buyurtma beruvchi oilalar va B2B tadbirlar.",
        },
        som: {
          code: "SOM",
          title: "36 oylik maqsadli ulush",
          valuePrimary: "$4,2 mln",
          valueSecondary: "4,4% SAM",
          shareLabel: "4,4% SAM",
          description:
            "400+ faol hamkor sex/restoran va oyiga ~18 000 buyurtma orqali 3 yilda egallanadigan real ulush.",
        },
        methodologyNote:
          "Manbalar: StrategyH (2026), Euromonitor International, ECDB ($140 mln oziq-ovqat e-commerce), UzDaily.",
      },
      notes: "O'zbekiston aholisining 60% i 30 yoshdan kichik, internet qamrovi 88%, e-commerce ulushi 4,6% dan 9–11% gacha o'smoqda.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-readiness",
      sectionLabel: "05",
      title: isPreLaunch
        ? "Ishga tushirish tayyorgarligi"
        : "Asosiy ko'rsatkichlar",
      subtitle: isPreLaunch
        ? `${periodLabel} holatiga ko'ra ommaviy savdo oldidan texnologik infratuzilma tayyor — hozirda hamkor sexlar va restoranlar ulanmoqda.`
        : `${periodLabel} holatiga ko'ra platformaning savdo hajmi, buyurtmalar bajarilishi va bozor qamrovi.`,
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[4].url,
      overlayOpacity: 0.72,
      metrics: isPreLaunch
        ? [
            {
              label: "Ulangan hamkorlar",
              value: formatNumber(activePartners),
              note: `${formatNumber(verifiedPartners)} tasi tasdiqlangan`,
            },
            {
              label: "Katalog tayyorligi",
              value: formatNumber(m.activeProducts),
              note: `${formatNumber(m.categoriesCount)} ta kategoriya`,
            },
            {
              label: "Hamkorlik voronkasi",
              value: formatNumber(totalPipeline),
              note: `${formatNumber(m.pendingApplications)} ta yangi ariza`,
            },
            {
              label: "Savdo ochilishi",
              value: "Tez orada",
              note: "Maqsad: 25+ hamkor",
            },
          ]
        : [
            {
              label: "Jami aylanma (GMV)",
              value: formatMoneyCompact(f.totalRevenue),
              note: `${formatNumber(f.totalOrders)} ta buyurtma`,
            },
            {
              label: "O'rtacha chek",
              value: formatMoneyFull(effectiveAov),
              note: "Bekor qilinganlar kiritilmagan",
            },
            {
              label: "Yakunlangan buyurtmalar",
              value: formatNumber(f.completedOrders),
              note: `${formatNumber(f.activeOrders)} ta jarayonda`,
            },
            {
              label: "Faol mahsulotlar",
              value: formatNumber(m.activeProducts),
              note: `${formatNumber(m.categoriesCount)} ta kategoriya`,
            },
          ],
      bullets: isPreLaunch
        ? [
            "Texnik platforma, TolovGo to'lov integratsiyasi, QR chek va AI Tort Studiyasi to'liq ishga tushirishga tayyor",
            "Hozirgi asosiy ustuvorlik — Toshkentdagi ishonchli qandolat sexlari, pishiriqchilar va restoranlarni ulash",
            `Dastlabki ro'yxatdan o'tgan auditoriya: ${formatNumber(c.totalUsers)} nafar · AI tort dizaynlari: ${formatNumber(c.aiCakesCount)} ta`,
          ]
        : [
            `Yetkazilgan buyurtmalar tushumi: ${formatMoneyFull(f.completedRevenue)}`,
            `Jarayondagi buyurtmalar soni: ${formatNumber(f.activeOrders)} ta`,
            `Ro'yxatdan o'tgan mijozlar: ${formatNumber(c.totalUsers)} nafar (${c.telegramRatePercent}% Telegram ulangan)`,
          ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: isPreLaunch
        ? "Savdo ochilishidan oldin sifatli hamkorlar va restoranlar bazasi shakllantirilmoqda."
        : "Amaldagi operatsion natijalar.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-dynamics",
      sectionLabel: "06",
      title: isPreLaunch
        ? "12 oylik ishga tushirish rejasi"
        : "Oylik savdo dinamikasi",
      subtitle: isPreLaunch
        ? `Ommaviy savdo ochilgandan keyingi dastlabki 12 oyda bosqichma-bosqich GMV o'sish rejasi (o'rtacha chek: ${formatMoneyFull(effectiveAov)}).`
        : "So'nggi 6 oy davomida buyurtmalar soni va umumiy aylanma o'sishi.",
      layout: "chart",
      theme: "obsidian",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[5].url,
      overlayOpacity: 0.76,
      metrics: isPreLaunch
        ? [
            { label: "1-yil maqsadli GMV", value: formatMoneyCompact(launchYear1Gmv) },
            { label: "1-yil buyurtmalar", value: `${formatNumber(launchYear1Orders)} ta` },
            { label: "12-oy hamkorlar", value: "200 ta" },
          ]
        : [
            {
              label: "6 oylik aylanma",
              value: formatMoneyCompact(f.monthlySeries.reduce((s, x) => s + x.revenue, 0)),
            },
            {
              label: "6 oylik buyurtmalar",
              value: formatNumber(f.monthlySeries.reduce((s, x) => s + x.orders, 0)),
            },
          ],
      bullets: [],
      chartTitle: isPreLaunch
        ? "Bosqichlar kesimida rejalashtirilgan GMV (so'm)"
        : "Oylar kesimida savdo hajmi (so'm)",
      chartBars: isPreLaunch
        ? launchStages.map((item) => ({
            label: item.label,
            value: item.gmv,
            displayValue: formatMoneyCompact(item.gmv),
            secondary: `${formatNumber(item.orders)} ta`,
          }))
        : f.monthlySeries.map((item) => ({
            label: item.label,
            value: item.revenue,
            displayValue: formatMoneyCompact(item.revenue),
            secondary: `${formatNumber(item.orders)} ta`,
          })),
      table: isPreLaunch
        ? {
            headers: ["Bosqich", "Buyurtma", "Prognoz GMV"],
            rows: launchStages.map((st) => [
              `${st.label} (${st.partners} hamkor)`,
              formatNumber(st.orders),
              formatMoneyCompact(st.gmv),
            ]),
          }
        : {
            headers: ["Oy", "Buyurtmalar", "Aylanma"],
            rows: f.monthlySeries.map((item) => [
              item.label,
              formatNumber(item.orders),
              formatMoneyFull(item.revenue),
            ]),
          },
      notes: isPreLaunch
        ? "Pilot (25 hamkor) dan 12-oyda 200 hamkorgacha bosqichma-bosqich chiqish rejasi."
        : "Mavsumiy bayramlar va marketing kampaniyalari ta'sirini ko'rsatadi.",
      status: "reja",
      elements: [],
    },
    {
      id: "slide-partners",
      sectionLabel: "07",
      title: "Hamkorlar tarmog'i",
      subtitle:
        "Qandolat sexlari, butik pishiriqxonalar va restoranlarni seller.sweetmarket.uz orqali ulash jarayoni faol olib borilmoqda.",
      layout: "table",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[6].url,
      overlayOpacity: 0.78,
      metrics: [
        { label: "Faol hamkorlar", value: formatNumber(activePartners) },
        { label: "Tasdiqlangan", value: formatNumber(verifiedPartners) },
        { label: "Ko'rib chiqilmoqda", value: formatNumber(m.pendingApplications) },
        { label: "Ma'qullangan", value: formatNumber(m.approvedApplications) },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Hamkor nomi", "Yo'nalish", "Mahsulotlar", "Reyting", "Holat"],
        rows:
          m.topRestaurants.length > 0
            ? m.topRestaurants.slice(0, 7).map((r) => [
                r.name,
                r.category,
                formatNumber(r.productsCount),
                r.rating,
                r.isVerified ? "Tasdiqlangan" : "Ulanmoqda",
              ])
            : [["Hamkor sexlar va restoranlar ulanmoqda", "Qandolat", "—", "—", "Jarayonda"]],
      },
      notes: "Ochilishdan oldin minimal sifatli hamkorlar bazasi (25+ nuqta) shakllantiriladi.",
      status: "jarayonda",
      elements: [],
    },
    {
      id: "slide-catalog",
      sectionLabel: "08",
      title: "Katalog va AI Tort Studiyasi",
      subtitle:
        "Tayyor shirinliklardan tortib individual AI dizayndagi bayram tortlarigacha — keng assortiment tuzilmasi.",
      layout: "split",
      theme: "cocoa",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[7].url,
      overlayOpacity: 0.76,
      metrics: [
        { label: "AI Tort dizaynlari", value: formatNumber(c.aiCakesCount) },
        { label: "O'rtacha baho", value: c.avgRating > 0 ? `${c.avgRating} / 5` : "Yangi" },
      ],
      bullets:
        m.topProducts.length > 0
          ? m.topProducts.slice(0, 5).map(
              (p) => `${p.name} (${p.seller}) — ${formatMoneyFull(p.price)}`
            )
          : [
              "Individual bayram va to'y tortlari (AI eskiz asosida)",
              "Belgiya shokoladi, praline va premium desertlar",
              "Milliy shirinliklar, medovik va sovg'a savatlari",
              "Kafe va restoranlar uchun B2B desert yetkazib berish",
            ],
      chartTitle: "Kategoriyalar bo'yicha ulush (%)",
      chartBars:
        m.categoryBreakdown.length > 0
          ? m.categoryBreakdown.slice(0, 6).map((cItem) => ({
              label: cItem.category,
              value: cItem.count,
              displayValue: `${cItem.sharePercent}%`,
              secondary: `${formatNumber(cItem.count)} ta`,
            }))
          : [
              { label: "Bayram tortlari", value: 38, displayValue: "38%" },
              { label: "Shokoladli", value: 22, displayValue: "22%" },
              { label: "Milliy va asal", value: 18, displayValue: "18%" },
              { label: "Sovg'a savatlari", value: 12, displayValue: "12%" },
              { label: "Makaron & tart", value: 10, displayValue: "10%" },
            ],
      table: { headers: [], rows: [] },
      notes: "AI tort studiyasi o'rtacha chekni va mijozning platformaga qaytish chastotasini oshiradi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-competitors",
      sectionLabel: "09",
      title: "Raqobatchilar tahlili",
      subtitle:
        "O'zbekiston bozoridagi asosiy o'yinchilar (2026): kuchli tomonlari va SweetMarket egallaydigan bo'shliq.",
      layout: "table",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[8].url,
      overlayOpacity: 0.8,
      metrics: [
        { label: "Yirik tarmoqlar", value: "Safia · CakeLab" },
        { label: "Marketpleys", value: "Flowwow (5%+)" },
        { label: "Agregatlar", value: "Yandex · Uzum" },
        { label: "Bozor o'zgarishi", value: "Wolt chiqdi" },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["O'yinchi", "Model", "Kuchli tomoni", "Asosiy cheklovi"],
        rows: [
          [
            "Safia Cafe & Bakery",
            "O'z tarmog'i (150–180+ filial)",
            "Kuchli brend, zavod va yetkazish",
            "Faqat o'z mahsuloti — tashqi sexlar kira olmaydi",
          ],
          [
            "CakeLab",
            "Premium tarmoq (Toshkent)",
            "Yuqori sifat va tezkor kuryer",
            "Yopiq assortiment, marketpleys modeli yo'q",
          ],
          [
            "Flowwow",
            "Xalqaro sovg'a marketpleysi",
            "Toshkentda ishlaydi, 5%+ komissiya",
            "Asosiy fokus gul; AI tort eskizi va CRM yo'q",
          ],
          [
            "Yandex Eats (+Express24)",
            "Umumiy ovqat agregatori",
            "Katta auditoriya va kuryer floti",
            "Nozik va oldindan buyurtma tortga moslashmagan",
          ],
          [
            "Uzum Tezkor",
            "Ekotizim yetkazishi",
            "Eng keng hududiy qamrov",
            "Tayyor taom/oziq-ovqat fokusi, AI dizayn yo'q",
          ],
          [
            "Instagram / Telegram",
            "Norasmiy kanal",
            "Erkin va keng tarqalgan",
            "Qo'lda yozishma, QR chek va kafolat yo'q",
          ],
        ],
      },
      notes: "Wolt 2026-yil 5-martda O'zbekistondan chiqdi; Express24 esa Yandex Eats tarkibiga qo'shildi. Maxsus qandolat marketpleysi bo'shlig'i ochiq.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-comparison",
      sectionLabel: "10",
      title: "Raqobat ustunligi",
      subtitle:
        "SweetMarket ixtisoslashgan qandolat platformasi sifatida bevosita va bilvosita raqobatchilardan nimasi bilan ustun.",
      layout: "comparison",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[9].url,
      overlayOpacity: 0.78,
      metrics: [
        { label: "Komissiya modeli", value: "10%", note: "Yakunlangan buyurtmadan" },
        { label: "Faol tariflar", value: formatNumber(org.tariffs.length || 3) },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Mezon", "SweetMarket", "Safia / CakeLab", "Flowwow", "Yandex / Uzum"],
        rows: [
          ["Ko'p hamkorli marketpleys", "Bor", "Yo'q", "Bor", "Qisman"],
          ["AI individual tort konstruktori", "Bor", "Yo'q", "Yo'q", "Yo'q"],
          ["Hamkor shaxsiy domenga ulanishi", "Bor", "Yo'q", "Yo'q", "Yo'q"],
          ["Oldindan buyurtma va tort logistikasi", "Bor", "Bor", "Qisman", "Cheklangan"],
          ["Rasmiy QR chek va 2FA CRM kabinet", "Bor", "Ichki", "Qisman", "Bazaviy"],
          ["Narx takliflarini solishtirish (Tender)", "Bor", "Yo'q", "Yo'q", "Yo'q"],
        ],
      },
      notes: "Ixtisoslashgan AI konstruktor + shaxsiy domen + tender taklif modeli SweetMarket ni raqobatchilardan ajratib turadi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-forecast",
      sectionLabel: "11",
      title: "3 yillik moliyaviy prognoz",
      subtitle: `O'rtacha chek ${formatMoneyFull(effectiveAov)} va 10% komissiya modeli asosida Konservativ, Asosiy va Tez o'sish ssenariylari.`,
      layout: "forecast",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[10].url,
      overlayOpacity: 0.76,
      metrics: [
        {
          label: "1-yil GMV (Asosiy)",
          value: formatMoneyCompact(forecastYear1Gmv),
          note: `${formatNumber(forecastYear1Orders)} buyurtma · 200 hamkor`,
        },
        {
          label: "2-yil GMV (Asosiy)",
          value: formatMoneyCompact(forecastYear2Gmv),
          note: `${formatNumber(forecastYear2Orders)} buyurtma`,
        },
        {
          label: "3-yil GMV (Asosiy)",
          value: formatMoneyCompact(forecastYear3Gmv),
          note: `${formatNumber(forecastYear3Orders)} buyurtma`,
        },
        {
          label: "3-yil sof komissiya (10%)",
          value: formatMoneyCompact(forecastYear3Gmv * commissionRate),
          note: "Obuna va reklamasiz",
        },
      ],
      bullets: [
        `Hisob-kitob asosi: o'rtacha chek ${formatMoneyFull(effectiveAov)}, bazaviy platforma komissiyasi 10%`,
        "Konservativ ssenariy -35% pastroq sur'at, Tez o'sish ssenariysi esa +45% yuqori sur'atni aks ettiradi",
      ],
      chartTitle: "Yillik GMV prognozi (Asosiy ssenariy, so'm)",
      chartBars: [
        {
          label: "1-yil (2026)",
          value: forecastYear1Gmv,
          displayValue: formatMoneyCompact(forecastYear1Gmv),
          secondary: formatMoneyCompact(forecastYear1Gmv * commissionRate),
        },
        {
          label: "2-yil (2027)",
          value: forecastYear2Gmv,
          displayValue: formatMoneyCompact(forecastYear2Gmv),
          secondary: formatMoneyCompact(forecastYear2Gmv * commissionRate),
        },
        {
          label: "3-yil (2028)",
          value: forecastYear3Gmv,
          displayValue: formatMoneyCompact(forecastYear3Gmv),
          secondary: formatMoneyCompact(forecastYear3Gmv * commissionRate),
        },
      ],
      table: {
        headers: ["Davr", "Konservativ (-35%)", "Asosiy GMV", "Tez o'sish (+45%)", "Daromad (10%)"],
        rows: [
          [
            "1-yil (2026)",
            formatMoneyCompact(forecastYear1Gmv * 0.65),
            formatMoneyCompact(forecastYear1Gmv),
            formatMoneyCompact(forecastYear1Gmv * 1.45),
            formatMoneyCompact(forecastYear1Gmv * commissionRate),
          ],
          [
            "2-yil (2027)",
            formatMoneyCompact(forecastYear2Gmv * 0.65),
            formatMoneyCompact(forecastYear2Gmv),
            formatMoneyCompact(forecastYear2Gmv * 1.45),
            formatMoneyCompact(forecastYear2Gmv * commissionRate),
          ],
          [
            "3-yil (2028)",
            formatMoneyCompact(forecastYear3Gmv * 0.65),
            formatMoneyCompact(forecastYear3Gmv),
            formatMoneyCompact(forecastYear3Gmv * 1.45),
            formatMoneyCompact(forecastYear3Gmv * commissionRate),
          ],
        ],
      },
      notes: "10% komissiya daromadi bazaviy baho; qo'shimcha ravishda premium hamkor obunalari va shaxsiy domen tariflari qo'shiladi.",
      status: "reja",
      elements: [],
    },
    {
      id: "slide-budget",
      sectionLabel: "12",
      title: "$50 000 — 12 oylik budjet",
      subtitle:
        "Investitsiya mablag'larining 12 oylik qat'iy taqsimoti: jami $50 000 (100%) — savdo ochilishi, o'sish va operatsion barqarorlik uchun.",
      layout: "split",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[11].url,
      overlayOpacity: 0.72,
      metrics: [
        { label: "Jami 12 oylik budjet", value: "$50,000", note: "100% taqsimlangan" },
        { label: "Jamoa maoshlari", value: "$21,000", note: "42%" },
        { label: "Marketing va reklama", value: "$12,000", note: "24%" },
        { label: "Zaxira mablag'i", value: "$4,000", note: "8%" },
      ],
      bullets: [
        "Jamoa maoshlari — $21,000 (42%): mahsulot, texnologiya va boshqaruv",
        "Marketing va reklama — $12,000 (24%): mijoz va hamkor jalb qilish",
        "Server, API va AI — $6,000 (12%): infratuzilma, xaritalar va AI studiya",
        "Logistika va hamkorlik — $5,000 (10%): qandolat sexlari bilan ishlash",
        "Yuridik xarajatlar — $2,000 (4%): ro'yxatdan o'tish va shartnomalar",
        "Zaxira mablag'i — $4,000 (8%): kutilmagan operatsion xarajatlar",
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
        headers: ["Yo'nalish", "Summa (USD)", "Ulush", "Maqsad"],
        rows: [
          ["Jamoa maoshlari", "$21,000", "42%", "Ishlab chiqish, dizayn va boshqaruv"],
          ["Marketing va reklama", "$12,000", "24%", "Digital reklama, brending va launch"],
          ["Server, API va AI", "$6,000", "12%", "Cloud server, Maps API va AI modellari"],
          ["Logistika va hamkorlik", "$5,000", "10%", "Hamkor onboarding va yetkazish"],
          ["Yuridik xarajatlar", "$2,000", "4%", "Yuridik rasmiylashtirish va hujjatlar"],
          ["Zaxira mablag'i", "$4,000", "8%", "Moliyaviy xavfsizlik yostig'i"],
        ],
      },
      notes: "12 oylik umumiy budjet: $50,000 (100%). Asosiy ulush — jamoa ($21,000 / 42%) va marketing ($12,000 / 24%).",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-roadmap",
      sectionLabel: "13",
      title: "Yo'l xaritasi va aloqa",
      subtitle:
        "Keyingi 12 oy bosqichlari, hududiy kengayish rejasi va to'g'ridan-to'g'ri hamkorlik uchun aloqa ma'lumotlari.",
      layout: "table",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[12].url,
      overlayOpacity: 0.78,
      metrics: [
        { label: "Jamoa", value: `${formatNumber(org.teamMembersCount || 1)} mutaxassis` },
        { label: "Bosh kompaniya", value: contact.companyName },
        { label: "Rasmiy sayt", value: contact.websiteUrl.replace(/^https?:\/\//i, "") },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Chorak", "Yo'nalish", "Asosiy natija", "Holat"],
        rows: [
          ["Q1", "Hamkorlar onboarding", "25+ qandolat sexi va restoran ulash (seller.sweetmarket.uz)", "Jarayonda"],
          ["Q2", "Rasmiy savdo ochilishi", "Toshkent bo'ylab buyurtma qabul qilish va marketing", "Reja"],
          ["Q3", "Hududiy kengayish", "Samarqand, Buxoro va Farg'ona vodiysiga chiqish", "Reja"],
          ["Q4", "B2B va korporativ", "Ofis sovg'alari, banket va obuna yetkazib berish", "Reja"],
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
    overlayOpacity: 0.74,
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
