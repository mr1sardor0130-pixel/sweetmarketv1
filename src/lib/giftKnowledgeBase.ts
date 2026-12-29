/**
 * SweetMarket Offline Gift Advisory Knowledge Base & NLU Engine
 * -------------------------------------------------------------------------
 * Zero-LLM, deterministic, multilingual (Uzbek Latin, Uzbek Cyrillic,
 * Russian, English + common typos/slang) parameter lexicon for real-time
 * catalog grounding, budget extraction, audience detection, and smart reply
 * generation.
 */

export type GiftRecipientCode = "all" | "lover" | "parents" | "family" | "friend" | "kids";
export type GiftGenderCode = "all" | "female" | "male" | "kids" | "unisex";

export type GiftIntentCode =
  | "greeting"
  | "how_are_you"
  | "ask_name"
  | "undecided"
  | "thanks"
  | "bye"
  | "about_bot"
  | "faq_delivery"
  | "faq_payment"
  | "faq_pricing"
  | "faq_order"
  | "faq_extras"
  | "faq_location"
  | "cheaper"
  | "pricier"
  | "more_options"
  | "combo"
  | "custom_ai_cake"
  | "multi_tier"
  | "bestseller"
  | "discount"
  | "urgent"
  | "surprise"
  | "off_topic";

export interface LexiconEntry<T extends string = string> {
  key: T;
  label: string;
  weight?: number;
  terms: readonly string[];
}

export interface OccasionEntry extends LexiconEntry {
  suggestCustomCake?: boolean;
  defaultCategories?: readonly string[];
  extrasHint?: string;
}

export interface RecipientEntry extends LexiconEntry<GiftRecipientCode> {
  specificLabel: string;
  impliedGender?: GiftGenderCode;
}

export interface FlavorEntry extends LexiconEntry {
  matchTerms: readonly string[]; // terms searched inside product name/desc/tags
}

export interface CategoryHintEntry extends LexiconEntry {
  matchTerms: readonly string[]; // matched against live DB category names
}

// ---------------------------------------------------------------------------
// 1. CYRILLIC -> LATIN TRANSLITERATION + NORMALIZATION
// ---------------------------------------------------------------------------
const CYRILLIC_TO_LATIN: Readonly<Record<string, string>> = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  ғ: "g'",
  д: "d",
  е: "e",
  ё: "yo",
  ж: "j",
  з: "z",
  и: "i",
  й: "y",
  к: "k",
  қ: "q",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ў: "o'",
  ф: "f",
  х: "x",
  ҳ: "h",
  ц: "s",
  ч: "ch",
  ш: "sh",
  щ: "sh",
  ъ: "'",
  ы: "i",
  ь: "",
  э: "e",
  ю: "yu",
  я: "ya",
};

const APOSTROPHE_VARIANTS_RE = /[ʻʼ‘’`´ʹ]/g;

export function transliterateCyrillic(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const mapped = CYRILLIC_TO_LATIN[ch];
    out += mapped !== undefined ? mapped : ch;
  }
  return out;
}

export function normalizeText(input: string): string {
  const lowered = String(input || "")
    .toLowerCase()
    .replace(APOSTROPHE_VARIANTS_RE, "'");
  const latinized = transliterateCyrillic(lowered);
  return latinized
    .replace(/['`]+(?=\s|$)/g, "")
    .replace(/[^\p{L}\p{N}'$.,:%+\-/\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Aggressive ascii-folded form for typo/apostrophe-insensitive matching */
export function foldText(input: string): string {
  return normalizeText(input)
    .replace(/o'/g, "o")
    .replace(/g'/g, "g")
    .replace(/'/g, "")
    .replace(/sh/g, "sh")
    .replace(/ch/g, "ch")
    .replace(/x/g, "h")
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/ee/g, "i")
    .replace(/\s+/g, " ")
    .trim();
}

export function tokenize(input: string): string[] {
  return foldText(input)
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);
}

/** Fast bounded Levenshtein distance (returns maxDist+1 if exceeded) */
function editDistanceWithin(a: string, b: string, maxDist: number): number {
  if (a === b) return 0;
  const la = a.length;
  const lb = b.length;
  if (Math.abs(la - lb) > maxDist) return maxDist + 1;
  const prev = new Array<number>(lb + 1);
  const curr = new Array<number>(lb + 1);
  for (let j = 0; j <= lb; j++) prev[j] = j;
  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= lb; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      const val = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr[j] = val;
      if (val < rowMin) rowMin = val;
    }
    if (rowMin > maxDist) return maxDist + 1;
    for (let j = 0; j <= lb; j++) prev[j] = curr[j];
  }
  return prev[lb];
}

// Prevent dangerous forward-prefix false positives in Uzbek/Russian
const BLOCKED_PREFIX_PAIRS: ReadonlyArray<readonly [string, string]> = [
  ["dost", "dostav"], // "dostavka" is delivery, NOT "do'st" (friend)
  ["kelin", "keling"], // "keling" is "let's/come", NOT "kelin" (bride)
  ["xayr", "xayrli"], // "xayrli kun" is greeting, NOT "xayr" (bye)
  ["hayr", "hayrli"],
  ["ona", "onamiz"],
  ["sana", "sanash"],
  ["top", "toplam"],
  ["top", "topib"],
  ["yongoq", "yongoqsiz"],
  ["shakar", "shakarsiz"],
  ["tuxum", "tuxumsiz"],
  ["glyuten", "glyutensiz"],
  ["laktoza", "laktozasiz"],
  ["asal", "asalsiz"],
  ["sut", "sutsiz"],
  ["salom", "salomat"],
];

function isBlockedPrefixPair(foldedTerm: string, queryToken: string): boolean {
  for (const [termPrefix, tokenPrefix] of BLOCKED_PREFIX_PAIRS) {
    if (foldedTerm === termPrefix && queryToken.startsWith(tokenPrefix)) {
      return true;
    }
  }
  return false;
}

function termMatchQuality(foldedQuery: string, queryTokens: string[], rawTerm: string): 0 | 1 | 2 | 3 {
  const foldedTerm = foldText(rawTerm);
  if (!foldedTerm) return 0;

  // Multi-word phrase check
  if (foldedTerm.includes(" ")) {
    if (foldedQuery.includes(foldedTerm)) return 3;
    const termParts = foldedTerm.split(" ").filter((p) => p.length >= 2);
    if (termParts.length >= 2 && termParts.every((p) => queryTokens.some((qt) => qt.startsWith(p)))) {
      return 2;
    }
    return 0;
  }

  let best: 0 | 1 | 2 | 3 = 0;
  for (const qt of queryTokens) {
    if (qt === foldedTerm) return 3;
    if (foldedTerm.length >= 4 && qt.startsWith(foldedTerm)) {
      if (isBlockedPrefixPair(foldedTerm, qt)) continue;
      // Avoid matching "dost" -> "dostavka" even with slight typo variants
      if (foldedTerm === "dost" && qt.startsWith("dostav")) continue;
      if (best < 2) best = 2;
      continue;
    }
    if (foldedTerm.length >= 6 && qt.length >= 5) {
      const maxErr = foldedTerm.length >= 10 ? 2 : 1;
      if (
        Math.abs(qt.length - foldedTerm.length) <= maxErr &&
        editDistanceWithin(qt, foldedTerm, maxErr) <= maxErr
      ) {
        if (best < 1) best = 1;
      }
    }
  }
  return best;
}

function matchesTerm(foldedQuery: string, queryTokens: string[], rawTerm: string): boolean {
  return termMatchQuality(foldedQuery, queryTokens, rawTerm) > 0;
}

// ---------------------------------------------------------------------------
// 2. OCCASION LEXICON (~190+ terms)
// ---------------------------------------------------------------------------
export const OCCASION_LEXICON: readonly OccasionEntry[] = [
  {
    key: "birthday",
    label: "Tug'ilgan kun",
    weight: 10,
    suggestCustomCake: true,
    defaultCategories: ["Tortlar", "Sovg'alar"],
    extrasHint: "bayram shamlari, raqamli sham yoki tabrik otkritkasi",
    terms: [
      "tug'ilgan kun",
      "tugilgan kun",
      "tugulgan kun",
      "tuglgan kun",
      "tugilgan",
      "tavallud",
      "tavallud kun",
      "tavallud ayyom",
      "kuniga",
      "yoshga",
      "yoshli",
      "yoshiga",
      "birthday",
      "bday",
      "b-day",
      "happy birthday",
      "den rojdeniya",
      "den rojd",
      "dr",
      "с днем рождения",
      "день рождения",
      "днюха",
      "др",
      "тугилган кун",
      "туғилган кун",
      "таваллуд",
      "name day",
      "imeniny",
    ],
  },
  {
    key: "anniversary",
    label: "Yubiley / Sana",
    weight: 12,
    suggestCustomCake: true,
    defaultCategories: ["Tortlar", "Sovg'alar"],
    extrasHint: "oltin yozuvli tabrik otkritkasi va lenta",
    terms: [
      "yubiley",
      "yubileyniy",
      "yubileyga",
      "anniversary",
      "godovshina",
      "godovshchina",
      "sana",
      "muhim sana",
      "tanishgan kun",
      "uchrashgan kun",
      "1 yil",
      "2 yil",
      "3 yil",
      "5 yil",
      "10 yil",
      "20 yil",
      "25 yil",
      "30 yil",
      "40 yil",
      "50 yil",
      "60 yil",
      "70 yil",
      "100 kun",
      "годовщина",
      "юбилей",
      "юбилейга",
      "кумуш туй",
      "олтин туй",
      "kumush toy",
      "oltin toy",
      "birga bolgan",
    ],
  },
  {
    key: "romantic",
    label: "Romantik / Sevgi izhori",
    weight: 10,
    suggestCustomCake: true,
    defaultCategories: ["Shokolad", "Tortlar", "Sovg'alar"],
    extrasHint: "yurakcha shakli va shaxsiy muhabbat otkritkasi",
    terms: [
      "romantik",
      "romantika",
      "sevgi",
      "sevgi izhori",
      "sevaman",
      "muhabbat",
      "ishq",
      "uchrashuv",
      "svidanie",
      "date",
      "valentin",
      "14 fevral",
      "14-fevral",
      "sevishganlar",
      "valentine",
      "romantic",
      "love",
      "proposal",
      "rozi bol",
      "ko'ngil olish",
      "kongil olish",
      "yurakcha",
      "свидание",
      "романтика",
      "любовь",
      "валентин",
      "севги",
      "мухаббат",
    ],
  },
  {
    key: "wedding",
    label: "To'y / Nikoh / Unashtiruv",
    weight: 9,
    suggestCustomCake: true,
    defaultCategories: ["Tortlar", "Sovg'alar", "Milliy"],
    extrasHint: "lenta va premium qadoq",
    terms: [
      "toy",
      "to'y",
      "nikoh",
      "unashtiruv",
      "fotiha",
      "fotiha toy",
      "qiz uzatish",
      "kelin salom",
      "kelin",
      "kuyov",
      "wedding",
      "engagement",
      "bridal",
      "svadba",
      "pomolvka",
      "свадьба",
      "помолвка",
      "никох",
      "унаштирув",
      "фотиха",
      "туй",
      "sovchi",
      "qudalar",
    ],
  },
  {
    key: "march8",
    label: "8-Mart / Ayollar bayrami",
    weight: 9,
    suggestCustomCake: false,
    defaultCategories: ["Sovg'alar", "Shokolad", "Tortlar"],
    extrasHint: "sovg'abop lenta va nafis otkritka",
    terms: [
      "8 mart",
      "8-mart",
      "sakkizinchi mart",
      "xotin qizlar",
      "ayollar bayrami",
      "ayollar kuni",
      "onajonlar kuni",
      "womens day",
      "mother's day",
      "mothers day",
      "8 марта",
      "международный женский",
      "женский день",
      "аёллар байрами",
    ],
  },
  {
    key: "eid",
    label: "Hayit bayrami",
    weight: 9,
    defaultCategories: ["Milliy", "Sovg'alar", "Shokolad"],
    extrasHint: "dasturxonbop milliy bezak va otkritka",
    terms: [
      "hayit",
      "ramazon",
      "ramazon hayit",
      "qurbon hayit",
      "iyd",
      "eid",
      "muborak",
      "iftor",
      "iftorlik",
      "saharlik",
      "ro'za",
      "roza",
      "хайит",
      "рамазон",
      "курбон хайит",
      "ураза",
      "ифтор",
    ],
  },
  {
    key: "navruz",
    label: "Navro'z bayrami",
    weight: 8,
    defaultCategories: ["Milliy", "Sovg'alar"],
    terms: ["navroz", "navro'z", "bahor bayrami", "sumalak", "навруз", "наврўз"],
  },
  {
    key: "newyear",
    label: "Yangi yil",
    weight: 9,
    defaultCategories: ["Sovg'alar", "Tortlar", "Shokolad"],
    extrasHint: "feyerverk sham va Yangi yil otkritkasi",
    terms: [
      "yangi yil",
      "new year",
      "noviy god",
      "novyy god",
      "31 dekabr",
      "qorbobo",
      "archa",
      "новый год",
      "янги йил",
      "christmas",
      "rojdestvo",
    ],
  },
  {
    key: "defenders",
    label: "14-Yanvar / Vatan himoyachilari",
    weight: 8,
    defaultCategories: ["Shokolad", "Sovg'alar", "Tortlar"],
    terms: [
      "14 yanvar",
      "14-yanvar",
      "vatan himoyachilari",
      "erkaklar bayrami",
      "23 fevral",
      "23-fevral",
      "23 февраля",
      "14 январь",
      "fathers day",
      "otajonlar kuni",
    ],
  },
  {
    key: "teachers_graduation",
    label: "Ustozlar kuni / Bitiruv",
    weight: 8,
    defaultCategories: ["Sovg'alar", "Shokolad", "Tortlar"],
    terms: [
      "ustoz",
      "oqituvchi",
      "o'qituvchi",
      "muallim",
      "1 oktyabr",
      "1-oktyabr",
      "bitiruv",
      "so'nggi qo'ng'iroq",
      "songgi qongiroq",
      "diplom",
      "imtihon",
      "o'qishga kirish",
      "talaba",
      "graduation",
      "teacher",
      "учитель",
      "выпускной",
      "диплом",
      "устозлар",
      "битурув",
      "university",
      "maktab",
    ],
  },
  {
    key: "corporate",
    label: "Korporativ / Ofis tadbiri",
    weight: 8,
    defaultCategories: ["Sovg'alar", "Tortlar", "Milliy"],
    terms: [
      "korporativ",
      "ofis",
      "ishxona",
      "jamoa",
      "komanda",
      "hamkasb",
      "kollektiv",
      "kompaniya",
      "firma",
      "uchrashuv",
      "biznes",
      "partner",
      "mijozlar",
      "klient",
      "tashakkur",
      "b2b",
      "corporate",
      "office",
      "team",
      "офис",
      "корпоратив",
      "коллеги",
      "команда",
      "компания",
      "бизнес",
      "офисга",
      "жамоа",
    ],
  },
  {
    key: "baby",
    label: "Chaqqaloq / Sunnat to'yi / Aqiqa",
    weight: 9,
    suggestCustomCake: true,
    defaultCategories: ["Tortlar", "Sovg'alar"],
    terms: [
      "chaqaloq",
      "chaqqaloq",
      "bola tugildi",
      "tugruqxona",
      "roddom",
      "sunnat",
      "sunnat toy",
      "aqiqa",
      "beshik",
      "beshik toy",
      "chillasi",
      "yangi tugilgan",
      "baby shower",
      "newborn",
      "gender party",
      "роддом",
      "новорожденный",
      "крестины",
      "выписка",
      "чакало",
      "суннат",
      "бешик",
      "ақиқа",
    ],
  },
  {
    key: "visit_host",
    label: "Mehmonga / Choy dasturxoni",
    weight: 7,
    defaultCategories: ["Milliy", "Sovg'alar", "Shokolad"],
    terms: [
      "mehmon",
      "mehmondorchilik",
      "choyga",
      "choy ustiga",
      "choyxonaga",
      "uyga borish",
      "dasturxon",
      "ziyofat",
      "oshga",
      "kechki ovqat",
      "tashrif",
      "quruq bormaslik",
      "housewarming",
      "kochib otish",
      "yangi uy",
      "новоселье",
      "в гости",
      "к чаю",
      "чаепитие",
      "мехмон",
      "дастурхон",
    ],
  },
  {
    key: "apology_thanks",
    label: "Kechirim / Minnatdorchilik",
    weight: 8,
    defaultCategories: ["Shokolad", "Sovg'alar", "Tortlar"],
    extrasHint: "samimiy matnli tabrik/kechirim otkritkasi",
    terms: [
      "kechirim",
      "uzr",
      "xafa",
      "yarashish",
      "kechir",
      "aybdorman",
      "minnatdorchilik",
      "rahmat",
      "raxmat",
      "tashakkur",
      "sorry",
      "apology",
      "thank you",
      "извини",
      "извинение",
      "спасибо",
      "благодарность",
      "помириться",
      "кечирим",
      "узр",
      "раҳмат",
    ],
  },
  {
    key: "get_well",
    label: "Sog'ayish / Ko'ngil so'rash",
    weight: 7,
    defaultCategories: ["Milliy", "Sovg'alar", "Shokolad"],
    terms: [
      "kasal",
      "shifo",
      "sogayish",
      "sog'ayish",
      "salomatlik",
      "ko'rishish",
      "holidan xabar",
      "shifoxona",
      "get well",
      "выздоровление",
      "поправляйся",
      "шифо",
    ],
  },
  {
    key: "general_gift",
    label: "Sovg'a",
    weight: 2,
    defaultCategories: ["Sovg'alar", "Tortlar", "Shokolad"],
    terms: [
      "sovga",
      "sovg'a",
      "hadya",
      "hediya",
      "podarok",
      "gift",
      "present",
      "surpriz",
      "syurpriz",
      "surprise",
      "подарок",
      "сюрприз",
      "презент",
      "совга",
      "совға",
      "хадя",
    ],
  },
];

// ---------------------------------------------------------------------------
// 3. RECIPIENT LEXICON (~165+ terms)
// ---------------------------------------------------------------------------
export const RECIPIENT_LEXICON: readonly RecipientEntry[] = [
  {
    key: "parents",
    label: "Ota-onamga",
    specificLabel: "Onajoningiz uchun",
    impliedGender: "female",
    weight: 10,
    terms: [
      "ona",
      "onam",
      "onajon",
      "onajonim",
      "oyi",
      "oyim",
      "oyijon",
      "oyijonim",
      "aya",
      "ayam",
      "ayajon",
      "mama",
      "mom",
      "mother",
      "mommy",
      "qaynona",
      "qaynonam",
      "qaynonajon",
      "мама",
      "маме",
      "мамочке",
      "свекровь",
      "теща",
      "она",
      "онам",
      "онажон",
      "ойи",
      "ойим",
      "ая",
    ],
  },
  {
    key: "parents",
    label: "Ota-onamga",
    specificLabel: "Otajoningiz uchun",
    impliedGender: "male",
    weight: 10,
    terms: [
      "ota",
      "otam",
      "otajon",
      "otajonim",
      "dada",
      "dadam",
      "dadajon",
      "dadajonim",
      "papa",
      "dad",
      "father",
      "daddy",
      "qaynota",
      "qaynotam",
      "папа",
      "папе",
      "отцу",
      "отец",
      "тесть",
      "свекр",
      "ота",
      "отам",
      "отажон",
      "дада",
      "дадам",
    ],
  },
  {
    key: "parents",
    label: "Ota-onamga",
    specificLabel: "Ota-onangiz uchun",
    impliedGender: "unisex",
    weight: 10,
    terms: [
      "ota-ona",
      "ota ona",
      "otaonam",
      "ota onam",
      "parents",
      "родители",
      "родителям",
      "ота-она",
      "bobo",
      "bobom",
      "bobojon",
      "buvi",
      "buvim",
      "buvijon",
      "enaga",
      "momom",
      "momo",
      "dedushka",
      "babushka",
      "бабушка",
      "бабушке",
      "дедушка",
      "дедушке",
      "grandma",
      "grandpa",
      "бобо",
      "буви",
    ],
  },
  {
    key: "lover",
    label: "Sevgilimga",
    specificLabel: "Sevgilingiz uchun",
    impliedGender: "female",
    weight: 10,
    terms: [
      "sevgilim",
      "sevgilimga",
      "sevgili",
      "sevgan qiz",
      "sevgan qizimga",
      "yaxshi korgan qiz",
      "yaxshi ko'rgan",
      "yoqtirgan qiz",
      "sevar qiz",
      "girlfriend",
      "gf",
      "xotin",
      "xotinim",
      "rafiqam",
      "ayolim",
      "turmush ortogim",
      "turmush o'rtog'im",
      "turmush ortoq",
      "umr yoldosh",
      "umr yo'ldosh",
      "wife",
      "kelinim",
      "qalligim",
      "qalliq",
      "fiancee",
      "devushka",
      "devushke",
      "jene",
      "jena",
      "lyubimaya",
      "lyubimoy",
      "девушка",
      "девушке",
      "жене",
      "жена",
      "любимой",
      "любимая",
      "супруге",
      "невеста",
      "невесте",
      "севгилим",
      "хотиним",
      "рафиқам",
      "аёлим",
      "joram",
      "jonim",
      "asalim",
      "gulim",
      "malikam",
    ],
  },
  {
    key: "lover",
    label: "Sevgilimga",
    specificLabel: "Turmush o'rtog'ingiz / yigitingiz uchun",
    impliedGender: "male",
    weight: 10,
    terms: [
      "yigit",
      "yigitim",
      "yigitimga",
      "er",
      "erim",
      "erimga",
      "kuyovim",
      "boyfriend",
      "bf",
      "husband",
      "fiance",
      "parnyu",
      "paren",
      "muju",
      "muj",
      "lyubimomu",
      "lyubimyy",
      "парню",
      "парень",
      "мужу",
      "муж",
      "любимому",
      "жениху",
      "йгитим",
      "эрим",
      "куёв",
    ],
  },
  {
    key: "family",
    label: "Oila a'zolariga",
    specificLabel: "Opangiz / Singlingiz uchun",
    impliedGender: "female",
    weight: 9,
    terms: [
      "opa",
      "opam",
      "opajon",
      "singil",
      "singlim",
      "singiljon",
      "yanga",
      "yangam",
      "kenjay",
      "xola",
      "xolam",
      "amma",
      "ammam",
      "sister",
      "sis",
      "sestra",
      "sestre",
      "сестра",
      "сестре",
      "тетя",
      "тете",
      "опа",
      "опам",
      "сингил",
      "синглим",
      "холам",
      "аммам",
    ],
  },
  {
    key: "family",
    label: "Oila a'zolariga",
    specificLabel: "Akangiz / Ukangiz uchun",
    impliedGender: "male",
    weight: 9,
    terms: [
      "aka",
      "akam",
      "akajon",
      "uka",
      "ukam",
      "ukajon",
      "amaki",
      "amakim",
      "toga",
      "togam",
      "tog'a",
      "pochcha",
      "kuyov",
      "brother",
      "bro",
      "brat",
      "bratu",
      "брат",
      "брату",
      "дядя",
      "дяде",
      "ака",
      "акам",
      "ука",
      "укам",
      "амаки",
      "тоға",
    ],
  },
  {
    key: "family",
    label: "Oila a'zolariga",
    specificLabel: "Oilangiz uchun",
    impliedGender: "unisex",
    weight: 8,
    terms: [
      "oila",
      "oilam",
      "oilaviy",
      "oilamiz",
      "qarindosh",
      "yaqinlar",
      "yaqin inson",
      "uyimizga",
      "uydagilar",
      "uyga",
      "hamma uchun",
      "family",
      "semya",
      "semye",
      "rodnyh",
      "rodnym",
      "семья",
      "семье",
      "родным",
      "близким",
      "оила",
      "оилам",
      "қариндош",
      "яқинлар",
      "уйга",
    ],
  },
  {
    key: "friend",
    label: "Do'st / Hamkasbga",
    specificLabel: "Do'stingiz uchun",
    impliedGender: "unisex",
    weight: 9,
    terms: [
      "do'st",
      "dost",
      "dostim",
      "do'stim",
      "ortoq",
      "o'rtoq",
      "ortogim",
      "ogayni",
      "og'ayni",
      "oshna",
      "jo'ra",
      "jora",
      "sinfdosh",
      "kursdosh",
      "dugona",
      "dugonam",
      "podruga",
      "podruge",
      "drug",
      "drugu",
      "druzya",
      "friend",
      "bestie",
      "buddy",
      "mate",
      "друг",
      "другу",
      "друзьям",
      "подруга",
      "подруге",
      "дуст",
      "дўстим",
      "дугона",
      "дугонам",
      "ошна",
      "ўртоқ",
    ],
  },
  {
    key: "friend",
    label: "Do'st / Hamkasbga",
    specificLabel: "Hamkasbingiz / Rahbaringiz uchun",
    impliedGender: "unisex",
    weight: 9,
    terms: [
      "hamkasb",
      "hamkasbim",
      "ishdosh",
      "boss",
      "rahbar",
      "boshliq",
      "direktor",
      "menejer",
      "ustoz",
      "oqituvchi",
      "muallim",
      "shifokor",
      "doktor",
      "qo'shni",
      "qoshni",
      "colleague",
      "coworker",
      "nachalnik",
      "kollega",
      "kollege",
      "коллега",
      "коллеге",
      "начальник",
      "начальнику",
      "директору",
      "боссу",
      "шефу",
      "врачу",
      "хамкасб",
      "раҳбар",
      "бошлиқ",
      "қўшни",
    ],
  },
  {
    key: "kids",
    label: "Farzandimga",
    specificLabel: "Bolalar / Farzandingiz uchun",
    impliedGender: "kids",
    weight: 10,
    terms: [
      "bola",
      "bolalar",
      "bolajon",
      "bolakay",
      "farzand",
      "farzandim",
      "oglim",
      "o'g'lim",
      "qizim",
      "qizimga",
      "qizcham",
      "qizalogim",
      "kichkina",
      "kichkintoy",
      "maktab bolasi",
      "bogcha",
      "bog'cha",
      "jiyan",
      "jiyanim",
      "nevara",
      "nabira",
      "son",
      "daughter",
      "kid",
      "kids",
      "child",
      "children",
      "baby",
      "toddler",
      "rebenok",
      "rebenku",
      "deti",
      "detyam",
      "malchik",
      "devochka",
      "ребенок",
      "ребенку",
      "дети",
      "детям",
      "сыну",
      "дочери",
      "дочке",
      "малыш",
      "малышке",
      "племянник",
      "внуку",
      "бола",
      "болалар",
      "фарзанд",
      "ўғлим",
      "қизалоқ",
      "жиян",
      "невара",
    ],
  },
];

// ---------------------------------------------------------------------------
// 4. GENDER LEXICON (~80+ terms)
// ---------------------------------------------------------------------------
export const GENDER_LEXICON: readonly LexiconEntry<GiftGenderCode>[] = [
  {
    key: "female",
    label: "Ayollar uchun",
    weight: 8,
    terms: [
      "ayol",
      "ayollar",
      "ayol kishi",
      "xotin",
      "qiz",
      "qizbola",
      "qizga",
      "xonim",
      "dugona",
      "ona",
      "oyi",
      "opa",
      "singil",
      "kelin",
      "sevgilim",
      "lady",
      "woman",
      "women",
      "female",
      "girl",
      "jenshine",
      "jenshinam",
      "devushka",
      "zhenshchina",
      "женщина",
      "женщине",
      "девушке",
      "девочке",
      "аёл",
      "аёллар",
      "қиз",
      "хоним",
    ],
  },
  {
    key: "male",
    label: "Erkaklar uchun",
    weight: 8,
    terms: [
      "erkak",
      "erkaklar",
      "erkak kishi",
      "bola",
      "yigit",
      "o'g'il bola",
      "ogil bola",
      "dada",
      "ota",
      "aka",
      "uka",
      "kuyov",
      "erkakcha",
      "brutal",
      "man",
      "men",
      "male",
      "guy",
      "gentleman",
      "mujchina",
      "mujchine",
      "мужчина",
      "мужчине",
      "парню",
      "эркак",
      "эркаклар",
      "йигит",
    ],
  },
  {
    key: "kids",
    label: "Bolalar uchun",
    weight: 9,
    terms: [
      "bolalarbop",
      "bolalar",
      "kichkintoy",
      "bolajon",
      "multfilm",
      "multik",
      "shirin bola",
      "detskiy",
      "detskoe",
      "детский",
      "для детей",
      "kids",
      "children",
      "cartoon",
      "superhero",
      "princess",
      "malika",
      "o'rgimchak odam",
      "unicorn",
      "panda",
    ],
  },
];

// ---------------------------------------------------------------------------
// 5. FLAVOR, INGREDIENT & PRODUCT-TYPE LEXICON (~240+ terms)
// ---------------------------------------------------------------------------
export const FLAVOR_LEXICON: readonly FlavorEntry[] = [
  {
    key: "chocolate",
    label: "Shokolad",
    weight: 10,
    terms: [
      "shokolad",
      "shokoladli",
      "shakalad",
      "shkalat",
      "shokalad",
      "kakao",
      "belgiya",
      "belgian",
      "dark chocolate",
      "milk chocolate",
      "sutli shokolad",
      "achchiq shokolad",
      "qora shokolad",
      "oq shokolad",
      "ganash",
      "trufel",
      "tryufel",
      "brauni",
      "brownie",
      "nutella",
      "ferrero",
      "snikers",
      "snickers",
      "kinder",
      "dubai",
      "dubay",
      "kunafa",
      "chocolate",
      "choco",
      "shokoladnyy",
      "шоколад",
      "шоколадный",
      "шоколада",
      "трюфель",
      "брауни",
      "дубайский",
      "дубай",
      "нутелла",
      "сникерс",
      "киндер",
    ],
    matchTerms: ["shokolad", "kakao", "belgiya", "ganash", "trufel", "brauni", "nutella", "ferrero", "snikers", "kinder", "dubay", "dubai", "choco"],
  },
  {
    key: "strawberry",
    label: "Qulupnay",
    weight: 10,
    terms: [
      "qulupnay",
      "qulupnayli",
      "qulupney",
      "klubnika",
      "klubnichniy",
      "strawberry",
      "qulupnoy",
      "клубника",
      "клубничный",
      "қулупнай",
    ],
    matchTerms: ["qulupnay", "klubnik", "strawberry"],
  },
  {
    key: "berry",
    label: "Rezavor mevalar",
    weight: 9,
    terms: [
      "malina",
      "malinali",
      "gilos",
      "gilosli",
      "olcha",
      "olchali",
      "chernika",
      "golubika",
      "yagoda",
      "yagodnyy",
      "rezavor",
      "mevali",
      "meva",
      "raspberry",
      "cherry",
      "blueberry",
      "berry",
      "fruit",
      "малина",
      "вишня",
      "ягода",
      "ягодный",
      "черника",
      "голубика",
      "фруктовый",
      "мевали",
      "гилос",
      "олча",
    ],
    matchTerms: ["malina", "gilos", "olcha", "meva", "rezavor", "yagod", "berry", "chernika", "golubika"],
  },
  {
    key: "pistachio",
    label: "Pista / Xandon pista",
    weight: 10,
    terms: [
      "pista",
      "pistali",
      "xandon pista",
      "fista",
      "fistashka",
      "fistashkovyy",
      "pistachio",
      "фисташка",
      "фисташковый",
      "писта",
      "хандон писта",
    ],
    matchTerms: ["pista", "fistashk", "pistachio"],
  },
  {
    key: "walnut_honey",
    label: "Asal va yong'oq",
    weight: 9,
    terms: [
      "asal",
      "asalli",
      "medovik",
      "medovyy",
      "yong'oq",
      "yongoq",
      "yongoqli",
      "bodom",
      "funduk",
      "mindal",
      "orek",
      "orex",
      "honey",
      "walnut",
      "almond",
      "hazelnut",
      "nut",
      "karamel",
      "caramel",
      "медовик",
      "мед",
      "медовый",
      "орех",
      "ореховый",
      "миндаль",
      "фундук",
      "карамель",
      "асал",
      "ёнғоқ",
      "бодом",
      "фундуқ",
    ],
    matchTerms: ["asal", "medovik", "yong'oq", "yongoq", "bodom", "funduk", "karamel", "nut", "paxlava", "halva"],
  },
  {
    key: "vanilla_cream",
    label: "Vanil va qaymoq",
    weight: 8,
    terms: [
      "vanil",
      "vanilli",
      "qaymoq",
      "qaymoqli",
      "krem",
      "kremli",
      "cream",
      "slivochnyy",
      "plombir",
      "milk",
      "sutli",
      "biskvit",
      "oq krem",
      "maskarpone",
      "tvorogli",
      "vanilla",
      "ванил",
      "ванильный",
      "сливочный",
      "крем",
      "пломбир",
      "молочный",
      "қаймоқ",
      "ваниль",
    ],
    matchTerms: ["vanil", "qaymoq", "krem", "biskvit", "maskarpone", "plombir", "sutli", "cream"],
  },
  {
    key: "coffee_tiramisu",
    label: "Kofe va tiramisu",
    weight: 9,
    terms: [
      "kofe",
      "kofeli",
      "qahva",
      "espresso",
      "kapuchino",
      "latte",
      "tiramisu",
      "mokko",
      "coffee",
      "mocha",
      "кофе",
      "кофейный",
      "тирамису",
      "эспрессо",
      "капучино",
      "қаҳва",
      "кофели",
    ],
    matchTerms: ["kofe", "qahva", "espresso", "tiramisu", "latte", "kapuchino", "coffee"],
  },
  {
    key: "red_velvet",
    label: "Qizil baxmal (Red Velvet)",
    weight: 10,
    terms: [
      "baxmal",
      "qizil baxmal",
      "red velvet",
      "velvet",
      "krasnyy barhat",
      "barhat",
      "красный бархат",
      "бархат",
      "бахмал",
      "қизил бахмал",
    ],
    matchTerms: ["baxmal", "velvet", "barhat"],
  },
  {
    key: "cheesecake",
    label: "Chizkeyk",
    weight: 9,
    terms: [
      "chizkeyk",
      "chizkey",
      "cheesecake",
      "san sebastian",
      "san-sebastian",
      "pishloqli",
      "чизкейк",
      "сан себастьян",
      "чизкейки",
    ],
    matchTerms: ["chizkeyk", "cheesecake", "sebastian", "pishloq"],
  },
  {
    key: "napoleon",
    label: "Napoleon / Qatlama",
    weight: 9,
    terms: ["napoleon", "napaleon", "qatlama", "слоеный", "наполеон", "напалеон"],
    matchTerms: ["napoleon", "napaleon", "qatlama"],
  },
  {
    key: "macaron",
    label: "Makaron",
    weight: 9,
    terms: ["makaron", "makarons", "macaron", "macarons", "макарон", "макаронс", "макаруны", "макаронлар"],
    matchTerms: ["makaron", "macaron"],
  },
  {
    key: "baklava_national",
    label: "Milliy / Paxlava / Sharqona",
    weight: 10,
    terms: [
      "paxlava",
      "baxlava",
      "baklava",
      "turk paxlava",
      "fistikli",
      "holva",
      "halva",
      "lokum",
      "rahat lokum",
      "milliy",
      "sharqona",
      "uzbek",
      "navvot",
      "nisholda",
      "parvarda",
      "пахлава",
      "баклава",
      "халва",
      "лукум",
      "рахат лукум",
      "восточные сладости",
      "миллий",
      "ҳолва",
    ],
    matchTerms: ["paxlava", "baklava", "holva", "halva", "lokum", "milliy", "sharqona", "turk"],
  },
  {
    key: "tropical_citrus",
    label: "Sitrus / Tropik",
    weight: 8,
    terms: [
      "mango",
      "marakuya",
      "ananas",
      "kokos",
      "raffaello",
      "rafaello",
      "banan",
      "limon",
      "apelsin",
      "shaftoli",
      "lemon",
      "orange",
      "coconut",
      "banana",
      "pineapple",
      "манго",
      "кокос",
      "рафаэлло",
      "лимон",
      "апельсин",
      "банан",
      "персик",
    ],
    matchTerms: ["mango", "marakuya", "kokos", "raffaello", "rafaello", "banan", "limon", "apelsin", "ananas"],
  },
  {
    key: "bento_small",
    label: "Bento / Kichik tort",
    weight: 9,
    terms: [
      "bento",
      "mini tort",
      "kichik tort",
      "kichkina tort",
      "1-2 kishi",
      "ikki kishilik",
      "bir kishilik",
      "mini cake",
      "бенто",
      "мини торт",
      "маленький торт",
      "бенто торт",
    ],
    matchTerms: ["bento", "mini", "kichik"],
  },
];

// ---------------------------------------------------------------------------
// 6. CATEGORY HINTS LEXICON (~120+ terms)
// ---------------------------------------------------------------------------
export const CATEGORY_HINTS: readonly CategoryHintEntry[] = [
  {
    key: "tortlar",
    label: "Tortlar",
    weight: 10,
    terms: [
      "tort",
      "tortlar",
      "tortik",
      "bento",
      "medovik",
      "napoleon",
      "chizkeyk",
      "baxmal",
      "cake",
      "cakes",
      "pastry",
      "biskvit",
      "торт",
      "тортик",
      "торты",
      "пирог",
      "тортлар",
    ],
    matchTerms: ["tort", "cake", "bento", "pishiriq"],
  },
  {
    key: "shokolad",
    label: "Shokolad",
    weight: 10,
    terms: [
      "shokolad",
      "shakalad",
      "shkalat",
      "konfet",
      "kanfet",
      "trufel",
      "praline",
      "bombon",
      "choco",
      "chocolate",
      "candy",
      "sweets",
      "шоколад",
      "конфет",
      "конфеты",
      "трюфель",
      "шоколадка",
      "сладости",
      "конфетлар",
    ],
    matchTerms: ["shokolad", "choco", "konfet", "trufel"],
  },
  {
    key: "milliy",
    label: "Milliy",
    weight: 10,
    terms: [
      "milliy",
      "paxlava",
      "baklava",
      "holva",
      "halva",
      "lokum",
      "sharqona",
      "o'zbek",
      "uzbek",
      "turk",
      "choy dasturxoni",
      "traditional",
      "oriental",
      "national",
      "пахлава",
      "халва",
      "лукум",
      "восточные",
      "национальные",
      "миллий",
    ],
    matchTerms: ["milliy", "paxlava", "sharq", "holva", "halva", "traditional"],
  },
  {
    key: "sovgalar",
    label: "Sovg'alar",
    weight: 9,
    terms: [
      "savat",
      "sovga savat",
      "sovg'a savat",
      "sovg'a",
      "sovga",
      "boks",
      "box",
      "gift box",
      "basket",
      "nabor",
      "toplam",
      "to'plam",
      "komplekt",
      "set",
      "vip",
      "premium",
      "gift set",
      "korzina",
      "подарочная корзина",
      "корзина",
      "набор",
      "бокс",
      "подарочный",
      "подарок",
      "сават",
      "тўплам",
      "совға",
      "бокс",
    ],
    matchTerms: ["sovg'a", "sovga", "savat", "boks", "box", "set", "to'plam", "gift"],
  },
  {
    key: "makaron_desert",
    label: "Shirinliklar",
    weight: 8,
    terms: [
      "shirinlik",
      "desert",
      "pishiriq",
      "kapkeyk",
      "cupcake",
      "maffin",
      "muffin",
      "ekler",
      "eclair",
      "makaron",
      "macaron",
      "pirojniy",
      "pechenye",
      "cookie",
      "keks",
      "trifle",
      "trayfl",
      "dessert",
      "десерт",
      "пирожное",
      "капкейк",
      "эклер",
      "печенье",
      "выпечка",
      "ширинлик",
      "пишириқ",
    ],
    matchTerms: ["shirin", "desert", "makaron", "savat", "sovg'a", "tort", "shokolad"],
  },
];

// ---------------------------------------------------------------------------
// 7. STYLE, DIETARY, PACKAGING & CONSTRAINTS LEXICON (~115+ terms)
// ---------------------------------------------------------------------------
export const ATTRIBUTE_LEXICON: readonly LexiconEntry[] = [
  {
    key: "sugar_free_light",
    label: "Kam shakar / Light / Allergensiz",
    weight: 7,
    terms: [
      "kam shakar",
      "shakarsiz",
      "diabetik",
      "diet",
      "dietik",
      "fit",
      "pp",
      "light",
      "yengil",
      "foydali",
      "tuxumsiz",
      "tuxum yoq",
      "sutsiz",
      "laktozasiz",
      "glyutensiz",
      "glutensiz",
      "vegan",
      "allergiya",
      "yongoqsiz",
      "yong'oqsiz",
      "sugar free",
      "no sugar",
      "low sugar",
      "gluten free",
      "dairy free",
      "egg free",
      "nut free",
      "healthy",
      "без сахара",
      "без яиц",
      "без глютена",
      "без лактозы",
      "без молока",
      "без орехов",
      "веган",
      "аллергия",
      "диабетический",
      "легкий",
      "пп",
      "фитнес",
      "диетический",
      "кам шакар",
      "шакарсиз",
      "тухумсиз",
    ],
  },
  {
    key: "premium_vip",
    label: "Premium / VIP",
    weight: 8,
    terms: [
      "vip",
      "premium",
      "lyuks",
      "luks",
      "luxury",
      "hasam",
      "hashamatli",
      "zo'r",
      "eng zo'r",
      "eng yaxshi",
      "chiroyli",
      "nafis",
      "didli",
      "elit",
      "muhtasham",
      "special",
      "exclusive",
      "best",
      "fancy",
      "элитный",
      "премиум",
      "люкс",
      "дорогой",
      "красивый",
      "роскошный",
      "энг зур",
      "хашаматли",
      "нафис",
    ],
  },
  {
    key: "budget_saving",
    label: "Tejamkor / Hamyonbop",
    weight: 8,
    terms: [
      "arzon",
      "arzonroq",
      "hamyonbop",
      "byudjet",
      "tejamkor",
      "ixcham",
      "oddiy",
      "sodda",
      "cheap",
      "cheaper",
      "affordable",
      "budget",
      "inexpensive",
      "low price",
      "nedorogoy",
      "deshevo",
      "deshevle",
      "byudjetnyy",
      "недорогой",
      "дешево",
      "дешевле",
      "бюджетный",
      "арзон",
      "арзонроқ",
      "ҳамёнбоп",
    ],
  },
  {
    key: "gift_wrapped",
    label: "Chiroyli qadoq / Sovg'abop",
    weight: 7,
    terms: [
      "qadoq",
      "upakovka",
      "lenta",
      "tabrik",
      "sham",
      "shamlar",
      "feyerverk",
      "atirgul",
      "gullar",
      "bezak",
      "sovg'abop",
      "chiroyli quti",
      "quti",
      "yozuv",
      "gift wrap",
      "ribbon",
      "card",
      "candles",
      "roses",
      "flowers",
      "упаковка",
      "лента",
      "свечи",
      "свеча",
      "цветы",
      "розы",
      "коробка",
      "поздравление",
      "надпись",
      "қадоқ",
      "шам",
    ],
  },
  {
    key: "halal_fresh",
    label: "Halol / Yangi",
    weight: 5,
    terms: [
      "halol",
      "halal",
      "yangi",
      "sifatli",
      "tabiiy",
      "organik",
      "fresh",
      "natural",
      "халяль",
      "свежий",
      "натуральный",
      "качественный",
      "халол",
      "янги",
      "сифатли",
    ],
  },
  {
    key: "fast_delivery",
    label: "Tez yetkazish",
    weight: 7,
    terms: [
      "tez",
      "tezkor",
      "bugun",
      "hozir",
      "shoshilinch",
      "darhol",
      "srochno",
      "express",
      "ekspress",
      "fast",
      "urgent",
      "today",
      "asap",
      "срочно",
      "быстро",
      "сегодня",
      "экспресс",
      "сейчас",
      "тез",
      "бугун",
      "шошилинч",
    ],
  },
  {
    key: "flower_shape",
    label: "Yurakcha / Gulli uslub",
    weight: 6,
    terms: [
      "yurak",
      "yurakcha",
      "heart",
      "serdce",
      "gul",
      "gulli",
      "atirgul",
      "pushti",
      "pink",
      "rozovyy",
      "oltin",
      "gold",
      "minimal",
      "minimalizm",
      "klassik",
      "classic",
      "сердце",
      "розовый",
      "цветы",
      "минимализм",
      "классика",
      "юракча",
      "атиргул",
      "пушти",
    ],
  },
];

// ---------------------------------------------------------------------------
// 8. CONVERSATIONAL INTENTS & FAQ LEXICON (~140+ terms)
// ---------------------------------------------------------------------------
export const INTENT_LEXICON: readonly LexiconEntry<GiftIntentCode>[] = [
  {
    key: "greeting",
    label: "Salomlashish",
    terms: [
      "salom",
      "salomaleykum",
      "salomalekum",
      "assalomu alaykum",
      "assalomu aleykum",
      "assalomu alekum",
      "va alaykum",
      "assalom",
      "alaykum",
      "aleykum",
      "xush kelibsiz",
      "xayrli kun",
      "xayrli tong",
      "xayrli kech",
      "hayrli kun",
      "hayrli tong",
      "hayrli kech",
      "hello",
      "hi",
      "hey",
      "good morning",
      "good evening",
      "privet",
      "privetik",
      "zdravstvuyte",
      "zdravstvuy",
      "dobryy den",
      "dobroe utro",
      "dobryy vecher",
      "салом",
      "ассалому алайкум",
      "хайрли кун",
      "привет",
      "здравствуйте",
      "добрый день",
      "доброе утро",
      "добрый вечер",
    ],
  },
  {
    key: "how_are_you",
    label: "Hol-ahvol so'rash",
    terms: [
      "qalaysan",
      "qalesan",
      "qalaysiz",
      "qalesiz",
      "yaxshimisan",
      "yaxshimisiz",
      "tinchmisan",
      "tinchmisiz",
      "yaxshi yuribsanmi",
      "yaxshi yuribsizmi",
      "ishlar qalay",
      "ahvollar qalay",
      "ahvol qalay",
      "ahvoling qalay",
      "nima gap",
      "nima gaplar",
      "nma gap",
      "nma gaplar",
      "xush nima gap",
      "xo'sh nima gap",
      "hosh nima gap",
      "xosh nima gap",
      "yangilik bormi",
      "nima yangilik",
      "qandaysan",
      "qandaysiz",
      "tuzukmisan",
      "tuzukmisiz",
      "how are you",
      "how r u",
      "whats up",
      "what's up",
      "kak dela",
      "kak ty",
      "chto novogo",
      "қалайсан",
      "яхшимисан",
      "нима гап",
      "нима гаплар",
      "хуш нима гап",
      "как дела",
      "что нового",
    ],
  },
  {
    key: "ask_name",
    label: "Ism so'rash",
    terms: [
      "seni isming nima",
      "sening isming nima",
      "isming nima",
      "ismingiz nima",
      "ismin nima",
      "seni ismin nima",
      "oting nima",
      "nima deb atalasan",
      "kim bo'lasan",
      "sen kim eding",
      "kim eding",
      "what is your name",
      "whats your name",
      "what's your name",
      "your name",
      "kak tebya zovut",
      "tvoe imya",
      "kak zovut",
      "как тебя зовут",
      "твоё имя",
      "твое имя",
      "исминг нима",
      "исмингиз нима",
      "сени исминг нима",
    ],
  },
  {
    key: "undecided",
    label: "Maslahat / Yo'nalish so'rash",
    terms: [
      "nima qilsam ekan",
      "nima qilsam",
      "nima olsam ekan",
      "nima olsam",
      "nima sovga qilsam",
      "nima sovg'a qilsam",
      "nima tanlasam",
      "nima tanlashim",
      "qaysi birini olsam",
      "qaysi birini tanlasam",
      "qaysini olsam",
      "bilmayapman",
      "bilmayman",
      "boshim qotdi",
      "maslahat bering",
      "maslahat ber",
      "maslahat kerak",
      "tavsiya qiling",
      "tavsiya ber",
      "nima maslahat berasiz",
      "nima tavsiya qilasiz",
      "nima taklif qilasiz",
      "nima bor",
      "qanday variantlar bor",
      "what should i buy",
      "what should i choose",
      "not sure",
      "recommend something",
      "chto vybrat",
      "chto posovetuesh",
      "ne znayu chto kupit",
      "posovetuy",
      "что выбрать",
      "не знаю что купить",
      "посоветуй",
      "нима қилсам экан",
      "нима олсам экан",
      "маслаҳат беринг",
      "тавсия қилинг",
    ],
  },
  {
    key: "about_bot",
    label: "Maslahatchi haqida / Yordam",
    terms: [
      "sen kimsan",
      "kimsan",
      "nima qila olasan",
      "nima qilasan",
      "qanday ishlaysan",
      "yordam kerak",
      "yordam bering",
      "yordam",
      "help",
      "who are you",
      "what can you do",
      "kto ty",
      "chto umeesh",
      "pomosh",
      "pomogi",
      "кто ты",
      "что ты умеешь",
      "помощь",
      "помоги",
      "ёрдам",
      "кимсан",
    ],
  },
  {
    key: "faq_pricing",
    label: "Narxlar haqida",
    terms: [
      "narxlari qanaqa",
      "narxlar qanday",
      "narxi qancha",
      "narxlari",
      "narx qancha",
      "nech pul",
      "necha pul",
      "nechi pul",
      "qancha turadi",
      "eng arzoni",
      "eng qimmati",
      "how much",
      "price list",
      "prices",
      "skolko stoit",
      "tseny",
      "ceny",
      "сколько стоит",
      "цены",
      "прайс",
      "нарх",
      "неч пул",
      "неча пул",
    ],
  },
  {
    key: "thanks",
    label: "Minnatdorchilik",
    terms: [
      "rahmat",
      "raxmat",
      "tashakkur",
      "zo'r ekan",
      "zur ekan",
      "ajoyib",
      "barakalla",
      "thanks",
      "thank you",
      "spasibo",
      "blagodaryu",
      "отлично",
      "спасибо",
      "раҳмат",
      "рахмат",
    ],
  },
  {
    key: "bye",
    label: "Xayrlashish",
    terms: ["xayr", "hayr", "sog boling", "sog' bo'ling", "poka", "bye", "goodbye", "пока", "до свидания", "хайр"],
  },
  {
    key: "cheaper",
    label: "Arzonroq",
    terms: [
      "arzonroq",
      "arzonrog",
      "arzon",
      "pastroq",
      "kamroq",
      "byudjetroq",
      "hamyonboproq",
      "ekonom",
      "cheaper",
      "lower price",
      "less expensive",
      "deshevle",
      "podeshevle",
      "дешевле",
      "подешевле",
      "арзонроқ",
      "арзон",
      "камроқ",
    ],
  },
  {
    key: "pricier",
    label: "Qimmatroq / VIP",
    terms: [
      "qimmatroq",
      "qimmatrog",
      "kattaroq",
      "premiumroq",
      "vip variant",
      "viproq",
      "hashamatliroq",
      "more expensive",
      "pricier",
      "luxury",
      "doroj",
      "dorozhe",
      "podorozhe",
      "дороже",
      "подороже",
      "премиум вариант",
      "қимматроқ",
      "каттароқ",
    ],
  },
  {
    key: "more_options",
    label: "Yana variantlar",
    terms: [
      "yana variant",
      "boshqa variant",
      "boshqasi",
      "boshqalar",
      "yana bormi",
      "yana korsat",
      "yana ko'rsat",
      "davom",
      "more",
      "other options",
      "show more",
      "another",
      "eshe",
      "eshyo",
      "drugie",
      "drugoe",
      "еще",
      "ещё",
      "другие",
      "другой",
      "яна",
      "бошқа",
    ],
  },
  {
    key: "combo",
    label: "Birga / Kombo to'plam",
    terms: [
      "birga",
      "kombo",
      "combo",
      "tort va shokolad",
      "shokolad va tort",
      "ikkalasi",
      "ikkitasi",
      "komplekt",
      "savat bilan",
      "bundle",
      "together",
      "vmeste",
      "вместе",
      "комбо",
      "бирга",
      "иккаласи",
    ],
  },
  {
    key: "custom_ai_cake",
    label: "Maxsus AI tort",
    terms: [
      "ai tort",
      "maxsus tort",
      "zakazga tort",
      "buyurtma tort",
      "dizayn",
      "chizish",
      "rasm",
      "ism yoz",
      "yozuvli tort",
      "yozdir",
      "uzim dizayn",
      "o'zim dizayn",
      "custom cake",
      "design cake",
      "inscription",
      "svoy dizayn",
      "nadpis",
      "свой дизайн",
      "надпись на торте",
      "заказной торт",
      "махсус торт",
      "ёзувли торт",
    ],
  },
  {
    key: "multi_tier",
    label: "Ko'p qatli tort eslatmasi",
    terms: [
      "2 qatli",
      "2 qavat",
      "ikki qatli",
      "ikki qavat",
      "3 qatli",
      "3 qavat",
      "uch qatli",
      "kop qatli",
      "ko'p qatli",
      "kop qavat",
      "2-tier",
      "3-tier",
      "two tier",
      "multi tier",
      "dvuhyarusnyy",
      "trehyarusnyy",
      "двухъярусный",
      "трехъярусный",
      "2 яруса",
      "икки қават",
      "кўп қават",
    ],
  },
  {
    key: "faq_delivery",
    label: "Yetkazib berish haqida",
    terms: [
      "yetkazib berish",
      "yetkazish",
      "dostavka",
      "kuryer",
      "qancha vaqt",
      "qachon keladi",
      "necha soat",
      "toshkent",
      "viloyat",
      "delivery",
      "shipping",
      "доставка",
      "курьер",
      "когда доставят",
      "етказиш",
      "доставка",
    ],
  },
  {
    key: "faq_payment",
    label: "To'lov usullari",
    terms: [
      "to'lov",
      "tolov",
      "tolash",
      "payme",
      "click",
      "uzum",
      "uzcard",
      "humo",
      "tolovgo",
      "karta",
      "naqd",
      "nasiya",
      "oplata",
      "payment",
      "оплата",
      "карта",
      "наличные",
      "тўлов",
      "нақд",
    ],
  },
  {
    key: "faq_order",
    label: "Buyurtma berish tartibi",
    terms: [
      "qanday buyurtma",
      "buyurtma qanday",
      "buyurtma bersam",
      "buyurtma berish",
      "buyurtma tartibi",
      "qanaqa zakaz",
      "qanday zakaz",
      "zakaz qanday",
      "zakaz berish",
      "qanday olaman",
      "qanday sotib olaman",
      "olish tartibi",
      "sotib olish",
      "savatcha",
      "how to order",
      "kak zakazat",
      "как заказать",
      "оформить",
      "қандай буюртма",
      "буюртма қандай",
    ],
  },
  {
    key: "faq_extras",
    label: "Qo'shimcha sham va otkritka",
    terms: [
      "sham bormi",
      "raqamli sham",
      "feyerverk sham",
      "otkritka",
      "otkritka bormi",
      "yozib berasilarmi",
      "yozib berasizmi",
      "tabrik yozuvi",
      "lenta bormi",
      "qoshimcha",
      "qo'shimcha",
      "extras",
      "candles",
      "greeting card",
      "свечи есть",
      "открытка",
      "открытка есть",
      "откритка",
    ],
  },
  {
    key: "off_topic",
    label: "Boshqa mavzu",
    terms: [
      "smm",
      "target",
      "marketing xizmat",
      "sayt yasash",
      "dasturlash",
      "python",
      "javascript",
      "ob havo",
      "ob-havo",
      "pogoda",
      "weather",
      "kurs dollar",
      "valyuta",
      "kripto",
      "bitcoin",
      "futbol",
      "yangiliklar",
      "tarjima",
      "rezyume",
      "mashina sotish",
      "kvartira",
      "ish kerak",
      "vakansiya",
      "рецепт борща",
      "курс доллара",
      "погода",
      "вакансия",
    ],
  },
  {
    key: "faq_location",
    label: "Manzil / Ish vaqti",
    terms: [
      "manzil",
      "qayerda",
      "ish vaqti",
      "soat nechigacha",
      "lokatsiya",
      "filial",
      "address",
      "hours",
      "where",
      "адрес",
      "где находитесь",
      "время работы",
      "манзил",
      "қаерда",
    ],
  },
  {
    key: "bestseller",
    label: "Eng ko'p sotilganlar",
    terms: [
      "eng kop sotilgan",
      "mashhur",
      "hit",
      "top",
      "eng yaxshi",
      "eng zor",
      "reyting",
      "bestseller",
      "popular",
      "best",
      "хит",
      "популярный",
      "лучший",
      "топ",
      "машҳур",
    ],
  },
  {
    key: "discount",
    label: "Chegirma / Aksiya",
    terms: [
      "chegirma",
      "aksiya",
      "skidka",
      "promo",
      "promokod",
      "maxsus taklif",
      "bonus",
      "keshbek",
      "discount",
      "sale",
      "offer",
      "скидка",
      "акция",
      "промокод",
      "чегирма",
      "акция",
    ],
  },
  {
    key: "urgent",
    label: "Shoshilinch",
    terms: ["tez kerak", "hoziroq", "bugun kerak", "1 soat", "shoshilinch", "srochno", "urgent"],
  },
  {
    key: "surprise",
    label: "Syurpriz",
    terms: ["syurpriz", "surpriz", "kutilmagan", "xursand qilish", "сюрприз", "удивить", "surprise"],
  },
];

// ---------------------------------------------------------------------------
// 9. BUDGET EXTRACTION (UZ / RU / EN)
// ---------------------------------------------------------------------------
export interface ParsedBudget {
  targetUzs: number;
  minUzs: number;
  maxUzs: number;
  mode: "exact" | "cap" | "floor" | "range" | "around" | "none";
  label: string;
}

const WORD_NUMBERS: Readonly<Record<string, number>> = {
  yarim: 0.5,
  pol: 0.5,
  bir: 1,
  odin: 1,
  one: 1,
  ikki: 2,
  dva: 2,
  two: 2,
  uch: 3,
  tri: 3,
  three: 3,
  "to'rt": 4,
  tort: 4,
  chetyre: 4,
  besh: 5,
  pyat: 5,
  five: 5,
};

const USD_TO_UZS_APPROX = 12800;

function parseScaledNumber(rawNum: string, unitRaw: string): number {
  const cleaned = rawNum.replace(/\s+/g, "").replace(",", ".");
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n <= 0) return 0;

  const u = foldText(unitRaw);
  if (/^(mln|million|mill|mil|m|млн)$/.test(u)) {
    return Math.round(n * 1_000_000);
  }
  if (/^(ming|minga|minggacha|minglik|mingdan|mingcha|min|minlik|mingta|k|t|tis|tys|tisyach|tysyach|thousand)$/.test(u) || u.startsWith("ming") || u.startsWith("minlik") || u.startsWith("tys") || u.startsWith("tis") || u.startsWith("тыс")) {
    return Math.round(n * 1_000);
  }
  if (/^(\$|usd|dollar|dollr|dollor|bucks|доллар)/.test(u)) {
    return Math.round(n * USD_TO_UZS_APPROX);
  }
  // Bare numbers
  if (n >= 10000) return Math.round(n);
  if (n >= 15 && n <= 3000) {
    // e.g. "budjet 250" or "300 so'm" almost certainly means 250,000 UZS in Uzbekistan gift context
    return 0;
  }
  return 0;
}

export function extractBudget(rawMessage: string): ParsedBudget {
  const norm = normalizeText(rawMessage);
  const folded = foldText(rawMessage);

  // Word-number millions: "yarim million", "bir mln", "ikki million"
  for (const [word, mult] of Object.entries(WORD_NUMBERS)) {
    const wordRe = new RegExp(`\\b${word}\\s*(mln|million|mil)\\b`, "i");
    if (wordRe.test(folded)) {
      const val = Math.round(mult * 1_000_000);
      return formatBudgetResult(val, 0, val, "cap");
    }
  }

  // Range: "200 dan 400 minggacha", "150-300 ming", "150k - 300k", "ot 200 do 350 tys"
  const rangeRe =
    /(?:ot|dan|between|from)?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(k|ming|minlik|mln|million|tys|tis|\$)?\s*(?:-|–|—|dan|to|do|va|and)\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(ming\w*|minlik\w*|k|mln\w*|million\w*|tys\w*|tis\w*|thousand|\$|usd|dollar\w*|so'?m\w*|som\w*)?\b/i;
  const rm = folded.match(rangeRe);
  if (rm) {
    const u2 = rm[4] || rm[2] || "";
    const u1 = rm[2] || u2;
    const isMoneyHint = Boolean(u1 || u2);
    // Avoid mistaking "1-2 kishi" or "6-8 soat" for money
    const afterMatch = folded.slice((rm.index || 0) + rm[0].length, (rm.index || 0) + rm[0].length + 14);
    const isNonMoneyUnit = /^\s*(kishi|odam|chel|person|soat|kun|yil|yosh|sm|cm|kg|gr|qat|qavat)/.test(afterMatch);
    if (isMoneyHint && !isNonMoneyUnit) {
      let a = parseScaledNumber(rm[1], u1);
      let b = parseScaledNumber(rm[3], u2);
      if (a > 0 && b > 0 && b >= a) {
        if (b < 20_000_000) {
          return formatBudgetResult(Math.round((a + b) / 2), a, b, "range");
        }
      }
    }
  }

  // Full spaced numbers: "300 000", "1 200 000", "250000"
  const bigNumRe = /\b(\d{1,2}(?:\s+\d{3}){1,2}|\d{5,8})\b/g;
  const bigMatches: number[] = [];
  let bm: RegExpExecArray | null;
  while ((bm = bigNumRe.exec(norm)) !== null) {
    const val = Number(bm[1].replace(/\s+/g, ""));
    if (val >= 20_000 && val <= 30_000_000) bigMatches.push(val);
  }
  if (bigMatches.length >= 2) {
    const min = Math.min(bigMatches[0], bigMatches[1]);
    const max = Math.max(bigMatches[0], bigMatches[1]);
    return formatBudgetResult(Math.round((min + max) / 2), min, max, "range");
  }
  if (bigMatches.length === 1) {
    const val = bigMatches[0];
    const mode = detectBudgetMode(folded);
    return buildBudgetFromSingle(val, mode);
  }

  // Scaled numbers: "300 ming", "300k", "1.5 mln", "$25", "200 тысяч"
  const scaledRe =
    /(?:(\$|usd)\s*(\d{1,4}(?:[.,]\d{1,2})?))|(?:(\d{1,4}(?:[.,]\d{1,2})?)\s*(ming\w*|minlik\w*|min\b(?!\s*(?:kut|yetkaz|ichida|vaqt|daqiqa))|mln\w*|million\w*|mil\b|tys\w*|tis\w*|thousand\w*|k\b|\$|usd\b|dollar\w*|baks\w*))/i;
  const sm = folded.match(scaledRe);
  if (sm) {
    const val = sm[2]
      ? parseScaledNumber(sm[2], "$")
      : parseScaledNumber(sm[3], sm[4]);
    if (val >= 10_000 && val <= 30_000_000) {
      const mode = detectBudgetMode(folded);
      return buildBudgetFromSingle(val, mode);
    }
  }

  // Explicit budget keyword with plain number: "budjet 300", "pulim 200", "budget: 250", "бюджет 400"
  const kwNumRe = /(?:budjet|byudjet|budget|narx|summa|pul\w*|цена|бюджет)\s*[:=\-]?\s*(\d{2,4})\b/i;
  const km = folded.match(kwNumRe);
  if (km) {
    const n = Number(km[1]);
    if (n >= 20 && n <= 5000) {
      const val = n * 1000;
      const mode = detectBudgetMode(folded);
      return buildBudgetFromSingle(val, mode);
    }
  }

  // Tashkent shorthand: "200 ga tort", "150ga sovga", "300 ga nima bor" (number between 40..3000 followed by "ga" + not age/year/kg)
  const shortGaRe = /\b(\d{2,4})\s*ga\b(?!\s*(kirdi|toldi|chiqdi|yosh|kishi|odam|sm|cm|kg|gr|soat|kun))/i;
  const gm = folded.match(shortGaRe);
  if (gm) {
    const n = Number(gm[1]);
    if (n >= 40 && n <= 3000) {
      const val = n * 1000;
      return buildBudgetFromSingle(val, detectBudgetMode(folded));
    }
  }

  // "$25" in raw message (because foldText keeps $)
  const dollarRe = /\$\s*(\d{1,4}(?:[.,]\d{1,2})?)/;
  const dm = rawMessage.match(dollarRe);
  if (dm) {
    const val = parseScaledNumber(dm[1], "$");
    if (val >= 10_000) {
      return buildBudgetFromSingle(val, detectBudgetMode(folded));
    }
  }

  return {
    targetUzs: 0,
    minUzs: 0,
    maxUzs: 0,
    mode: "none",
    label: "Belgilanmagan",
  };
}

function detectBudgetMode(folded: string): "cap" | "floor" | "around" | "exact" {
  if (/(gacha|gach\b|oshmasin|dan kam|\bmax\b|maksimum|\bunder\b|up to|\bbelow\b|\bless\b|\bdo\s+\d)/.test(folded)) {
    return "cap";
  }
  if (/(dan kop|dan yuqori|dan boshlab|\bboshlab\b|\bkamida\b|\bmin\b|minimum|\bfrom\b|\babove\b|at least|\bot\s+\d)/.test(folded)) {
    return "floor";
  }
  if (/(atrof|chamasi|taxminan|yaqin|\baround\b|\bapprox|\babout\b|\bokolo\b|\bprimerno\b)/.test(folded)) {
    return "around";
  }
  return "exact";
}

function buildBudgetFromSingle(val: number, mode: "cap" | "floor" | "around" | "exact"): ParsedBudget {
  if (mode === "cap") return formatBudgetResult(val, 0, val, "cap");
  if (mode === "floor") return formatBudgetResult(Math.round(val * 1.25), val, Math.round(val * 2), "floor");
  if (mode === "around") {
    return formatBudgetResult(val, Math.round(val * 0.8), Math.round(val * 1.15), "around");
  }
  return formatBudgetResult(val, Math.round(val * 0.55), val, "exact");
}

function formatShortUzs(val: number): string {
  if (val >= 1_000_000) {
    const mln = val / 1_000_000;
    return `${Number.isInteger(mln) ? mln : mln.toFixed(1)} mln so'm`;
  }
  return `${Math.round(val / 1000).toLocaleString("en-US")} ming so'm`;
}

function formatBudgetResult(
  targetUzs: number,
  minUzs: number,
  maxUzs: number,
  mode: ParsedBudget["mode"]
): ParsedBudget {
  let label = "Belgilanmagan";
  if (mode === "range" && minUzs > 0 && maxUzs > 0) {
    label = `${formatShortUzs(minUzs).replace(" so'm", "")} – ${formatShortUzs(maxUzs)}`;
  } else if (mode === "cap" && maxUzs > 0) {
    label = `${formatShortUzs(maxUzs)}gacha`;
  } else if (mode === "floor" && minUzs > 0) {
    label = `${formatShortUzs(minUzs)}dan yuqori`;
  } else if (mode === "around" && targetUzs > 0) {
    label = `~${formatShortUzs(targetUzs)} atrofida`;
  } else if (targetUzs > 0) {
    label = `~${formatShortUzs(targetUzs)}`;
  }
  return { targetUzs, minUzs, maxUzs, mode, label };
}

// ---------------------------------------------------------------------------
// 10. GUEST COUNT & 1-TIER WEIGHT ESTIMATOR
// ---------------------------------------------------------------------------
export interface GuestEstimate {
  guests: number;
  recommendedWeight: string;
  tip: string;
}

export function extractGuestCount(rawMessage: string): GuestEstimate | null {
  const folded = foldText(rawMessage);
  const m = folded.match(/\b(\d{1,3})\s*(kishi|kishiga|kishilik|odam|odamga|mehmon|chelovek|chel|persona|people|guests|person)\b/);
  if (!m) return null;
  const guests = Number(m[1]);
  if (!Number.isFinite(guests) || guests < 1 || guests > 200) return null;

  if (guests <= 3) {
    return {
      guests,
      recommendedWeight: "0.5–0.8 kg (bento / mini)",
      tip: `${guests} kishi uchun ixcham bento tort, makaron yoki kichik shokolad to'plami ayni muddao.`,
    };
  }
  if (guests <= 8) {
    return {
      guests,
      recommendedWeight: "1–1.2 kg (1 qatli)",
      tip: `${guests} kishi uchun 1 kg atrofidagi 1 qatli tort yetarli bo'ladi.`,
    };
  }
  if (guests <= 14) {
    return {
      guests,
      recommendedWeight: "1.5–2 kg (1 qatli)",
      tip: `${guests} kishi uchun 1.5–2 kg keng 1 qatli tort tavsiya etiladi.`,
    };
  }
  if (guests <= 24) {
    return {
      guests,
      recommendedWeight: "2.5–3 kg (1 qatli keng)",
      tip: `${guests} kishi uchun 2.5–3 kg keng 1 qatli tort yoki tort + shokolad/paxlava kombinatsiyasi qulay.`,
    };
  }
  return {
    guests,
    recommendedWeight: "3+ kg (1 qatli katta) yoki 2 ta tort",
    tip: `${guests} mehmon uchun 2 ta turli ta'mdagi 1 qatli tort yoki tort + milliy shirinliklar savati eng yaxshi yechim.`,
  };
}

// ---------------------------------------------------------------------------
// 11. FULL NLU ANALYSIS
// ---------------------------------------------------------------------------
export interface GiftNluAnalysis {
  budget: ParsedBudget;
  guestEstimate: GuestEstimate | null;
  detectedAge: number | null;
  occasionKey: string;
  occasionLabel: string;
  occasionExtrasHint?: string;
  recipient: GiftRecipientCode;
  recipientSpecificLabel: string;
  recipientLabel: string;
  gender: GiftGenderCode;
  flavors: FlavorEntry[];
  categoryHints: CategoryHintEntry[];
  attributes: LexiconEntry[];
  intents: Set<GiftIntentCode>;
  suggestCustomAiCake: boolean;
  keywords: string[];
  matchedKeywords: string[];
  hasGiftSignal: boolean;
}

function matchBestLexicon<T extends LexiconEntry>(
  foldedQuery: string,
  queryTokens: string[],
  lexicon: readonly T[]
): T | null {
  let best: T | null = null;
  let bestScore = 0;
  for (const entry of lexicon) {
    let score = 0;
    for (const term of entry.terms) {
      const q = termMatchQuality(foldedQuery, queryTokens, term);
      if (q > 0) {
        const qualityBonus = q === 3 ? 6 : q === 2 ? 3 : -4;
        const phraseBonus = term.includes(" ") ? 4 : 0;
        score = Math.max(score, (entry.weight || 5) + qualityBonus + phraseBonus + Math.min(3, Math.floor(term.length / 5)));
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry;
    }
  }
  return best;
}

function matchAllLexicon<T extends LexiconEntry>(
  foldedQuery: string,
  queryTokens: string[],
  lexicon: readonly T[]
): T[] {
  const matched: T[] = [];
  const seenKeys = new Set<string>();
  for (const entry of lexicon) {
    if (seenKeys.has(entry.key)) continue;
    if (entry.terms.some((term) => matchesTerm(foldedQuery, queryTokens, term))) {
      seenKeys.add(entry.key);
      matched.push(entry);
    }
  }
  return matched;
}

const STOP_WORDS = new Set([
  "uchun",
  "kerak",
  "bormi",
  "qanday",
  "qanaqa",
  "menga",
  "meng",
  "iltimos",
  "yaxshi",
  "variant",
  "variantlar",
  "tavsiya",
  "qiling",
  "bering",
  "topib",
  "som",
  "so'm",
  "somlik",
  "ming",
  "minglik",
  "minggacha",
  "budjet",
  "byudjet",
  "bilan",
  "yoki",
  "ham",
  "nima",
  "olish",
  "olmoqchiman",
  "dlya",
  "nujno",
  "podarok",
  "est",
  "mne",
  "for",
  "need",
  "want",
  "please",
  "with",
  "the",
  "and",
]);

export function analyzeGiftMessage(message: string): GiftNluAnalysis {
  const folded = foldText(message);
  const queryTokens = tokenize(message);

  const budget = extractBudget(message);
  const guestEstimate = extractGuestCount(message);

  // Detect age-milestone birthday statements like "singlim 18 ga kirdi", "5 yoshga to'ldi", "уже 25 лет"
  let detectedAge: number | null = null;
  const ageMatch = folded.match(/\b(\d{1,3})\s*(?:yosh\w*\s*(?:ga|li|lik|da|kirdi|toldi|chiqdi)?|ga\s*(?:kirdi|toldi|chiqdi|bolyapti)|let|god\w*)\b/);
  if (ageMatch) {
    const parsedAge = Number(ageMatch[1]);
    if (Number.isFinite(parsedAge) && parsedAge >= 1 && parsedAge <= 110) {
      detectedAge = parsedAge;
    }
  }

  let occasion = matchBestLexicon(folded, queryTokens, OCCASION_LEXICON);
  if (!occasion && detectedAge !== null) {
    occasion = OCCASION_LEXICON.find((o) => o.key === "birthday") || null;
  }

  const recipientEntry = matchBestLexicon(folded, queryTokens, RECIPIENT_LEXICON);
  const genderEntry = matchBestLexicon(folded, queryTokens, GENDER_LEXICON);
  const flavors = matchAllLexicon(folded, queryTokens, FLAVOR_LEXICON);
  const categoryHints = matchAllLexicon(folded, queryTokens, CATEGORY_HINTS);
  const attributes = matchAllLexicon(folded, queryTokens, ATTRIBUTE_LEXICON);
  const rawMatchedIntents = matchAllLexicon(folded, queryTokens, INTENT_LEXICON);
  // Prevent Cyrillic "цены" (which folds to "seni" via ц->s, ы->i) from colliding with Uzbek pronoun "seni" / "sening"
  const matchedIntents = rawMatchedIntents.filter((it) => {
    if (
      it.key === "faq_pricing" &&
      !/цен|narx|nech|pul|turadi|arzon|qimmat|how much|price|tsen|ceny|skolko|stoit|прайс|неч|нарх/i.test(message)
    ) {
      return false;
    }
    return true;
  });
  const intents = new Set<GiftIntentCode>(matchedIntents.map((i) => i.key));

  // Pure "xayr rahmat" / "rahmat" shouldn't trigger the "apology_thanks" gift occasion
  if (
    occasion?.key === "apology_thanks" &&
    (intents.has("thanks") || intents.has("bye")) &&
    !budget.targetUzs &&
    flavors.length === 0 &&
    categoryHints.length === 0 &&
    !recipientEntry &&
    !/(sovga|tort|shokolad|boks|box|guldasta|gift|подарок|шар)/.test(folded)
  ) {
    occasion = null;
  }

  // If user clearly asked a pricing, delivery, payment, or extras FAQ without asking for a gift, keep recipient neutral
  const isDeliveryOrPriceFaqOnly =
    (intents.has("faq_delivery") ||
      intents.has("faq_payment") ||
      intents.has("faq_pricing") ||
      intents.has("faq_extras")) &&
    !budget.targetUzs &&
    flavors.length === 0 &&
    !occasion;

  const recipient: GiftRecipientCode = recipientEntry?.key || "all";
  const recipientSpecificLabel =
    isDeliveryOrPriceFaqOnly && !recipientEntry
      ? "Umumiy"
      : recipientEntry?.specificLabel || "Yaqin insoningiz uchun";
  const recipientLabel = recipientEntry?.label || "Yaqin inson uchun";

  let gender: GiftGenderCode = genderEntry?.key || recipientEntry?.impliedGender || "all";
  if (recipient === "kids" && gender === "all") gender = "kids";

  const suggestCustomAiCake =
    Boolean(occasion?.suggestCustomCake) ||
    intents.has("custom_ai_cake") ||
    intents.has("multi_tier") ||
    attributes.some((a) => a.key === "flower_shape");

  const keywords = queryTokens.filter((t) => t.length >= 3 && !STOP_WORDS.has(t) && !/^\d+$/.test(t));

  // Human-readable list of detected NLU parameters so both replies & UI clearly show what was analyzed
  const matchedKeywords: string[] = [];
  if (budget.targetUzs > 0) matchedKeywords.push(`Budjet: ${budget.label}`);
  if (detectedAge !== null) matchedKeywords.push(`${detectedAge} yosh`);
  if (occasion && occasion.key !== "general_gift") matchedKeywords.push(occasion.label);
  if (recipientEntry) matchedKeywords.push(recipientEntry.specificLabel.replace(" uchun", ""));
  for (const fl of flavors) matchedKeywords.push(fl.label);
  for (const attr of attributes) matchedKeywords.push(attr.label);
  if (guestEstimate) matchedKeywords.push(`${guestEstimate.guests} kishi`);
  for (const it of matchedIntents) {
    if (!["greeting", "thanks", "bye", "off_topic"].includes(it.key)) {
      matchedKeywords.push(it.label);
    }
  }

  const hasGiftSignal =
    budget.targetUzs > 0 ||
    detectedAge !== null ||
    Boolean(occasion) ||
    Boolean(recipientEntry) ||
    Boolean(genderEntry) ||
    flavors.length > 0 ||
    categoryHints.length > 0 ||
    attributes.length > 0 ||
    Boolean(guestEstimate) ||
    intents.has("combo") ||
    intents.has("cheaper") ||
    intents.has("pricier") ||
    intents.has("more_options") ||
    intents.has("bestseller") ||
    intents.has("discount") ||
    intents.has("custom_ai_cake") ||
    intents.has("multi_tier");

  return {
    budget,
    guestEstimate,
    detectedAge,
    occasionKey: occasion?.key || "",
    occasionLabel: occasion?.label || "Sovg'a",
    occasionExtrasHint: occasion?.extrasHint,
    recipient,
    recipientSpecificLabel,
    recipientLabel,
    gender,
    flavors,
    categoryHints,
    attributes,
    intents,
    suggestCustomAiCake,
    keywords,
    matchedKeywords: Array.from(new Set(matchedKeywords)).slice(0, 8),
    hasGiftSignal,
  };
}

/**
 * Exact runtime parameter count (all unique lexical rules + regex/numeric extractors).
 * Used for diagnostics & transparency.
 */
export function getKnowledgeBaseStats() {
  const countTerms = (list: readonly { terms: readonly string[] }[]) =>
    list.reduce((sum, item) => sum + item.terms.length, 0);
  const countMatchTerms = (list: readonly { matchTerms: readonly string[] }[]) =>
    list.reduce((sum, item) => sum + item.matchTerms.length, 0);

  const occasionTerms = countTerms(OCCASION_LEXICON);
  const recipientTerms = countTerms(RECIPIENT_LEXICON);
  const genderTerms = countTerms(GENDER_LEXICON);
  const flavorTerms = countTerms(FLAVOR_LEXICON) + countMatchTerms(FLAVOR_LEXICON);
  const categoryTerms = countTerms(CATEGORY_HINTS) + countMatchTerms(CATEGORY_HINTS);
  const attributeTerms = countTerms(ATTRIBUTE_LEXICON);
  const intentTerms = countTerms(INTENT_LEXICON);
  const translitRules = Object.keys(CYRILLIC_TO_LATIN).length;
  const wordNumbers = Object.keys(WORD_NUMBERS).length;
  const stopWords = STOP_WORDS.size;

  const totalParameters =
    occasionTerms +
    recipientTerms +
    genderTerms +
    flavorTerms +
    categoryTerms +
    attributeTerms +
    intentTerms +
    translitRules +
    wordNumbers +
    stopWords;

  return {
    occasionTerms,
    recipientTerms,
    genderTerms,
    flavorTerms,
    categoryTerms,
    attributeTerms,
    intentTerms,
    translitRules,
    wordNumbers,
    stopWords,
    totalParameters,
  };
}
