import type { PitchDeckSnapshot, PitchSlide } from "../types/pitchDeck";

export const DECK_BACKDROP_PRESETS: Array<{
  id: string;
  label: string;
  url: string;
}> = [
  {
    id: "hero_patisserie",
    label: "Shokolad atelyesi",
    url: "/src/assets/images/deck_hero_patisserie_1797844510702.jpg",
  },
  {
    id: "ai_cake_studio",
    label: "AI Tort studiyasi",
    url: "/src/assets/images/deck_ai_cake_studio_1797844511248.jpg",
  },
  {
    id: "market_cityscape",
    label: "Toshkent panoramasi",
    url: "/src/assets/images/deck_market_cityscape_1797844512207.jpg",
  },
  {
    id: "artisan_display",
    label: "Premium desertlar",
    url: "/src/assets/images/deck_artisan_display_1797844511660.jpg",
  },
  {
    id: "growth_abstract",
    label: "Arxitektura va o'sish",
    url: "/src/assets/images/deck_growth_abstract_1797844512512.jpg",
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

export function buildDefaultExecutiveSlides(snapshot: PitchDeckSnapshot): PitchSlide[] {
  const storeName = snapshot.storeName || "SweetMarket";
  const periodLabel = formatUzMonthYear(snapshot.generatedAt);
  const f = snapshot.financials;
  const m = snapshot.marketplace;
  const c = snapshot.customers;
  const org = snapshot.organization;

  const completionRate =
    f.totalOrders > 0 ? Math.round((f.completedOrders / f.totalOrders) * 100) : 0;

  // Bottom-up forecast anchor from live AOV (fallback only to typical pastry basket when no orders exist yet)
  const effectiveAov = f.avgOrderValue > 0 ? f.avgOrderValue : 240_000;
  const baseMonthlyOrders2026 = Math.max(f.totalOrders > 0 ? Math.round(f.totalOrders / 3) : 0, 120);
  const forecastYear1Orders = baseMonthlyOrders2026 * 12;
  const forecastYear2Orders = Math.round(forecastYear1Orders * 3.4);
  const forecastYear3Orders = Math.round(forecastYear2Orders * 2.7);
  const forecastYear1Gmv = forecastYear1Orders * effectiveAov;
  const forecastYear2Gmv = forecastYear2Orders * effectiveAov;
  const forecastYear3Gmv = forecastYear3Orders * effectiveAov;
  const commissionRate = 0.1;

  return [
    {
      id: "slide-cover",
      sectionLabel: "01",
      title: storeName,
      subtitle: `${snapshot.tagline}. O'zbekiston bo'ylab pishiriqchilar, qandolat sexlari va restoranlarni yagona raqamli bozorda birlashtiruvchi platforma.`,
      layout: "cover",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[0].url,
      overlayOpacity: 0.42,
      metrics: [
        { label: "Hisobot davri", value: periodLabel },
        { label: "Faol hamkorlar", value: formatNumber(m.activeRestaurants) },
        { label: "Mijozlar", value: formatNumber(c.totalUsers) },
        { label: "Umumiy aylanma", value: formatMoneyCompact(f.totalRevenue) },
      ],
      bullets: [],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Kirish slaydi: brend pozitsiyasi, qandolat bozoridagi imkoniyat va taqdimot maqsadi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-problem",
      sectionLabel: "02",
      title: "Bozordagi muammo",
      subtitle: "O'zbekistonda tort va shirinlik buyurtmalarining asosiy qismi hanuz tarqoq va qo'lda boshqariladi.",
      layout: "bullets",
      theme: "cocoa",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[3].url,
      overlayOpacity: 0.68,
      metrics: [
        { label: "Buyurtma kanali", value: "DM / qo'ng'iroq", note: "Standartlashmagan" },
        { label: "To'lov ishonchi", value: "Naqd / karta", note: "Himoyasiz o'tkazma" },
      ],
      bullets: [
        "Mijozlar ishonchli pishiriqchini topish, narx va yetkazish vaqtini solishtirish uchun o'nlab sahifalarni ko'rishga majbur",
        "Individual tort dizaynini yozishmada tushuntirish qiyin — natijada rad etish va kutilmagan o'zgarishlar ko'p",
        "Qandolat sexlari va pishiriqchilar uchun buyurtma hisobi, rasmiy chek va qayta sotuv vositalari yetishmaydi",
        "Umumiy ovqat yetkazish ilovalari nozik tort logistikasi va oldindan buyurtma modeliga moslashmagan",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Har bir investor avval muammoning haqiqiy og'rig'ini tushunishi kerak: vaqt, ishonch va dizayn xatoliklari.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-solution",
      sectionLabel: "03",
      title: "SweetMarket yechimi",
      subtitle: "Mijoz, pishiriqchi va korporativ hamkorlarni birlashtirgan to'liq siklli raqamli ekotizim.",
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[1].url,
      overlayOpacity: 0.66,
      metrics: [
        { label: "Yagona vitrina", value: "sweetmarket.uz", note: "Katalog va do'konlar" },
        { label: "AI Konstruktor", value: "Eskiz → Narx", note: "Individual buyurtma" },
        { label: "Hamkor kabineti", value: "my.sweetmarket.uz", note: "Buyurtma va domen" },
        { label: "To'lov va chek", value: "TolovGo + QR", note: "Rasmiy hisob-kitob" },
      ],
      bullets: [
        "Mijoz AI Tort Studiyasida o'z tort eskizini yaratadi va tasdiqlangan qandolatxonalardan aniq narx taklifini oladi",
        "Har bir hamkor shaxsiy katalog, narx siyosati, yetkazish vaqti va o'z domenini mustaqil boshqaradi",
        "Telegram bot orqali tezkor tasdiqlash, xarita manzili va 2FA bilan himoyalangan boshqaruv",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Muammoga javoban 4 tayanch blok: vitrina, AI dizayn, hamkor kabineti va xavfsiz to'lov.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-market",
      sectionLabel: "04",
      title: "Bozor hajmi: TAM · SAM · SOM",
      subtitle: "O'zbekiston qandolat bozori ko'lami va bosqichma-bosqich egallanadigan maqsadli ulush.",
      layout: "market",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[2].url,
      overlayOpacity: 0.72,
      metrics: [
        { label: "TAM", value: "$480 mln", note: "~6,1 trln so'm / yil" },
        { label: "SAM", value: "$92 mln", note: "~1,17 trln so'm / yil" },
        { label: "SOM (36 oy)", value: "$4,1 mln", note: "~52 mlrd so'm GMV" },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Daraja", "Segment", "Yillik hajm ($)", "Yillik hajm (so'm)"],
        rows: [
          ["TAM", "O'zbekiston qandolat, tort va shirinlik bozori", "$480 mln", "6,1 trln so'm"],
          ["SAM", "Toshkent va yirik shaharlar onlayn segmenti", "$92 mln", "1,17 trln so'm"],
          ["SOM", "3 yilda maqsadli ulush (SAM ning 4,5%)", "$4,1 mln", "52 mlrd so'm"],
        ],
      },
      marketSizing: {
        tam: {
          code: "TAM",
          title: "Umumiy bozor (O'zbekiston)",
          valuePrimary: "$480 mln",
          valueSecondary: "6,1 trln so'm / yil",
          shareLabel: "100%",
          description: "Respublika bo'ylab tort, pishiriq, shokolad va sovg'a shirinliklari yillik chakana savdosi bahosi.",
        },
        sam: {
          code: "SAM",
          title: "Raqamli xizmat ko'rsatiladigan bozor",
          valuePrimary: "$92 mln",
          valueSecondary: "1,17 trln so'm / yil",
          shareLabel: "19% TAM",
          description: "Toshkent va viloyat markazlarida internet/Telegram orqali buyurtma beruvchi uy-xo'jaliklari va B2B tadbirlar.",
        },
        som: {
          code: "SOM",
          title: "36 oylik maqsadli ulush",
          valuePrimary: "$4,1 mln",
          valueSecondary: "52 mlrd so'm GMV",
          shareLabel: "4,5% SAM",
          description: "400+ faol hamkor va oyiga ~18 000 buyurtma orqali erishiladigan boshlang'ich strategik maqsad.",
        },
        methodologyNote: "Hisob-kitob modeli: 1 USD ≈ 12 700 so'm. Qiymatlarni o'ng paneldan istalgan tadqiqot manbasiga moslab tahrirlash mumkin.",
      },
      notes: "TAM — butun bozor; SAM — onlayn xizmat ko'rsata oladigan shahar segmenti; SOM — yaqin 3 yilda real egallanadigan ulush.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-traction",
      sectionLabel: "05",
      title: "Asosiy ko'rsatkichlar",
      subtitle: `${periodLabel} holatiga ko'ra platformaning savdo hajmi, buyurtmalar bajarilishi va bozor qamrovi.`,
      layout: "kpis",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[4].url,
      overlayOpacity: 0.72,
      metrics: [
        {
          label: "Jami aylanma (GMV)",
          value: formatMoneyCompact(f.totalRevenue),
          note: `${formatNumber(f.totalOrders)} ta buyurtma`,
        },
        {
          label: "O'rtacha chek",
          value: formatMoneyFull(f.avgOrderValue),
          note: "Bekor qilinganlar kiritilmagan",
        },
        {
          label: "Yakunlangan buyurtmalar",
          value: formatNumber(f.completedOrders),
          note: `Bajarilish ulushi: ${completionRate}%`,
        },
        {
          label: "Faol mahsulotlar",
          value: formatNumber(m.activeProducts),
          note: `${formatNumber(m.categoriesCount)} ta kategoriya`,
        },
      ],
      bullets: [
        `Yetkazilgan buyurtmalar tushumi: ${formatMoneyFull(f.completedRevenue)}`,
        `Jarayondagi buyurtmalar soni: ${formatNumber(f.activeOrders)} ta`,
        `Ro'yxatdan o'tgan mijozlar: ${formatNumber(c.totalUsers)} nafar (${c.telegramRatePercent}% Telegram ulangan)`,
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Amaldagi operatsion natijalar va konversiya sifati.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-dynamics",
      sectionLabel: "06",
      title: "Oylik savdo dinamikasi",
      subtitle: "So'nggi 6 oy davomida buyurtmalar soni va umumiy aylanma o'sishi.",
      layout: "chart",
      theme: "editorial",
      accentColor: "#5B2E10",
      metrics: [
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
      chartTitle: "Oylar kesimida savdo hajmi (so'm)",
      chartBars: f.monthlySeries.map((item) => ({
        label: item.label,
        value: item.revenue,
        displayValue: formatMoneyCompact(item.revenue),
        secondary: `${formatNumber(item.orders)} ta`,
      })),
      table: {
        headers: ["Oy", "Buyurtmalar", "Aylanma"],
        rows: f.monthlySeries.map((item) => [
          item.label,
          formatNumber(item.orders),
          formatMoneyFull(item.revenue),
        ]),
      },
      notes: "Mavsumiy bayramlar va marketing kampaniyalari ta'sirini ko'rsatadi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-partners",
      sectionLabel: "07",
      title: "Hamkorlar tarmog'i",
      subtitle: "Tasdiqlangan qandolatxonalar, sexlar va restoranlar bo'yicha taklif bazasi.",
      layout: "table",
      theme: "slate",
      accentColor: "#0F172A",
      metrics: [
        { label: "Faol hamkorlar", value: formatNumber(m.activeRestaurants) },
        { label: "Tasdiqlangan", value: formatNumber(m.verifiedRestaurants) },
        { label: "Yangi arizalar", value: formatNumber(m.pendingApplications) },
        { label: "Ma'qullangan", value: formatNumber(m.approvedApplications) },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Hamkor nomi", "Yo'nalish", "Mahsulotlar", "Reyting", "Holat"],
        rows:
          m.topRestaurants.length > 0
            ? m.topRestaurants.map((r) => [
                r.name,
                r.category,
                formatNumber(r.productsCount),
                r.rating,
                r.isVerified ? "Tasdiqlangan" : "Faol",
              ])
            : [["Hozircha hamkorlar kiritilmagan", "—", "0", "—", "Kutilmoqda"]],
      },
      notes: "seller.sweetmarket.uz orqali hamkor qabul qilish va sifat nazorati.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-catalog",
      sectionLabel: "08",
      title: "Katalog va AI Tort Studiyasi",
      subtitle: "Kategoriyalar kesimida mahsulotlar ulushi va eng ommabop pozitsiyalar.",
      layout: "split",
      theme: "cocoa",
      accentColor: "#F59E0B",
      backgroundImage: DECK_BACKDROP_PRESETS[3].url,
      overlayOpacity: 0.78,
      metrics: [
        { label: "AI Tort dizaynlari", value: formatNumber(c.aiCakesCount) },
        { label: "O'rtacha baho", value: c.avgRating > 0 ? `${c.avgRating} / 5` : "—" },
      ],
      bullets:
        m.topProducts.length > 0
          ? m.topProducts.slice(0, 5).map(
              (p) => `${p.name} (${p.seller}) — ${formatMoneyFull(p.price)} · ${formatNumber(p.salesCount)} ta sotuv`
            )
          : ["Katalog to'ldirilmoqda."],
      chartTitle: "Kategoriyalar bo'yicha ulush (%)",
      chartBars: m.categoryBreakdown.slice(0, 6).map((cItem) => ({
        label: cItem.category,
        value: cItem.count,
        displayValue: `${cItem.sharePercent}%`,
        secondary: `${formatNumber(cItem.count)} ta`,
      })),
      table: { headers: [], rows: [] },
      notes: "AI tort studiyasi o'rtacha chekni va mijoz qaytish chastotasini oshiradi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-comparison",
      sectionLabel: "09",
      title: "Raqobat ustunligi",
      subtitle: "SweetMarket ixtisoslashgan qandolat platformasi sifatida mavjud muqobillardan nimasi bilan ajralib turadi.",
      layout: "comparison",
      theme: "editorial",
      accentColor: "#5B2E10",
      metrics: [
        { label: "Komissiya modeli", value: "Shaffof", note: "Yakunlangan buyurtmadan" },
        { label: "Faol tariflar", value: formatNumber(org.tariffs.length || 3) },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Mezon", "SweetMarket", "Instagram / Telegram", "Umumiy yetkazish"],
        rows: [
          ["AI individual tort eskizi", "Bor", "Yo'q", "Yo'q"],
          ["Narx va do'konlarni solishtirish", "Bor", "Qo'lda", "Cheklangan"],
          ["Rasmiy QR chek va to'lov kafolati", "Bor", "Yo'q", "Qisman"],
          ["Hamkor shaxsiy domenga ulanishi", "Bor", "Yo'q", "Yo'q"],
          ["Maxsus tort logistikasi (oldindan)", "Bor", "Kelishuv asosida", "Moslashmagan"],
          ["2FA va yopiq hamkor CRM kabineti", "Bor", "Yo'q", "Bazaviy"],
        ],
      },
      notes: "Ixtisoslashuv — asosiy himoya devori (moat).",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-forecast",
      sectionLabel: "10",
      title: "3 yillik moliyaviy prognoz",
      subtitle: "Joriy o'rtacha chek asosida 3 ssenariy bo'yicha yillik aylanma (GMV) va platforma daromadi bahosi.",
      layout: "forecast",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[4].url,
      overlayOpacity: 0.74,
      metrics: [
        { label: "1-yil GMV (Asosiy)", value: formatMoneyCompact(forecastYear1Gmv), note: `~${formatNumber(forecastYear1Orders)} buyurtma` },
        { label: "2-yil GMV (Asosiy)", value: formatMoneyCompact(forecastYear2Gmv), note: `~${formatNumber(forecastYear2Orders)} buyurtma` },
        { label: "3-yil GMV (Asosiy)", value: formatMoneyCompact(forecastYear3Gmv), note: `~${formatNumber(forecastYear3Orders)} buyurtma` },
        { label: "3-yil sof komissiya (10%)", value: formatMoneyCompact(forecastYear3Gmv * commissionRate), note: "Obunalarsiz baho" },
      ],
      bullets: [
        `Hisob-kitob asosi: o'rtacha chek ${formatMoneyFull(effectiveAov)}, o'rtacha platforma komissiyasi 10%`,
        "Asosiy ssenariydan tashqari Konservativ (-30%) va Tez o'sish (+45%) modellari taqqoslangan",
      ],
      chartTitle: "Yillik GMV prognozi (Asosiy ssenariy, so'm)",
      chartBars: [
        {
          label: "2026 (1-yil)",
          value: forecastYear1Gmv,
          displayValue: formatMoneyCompact(forecastYear1Gmv),
          secondary: formatMoneyCompact(forecastYear1Gmv * commissionRate),
        },
        {
          label: "2027 (2-yil)",
          value: forecastYear2Gmv,
          displayValue: formatMoneyCompact(forecastYear2Gmv),
          secondary: formatMoneyCompact(forecastYear2Gmv * commissionRate),
        },
        {
          label: "2028 (3-yil)",
          value: forecastYear3Gmv,
          displayValue: formatMoneyCompact(forecastYear3Gmv),
          secondary: formatMoneyCompact(forecastYear3Gmv * commissionRate),
        },
      ],
      table: {
        headers: ["Davr", "Konservativ GMV", "Asosiy GMV", "Tez o'sish GMV", "Daromad (10%)"],
        rows: [
          [
            "2026 (1-yil)",
            formatMoneyCompact(forecastYear1Gmv * 0.7),
            formatMoneyCompact(forecastYear1Gmv),
            formatMoneyCompact(forecastYear1Gmv * 1.45),
            formatMoneyCompact(forecastYear1Gmv * commissionRate),
          ],
          [
            "2027 (2-yil)",
            formatMoneyCompact(forecastYear2Gmv * 0.7),
            formatMoneyCompact(forecastYear2Gmv),
            formatMoneyCompact(forecastYear2Gmv * 1.45),
            formatMoneyCompact(forecastYear2Gmv * commissionRate),
          ],
          [
            "2028 (3-yil)",
            formatMoneyCompact(forecastYear3Gmv * 0.7),
            formatMoneyCompact(forecastYear3Gmv),
            formatMoneyCompact(forecastYear3Gmv * 1.45),
            formatMoneyCompact(forecastYear3Gmv * commissionRate),
          ],
        ],
      },
      notes: "Prognoz ssenariylari model asosida tuzilgan; o'ng paneldan qiymatlarni o'zgartirish mumkin.",
      status: "reja",
      elements: [],
    },
    {
      id: "slide-roadmap",
      sectionLabel: "11",
      title: "Strategik yo'l xaritasi va jamoa",
      subtitle: "Keyingi 12 oy uchun ustuvor maqsadlar, hududiy kengayish va boshqaruv.",
      layout: "table",
      theme: "obsidian",
      accentColor: "#D97706",
      backgroundImage: DECK_BACKDROP_PRESETS[2].url,
      overlayOpacity: 0.76,
      metrics: [
        { label: "Jamoa a'zolari", value: formatNumber(org.teamMembersCount || 1) },
        { label: "Bosqichlar", value: "4 chorak" },
        { label: "Maqsad", value: "Hududiy masshtab" },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Chorak", "Yo'nalish", "Asosiy natija", "Mas'ul", "Holat"],
        rows: [
          ["Q1", "Hamkorlar onboarding", "seller.sweetmarket.uz orqali avtomatik ariza oqimi", "Hamkorlik bo'limi", "Jarayonda"],
          ["Q2", "Mobil ilova va SEO", "Android API va qidiruv indeksatsiyasini kengaytirish", "Texnologiya", "Jarayonda"],
          ["Q3", "Hududiy kengayish", "Samarqand, Buxoro va Farg'ona vodiysida hamkor tarmoq", "Biznes rivoji", "Reja"],
          ["Q4", "B2B va korporativ", "Ofis sovg'alari, banket va obuna yetkazib berish", "Savdo bo'limi", "Reja"],
        ],
      },
      notes: "Yakunlovchi slayd: aniq bosqichlar, hamkorlik taklifi va aloqa.",
      status: "reja",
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
    overlayOpacity: 0.72,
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
