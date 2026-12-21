import type { PitchDeckSnapshot, PitchSlide } from "../types/pitchDeck";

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

  return [
    {
      id: "slide-cover",
      sectionLabel: "01",
      title: storeName,
      subtitle: `${snapshot.tagline}. O'zbekiston bo'ylab pishiriqchilar, qandolat sexlari va restoranlarni yagona raqamli bozorda birlashtiruvchi platforma.`,
      layout: "cover",
      theme: "obsidian",
      accentColor: "#D97706",
      metrics: [
        { label: "Hisobot davri", value: periodLabel },
        { label: "Faol hamkorlar", value: formatNumber(m.activeRestaurants) },
        { label: "Mijozlar", value: formatNumber(c.totalUsers) },
        { label: "Umumiy aylanma", value: formatMoneyCompact(f.totalRevenue) },
      ],
      bullets: [],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Kirish qismi: loyiha maqsadi, qandolat bozoridagi muammo va SweetMarket yechimi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-kpis",
      sectionLabel: "02",
      title: "Asosiy ko'rsatkichlar",
      subtitle: `${periodLabel} holatiga ko'ra platformaning savdo hajmi, buyurtmalar bajarilishi va bozor qamrovi.`,
      layout: "kpis",
      theme: "editorial",
      accentColor: "#5B2E10",
      metrics: [
        {
          label: "Jami aylanma (GMV)",
          value: formatMoneyCompact(f.totalRevenue),
          note: `${formatNumber(f.totalOrders)} ta buyurtma`,
        },
        {
          label: "O'rtacha chek",
          value: formatMoneyFull(f.avgOrderValue),
          note: "Bekor qilinganlar hisobga olinmagan",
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
        `Promokod orqali berilgan chegirmalar: ${formatMoneyFull(f.totalPromoDiscount)}`,
      ],
      chartBars: [],
      table: {
        headers: ["Ko'rsatkich", "Qiymat", "Izoh"],
        rows: [
          ["Jami aylanma", formatMoneyFull(f.totalRevenue), "Barcha faol va yakunlangan buyurtmalar"],
          ["Yakunlangan tushum", formatMoneyFull(f.completedRevenue), `${completionRate}% konversiya`],
          ["Ro'yxatdan o'tgan mijozlar", formatNumber(c.totalUsers), `${c.telegramRatePercent}% Telegram ulangan`],
          ["Faol hamkor nuqtalar", formatNumber(m.activeRestaurants), `${formatNumber(m.verifiedRestaurants)} tasi tasdiqlangan`],
        ],
      },
      notes: "Asosiy moliyaviy va operatsion ko'rsatkichlar qisqa jadvali.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-dynamics",
      sectionLabel: "03",
      title: "Oylik savdo dinamikasi",
      subtitle: "So'nggi 6 oy davomida buyurtmalar soni va umumiy aylanma o'sishi.",
      layout: "chart",
      theme: "editorial",
      accentColor: "#5B2E10",
      metrics: [
        { label: "6 oylik aylanma", value: formatMoneyCompact(f.monthlySeries.reduce((s, x) => s + x.revenue, 0)) },
        { label: "6 oylik buyurtmalar", value: formatNumber(f.monthlySeries.reduce((s, x) => s + x.orders, 0)) },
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
      notes: "Mavsumiylik va marketing kampaniyalari ta'sirini izohlash uchun foydalaniladi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-partners",
      sectionLabel: "04",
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
      notes: "Hamkorlar geografiyasi va seller.sweetmarket.uz portali orqali yangi ulanish tezligi.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-catalog",
      sectionLabel: "05",
      title: "Katalog va talab tuzilmasi",
      subtitle: "Kategoriyalar bo'yicha mahsulotlar taqsimoti va savdo ulushi.",
      layout: "split",
      theme: "editorial",
      accentColor: "#5B2E10",
      metrics: [
        { label: "Jami SKU", value: formatNumber(m.totalProducts) },
        { label: "Faol toifalar", value: formatNumber(m.categoriesCount) },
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
      table: {
        headers: ["Kategoriya", "Mahsulot soni", "Ulush", "Savdo qiymati"],
        rows:
          m.categoryBreakdown.length > 0
            ? m.categoryBreakdown.map((item) => [
                item.category,
                formatNumber(item.count),
                `${item.sharePercent}%`,
                formatMoneyFull(item.salesValue),
              ])
            : [["Ma'lumot yo'q", "0", "0%", "0 so'm"]],
      },
      notes: "Eng yuqori talabga ega segmentlar va assortimentni kengaytirish yo'nalishlari.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-product",
      sectionLabel: "06",
      title: "Mahsulot, AI Studiya va mijozlar",
      subtitle: "Individual tort buyurtmalari va mijozlarni ushlab qolish mexanizmlari.",
      layout: "kpis",
      theme: "cocoa",
      accentColor: "#F59E0B",
      metrics: [
        {
          label: "AI Tort dizaynlari",
          value: formatNumber(c.aiCakesCount),
          note: "Shaxsiy eskiz va narxlash",
        },
        {
          label: "Mijozlar bazasi",
          value: formatNumber(c.totalUsers),
          note: `${c.telegramRatePercent}% Telegram bot bilan bog'langan`,
        },
        {
          label: "O'rtacha baho",
          value: c.avgRating > 0 ? `${c.avgRating} / 5` : "—",
          note: `${formatNumber(c.reviewsCount)} ta sharh asosida`,
        },
        {
          label: "Promo faolligi",
          value: formatNumber(c.promoRedemptions),
          note: `${formatNumber(c.activePromos)} ta faol promokod`,
        },
      ],
      bullets: [
        "Yagona savatcha, TolovGo (Payme / Click / Uzum) to'lovlari va rasmiy QR cheklar",
        "Hamkorlar uchun my.sweetmarket.uz kabineti va shaxsiy domen ulash imkoniyati",
        "Ikki bosqichli autentifikatsiya (2FA) va qat'iy kirish nazorati bilan himoyalangan infratuzilma",
      ],
      chartBars: [],
      table: { headers: [], rows: [] },
      notes: "Texnologik ustunliklar: AI tort konstruktori, Telegram bot va xavfsiz ekotizim.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-model",
      sectionLabel: "07",
      title: "Biznes model va jamoa",
      subtitle: "Daromad manbalari, amaldagi tariflar va boshqaruv jamoasi.",
      layout: "table",
      theme: "editorial",
      accentColor: "#5B2E10",
      metrics: [
        { label: "Jamoa a'zolari", value: formatNumber(org.teamMembersCount || 1) },
        { label: "Faol tariflar", value: formatNumber(org.tariffs.length) },
      ],
      bullets: [
        "Har bir yakunlangan buyurtmadan shaffof platforma komissiyasi",
        "Hamkorlar uchun kengaytirilgan obuna paketlari va shaxsiy domen xizmati",
        "AI tort dizayn buyurtmalari va reklama joylashtirish orqali qo'shimcha daromad",
      ],
      chartBars: [],
      table: {
        headers: ["Tarif nomi", "Narx", "To'lov davri", "Tavsif"],
        rows:
          org.tariffs.length > 0
            ? org.tariffs.map((t) => [
                t.name,
                t.priceLabel,
                t.billingNote || "Oylik",
                t.summary || "—",
              ])
            : [
                ["Start", "Komissiya asosida", "Buyurtmadan", "Yangi qandolatxona va pishiriqchilar uchun"],
                ["Pro", "Kelishilgan tarif", "Oylik", "Shaxsiy domen, prioritet joylashuv va analitika"],
                ["Enterprise", "Individual", "Yillik / Oylik", "Tarmoq restoranlari va yirik sexlar uchun"],
              ],
      },
      notes: "Monetizatsiya tuzilmasi va jamoaning strategik mas'uliyat taqsimoti.",
      status: "tayyor",
      elements: [],
    },
    {
      id: "slide-roadmap",
      sectionLabel: "08",
      title: "Strategik yo'l xaritasi",
      subtitle: "Keyingi 12 oy uchun ustuvor maqsadlar va rivojlanish bosqichlari.",
      layout: "table",
      theme: "obsidian",
      accentColor: "#D97706",
      metrics: [
        { label: "Bosqichlar", value: "4 chorak" },
        { label: "Asosiy e'tibor", value: "Hududiy o'sish" },
      ],
      bullets: [],
      chartBars: [],
      table: {
        headers: ["Chorak", "Yo'nalish", "Asosiy natija", "Mas'ul", "Holat"],
        rows: [
          ["Q1", "Hamkorlar onboarding", "seller.sweetmarket.uz orqali arizalarni avtomatlashtirish", "Hamkorlik bo'limi", "Jarayonda"],
          ["Q2", "Mobil ilova va SEO", "Android API va qidiruv indeksatsiyasini kengaytirish", "Texnologiya", "Jarayonda"],
          ["Q3", "Hududiy kengayish", "Samarqand, Buxoro va Farg'ona vodiysida hamkor tarmoq", "Biznes rivoji", "Reja"],
          ["Q4", "Korporativ buyurtmalar", "B2B sovg'alar, banket va obuna yetkazib berish tizimi", "Savdo bo'limi", "Reja"],
        ],
      },
      notes: "Investorlar va hamkorlar bilan muhokama qilinadigan aniq keyingi qadamlar.",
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
    theme: "editorial",
    accentColor: "#5B2E10",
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
