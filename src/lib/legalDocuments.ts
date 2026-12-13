export const MAX_LEGAL_DOCUMENT_CHARS = 30_000;

export const DEFAULT_PRIVACY_POLICY_TEXT = `MAXFIYLIK SIYOSATI (SHAXSIY MA'LUMOTLARNI HIMOYA QILISH TARTIBI)

1. UMUMIY QOIDALAR
1.1. Ushbu Maxfiylik siyosati SweetMarket elektron savdo platformasi (keyingi o'rinlarda — "Platforma") orqali xizmat ko'rsatish jarayonida Foydalanuvchilar (Mijozlar) va Hamkorlar (Pishiriqchi, Restoran va Sexchilar)ning shaxsga doir ma'lumotlarini to'plash, saqlash, qayta ishlash va himoya qilish tartibini belgilaydi.
1.2. Platforma O'zbekiston Respublikasining "Elektron tijorat to'g'risida"gi Qonuni, "Shaxsga doir ma'lumotlar to'g'risida"gi Qonuni (O'RQ-547) talablariga muvofiq ochiqlik va foydalanuvchi roziligi tamoyillariga amal qiladi.
1.3. Platformadan ro'yxatdan o'tish, Telegram orqali kirish, buyurtma berish yoki hamkorlik arizasini yuborish orqali Siz ushbu Maxfiylik siyosati shartlariga, shu jumladan ma'lumotlaringizning xalqaro xavfsizlik standartlariga javob beruvchi bulutli ma'lumotlar markazlarida saqlanishi va qayta ishlanishiga rozilik bildirasiz.

2. YIG'ILADIGAN MA'LUMOTLAR TURLARI
2.1. Mijozlar haqida:
- Telegram identifikatori (Telegram ID), ism-familiya va Telegram @username;
- Telegram Contact ulashish orqali olingan asosiy telefon raqam hamda yetkazib berishda ko'rsatilgan qo'shimcha aloqa raqami;
- Yetkazib berish manzili, xonadon/mo'ljal va buyurtma izohlari;
- Tug'ilgan kun sanasi va mijozning o'zi ixtiyoriy kiritgan yaqin do'stlari/oila a'zolari uchun eslatma sanalari;
- AI tort dizayneri orqali yuklangan referent rasmlar, tort parametrlari, qoralamalar va xaridlar tarixi.
2.2. Hamkorlar (YaTT / MChJ / Qandolat sexlari) haqida:
- Yuridik shaxs yoki YaTT nomi, STIR (INN), bank MFO, 20 xonali hisob raqami (H/R), QQS (NDS) stavkasi va fiskal terminal ma'lumotlari;
- Mas'ul shaxs F.I.Sh., telefon raqami, manzil, xarita koordinatalari va kabinetga kirish autentifikatsiya ma'lumotlari.

3. MA'LUMOTLARNI QAYTA ISHLASH MAQSADLARI
- Buyurtmalarni qabul qilish, hamkor qandolatxonalarga uzatish va kuryerlar orqali o'z vaqtida yetkazib berish;
- Maxsus AI tortlar va tayyor tortlarni tahrirlash arizalari bo'yicha hamkor ustalardan narx taklifi olish va mijozga bildirishnoma yuborish;
- Mijoz va hamkorlarning tug'ilgan kun eslatmalari hamda keshbek/bonus hisoblarini yuritish;
- TolovGo, Payme, Click va Uzum to'lov tizimlari orqali xavfsiz hisob-kitob qilish va qonuniy fiskal chek shakllantirish;
- Firibgarlikning oldini olish, brute-force hujumlardan IP/sessiya himoyasi, OTP/TOTP himoyasi va texnik qo'llab-quvvatlash xizmatini ko'rsatish.

4. MA'LUMOTLAR XAVFSIZLIGI VA SHIFRLASH
4.1. Barcha hamkorlarning nozik moliyaviy va shaxsiy rekvizitlari (STIR, bank hisob raqami, MFO, mas'ul shaxs telefoni) ma'lumotlar bazasida AES-256-GCM algoritmi bilan shifrlangan holda saqlanadi.
4.2. Kabinet parollari kuchli kriptografik xesh (scrypt) orqali saqlanadi va ochiq ko'rinishda hech kimga oshkor etilmaydi.
4.3. Bank kartasi ma'lumotlari (karta raqami, CVV, amal qilish muddati) Platforma serverlarida saqlanmaydi — barcha to'lovlar litsenziyalangan to'lov tizimlari himoyalangan sahifalari orqali amalga oshiriladi.
4.4. Sessiya tokenlari xavfsiz HttpOnly/HMAC imzolangan mexanizm orqali boshqariladi va barcha tarmoq almashinuvlari HTTPS (TLS 1.3) protokoli orqali himoyalanadi.

5. BULUTLI MA'LUMOTLAR MARKAZLARI VA XALQARO SAQLASH TARTIBI
5.1. Platforma texnik infratuzilmasi doirasida ma'lumotlar xalqaro xavfsizlik standartlariga (ISO 27001, SOC 2) javob beruvchi bulutli ma'lumotlar markazlarida shifrlangan holda qayta ishlanadi. Foydalanuvchi ushbu siyosatni qabul qilish orqali o‘z ma'lumotlarining bulutli serverlarda saqlanishiga va qayta ishlanishiga rozilik beradi.
5.2. Platformaning ma'lumotlar bazasi (bulutli PostgreSQL klasteri), yuklangan rasm va media fayllari (shifrlangan bulutli ob'ekt xotirasi — Blob Storage) hamda hisoblash serverlari O'zbekiston Respublikasi hududidan tashqarida joylashgan, xalqaro darajada sertifikatlangan (ISO/IEC 27001, SOC 2 Type II) ma'lumotlar markazlarida joylashtirilishi mumkin.
5.3. Xorijiy bulutli infratuzilmaga uzatiladigan va saqlanadigan barcha ma'lumotlar uzatish jarayonida (in-transit) hamda saqlash holatida (at-rest) kriptografik shifrlash bilan himoyalanadi; ularga kirish huquqi qat'iy autentifikatsiya va audit jurnallari orqali cheklanadi.

6. UCHINCHI SHAXSLARGA TAQDIM ETISH
6.1. Foydalanuvchi ma'lumotlari uchinchi shaxslarga sotilmaydi va reklama maqsadida tarqatilmaydi.
6.2. Ma'lumotlar faqat buyurtmani bajarish va platforma ishlashini ta'minlash zarurati doirasida tegishli hamkor qandolatxonaga, yetkazib beruvchi kuryerga, to'lov operatorlariga hamda sertifikatlangan bulutli infratuzilma provayderlariga texnik qayta ishlash uchun uzatiladi.
6.3. Qonunchilikda nazarda tutilgan hollarda vakolatli davlat organlarining qonuniy so'roviga binoan ma'lumot berilishi mumkin.

7. COOKIE VA FOYDALANUVCHI HUQUQLARI
7.1. Platforma sessiyani ushlab turish, savatchani saqlash va xavfsiz kirishni ta'minlash uchun zarur texnik cookie hamda mahalliy xotiradan (localStorage) foydalanadi.
7.2. Foydalanuvchi o'z shaxsiy ma'lumotlarini tahrirlash, tug'ilgan kun eslatmalarini o'chirish, Telegram bog'lanishini yangilash yoki qo'llab-quvvatlash xizmati orqali ma'lumotlarini o'chirishni so'rash huquqiga ega.

8. ALOQA VA YANGILANISHLAR
Maxfiylik siyosati yuzasidan barcha savol va murojaatlar Platformaning "Yordam" bo'limi, rasmiy Telegram boti yoki qo'llab-quvvatlash telefoni orqali qabul qilinadi.`;

export const DEFAULT_PUBLIC_OFFER_TEXT = `OMMAVIY OFERTA SHARTNOMASI
(SweetMarket elektron savdo platformasidan foydalanish va mahsulot sotib olish to'g'risida)

1. ATAMALAR VA UMUMIY QOIDALAR
1.1. Ushbu hujjat SweetMarket platformasi (keyingi o'rinlarda — "Platforma")ning rasmiy ommaviy ofertasi hisoblanadi va O'zbekiston Respublikasi Fuqarolik kodeksining 369-moddasi hamda "Elektron tijorat to'g'risida"gi Qonuniga muvofiq barcha foydalanuvchilar uchun teng kuchga ega.
1.2. Platformada buyurtmani rasmiylashtirish, to'lovni amalga oshirish yoki hamkorlik arizasini yuborish ushbu Ommaviy oferta shartlarini to'liq va so'zsiz qabul qilish (aksept) hisoblanadi.

2. SHARTNOMA PREDMETI
2.1. Platforma Mijozlarga hamkor Pishiriqchilar, Restoranlar va Qandolat sexlarining tayyor shirinliklarini xarid qilish, shuningdek AI Tort Studiyasi yordamida individual dizayndagi maxsus tortlar uchun narx taklifi olish va buyurtma berish imkoniyatini taqdim etadi.
2.2. Mahsulotlarni bevosita tayyorlash sifati, tarkibi va oziq-ovqat xavfsizligi bo'yicha javobgarlik tegishli litsenziyaga ega Hamkor (Sotuvchi) zimmasida bo'ladi.

3. BUYURTMA BERISH VA YETKAZIB BERISH VAQTLARI
3.1. Tayyor mahsulotlar:
- Tayyor tortlar va shirinliklar sotuvchi tomonidan ko'rsatilgan tayyorlash vaqti (odatda 30–60 daqiqa) va tanlangan yetkazib berish tarifiga (Tezkor, Standart, Rejali yoki Olib ketish) muvofiq yetkaziladi.
3.2. Maxsus AI dizayndagi buyurtma tortlar:
- Individual AI tortlar faqat "AI Tort tayyorlash rejimi"ni yoqqan va buyurtmalar qabul qilayotgan hamkor qandolatxonalar tomonidan tayyorlanadi.
- Maxsus tortni pishirish va bezash texnologik jarayoni kamida 3 (uch) soat talab qilgani sababli, bunday buyurtmalar uchun tezkor 45 daqiqalik kuryer xizmati amal qilmaydi; kuryer orqali yetkazib berish kamida 3 soat 45 daqiqadan (tayyorlash + yetkazish) boshlanadi yoki belgilangan keyingi vaqt oralig'iga rejalashtiriladi.
3.3. Mijoz buyurtma berishda amaldagi aloqa telefon raqami va aniq manzilni kiritishga majbur.

4. NARXLAR, TO'LOV VA FISKAL CHEK
4.1. Barcha narxlar O'zbekiston so'mida (UZS) ko'rsatiladi. Buyurtma yakuniy summasi mahsulot qiymati, xizmat haqi, yetkazib berish haqi hamda qo'llanilgan promo-kod/bonus chegirmalarini o'z ichiga oladi.
4.2. To'lov TolovGo, Payme, Click, UzumBank orqali onlayn tarzda yoki qonunchilikka muvofiq kelishilgan boshqa usullarda amalga oshiriladi.
4.3. Hamkorlar o'zaro hisob-kitoblari tasdiqlangan YaTT/MChJ 20 xonali bank hisob raqami (H/R), MFO va STIR rekvizitlari asosida shaffof amalga oshiriladi va elektron PDF chek shakllantiriladi.

5. BUYURTMANI BEKOR QILISH VA QAYTARISH TARTIBI
5.1. O'zbekiston Respublikasi qonunchiligiga ko'ra sifatli oziq-ovqat va qandolat mahsulotlari yetkazib berilgandan so'ng qaytarib olinmaydi.
5.2. Individual (maxsus AI) buyurtmalar tayyorlash jarayoni boshlangunga qadar bekor qilinishi mumkin; ishlab chiqarish boshlangandan so'ng bekor qilishda hamkor sarflagan haqiqiy xarajatlar ushlab qolinishi mumkin.
5.3. Agar mahsulot yaroqsiz, buzilgan yoki buyurtmaga mos kelmaydigan holda yetkazilsa, Mijoz qabul qilgan paytdan boshlab 2 soat ichida foto-dalil bilan Platforma qo'llab-quvvatlash xizmatiga murojaat qilishga haqli — bunday holatda to'liq qaytarish yoki almashtirish ta'minlanadi.

6. TOMONLARNING JAVOBGARLIGI VA NIZOLARNI HAL QILISH
6.1. Mijoz kiritgan allergiya yoki tarkib bo'yicha maxsus eslatmalar buyurtma izohida aniq ko'rsatilishi lozim.
6.2. Kelib chiqqan barcha nizolar avvalo muzokaralar va Platforma qo'llab-quvvatlash xizmati orqali hal etiladi; kelishuvga erishilmagan taqdirda O'zbekiston Respublikasi qonunchiligiga muvofiq sud tartibida ko'rib chiqiladi.

7. OFERTANI O'ZGARTIRISH TARTIBI
Platforma ma'muriyati ushbu Ommaviy oferta shartlarini bir tomonlama yangilash huquqiga ega. Yangilangan tahrir Platformada e'lon qilingan paytdan boshlab kuchga kiradi.`;

export interface LegalDocumentsPayload {
  storeName: string;
  supportPhone: string;
  workingHours: string;
  privacyPolicyText: string;
  publicOfferText: string;
  legalUpdatedAt: string | null;
  isCustomPrivacy: boolean;
  isCustomOffer: boolean;
}

export function sanitizeLegalDocumentInput(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.replace(/\r\n/g, "\n").trim();
  if (!normalized) return null;
  return normalized.slice(0, MAX_LEGAL_DOCUMENT_CHARS);
}

const MANDATORY_CLOUD_INFRA_CLAUSE =
  `Platforma texnik infratuzilmasi doirasida ma'lumotlar xalqaro xavfsizlik standartlariga (ISO 27001, SOC 2) javob beruvchi bulutli ma'lumotlar markazlarida shifrlangan holda qayta ishlanadi. Foydalanuvchi ushbu siyosatni qabul qilish orqali o‘z ma'lumotlarining bulutli serverlarda saqlanishiga va qayta ishlanishiga rozilik beradi.`;

export function resolveLegalDocuments(settings?: {
  storeName?: string | null;
  supportPhone?: string | null;
  workingHours?: string | null;
  privacyPolicyText?: string | null;
  publicOfferText?: string | null;
  legalUpdatedAt?: string | Date | null;
  updatedAt?: string | Date | null;
} | null): LegalDocumentsPayload {
  const rawCustomPrivacy =
    typeof settings?.privacyPolicyText === "string" && settings.privacyPolicyText.trim().length > 0
      ? settings.privacyPolicyText.trim()
      : null;
  const customPrivacy =
    rawCustomPrivacy && !/ISO\s*27001/i.test(rawCustomPrivacy)
      ? `${rawCustomPrivacy}\n\n5. BULUTLI MA'LUMOTLAR MARKAZLARI VA XALQARO SAQLASH TARTIBI\n5.1. ${MANDATORY_CLOUD_INFRA_CLAUSE}`
      : rawCustomPrivacy;
  const customOffer =
    typeof settings?.publicOfferText === "string" && settings.publicOfferText.trim().length > 0
      ? settings.publicOfferText.trim()
      : null;

  const updatedRaw = settings?.legalUpdatedAt || settings?.updatedAt || null;
  const legalUpdatedAt = updatedRaw
    ? updatedRaw instanceof Date
      ? updatedRaw.toISOString()
      : String(updatedRaw)
    : null;

  return {
    storeName: settings?.storeName || "SweetMarket",
    supportPhone: settings?.supportPhone || "+998 71 200 45 45",
    workingHours: settings?.workingHours || "Har kuni 08:00 – 23:00",
    privacyPolicyText: customPrivacy || DEFAULT_PRIVACY_POLICY_TEXT,
    publicOfferText: customOffer || DEFAULT_PUBLIC_OFFER_TEXT,
    legalUpdatedAt,
    isCustomPrivacy: Boolean(customPrivacy),
    isCustomOffer: Boolean(customOffer),
  };
}
