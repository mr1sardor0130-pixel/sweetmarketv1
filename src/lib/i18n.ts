export type SiteLang = "uz" | "ru" | "en";

export const SITE_LANG_STORAGE_KEY = "sweetmarket_site_lang";

export const SITE_LANG_OPTIONS: Array<{ code: SiteLang; label: string }> = [
  { code: "uz", label: "UZ" },
  { code: "ru", label: "RU" },
  { code: "en", label: "EN" },
];

export function loadSavedSiteLang(): SiteLang {
  if (typeof window === "undefined") return "uz";
  try {
    const raw = window.localStorage.getItem(SITE_LANG_STORAGE_KEY);
    if (raw === "uz" || raw === "ru" || raw === "en") return raw;
  } catch {
    // ignore storage access issues
  }
  return "uz";
}

export function saveSiteLang(lang: SiteLang): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SITE_LANG_STORAGE_KEY, lang);
  } catch {
    // ignore storage access issues
  }
}

export interface AdvantageStepItem {
  number: string;
  title: string;
  description: string;
}

export interface AdvantageHighlightItem {
  id: "no_app" | "dual_mode" | "marketplace" | "gift_suite";
  kicker: string;
  title: string;
  description: string;
  metric: string;
}

export interface OccasionIdeaItem {
  id: string;
  label: string;
  subtitle: string;
  action: "search" | "ai_cake";
  query: string;
}

export interface SeoFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface SiteDictionary {
  nav: {
    home: string;
    catalog: string;
    aiStudio: string;
    restaurants: string;
    orders: string;
    cart: string;
    favorites: string;
  };
  hero: {
    eyebrowCity: string;
    title: string;
    subtitle: string;
    ctaCatalog: string;
    ctaGiftAdvisor: string;
    ctaAiStudio: string;
    freeDeliveryLabel: string;
    speedsTitle: string;
    speedsSubtitle: string;
    cashbackLabel: string;
  };
  utility: {
    freeDeliveryFrom: string;
    languageLabel: string;
  };
  steps: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: AdvantageStepItem[];
  };
  advantages: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: AdvantageHighlightItem[];
  };
  occasions: {
    eyebrow: string;
    title: string;
    subtitle: string;
    ctaAiLabel: string;
    ctaCatalogLabel: string;
    items: OccasionIdeaItem[];
  };
  faq: {
    eyebrow: string;
    title: string;
    subtitle: string;
    items: SeoFaqItem[];
  };
  footer: {
    description: string;
    pagesTitle: string;
    partnerApply: string;
    teamLink: string;
    serviceTitle: string;
    freeDeliveryFrom: string;
    telegramTitle: string;
    catalogLink: string;
    aiStudioLink: string;
  };
}

export const SITE_DICTIONARY: Record<SiteLang, SiteDictionary> = {
  uz: {
    nav: {
      home: "Asosiy",
      catalog: "Katalog",
      aiStudio: "AI Tort Studiyasi",
      restaurants: "Restoranlar",
      orders: "Buyurtmalar",
      cart: "Savatcha",
      favorites: "Sevimlilar",
    },
    hero: {
      eyebrowCity: "Toshkent va Samarqand",
      title: "Mualliflik tortlari va bayram shirinliklari",
      subtitle:
        "Ilova yuklab olish shart emas: tayyor vitrinadan 45 daqiqada tanlang yoki AI Tort Studiyasida o'z g'oyangizni yarating — Toshkent va Samarqandning saralangan ustalaridan.",
      ctaCatalog: "Katalogni ko'rish",
      ctaGiftAdvisor: "AI Sovg'a Maslahatchisi",
      ctaAiStudio: "AI Tort Studiyasi",
      freeDeliveryLabel: "dan bepul yetkazish",
      speedsTitle: "45 daqiqadan · Belgilangan vaqt",
      speedsSubtitle: "Tezkor yoki rejalashtirilgan",
      cashbackLabel: "har bir xariddan bonus",
    },
    utility: {
      freeDeliveryFrom: "dan yuqori buyurtmalarda bepul yetkazish",
      languageLabel: "Sayt tili",
    },
    steps: {
      eyebrow: "Qanday ishlaydi",
      title: "G'oyadan bayram dasturxonigacha — uch qadam",
      subtitle:
        "Ilova o'rnatish, uzoq yozishmalar va kutishlarsiz. Hamma jarayon brauzer va Telegram'ning o'zida ochiq va shaffof.",
      items: [
        {
          number: "01",
          title: "Tayyor vitrinadan tanlang yoki AI bilan yarating",
          description:
            "Tayyor mualliflik tortini bir zumda savatchaga qo'shing yoki AI Tort Studiyasida shakl, ta'm, rang, vazn va tabrik yozuvini kiritib shaxsiy dizayn oling.",
        },
        {
          number: "02",
          title: "Saralangan qandolatchi tasdiqlaydi va pishiradi",
          description:
            "Toshkent va Samarqanddagi tasdiqlangan qandolatxonalar reyting va narx bilan javob beradi. Buyurtma faqat yangi masalliqlardan shu kuni tayyorlanadi.",
        },
        {
          number: "03",
          title: "45 daqiqadan boshlab eshigingizgacha",
          description:
            "Tayyor desertlar 45 daqiqadan, maxsus buyurtmalar esa kelishilgan aniq soatda ehtiyotkorlik bilan sham, shar va otkritka bilan yetkaziladi.",
        },
      ],
    },
    advantages: {
      eyebrow: "Nega SweetMarket",
      title: "Bitta platformada ko'proq erkinlik va tezlik",
      subtitle:
        "Faqat bitta ilova yoki cheklangan shablonlar bilan kifoyalanmang — tayyor assortiment, sun'iy intellekt dizayni va real ustalar raqobati bitta joyda.",
      items: [
        {
          id: "no_app",
          kicker: "01 · Tez start",
          title: "Ilovasiz, 30 soniyada buyurtma",
          description:
            "App Store yoki Google Play'da qidirish va xotira sarflash shart emas. Brauzer yoki Telegram orqali kiring — Wentric ID bilan bir zumda avtorizatsiya.",
          metric: "0 MB yuklash",
        },
        {
          id: "dual_mode",
          kicker: "02 · Ikki rejim",
          title: "Tayyor vitrina + AI Tort Studiyasi",
          description:
            "Shoshilinch bayram uchun 45 daqiqada yetkaziladigan tayyor tortlar mavjud. Noyob sovg'a kerak bo'lsa, AI orqali noldan eskiz yarating.",
          metric: "45 daq tayyor / AI eskiz",
        },
        {
          id: "marketplace",
          kicker: "03 · Erkin tanlov",
          title: "Bir nechta usta va halol narx",
          description:
            "Bitta konditer bilan cheklanmaysiz: Toshkent va Samarqanddagi o'nlab ustaxonalar narxi, haqiqiy sharhlari va uslubini yonma-yon solishtiring.",
          metric: "Toshkent · Samarqand",
        },
        {
          id: "gift_suite",
          kicker: "04 · G'amxo'rlik",
          title: "Sovg'a to'plami, eslatmalar va cashback",
          description:
            "Tortga sham, geliy shar, topper va tabrik otkritkasi qo'shing. Yaqinlaringiz tug'ilgan kunini eslab qolamiz va har xariddan bonus qaytaramiz.",
          metric: "Bonus + eslatma",
        },
      ],
    },
    occasions: {
      eyebrow: "Bayram g'oyalari",
      title: "Har bir sabab uchun tayyor yo'nalish",
      subtitle:
        "Katalogdan tayyor shirinlik tanlang yoki AI Tort Studiyasiga o'tib o'zingizga mos noyob variantni yig'ing.",
      ctaAiLabel: "AI Studiyani ochish",
      ctaCatalogLabel: "Barcha katalog",
      items: [
        {
          id: "birthday",
          label: "Tug'ilgan kun",
          subtitle: "Imli va tabrik yozuvli bayram tortlari",
          action: "search",
          query: "tug'ilgan kun",
        },
        {
          id: "bento",
          label: "Bento-tort",
          subtitle: "Ixcham sovg'a va qisqa iliq so'zlar",
          action: "search",
          query: "bento",
        },
        {
          id: "kids",
          label: "Bolalar uchun",
          subtitle: "Yorqin bezak, multfilm va tabiiy krem",
          action: "search",
          query: "bolalar",
        },
        {
          id: "couple",
          label: "Ikki kishi uchun",
          subtitle: "Romantik uchrashuv va miniatyura dizayn",
          action: "ai_cake",
          query: "",
        },
        {
          id: "parents",
          label: "Ota-onalar uchun",
          subtitle: "Klassik ta'm, sokin va nafis ko'rinish",
          action: "search",
          query: "klassik",
        },
        {
          id: "friends",
          label: "Do'stlar uchun",
          subtitle: "Hazil yozuvli bento va shirinlik setlari",
          action: "search",
          query: "set",
        },
      ],
    },
    faq: {
      eyebrow: "Ko'p beriladigan savollar",
      title: "Buyurtma va yetkazish haqida muhim ma'lumotlar",
      subtitle:
        "Toshkent va Samarqand bo'ylab yetkazish, narxlar, allergiya va maxsus dizayn bo'yicha aniq javoblar.",
      items: [
        {
          id: "delivery-speed",
          question: "Toshkent va Samarqand bo'ylab tort qancha vaqtda yetkaziladi?",
          answer:
            "Tayyor vitrinadagi tort va shirinliklar Toshkent va Samarqand bo'ylab 45 daqiqadan boshlab ekspress tarzda yetkazib beriladi. Maxsus AI dizayndagi yoki ko'p qavatli buyurtma tortlar odatda 3 soatdan boshlab yoki siz tanlagan aniq sana va vaqt oralig'ida yetkaziladi.",
        },
        {
          id: "ready-vs-ai",
          question: "Tayyor vitrina va AI Tort Studiyasining farqi nima?",
          answer:
            "Tayyor vitrina shoshilinch holatlar uchun ideal: mavjud tortlarni darhol ko'rasiz va 45 daqiqada buyurtma qilasiz. AI Tort Studiyasi esa noyob g'oya uchun yaratilgan — ta'm, shakl, rang, vazn va yozuvni tanlab eskiz olasiz, hamkor qandolatxonalar esa aniq narx va vaqtni tasdiqlaydi.",
        },
        {
          id: "no-app-required",
          question: "Buyurtma berish uchun mobil ilova yuklab olish shartmi?",
          answer:
            "Yo'q, hech qanday ilova o'rnatish shart emas. SweetMarket brauzerda ham, Telegram'da ham to'liq ishlaydi. Telefon xotirasini band qilmasdan 30 soniyada buyurtma berishingiz va holatini kuzatishingiz mumkin.",
        },
        {
          id: "inscriptions",
          question: "Tortga o'zbekcha, ruscha yoki inglizcha yozuv yozdirish mumkinmi?",
          answer:
            "Ha, savatchada yoki AI Tort Studiyasida istalgan tilda tabrik yozuvi, ism, sana yoki qisqa hazil qo'shishingiz mumkin. Buyurtma qandolatchiga o'tishidan oldin matn imlosini yana bir bor tekshirib olishingiz qulay.",
        },
        {
          id: "allergens",
          question: "Allergiya yoki tarkib bo'yicha cheklovlar bo'lsa qanday tekshiriladi?",
          answer:
            "Har bir mahsulot va tort kartochkasida asosiy ta'm hamda tavsif ko'rsatiladi. Yong'oq, laktoza, asal, glyuten yoki shakar cheklovlari bo'lsa, buyurtma izohida qayd qiling — hamkor usta to'lovdan oldin aniq tarkibni tasdiqlaydi.",
        },
        {
          id: "pricing",
          question: "Tort narxi qanday shakllanadi va bir nechta ustani solishtirish mumkinmi?",
          answer:
            "Tayyor tortlarda narxlar qat'iy va ochiq ko'rsatiladi. AI maxsus buyurtmalarda tizim taxminiy bozor narxini hisoblaydi va bir nechta hamkor qandolatxonalar taklifini solishtirib, o'zingizga ma'qul reyting hamda narxni tanlashingiz mumkin.",
        },
        {
          id: "gift-extras",
          question: "Tort bilan birga sham, shar, topper yoki otkritka qo'shish mumkinmi?",
          answer:
            "Ha, buyurtma rasmiylashtirish vaqtida tug'ilgan kun shamlari, tabrik otkritkasi, topper va boshqa sovg'a qo'shimchalarini bitta savatchada tanlashingiz mumkin. Bundan tashqari, yaqinlaringiz tug'ilgan kunini eslatma sifatida saqlab qo'yish imkoniyati bor.",
        },
        {
          id: "login-cashback",
          question: "Qanday kirish mumkin va cashback qanday ishlaydi?",
          answer:
            "Platformaga Wentric ID (yagona 9 xonali raqamli hisob) yoki Telegram orqali xavfsiz kirish mumkin — ikkala hisobni bir-biriga bog'lash qo'llab-quvvatlanadi. Har bir muvaffaqiyatli xariddan bonus (cashback) to'planadi va keyingi buyurtmalarda chegirma sifatida ishlatiladi.",
        },
      ],
    },
    footer: {
      description:
        "Toshkent va Samarqand bo'ylab tayyor vitrina, AI mualliflik tortlari va saralangan qandolatxonalar markazlashgan bozori.",
      pagesTitle: "Sahifalar",
      partnerApply: "Hamkor bo'lish",
      teamLink: "Jamoa (Wentric)",
      serviceTitle: "Xizmat va Yetkazish",
      freeDeliveryFrom: "dan boshlab bepul yetkazish",
      telegramTitle: "Telegram va Kabinet",
      catalogLink: "Katalog",
      aiStudioLink: "AI Tort Studiyasi",
    },
  },
  ru: {
    nav: {
      home: "Главная",
      catalog: "Каталог",
      aiStudio: "AI Студия",
      restaurants: "Кондитерские",
      orders: "Заказы",
      cart: "Корзина",
      favorites: "Избранное",
    },
    hero: {
      eyebrowCity: "Ташкент и Самарканд",
      title: "Авторские торты и праздничные десерты",
      subtitle:
        "Без установки приложения: готовая витрина с доставкой от 45 минут или уникальный дизайн в AI Студии — от проверенных кондитерских Ташкента и Самарканда.",
      ctaCatalog: "Открыть каталог",
      ctaGiftAdvisor: "AI Подбор подарка",
      ctaAiStudio: "AI Студия тортов",
      freeDeliveryLabel: "— бесплатная доставка",
      speedsTitle: "От 45 минут · К точному часу",
      speedsSubtitle: "Экспресс или по расписанию",
      cashbackLabel: "бонусы с каждого заказа",
    },
    utility: {
      freeDeliveryFrom: "— бесплатная доставка от этой суммы",
      languageLabel: "Язык сайта",
    },
    steps: {
      eyebrow: "Как это работает",
      title: "От идеи до праздничного стола — три шага",
      subtitle:
        "Без скачивания приложения, лишних шаблонов и долгих переписок. Всё происходит прозрачно прямо в браузере или Telegram.",
      items: [
        {
          number: "01",
          title: "Выберите с витрины или создайте в AI Студии",
          description:
            "Добавьте готовый торт в корзину за пару секунд либо задайте форму, вкус, цвет, вес и надпись в AI Студии и получите эскиз.",
        },
        {
          number: "02",
          title: "Проверенный мастер подтверждает и печёт вручную",
          description:
            "Партнёрские кондитерские Ташкента и Самарканда отвечают с точной ценой и рейтингом. Торт готовится из свежих ингредиентов в день заказа.",
        },
        {
          number: "03",
          title: "Аккуратно привозим от 45 минут",
          description:
            "Готовые десерты доставляем от 45 минут, а торты по индивидуальному дизайну — к выбранному часу вместе со свечами, шарами и открыткой.",
        },
      ],
    },
    advantages: {
      eyebrow: "Почему SweetMarket",
      title: "Больше выбора и скорости в одном окне",
      subtitle:
        "Не ограничивайтесь одним приложением или жёсткими шаблонами — готовая витрина, AI-дизайн и честная конкуренция мастеров собраны вместе.",
      items: [
        {
          id: "no_app",
          kicker: "01 · Мгновенный вход",
          title: "Заказ за 30 секунд без приложения",
          description:
            "Не нужно искать в App Store или Google Play и занимать память телефона. Работает прямо в браузере и Telegram с единым Wentric ID.",
          metric: "0 МБ загрузки",
        },
        {
          id: "dual_mode",
          kicker: "02 · Два режима",
          title: "Готовая витрина + AI Студия тортов",
          description:
            "Нужен торт срочно — выбирайте готовый с доставкой от 45 минут. Хотите особенный подарок — создайте уникальный эскиз с помощью ИИ.",
          metric: "45 мин готовый / AI эскиз",
        },
        {
          id: "marketplace",
          kicker: "03 · Честный выбор",
          title: "Несколько мастеров и открытые цены",
          description:
            "Сравнивайте десятки проверенных кондитерских Ташкента и Самарканда по стилю, рейтингу, реальным отзывам и итоговой стоимости.",
          metric: "Ташкент · Самарканд",
        },
        {
          id: "gift_suite",
          kicker: "04 · Всё к празднику",
          title: "Подарки, напоминания и кэшбэк",
          description:
            "Добавляйте свечи, топперы, шары и открытку в один заказ. Сохраняйте дни рождения близких и копите бонусы с каждой покупки.",
          metric: "Бонусы + напоминания",
        },
      ],
    },
    occasions: {
      eyebrow: "Идеи по поводу",
      title: "Готовая подборка для любого праздника",
      subtitle:
        "Выберите повод для быстрого поиска по каталогу или перейдите в AI Студию для персонального торта.",
      ctaAiLabel: "Открыть AI Студию",
      ctaCatalogLabel: "Весь каталог",
      items: [
        {
          id: "birthday",
          label: "День рождения",
          subtitle: "Именные торты с тёплым поздравлением",
          action: "search",
          query: "tug'ilgan kun",
        },
        {
          id: "bento",
          label: "Бенто-торт",
          subtitle: "Камерный подарок и короткая надпись",
          action: "search",
          query: "bento",
        },
        {
          id: "kids",
          label: "Для детей",
          subtitle: "Яркий декор и нежный натуральный крем",
          action: "search",
          query: "bolalar",
        },
        {
          id: "couple",
          label: "Для двоих",
          subtitle: "Романтичный вечер и персональный эскиз",
          action: "ai_cake",
          query: "",
        },
        {
          id: "parents",
          label: "Для родителей",
          subtitle: "Классические вкусы и сдержанная эстетика",
          action: "search",
          query: "klassik",
        },
        {
          id: "friends",
          label: "Для друзей",
          subtitle: "Бенто с юмором и сладкие боксы",
          action: "search",
          query: "set",
        },
      ],
    },
    faq: {
      eyebrow: "Частые вопросы",
      title: "Всё о доставке, ценах и заказе",
      subtitle:
        "Короткие и честные ответы о доставке по Ташкенту и Самарканду, сроках, составе и оплате.",
      items: [
        {
          id: "delivery-speed",
          question: "За сколько времени доставляется торт по Ташкенту и Самарканду?",
          answer:
            "Торты и десерты с готовой витрины доставляются по Ташкенту и Самарканду от 45 минут. Индивидуальные заказы и торты из AI Студии обычно готовятся и приезжают от 3 часов или к выбранному вами точному времени.",
        },
        {
          id: "ready-vs-ai",
          question: "Чем отличается готовая витрина от AI Студии тортов?",
          answer:
            "Готовая витрина выручает, когда десерт нужен срочно — вы видите реальные фото и цену сразу. AI Студия подходит для персонального подарка: вы задаёте форму, вкус, декор, вес и надпись, получаете эскиз и точные предложения от мастеров.",
        },
        {
          id: "no-app-required",
          question: "Нужно ли скачивать приложение для заказа?",
          answer:
            "Нет. SweetMarket полноценно работает прямо в браузере и Telegram без скачивания из App Store или Google Play. Оформить заказ и отслеживать доставку можно за 30 секунд с любого устройства.",
        },
        {
          id: "inscriptions",
          question: "Можно ли сделать надпись на узбекском, русском или английском языке?",
          answer:
            "Да. В корзине или в AI Студии можно указать любое имя, дату, пожелание или шутку на нужном языке. Перед передачей заказа мастеру удобно проверить написание каждого слова.",
        },
        {
          id: "allergens",
          question: "Как уточнить состав и предупредить об аллергии?",
          answer:
            "Описание и основные вкусы указаны в карточке каждого десерта. Если есть ограничения по орехам, лактозе, мёду, глютену или сахару, напишите об этом в комментарии к заказу — кондитер подтвердит состав до оплаты.",
        },
        {
          id: "pricing",
          question: "Как формируется цена и можно ли сравнить несколько кондитерских?",
          answer:
            "На готовой витрине цены фиксированы и видны сразу. Для индивидуального заказа через AI Студию система рассчитывает ориентировочную стоимость, после чего вы можете выбрать лучшее предложение среди партнёрских кондитерских.",
        },
        {
          id: "gift-extras",
          question: "Можно ли добавить свечи, шары, топпер или открытку к торту?",
          answer:
            "Да, праздничные свечи, открытку и дополнительные аксессуары можно добавить прямо в корзине в один клик. Также доступен календарь напоминаний о днях рождения близких.",
        },
        {
          id: "login-cashback",
          question: "Как войти в кабинет и работает ли кэшбэк?",
          answer:
            "Вход доступен через единый Wentric ID (9-значный профиль) или Telegram, при этом оба аккаунта можно связать в один кабинет. За каждый выполненный заказ начисляются бонусы, которыми можно оплачивать часть следующих покупок.",
        },
      ],
    },
    footer: {
      description:
        "Единый маркетплейс готовых десертов, авторских тортов с AI-дизайном и проверенных кондитерских в Ташкенте и Самарканде.",
      pagesTitle: "Страницы",
      partnerApply: "Стать партнёром",
      teamLink: "Команда (Wentric)",
      serviceTitle: "Сервис и доставка",
      freeDeliveryFrom: "— бесплатная доставка от суммы",
      telegramTitle: "Telegram и кабинет",
      catalogLink: "Каталог",
      aiStudioLink: "AI Студия тортов",
    },
  },
  en: {
    nav: {
      home: "Home",
      catalog: "Catalog",
      aiStudio: "AI Cake Studio",
      restaurants: "Bakeries",
      orders: "Orders",
      cart: "Cart",
      favorites: "Saved",
    },
    hero: {
      eyebrowCity: "Tashkent & Samarkand",
      title: "Artisan cakes and celebration desserts",
      subtitle:
        "No app download required: order ready-made cakes from 45 minutes or design a one-of-a-kind cake in AI Studio — crafted by vetted bakeries in Tashkent and Samarkand.",
      ctaCatalog: "Browse catalog",
      ctaGiftAdvisor: "AI Gift Advisor",
      ctaAiStudio: "AI Cake Studio",
      freeDeliveryLabel: "free delivery threshold",
      speedsTitle: "From 45 min · Scheduled",
      speedsSubtitle: "Express or exact time slot",
      cashbackLabel: "cashback on every order",
    },
    utility: {
      freeDeliveryFrom: "free delivery above this order",
      languageLabel: "Language",
    },
    steps: {
      eyebrow: "How it works",
      title: "From idea to celebration table in three steps",
      subtitle:
        "Skip app installs, rigid templates, and slow back-and-forth messaging. Everything runs transparently in your browser or Telegram.",
      items: [
        {
          number: "01",
          title: "Pick a ready cake or design with AI",
          description:
            "Add an in-stock artisan cake to your cart immediately, or choose shape, flavor, color, weight, and message in AI Cake Studio to generate a custom concept.",
        },
        {
          number: "02",
          title: "A vetted bakery confirms and bakes fresh",
          description:
            "Verified bakeries across Tashkent and Samarkand quote exact pricing with transparent ratings. Every cake is handcrafted on the day of your order.",
        },
        {
          number: "03",
          title: "Carefully delivered from 45 minutes",
          description:
            "Ready-made desserts arrive starting from 45 minutes, while custom designs arrive right on schedule with optional candles, toppers, and greeting cards.",
        },
      ],
    },
    advantages: {
      eyebrow: "Why SweetMarket",
      title: "More choice and speed in one platform",
      subtitle:
        "Don't settle for an app-only bottleneck or preset templates — get an instant showcase, AI design studio, and multi-bakery choice together.",
      items: [
        {
          id: "no_app",
          kicker: "01 · Zero friction",
          title: "Order in 30 seconds without an app",
          description:
            "No App Store or Google Play download required. Open directly in your browser or Telegram with unified Wentric ID sign-in.",
          metric: "0 MB install",
        },
        {
          id: "dual_mode",
          kicker: "02 · Dual mode",
          title: "Ready showcase + AI Cake Studio",
          description:
            "In a hurry? Choose ready cakes delivered from 45 minutes. Planning a unique surprise? Generate a custom sketch from scratch with AI.",
          metric: "45 min ready / AI sketch",
        },
        {
          id: "marketplace",
          kicker: "03 · Real choice",
          title: "Multiple bakeries, honest pricing",
          description:
            "Compare vetted bakeries across Tashkent and Samarkand side by side by ratings, real customer reviews, style, and final price.",
          metric: "Tashkent · Samarkand",
        },
        {
          id: "gift_suite",
          kicker: "04 · Full gift suite",
          title: "Add-ons, reminders & cashback",
          description:
            "Bundle candles, balloons, toppers, and handwritten cards in one checkout. Track loved ones' birthdays and earn cashback every time.",
          metric: "Cashback + reminders",
        },
      ],
    },
    occasions: {
      eyebrow: "Occasions & ideas",
      title: "Curated starting points for every moment",
      subtitle:
        "Jump straight into matching cakes in the catalog or open AI Cake Studio to tailor every detail.",
      ctaAiLabel: "Open AI Studio",
      ctaCatalogLabel: "View all cakes",
      items: [
        {
          id: "birthday",
          label: "Birthday",
          subtitle: "Named cakes with personal wishes",
          action: "search",
          query: "tug'ilgan kun",
        },
        {
          id: "bento",
          label: "Bento cake",
          subtitle: "Compact gift with a short note",
          action: "search",
          query: "bento",
        },
        {
          id: "kids",
          label: "For kids",
          subtitle: "Playful colors and gentle creams",
          action: "search",
          query: "bolalar",
        },
        {
          id: "couple",
          label: "For two",
          subtitle: "Romantic evening and custom concept",
          action: "ai_cake",
          query: "",
        },
        {
          id: "parents",
          label: "For parents",
          subtitle: "Classic flavors, timeless presentation",
          action: "search",
          query: "klassik",
        },
        {
          id: "friends",
          label: "For friends",
          subtitle: "Playful bento notes and sweet boxes",
          action: "search",
          query: "set",
        },
      ],
    },
    faq: {
      eyebrow: "FAQ",
      title: "Key details about delivery and custom cakes",
      subtitle:
        "Clear answers on delivery speed in Tashkent & Samarkand, AI design, allergens, pricing, and bonuses.",
      items: [
        {
          id: "delivery-speed",
          question: "How fast is cake delivery in Tashkent and Samarkand?",
          answer:
            "Ready-made cakes and desserts from our live showcase can be delivered in Tashkent and Samarkand starting from 45 minutes. Custom AI-designed cakes are typically delivered from 3 hours or at the exact scheduled time slot you pick.",
        },
        {
          id: "ready-vs-ai",
          question: "What is the difference between the ready showcase and AI Cake Studio?",
          answer:
            "The ready showcase is ideal when you need a fresh cake fast with clear fixed pricing. AI Cake Studio is built for custom gifts: choose flavor, shape, colors, weight, and inscription to generate a preview and get quotes from vetted bakeries.",
        },
        {
          id: "no-app-required",
          question: "Do I need to download a mobile app to order?",
          answer:
            "No app download is required. SweetMarket works directly in your browser and inside Telegram, so you can place and track an order in about 30 seconds on any device.",
        },
        {
          id: "inscriptions",
          question: "Can I add a custom inscription in Uzbek, Russian, or English?",
          answer:
            "Yes. Add any name, date, short greeting, or joke in Uzbek, Russian, or English at checkout or inside AI Cake Studio. Double-check spelling before sending it to the baker.",
        },
        {
          id: "allergens",
          question: "How can I check ingredients and allergies?",
          answer:
            "Each cake card lists key flavors and descriptions. If you or your guests have nut, dairy, honey, gluten, or sugar restrictions, note them on the order so the partner bakery confirms ingredients prior to payment.",
        },
        {
          id: "pricing",
          question: "How is pricing calculated and can I compare bakeries?",
          answer:
            "Ready-made cakes show final fixed prices upfront. For custom AI concepts, SweetMarket estimates the market range and lets you compare partner bakeries by ratings, reviews, and confirmed quotes.",
        },
        {
          id: "gift-extras",
          question: "Can I add candles, toppers, balloons, or a greeting card?",
          answer:
            "Yes. Add celebration candles, greeting cards, and gift extras directly in the same cart. You can also save birthday reminders so you never miss an important date.",
        },
        {
          id: "login-cashback",
          question: "How does sign-in work and do I earn cashback?",
          answer:
            "Sign in with your unified 9-digit Wentric ID or Telegram, and link both accounts into one profile anytime. Every completed order earns cashback bonus coins for future orders.",
        },
      ],
    },
    footer: {
      description:
        "Unified marketplace for ready-made desserts, AI-designed custom cakes, and vetted bakeries across Tashkent and Samarkand.",
      pagesTitle: "Pages",
      partnerApply: "Become a partner",
      teamLink: "Team (Wentric)",
      serviceTitle: "Service & Delivery",
      freeDeliveryFrom: "free delivery from",
      telegramTitle: "Telegram & Account",
      catalogLink: "Catalog",
      aiStudioLink: "AI Cake Studio",
    },
  },
};
