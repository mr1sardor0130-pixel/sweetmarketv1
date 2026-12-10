import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

interface BuildDocxOptions {
  baseUrl: string;
  sampleApiKey?: string;
  sampleBundleId?: string;
  minVersionCode?: number;
}

function heading1(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_1,
    spacing: { before: 320, after: 140 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 30,
        color: "5B2E10",
        font: "Calibri",
      }),
    ],
  });
}

function heading2(text: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 220, after: 100 },
    children: [
      new TextRun({
        text,
        bold: true,
        size: 24,
        color: "1E293B",
        font: "Calibri",
      }),
    ],
  });
}

function bodyPara(text: string, boldPrefix?: string): Paragraph {
  const children: TextRun[] = [];
  if (boldPrefix) {
    children.push(
      new TextRun({
        text: boldPrefix,
        bold: true,
        size: 21,
        color: "0F172A",
        font: "Calibri",
      })
    );
  }
  children.push(
    new TextRun({
      text,
      size: 21,
      color: "334155",
      font: "Calibri",
    })
  );
  return new Paragraph({
    spacing: { after: 100 },
    children,
  });
}

function codeBlock(lines: string[]): Paragraph {
  return new Paragraph({
    spacing: { before: 80, after: 140 },
    shading: {
      type: ShadingType.CLEAR,
      fill: "F1F5F9",
      color: "auto",
    },
    border: {
      top: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      bottom: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      left: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
      right: { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" },
    },
    children: lines.flatMap((line, idx) => [
      new TextRun({
        text: line,
        font: "Consolas",
        size: 18,
        color: "0F172A",
      }),
      ...(idx < lines.length - 1 ? [new TextRun({ break: 1 })] : []),
    ]),
  });
}

function makeTable(headers: string[], rows: string[][]): Table {
  const border = { style: BorderStyle.SINGLE, size: 4, color: "CBD5E1" };
  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [
      new TableRow({
        tableHeader: true,
        children: headers.map(
          (h) =>
            new TableCell({
              shading: { type: ShadingType.CLEAR, fill: "5B2E10", color: "auto" },
              borders: { top: border, bottom: border, left: border, right: border },
              margins: { top: 90, bottom: 90, left: 110, right: 110 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({
                      text: h,
                      bold: true,
                      size: 19,
                      color: "FFFFFF",
                      font: "Calibri",
                    }),
                  ],
                }),
              ],
            })
        ),
      }),
      ...rows.map(
        (row, rIdx) =>
          new TableRow({
            children: row.map(
              (cellText, cIdx) =>
                new TableCell({
                  shading: {
                    type: ShadingType.CLEAR,
                    fill: rIdx % 2 === 1 ? "F8FAFC" : "FFFFFF",
                    color: "auto",
                  },
                  borders: { top: border, bottom: border, left: border, right: border },
                  margins: { top: 80, bottom: 80, left: 110, right: 110 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cellText,
                          bold: cIdx === 0,
                          font: cIdx === 0 ? "Consolas" : "Calibri",
                          size: 18,
                          color: "1E293B",
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      ),
    ],
  });
}

export async function buildAndroidApiDocx(opts: BuildDocxOptions): Promise<Buffer> {
  const baseUrl = (opts.baseUrl || "https://sweetmarket.uz").replace(/\/+$/, "");
  const sampleKey = opts.sampleApiKey || "sm_live_android_dev_key_2026";
  const sampleBundle = opts.sampleBundleId || "uz.sweetmarket.app";
  const minVer = opts.minVersionCode || 1;
  const generatedDate = new Date().toISOString().slice(0, 10);

  const doc = new Document({
    creator: "SweetMarket API System",
    title: "SweetMarket Kotlin Android Native API Hujjati",
    description: "Kotlin Android ilovasi uchun SweetMarket v1 REST API qo'llanmasi",
    sections: [
      {
        properties: {},
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            spacing: { after: 80 },
            children: [
              new TextRun({
                text: "SWEETMARKET PLATFORMASI",
                bold: true,
                size: 20,
                color: "92400E",
                font: "Calibri",
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 120 },
            children: [
              new TextRun({
                text: "Kotlin Native Android Ilovasi Uchun API Qo'llanma (v1)",
                bold: true,
                size: 40,
                color: "0F172A",
                font: "Calibri",
              }),
            ],
          }),
          bodyPara(
            `Ushbu rasmiy texnik hujjat WebView ishlatmasdan noldan Kotlin (Jetpack Compose / XML + Retrofit2) tilida yozilayotgan Android ilovasini SweetMarket serveriga ulash va veb-sayt bilan 100% bir xil funksionallikni ta'minlash uchun tayyorlandi. Sana: ${generatedDate}.`
          ),
          bodyPara(` ${baseUrl}/api/v1/`, "Asosiy Base URL:"),
          bodyPara(` ${sampleKey}`, "Namuna API Kaliti:"),
          bodyPara(` ${sampleBundle}`, "Standart Android Package (applicationId):"),
          bodyPara(` ${minVer}`, "Minimal Ilova Versiya Kodi (X-App-Version):"),

          heading1("1. Xavfsizlik, Kalitlar va Himoya Headerlari"),
          bodyPara(
            "Admin paneldagi 'Android & API Tizimi' bo'limidan har bir ilova versiyasi yoki hamkor uchun alohida API kalit yaratishingiz, so'rovlar tezligini (Rate Limit), ruxsat etilgan modullarni (Scopes), IP manzillarni va HMAC-SHA256 imzo himoyasini boshqarishingiz mumkin."
          ),
          makeTable(
            ["HTTP Header", "Majburiyligi", "Tavsifi va Misol"],
            [
              ["X-API-Key", "Majburiy", `Admin paneldan olingan kalit. Masalan: ${sampleKey}`],
              ["X-App-Package", "Shartli (Sozlangan bo'lsa)", `Android applicationId. Masalan: ${sampleBundle}`],
              ["X-App-Version", "Tavsiya etiladi", `BuildConfig.VERSION_CODE (butun son). Masalan: ${minVer}`],
              ["X-App-Cert", "Ixtiyoriy (Qat'iy himoya)", "Release APK SHA-256 imzo barmoq izi (AA:BB:CC...)"],
              ["Authorization", "Shaxsiy bo'limlar uchun", "Bearer <user_session_token> (Auth endpointlaridan olinadi)"],
              ["X-Timestamp", "HMAC yoqilganda", "Unix timestamp soniyalarda (server vaqtidan ±300s farq)"],
              ["X-Signature", "HMAC yoqilganda", "HMAC_SHA256(signingSecret, METHOD + ':' + PATH + ':' + TIMESTAMP)"],
            ]
          ),

          heading2("1.1 HMAC-SHA256 Imzo (Qo'shimcha Himoya Yoqilganda)"),
          bodyPara(
            "Agar Admin panelda kalit uchun 'HMAC-SHA256 Imzo Majburiy' funksiyasi yoqilgan bo'lsa, har bir so'rovda quyidagi satrni signingSecret bilan HMAC-SHA256 (hex) ko'rinishida imzolang:"
          ),
          codeBlock([
            "// String to sign format:",
            "val payload = \"${request.method.uppercase()}:${request.url.encodedPath}:${timestampSeconds}\"",
            "// Header: X-Timestamp: <timestampSeconds>",
            "// Header: X-Signature: <hex(HMAC_SHA256(signingSecret, payload))>",
          ]),

          heading1("2. Ochiq Katalog, Do'konlar va Filtrlar (Scope: catalog)"),
          bodyPara(
            "Bosh sahifa, mahsulotlar ro'yxati, hamkor qandolat sexlari va qidiruv tizimi uchun mo'ljallangan endpointlar:"
          ),
          makeTable(
            ["Metod va URL", "Asosiy Filtrlar (Query)", "Vazifasi"],
            [
              [
                "GET /api/v1/bootstrap",
                "(Authorization ixtiyoriy)",
                "Bosh sahifa uchun barcha sozlamalar, kategoriyalar, bannerlar, restoranlar, mahsulotlar va kirgan foydalanuvchi ma'lumotlarini bir so'rovda olish.",
              ],
              [
                "GET /api/v1/products",
                "category, search, minPrice, maxPrice, minRating, restaurantId, specialOffer, inStock, sortBy, limit, offset",
                "Mahsulotlarni ko'p parametrli filtrlash va saralash (price_asc, price_desc, rating, newest).",
              ],
              [
                "GET /api/v1/products/:id",
                "-",
                "Bitta mahsulotning to'liq ma'lumoti, do'kon tafsilotlari va mijozlar izohlari (reviews).",
              ],
              [
                "GET /api/v1/categories",
                "-",
                "Faol kategoriyalar ro'yxati (Tortlar, Shokolad, Milliy, Sovg'alar...).",
              ],
              [
                "GET /api/v1/banners",
                "-",
                "Bosh ekrandagi reklama bannerlari va promokod aksiyalari.",
              ],
              [
                "GET /api/v1/restaurants",
                "category, search, acceptsCustomAiCakes, verifiedOnly, active",
                "Hamkor pishiriqchilar, restoranlar va qandolat sexlari ro'yxati.",
              ],
              [
                "GET /api/v1/legal",
                "-",
                "Maxfiylik siyosati va Ommaviy oferta matnlari (Scope: legal).",
              ],
            ]
          ),

          heading1("3. Avtorizatsiya va Mijoz Profili (Scopes: auth, profile)"),
          bodyPara(
            "Android ilova web-saytdagi kabi ham tezkor Mehmon sessiyasi, ham Telegram Bot orqali xavfsiz kirishni qo'llab-quvvatlaydi. Muvaffaqiyatli kirishdan so'ng qaytgan `token` qiymatini `Authorization: Bearer <token>` headerida saqlang."
          ),
          makeTable(
            ["Metod va URL", "Body / Parametrlar", "Natija"],
            [
              ["POST /api/v1/auth/guest", "{ firstName? }", "Yangi mehmon foydalanuvchi va Bearer token yaratadi."],
              [
                "POST /api/v1/auth/telegram-code/create",
                "-",
                "Telegram botga yo'naltirish uchun kod, deepLink (https://t.me/bot?start=auth_...) va sessionToken beradi.",
              ],
              [
                "GET /api/v1/auth/telegram-code/status",
                "?sessionToken=...",
                "Polling (har 2 soniyada): Foydalanuvchi Telegramda kontakt ulashgach status='verified' va Bearer token qaytadi.",
              ],
              ["GET /api/v1/me", "Authorization: Bearer", "Joriy foydalanuvchi profili, bonus tangalari va manzili."],
              [
                "PATCH /api/v1/me",
                "{ firstName, phone, birthDate, address, favoriteFlavor, preferredPayment?, onboardingCompleted }",
                "Mijoz profilini yangilash. Onlayn to'lov usuli serverda avtomatik ravishda yagona 'TolovGo' ga normallashtiriladi.",
              ],
            ]
          ),

          heading1("4. Savatcha, Sevimlilar va Buyurtmalar (Scope: orders)"),
          makeTable(
            ["Metod va URL", "Body / Parametrlar", "Natija"],
            [
              ["GET /api/v1/favorites", "Authorization: Bearer", "Sevimli mahsulotlar ID ro'yxati va teglari."],
              ["POST /api/v1/favorites/toggle", "{ productId, occasionTag? }", "Sevimlilarga qo'shish yoki o'chirish."],
              ["GET /api/v1/cart", "Authorization: Bearer", "Foydalanuvchi savatchasidagi barcha mahsulotlar."],
              ["POST /api/v1/cart/add", "{ productId?, aiCakeId?, quantity }", "Savatchaga mahsulot yoki narxlangan AI tort qo'shish."],
              ["POST /api/v1/cart/update", "{ cartItemId, quantity }", "Sonini o'zgartirish (0 bo'lsa o'chiradi)."],
              ["POST /api/v1/promo/redeem", "{ code }", "Promokodni tekshirish va bonus/chegirma olish."],
              ["GET /api/v1/orders", "Authorization: Bearer", "Mijozning barcha buyurtmalari tarixi va holatlari."],
              [
                "POST /api/v1/orders",
                "{ items, deliverySpeed, scheduledDate, scheduledTimeSlot, deliveryAddress, phone, paymentMethod: 'TolovGo', useBonus, promoCode, cakeInscription, birthdayExtras }",
                "Server bazadan mahsulot + yetkazish + xizmat haqini hisoblab TolovGo invoice yaratadi (orderSaved=false) va tolovgoPayUrl qaytaradi. To'lov qilinmaguncha buyurtma bazaga saqlanmaydi!",
              ],
              ["GET /api/v1/orders/:id/receipt", "Authorization: Bearer", "Fiskal QR-kodli rasmiy chek ma'lumotlari (JSON)."],
              ["POST /api/v1/orders/:id/cancel", "{ reason? }", "Kutilayotgan buyurtmani bekor qilish."],
            ]
          ),

          heading1("5. Yagona TolovGo To'lov Tizimi va Webhook Xavfsizlik Qoidalari"),
          bodyPara(
            "SweetMarket veb-sayti va Kotlin Android ilovasida barcha onlayn to'lovlar FAQAT yagona TolovGo tizimi orqali amalga oshiriladi. Ilova UI qismida Payme, Click, Uzum Bank, Uzcard yoki Humo uchun alohida tugmalar chiqarmang — mijoz 'TolovGo orqali to'lash' tugmasini bosganda ochiladigan TolovGo sahifasining ichida barcha mahalliy to'lov usullari mavjud bo'ladi. QAT'IY QOIDA: To'lov yaratilgandan so'ng mijoz darhol tolovgoPayUrl sahifasiga o'tkaziladi; to'lov qilinmasa buyurtma bazaga saqlanmaydi va savat o'chirilmaydi!"
          ),
          makeTable(
            ["Metod va URL", "Body / Parametrlar", "Vazifasi"],
            [
              [
                "POST /api/v1/payments/tolovgo/create",
                "{ orderNumber } yoki { orderId }",
                "Faol to'lov sessiyasi yoki to'lanmagan buyurtma uchun TolovGo havolasini (payUrl, tolovgoOrderId) qaytaradi.",
              ],
              [
                "GET /api/v1/payments/tolovgo/status/:orderNumber",
                "Authorization: Bearer",
                "Mijoz TolovGo oynasidan qaytgach to'lov holati va summasini server-to-server tekshiradi. To'lov tasdiqlansa server buyurtmani bazaga saqlaydi (saved=true, paid=true), savatni tozalaydi va bonus/keshbekni yozadi; to'lanmasa saved=false qaytadi.",
              ],
              [
                "GET/POST /api/payments/tolovgo/webhook",
                "TolovGo Server -> SweetMarket",
                "TolovGo serveridan keladigan gibrid himoyali rasmiy webhook callback (Admin paneldan sozlanadi).",
              ],
            ]
          ),
          heading2("5.1 Webhook Gibrid Xavfsizlik va Anti-Hacker Qoidalari"),
          bodyPara(
            "1) Admin Panelda Secret Key, Merchant ID, API Key va Ruxsat etilgan Webhook Domeni (sukut bo'yicha tolovgo.uz) shifrlangan holda saqlanadi.",
            "Sozlash: "
          ),
          bodyPara(
            "2) Agar webhook so'rovi Secret Key (X-TolovGo-Signature, X-Webhook-Secret yoki HMAC-SHA256) bilan kelsa — kalit timing-safe usulda tekshiriladi; noto'g'ri bo'lsa HTTP 401 qaytariladi.",
            "Kalit tekshiruvi: "
          ),
          bodyPara(
            "3) Agar webhook so'rovi kalitsiz (secret key'siz) kelsa — CORS Origin / Referer yoki server DNS IP manzili Admin panelda belgilangan TolovGo domeniga (tolovgo.uz / api.tolovgo.uz / pay.tolovgo.uz) qat'iy mos kelishi shart; aks holda HTTP 403 qaytariladi (wildcard * ishlatilmaydi).",
            "Domen & CORS himoyasi: "
          ),
          bodyPara(
            "4) Vaqtinchalik to'lov sessiyasi (checkout_sessions) server HMAC-SHA256 imzosi bilan muhrlanadi. Webhook yoki Android tekshiruvi kelganda server TolovGo API bilan qayta bog'lanib status='paid' va summa >= DB totalAmount ekanini tasdiqlagandan keyingina buyurtmani atomik qulf bilan saqlaydi (ikki marta bonus/promo ishlatish bloklanadi).",
            "To'lovsiz saqlanmaydi: "
          ),

          heading1("6. AI Tort Studiyasi va Eslatmalar (Scopes: ai_cake, reminders)"),
          makeTable(
            ["Metod va URL", "Body / Parametrlar", "Natija"],
            [
              ["GET /api/v1/ai-cakes", "Authorization: Bearer", "Mijoz yaratgan AI tort dizaynlari va restoran narx takliflari."],
              [
                "POST /api/v1/ai-cakes/generate",
                "{ flavor, size, topping, occasion, prompt, cakeCategory, cakeShape, heightCm, widthCm, inscriptionText }",
                "Sun'iy intellekt yordamida tort rasmi va taxminiy narx oralig'ini generatsiya qiladi.",
              ],
              [
                "POST /api/v1/ai-cakes/:id/submit-quote",
                "{ restaurantId }",
                "Tanlangan (AI tort qabul qiladigan) restoranga narx so'rovi yuboradi.",
              ],
              ["GET /api/v1/reminders", "Authorization: Bearer", "Yaqinlarning tug'ilgan kun eslatmalari ro'yxati."],
              ["POST /api/v1/reminders", "{ friendName, relation, birthDate, notifyDaysBefore }", "Yangi eslatma qo'shish."],
              ["DELETE /api/v1/reminders/:id", "Authorization: Bearer", "Eslatmani o'chirish."],
            ]
          ),

          heading1("7. Kotlin Android (OkHttp3 + Retrofit2 + TolovGo) Tayyor Integratsiya Kodi"),
          bodyPara("Quyidagi interceptor va TolovGo checkout kodini Android Studio loyihangizga qo'shing:"),
          codeBlock([
            "import okhttp3.Interceptor",
            "import okhttp3.OkHttpClient",
            "import retrofit2.Retrofit",
            "import retrofit2.converter.gson.GsonConverterFactory",
            "import javax.crypto.Mac",
            "import javax.crypto.spec.SecretKeySpec",
            "",
            "class SweetMarketSecurityInterceptor(",
            `    private val apiKey: String = "${sampleKey}",`,
            `    private val packageName: String = "${sampleBundle}",`,
            "    private val versionCode: Int = 1,",
            "    private val signingSecret: String? = null, // HMAC yoqilgan bo'lsa to'ldiring",
            "    private val tokenProvider: () -> String?",
            ") : Interceptor {",
            "    override fun intercept(chain: Interceptor.Chain): okhttp3.Response {",
            "        val original = chain.request()",
            "        val builder = original.newBuilder()",
            "            .header(\"X-API-Key\", apiKey)",
            "            .header(\"X-App-Package\", packageName)",
            "            .header(\"X-App-Version\", versionCode.toString())",
            "            .header(\"Accept\", \"application/json\")",
            "",
            "        tokenProvider()?.takeIf { it.isNotBlank() }?.let {",
            "            builder.header(\"Authorization\", \"Bearer $it\")",
            "        }",
            "",
            "        signingSecret?.takeIf { it.isNotBlank() }?.let { secret ->",
            "            val ts = (System.currentTimeMillis() / 1000L).toString()",
            "            val payload = \"${original.method.uppercase()}:${original.url.encodedPath}:$ts\"",
            "            val mac = Mac.getInstance(\"HmacSHA256\")",
            "            mac.init(SecretKeySpec(secret.toByteArray(Charsets.UTF_8), \"HmacSHA256\"))",
            "            val sig = mac.doFinal(payload.toByteArray(Charsets.UTF_8)).joinToString(\"\") { \"%02x\".format(it) }",
            "            builder.header(\"X-Timestamp\", ts)",
            "            builder.header(\"X-Signature\", sig)",
            "        }",
            "        return chain.proceed(builder.build())",
            "    }",
            "}",
          ]),
          codeBlock([
            "// Retrofit Builder & TolovGo Yagona To'lov Oqimi:",
            "val client = OkHttpClient.Builder()",
            "    .addInterceptor(SweetMarketSecurityInterceptor(tokenProvider = { prefs.getString(\"token\", null) }))",
            "    .build()",
            "",
            "val retrofit = Retrofit.Builder()",
            `    .baseUrl("${baseUrl}/api/v1/")`,
            "    .client(client)",
            "    .addConverterFactory(GsonConverterFactory.create())",
            "    .build()",
            "",
            "// 1) Buyurtmada paymentMethod = \"TolovGo\" yuboring -> response.tolovgoPayUrl qaytadi.",
            "// 2) TolovGo sahifasini Chrome Custom Tabs bilan oching (Payme/Click/Uzum/Uzcard/Humo ichida):",
            "// val customTabs = CustomTabsIntent.Builder().build()",
            "// customTabs.launchUrl(context, Uri.parse(payUrl))",
            "// 3) Foydalanuvchi ilovaga qaytgach GET /api/v1/payments/tolovgo/status/{orderNumber} chaqiring!",
          ]),
        ],
      },
    ],
  });

  return Packer.toBuffer(doc);
}
