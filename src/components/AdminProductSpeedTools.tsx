import React, { useMemo, useRef, useState } from "react";
import {
  CheckCircle2,
  Download,
  FileSpreadsheet,
  ImagePlus,
  Loader2,
  MessageSquareText,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
  X,
  Zap,
} from "lucide-react";
import { computeCustomerPrice, ProductMarkupType } from "../lib/pricing";

const DEFAULT_CAKE_IMG = "/src/assets/images/product_cake_birthday_1796101392891.jpg";

function parseShortPriceClient(raw: string): number {
  const s = String(raw || "").trim().toLowerCase();
  if (!s) return 0;
  const mln = /(\d+(?:[.,]\d+)?)\s*(?:mln|million)/.exec(s);
  if (mln) return Math.round(Number(mln[1].replace(",", ".")) * 1_000_000);
  const ming = /(\d+(?:[.,]\d+)?)\s*(?:ming|k\b)/.exec(s);
  if (ming) return Math.round(Number(ming[1].replace(",", ".")) * 1000);
  const num = Number(s.replace(/[^\d]/g, ""));
  if (!Number.isFinite(num) || num <= 0) return 0;
  if (num >= 5 && num <= 2500) return num * 1000;
  return Math.round(num);
}

function parseDelimitedSpreadsheetText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!clean) return [];
  const firstLine = clean.split("\n")[0] || "";
  const sep =
    firstLine.includes("\t")
      ? "\t"
      : firstLine.split(";").length > firstLine.split(",").length
      ? ";"
      : ",";

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === sep) {
      row.push(cell.trim());
      cell = "";
    } else if (ch === "\n") {
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

export interface BatchImportDraftRow {
  uid: string;
  name: string;
  category: string;
  restaurantId: string;
  partnerPrice: string;
  markupType: ProductMarkupType;
  markupValue: string;
  weight: string;
  prepTime: string;
  stock: string;
  description: string;
  imageUrl: string;
  tags: string[];
  isPolishing?: boolean;
  isAnalyzing?: boolean;
}

interface SharedProps {
  restaurants: any[];
  categories: any[];
  apiFetch: (path: string, opts?: RequestInit) => Promise<any>;
  uploadBlobFile: (file: File, purpose: "product" | "banner" | "chat" | "general") => Promise<string | null>;
  onProductsCreated: () => void;
  showToast: (msg: string) => void;
}

export const AdminQuickAddBar: React.FC<SharedProps> = ({
  restaurants,
  categories,
  apiFetch,
  uploadBlobFile,
  onProductsCreated,
  showToast,
}) => {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [restaurantId, setRestaurantId] = useState<string>(() => {
    const active = restaurants.find((r) => r.isActive) || restaurants[0];
    return active ? String(active.id) : "";
  });
  const [name, setName] = useState("");
  const [category, setCategory] = useState(categories[0]?.name || "Tortlar");
  const [weight, setWeight] = useState("1.0 kg");
  const [partnerPriceRaw, setPartnerPriceRaw] = useState("");
  const [markupMode, setMarkupMode] = useState<string>("percent:15");
  const [imageUrl, setImageUrl] = useState(DEFAULT_CAKE_IMG);
  const [isSaving, setIsSaving] = useState(false);
  const [isAiRunning, setIsAiRunning] = useState(false);

  const effectiveRestId =
    restaurantId || String((restaurants.find((r) => r.isActive) || restaurants[0])?.id || "");
  const effectiveCategory = category || categories[0]?.name || "Tortlar";

  const parsedPrice = useMemo(() => parseShortPriceClient(partnerPriceRaw), [partnerPriceRaw]);
  const [mTypeRaw, mValRaw] = markupMode.split(":");
  const mType: ProductMarkupType =
    mTypeRaw === "fixed" ? "fixed" : mTypeRaw === "percent" ? "percent" : "none";
  const mVal = Number(mValRaw || 0);

  const previewPrice = useMemo(() => {
    if (parsedPrice < 1000) return 0;
    return computeCustomerPrice({ partnerPrice: parsedPrice, markupType: mType, markupValue: mVal })
      .finalPrice;
  }, [parsedPrice, mType, mVal]);

  const handleQuickAnalyze = async (targetImg?: string) => {
    const img = targetImg || imageUrl;
    setIsAiRunning(true);
    try {
      const res = await apiFetch("/api/admin/products/ai-analyze", {
        method: "POST",
        body: JSON.stringify({ imageUrl: img, caption: name }),
      });
      const a = res?.analysis;
      if (a) {
        if (a.name) setName(a.name);
        if (a.category) setCategory(a.category);
        if (a.weight) setWeight(a.weight);
        if (!partnerPriceRaw && a.partnerPrice) setPartnerPriceRaw(String(a.partnerPrice));
        showToast(a.usedGemini ? "AI rasmdan mahsulot ma'lumotlarini to'ldirdi!" : "Ma'lumotlar ajratildi");
      }
    } catch (err: any) {
      showToast(err?.message || "AI tahlilida xato");
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleQuickPolish = async () => {
    if (!imageUrl || imageUrl === DEFAULT_CAKE_IMG) {
      showToast("Avval mahsulot rasmini yuklang");
      return;
    }
    setIsAiRunning(true);
    try {
      const res = await apiFetch("/api/admin/products/ai-polish-photo", {
        method: "POST",
        body: JSON.stringify({ imageUrl, productNameHint: name }),
      });
      if (res?.imageUrl) {
        setImageUrl(res.imageUrl);
        showToast(`Studio fon tayyor (${res.providerUsed})!`);
      }
    } catch (err: any) {
      showToast(err?.message || "Studio fon yasashda xatolik");
    } finally {
      setIsAiRunning(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!effectiveRestId) {
      showToast("Avval hamkor restoran tanlang!");
      return;
    }
    if (!name.trim()) {
      showToast("Mahsulot nomini kiriting!");
      return;
    }
    if (parsedPrice < 1000) {
      showToast("Tannarxni to'g'ri kiriting (masalan: 115 ming yoki 115000)");
      return;
    }

    setIsSaving(true);
    try {
      const chosenRest = restaurants.find((r) => String(r.id) === effectiveRestId);
      await apiFetch("/api/admin/products", {
        method: "POST",
        body: JSON.stringify({
          name: name.trim(),
          category: effectiveCategory,
          restaurantId: Number(effectiveRestId),
          seller: chosenRest?.name || "",
          partnerPrice: parsedPrice,
          markupType: mVal <= 0 ? "none" : mType,
          markupValue: mVal,
          pricingStatus: "approved",
          weight: weight.trim() || "1.0 kg",
          prepTime: "45 daqiqa",
          stock: 20,
          imageUrl,
          isDraft: false,
          isActive: true,
        }),
      });
      showToast(`"${name.trim()}" katalogga tez qo'shildi!`);
      setName("");
      setPartnerPriceRaw("");
      setImageUrl(DEFAULT_CAKE_IMG);
      onProductsCreated();
    } catch (err: any) {
      showToast(err?.message || "Saqlashda xatolik");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-gradient-to-r from-amber-50/90 via-white to-amber-50/60 border border-amber-200 rounded-xl p-3.5 space-y-2.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-bold text-[#5B2E10]">
          <Zap className="w-3.5 h-3.5 text-amber-600" />
          <span>1-Qatorli Tez Qo&apos;shish (Avto-Tasdiq)</span>
        </div>
        {previewPrice > 0 && (
          <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
            Mijoz narxi: {previewPrice.toLocaleString()} so&apos;m
          </span>
        )}
      </div>

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (f) {
            const url = await uploadBlobFile(f, "product");
            if (url) setImageUrl(url);
          }
          e.target.value = "";
        }}
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2 items-center">
        <div className="lg:col-span-2 flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="relative w-9 h-9 rounded-lg overflow-hidden border border-slate-300 bg-white shrink-0 cursor-pointer group"
            title="Rasm yuklash"
          >
            <img src={imageUrl} alt="Tez rasm" className="w-full h-full object-cover" />
            <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white transition">
              <ImagePlus className="w-3.5 h-3.5" />
            </span>
          </button>
          <button
            type="button"
            disabled={isAiRunning}
            onClick={() => void handleQuickAnalyze()}
            title="AI rasmdan nom va kategoriya to'ldirish"
            className="p-2 rounded-lg bg-white border border-slate-200 hover:border-[#5B2E10]/40 text-[#5B2E10] cursor-pointer disabled:opacity-50"
          >
            {isAiRunning ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            disabled={isAiRunning || imageUrl === DEFAULT_CAKE_IMG}
            onClick={() => void handleQuickPolish()}
            title="AI Studio fonini yaxshilash"
            className="p-2 rounded-lg bg-white border border-slate-200 hover:border-amber-500 text-amber-700 cursor-pointer disabled:opacity-40"
          >
            <Wand2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="lg:col-span-2">
          <select
            value={effectiveRestId}
            onChange={(e) => setRestaurantId(e.target.value)}
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg font-medium text-slate-800"
          >
            {restaurants.map((r) => (
              <option key={r.id} value={String(r.id)}>
                {r.name}
              </option>
            ))}
          </select>
        </div>

        <div className="lg:col-span-3">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Mahsulot nomi (Banan va snikrs)"
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
          />
        </div>

        <div className="lg:col-span-1">
          <select
            value={effectiveCategory}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg"
          >
            {(categories.length ? categories.map((c) => c.name) : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"]).map(
              (c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              )
            )}
          </select>
        </div>

        <div className="lg:col-span-1">
          <input
            value={weight}
            onChange={(e) => setWeight(e.target.value)}
            placeholder="19 sm"
            className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg"
          />
        </div>

        <div className="lg:col-span-1">
          <input
            value={partnerPriceRaw}
            onChange={(e) => setPartnerPriceRaw(e.target.value)}
            placeholder="115 ming"
            className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg font-mono"
          />
        </div>

        <div className="lg:col-span-1">
          <select
            value={markupMode}
            onChange={(e) => setMarkupMode(e.target.value)}
            className="w-full px-2 py-2 bg-white border border-slate-200 rounded-lg font-semibold"
          >
            <option value="none:0">0%</option>
            <option value="percent:10">+10%</option>
            <option value="percent:15">+15%</option>
            <option value="percent:20">+20%</option>
            <option value="percent:25">+25%</option>
            <option value="fixed:20000">+20k</option>
            <option value="fixed:30000">+30k</option>
          </select>
        </div>

        <div className="lg:col-span-1">
          <button
            type="submit"
            disabled={isSaving}
            className="w-full px-3 py-2 bg-[#5B2E10] hover:bg-[#432009] text-white font-semibold rounded-lg flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
          >
            {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Zap className="w-3.5 h-3.5" />}
            <span>Qo&apos;shish</span>
          </button>
        </div>
      </div>
    </form>
  );
};

export const AdminBatchImporterPanel: React.FC<
  SharedProps & { onClose: () => void }
> = ({
  restaurants,
  categories,
  apiFetch,
  uploadBlobFile,
  onProductsCreated,
  showToast,
  onClose,
}) => {
  const [tab, setTab] = useState<"photos" | "telegram" | "csv">("photos");
  const multiPhotoRef = useRef<HTMLInputElement | null>(null);
  const csvFileRef = useRef<HTMLInputElement | null>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const activeRowUidRef = useRef<string | null>(null);

  const defaultRest = restaurants.find((r) => r.isActive) || restaurants[0];
  const [defaultRestaurantId, setDefaultRestaurantId] = useState<string>(
    defaultRest ? String(defaultRest.id) : ""
  );
  const [defaultMarkupType, setDefaultMarkupType] = useState<ProductMarkupType>("percent");
  const [defaultMarkupValue, setDefaultMarkupValue] = useState<string>("15");
  const [defaultIsDraft, setDefaultIsDraft] = useState(false);

  const [rows, setRows] = useState<BatchImportDraftRow[]>([]);
  const [autoAiOnPhotoDrop, setAutoAiOnPhotoDrop] = useState(true);
  const [isUploadingMulti, setIsUploadingMulti] = useState(false);
  const [telegramText, setTelegramText] = useState("");
  const [isParsingText, setIsParsingText] = useState(false);
  const [csvPasteText, setCsvPasteText] = useState("");
  const [isSubmittingBulk, setIsSubmittingBulk] = useState(false);

  const catList = categories.length
    ? categories.map((c) => c.name)
    : ["Tortlar", "Shokolad", "Milliy", "Sovg'alar"];

  const handleMultiPhotoFiles = async (files: FileList | null) => {
    const fileArr = Array.from(files || []).slice(0, 20);
    if (!fileArr.length) return;
    setIsUploadingMulti(true);
    try {
      for (const file of fileArr) {
        const url = await uploadBlobFile(file, "product");
        if (!url) continue;
        const cleanFileName = file.name
          .replace(/\.[^/.]+$/, "")
          .replace(/[_-]+/g, " ")
          .replace(/\b(?:img|photo|whatsapp|telegram|image|\d{4,})\b/gi, "")
          .trim();

        const uid = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const initialRow: BatchImportDraftRow = {
          uid,
          name: cleanFileName || "Yangi Shirinlik",
          category: catList[0] || "Tortlar",
          restaurantId: defaultRestaurantId,
          partnerPrice: "150000",
          markupType: defaultMarkupType,
          markupValue: defaultMarkupValue,
          weight: "1.0 kg",
          prepTime: "45 daqiqa",
          stock: "20",
          description: "",
          imageUrl: url,
          tags: ["Halol", "Yangi pishirilgan"],
          isAnalyzing: autoAiOnPhotoDrop,
        };
        setRows((prev) => [...prev, initialRow]);

        if (autoAiOnPhotoDrop) {
          try {
            const res = await apiFetch("/api/admin/products/ai-analyze", {
              method: "POST",
              body: JSON.stringify({ imageUrl: url, caption: cleanFileName }),
            });
            const a = res?.analysis;
            if (a) {
              setRows((prev) =>
                prev.map((r) =>
                  r.uid === uid
                    ? {
                        ...r,
                        name: a.name || r.name,
                        category: a.category || r.category,
                        weight: a.weight || r.weight,
                        prepTime: a.prepTime || r.prepTime,
                        description: a.description || r.description,
                        partnerPrice: a.partnerPrice ? String(a.partnerPrice) : r.partnerPrice,
                        tags: Array.isArray(a.tags) ? a.tags : r.tags,
                        isAnalyzing: false,
                      }
                    : r
                )
              );
            }
          } catch {
            setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, isAnalyzing: false } : r)));
          }
        }
      }
    } finally {
      setIsUploadingMulti(false);
    }
  };

  const handleParseTelegramText = async () => {
    if (!telegramText.trim()) {
      showToast("Avval Telegram / WhatsApp matnini kiriting");
      return;
    }
    setIsParsingText(true);
    try {
      const res = await apiFetch("/api/admin/products/parse-batch-text", {
        method: "POST",
        body: JSON.stringify({ rawText: telegramText }),
      });
      const items = Array.isArray(res?.items) ? res.items : [];
      if (items.length === 0) {
        showToast("Matndan mahsulot va narx ajratib bo'lmadi. Formatni tekshiring.");
        return;
      }
      const mapped: BatchImportDraftRow[] = items.map((it: any, i: number) => ({
        uid: `tg-${Date.now()}-${i}`,
        name: it.name || "Yangi Shirinlik",
        category: it.category || catList[0] || "Tortlar",
        restaurantId: defaultRestaurantId,
        partnerPrice: it.partnerPrice ? String(it.partnerPrice) : "150000",
        markupType: defaultMarkupType,
        markupValue: defaultMarkupValue,
        weight: it.weight || "1.0 kg",
        prepTime: it.prepTime || "45 daqiqa",
        stock: "20",
        description: it.description || "",
        imageUrl: DEFAULT_CAKE_IMG,
        tags: Array.isArray(it.tags) ? it.tags : ["Halol", "Yangi pishirilgan"],
      }));
      setRows((prev) => [...prev, ...mapped]);
      showToast(`${mapped.length} ta mahsulot ajratib olindi! Endi rasmlarni biriktirishingiz mumkin.`);
    } catch (err: any) {
      showToast(err?.message || "Matn tahlilida xato");
    } finally {
      setIsParsingText(false);
    }
  };

  const handleParseSpreadsheetText = (raw: string) => {
    const grid = parseDelimitedSpreadsheetText(raw);
    if (grid.length === 0) {
      showToast("Jadval bo'sh yoki noto'g'ri formatda");
      return;
    }
    const headerRow = grid[0].map((h) => h.toLowerCase());
    const looksLikeHeader = headerRow.some(
      (h) => /nom|name|narx|price|tannarx|kategoriya|category/.test(h)
    );
    const dataRows = looksLikeHeader ? grid.slice(1) : grid;

    const findCol = (patterns: RegExp, fallbackIdx: number) => {
      if (!looksLikeHeader) return fallbackIdx;
      const idx = headerRow.findIndex((h) => patterns.test(h));
      return idx >= 0 ? idx : fallbackIdx;
    };

    const nameIdx = findCol(/nom|name|mahsulot/, 0);
    const catIdx = findCol(/kateg|cat/, 1);
    const sellerIdx = findCol(/hamkor|rest|sex|seller/, 2);
    const priceIdx = findCol(/tannarx|narx|price/, 3);
    const mTypeIdx = findCol(/ustama.*tur|markup.*type/, 4);
    const mValIdx = findCol(/ustama.*qiym|ustama|markup/, 5);
    const weightIdx = findCol(/vazn|hajm|olcham|weight|sm/, 6);
    const prepIdx = findCol(/vaqt|prep/, 7);
    const stockIdx = findCol(/ombor|stock|soni/, 8);
    const descIdx = findCol(/tavsif|izoh|desc/, 9);
    const imgIdx = findCol(/rasm|img|image|url/, 10);

    const parsedRows: BatchImportDraftRow[] = [];
    for (let i = 0; i < dataRows.length; i++) {
      const cols = dataRows[i];
      const nameVal = (cols[nameIdx] || "").trim();
      if (!nameVal) continue;
      const sellerText = (cols[sellerIdx] || "").trim().toLowerCase();
      const matchedRest = sellerText
        ? restaurants.find((r) => r.name.trim().toLowerCase() === sellerText)
        : null;
      const priceNum = parseShortPriceClient(cols[priceIdx] || "");
      const rawMType = (cols[mTypeIdx] || "").trim().toLowerCase();
      const rowMType: ProductMarkupType =
        rawMType === "fixed" || rawMType === "summa"
          ? "fixed"
          : rawMType === "percent" || rawMType === "foiz"
          ? "percent"
          : rawMType === "none"
          ? "none"
          : defaultMarkupType;
      const rowMVal =
        cols[mValIdx] !== undefined && cols[mValIdx] !== ""
          ? String(Number(cols[mValIdx].replace(/[^\d]/g, "")) || 0)
          : defaultMarkupValue;

      parsedRows.push({
        uid: `csv-${Date.now()}-${i}`,
        name: nameVal.slice(0, 120),
        category: (cols[catIdx] || "").trim() || catList[0] || "Tortlar",
        restaurantId: matchedRest ? String(matchedRest.id) : defaultRestaurantId,
        partnerPrice: String(priceNum >= 1000 ? priceNum : 150000),
        markupType: rowMType,
        markupValue: rowMVal,
        weight: (cols[weightIdx] || "").trim() || "1.0 kg",
        prepTime: (cols[prepIdx] || "").trim() || "45 daqiqa",
        stock: String(Math.max(0, Number(cols[stockIdx] || 20) || 20)),
        description: (cols[descIdx] || "").trim(),
        imageUrl: (cols[imgIdx] || "").trim().startsWith("https://")
          ? cols[imgIdx].trim()
          : DEFAULT_CAKE_IMG,
        tags: ["Halol", "Yangi pishirilgan"],
      });
    }

    if (!parsedRows.length) {
      showToast("CSV/Excel qatorlaridan mahsulot topilmadi");
      return;
    }
    setRows((prev) => [...prev, ...parsedRows]);
    showToast(`${parsedRows.length} ta qator Excel/CSV dan yuklandi!`);
  };

  const handleDownloadTemplateCsv = () => {
    const sampleRest = defaultRest?.name || "Imona Cake";
    const lines = [
      [
        "Mahsulot nomi",
        "Kategoriya",
        "Hamkor",
        "Tannarx",
        "Ustama turi",
        "Ustama qiymati",
        "Vazn / O'lcham",
        "Tayyorlash vaqti",
        "Ombor",
        "Tavsif",
        "Rasm URL",
      ],
      [
        "Banan va snikrs nachinkali",
        "Tortlar",
        sampleRest,
        "115000",
        "percent",
        "15",
        "19 sm",
        "45 daqiqa",
        "20",
        "",
        "",
      ],
      [
        "Bento tort malinali",
        "Tortlar",
        sampleRest,
        "60000",
        "percent",
        "20",
        "Bento (450 g)",
        "40 daqiqa",
        "15",
        "",
        "",
      ],
    ]
      .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");

    const blob = new Blob(["\uFEFF" + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sweetmarket-mahsulot-shablon.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast("CSV shablon yuklab olindi!");
  };

  const handlePolishRowPhoto = async (uid: string) => {
    const target = rows.find((r) => r.uid === uid);
    if (!target || !target.imageUrl || target.imageUrl === DEFAULT_CAKE_IMG) {
      showToast("Avval mahsulotga rasm yuklang");
      return;
    }
    setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, isPolishing: true } : r)));
    try {
      const res = await apiFetch("/api/admin/products/ai-polish-photo", {
        method: "POST",
        body: JSON.stringify({ imageUrl: target.imageUrl, productNameHint: target.name }),
      });
      if (res?.imageUrl) {
        setRows((prev) =>
          prev.map((r) => (r.uid === uid ? { ...r, imageUrl: res.imageUrl, isPolishing: false } : r))
        );
        showToast("Studio fon tayyor!");
      }
    } catch (err: any) {
      setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, isPolishing: false } : r)));
      showToast(err?.message || "Studio fon yasashda xatolik");
    }
  };

  const handleBulkSave = async () => {
    if (!rows.length) {
      showToast("Import qilish uchun kamida 1 ta mahsulot qo'shing");
      return;
    }
    setIsSubmittingBulk(true);
    try {
      const payload = {
        defaultRestaurantId: defaultRestaurantId ? Number(defaultRestaurantId) : null,
        defaultMarkupType,
        defaultMarkupValue: Number(defaultMarkupValue || 0),
        defaultIsDraft,
        items: rows.map((r) => ({
          name: r.name,
          category: r.category,
          restaurantId: r.restaurantId ? Number(r.restaurantId) : Number(defaultRestaurantId || 0),
          partnerPrice: parseShortPriceClient(r.partnerPrice),
          markupType: r.markupType,
          markupValue: Number(r.markupValue || 0),
          weight: r.weight,
          prepTime: r.prepTime,
          stock: Number(r.stock || 20),
          description: r.description,
          imageUrl: r.imageUrl,
          tags: r.tags,
          isDraft: defaultIsDraft,
          isActive: !defaultIsDraft,
        })),
      };
      const res = await apiFetch("/api/admin/products/bulk-import", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const errCount = Array.isArray(res?.errors) ? res.errors.length : 0;
      showToast(
        `${res?.createdCount || 0} ta mahsulot katalogga qo'shildi!${
          errCount > 0 ? ` (${errCount} ta qatorda xato)` : ""
        }`
      );
      setRows([]);
      onProductsCreated();
      if (errCount === 0) onClose();
    } catch (err: any) {
      showToast(err?.message || "Ommaviy saqlashda xato");
    } finally {
      setIsSubmittingBulk(false);
    }
  };

  return (
    <div className="bg-white border-2 border-[#5B2E10]/25 rounded-2xl p-5 space-y-4 shadow-sm text-xs">
      <input
        ref={rowPhotoInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          const uid = activeRowUidRef.current;
          if (f && uid) {
            const url = await uploadBlobFile(f, "product");
            if (url) {
              setRows((prev) => prev.map((r) => (r.uid === uid ? { ...r, imageUrl: url } : r)));
            }
          }
          e.target.value = "";
        }}
      />

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#5B2E10]" />
            <span>Ommaviy Mahsulot Importi (Multi-Rasm · Telegram · Excel/CSV)</span>
          </h3>
          <p className="text-[11px] text-slate-500 mt-0.5">
            O&apos;nlab mahsulotlarni bittada yuklang, AI fonni studiyaga aylantiring va 1 bosishda tasdiqlang.
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold inline-flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          <span>Yopish</span>
        </button>
      </div>

      {/* Global Batch Defaults */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 p-3.5 rounded-xl bg-amber-50/50 border border-amber-200">
        <div>
          <label className="block font-semibold text-slate-700 mb-1">Asosiy Hamkor / Sex *</label>
          <select
            value={defaultRestaurantId}
            onChange={(e) => {
              const next = e.target.value;
              setDefaultRestaurantId(next);
              setRows((prev) => prev.map((r) => ({ ...r, restaurantId: r.restaurantId || next })));
            }}
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg font-semibold"
          >
            <option value="">-- Hamkor tanlang --</option>
            {restaurants.map((r) => (
              <option key={r.id} value={String(r.id)}>
                {r.name} ({r.partnerCategory || "Restoran"})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">Umumiy Ustama Turi</label>
          <select
            value={defaultMarkupType}
            onChange={(e) => setDefaultMarkupType(e.target.value as ProductMarkupType)}
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg"
          >
            <option value="percent">Foiz ustama (+%)</option>
            <option value="fixed">Aniq summa (+so&apos;m)</option>
            <option value="none">0% (Tannarxda)</option>
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Ustama Qiymati ({defaultMarkupType === "percent" ? "%" : "so'm"})
          </label>
          <input
            type="number"
            min={0}
            value={defaultMarkupValue}
            onChange={(e) => setDefaultMarkupValue(e.target.value)}
            disabled={defaultMarkupType === "none"}
            className="w-full px-2.5 py-2 bg-white border border-slate-200 rounded-lg font-mono"
          />
        </div>

        <div className="flex items-end">
          <label className="w-full flex items-center gap-2 px-3 py-2 rounded-lg bg-white border border-slate-200 cursor-pointer font-semibold text-slate-700">
            <input
              type="checkbox"
              checked={!defaultIsDraft}
              onChange={(e) => setDefaultIsDraft(!e.target.checked)}
            />
            <span>Avto-Tasdiqlash (Faol)</span>
          </label>
        </div>
      </div>

      {/* Mode Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-2">
        {[
          { id: "photos", label: "Ko'p Rasm Tashlash", icon: ImagePlus },
          { id: "telegram", label: "Telegram / Chat Matnidan", icon: MessageSquareText },
          { id: "csv", label: "Excel / CSV Jadval", icon: FileSpreadsheet },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as any)}
              className={`px-3.5 py-2 rounded-lg font-semibold inline-flex items-center gap-1.5 cursor-pointer transition ${
                active
                  ? "bg-[#5B2E10] text-white"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab 1: Multi-Photo Dropzone */}
      {tab === "photos" && (
        <div className="space-y-3">
          <input
            ref={multiPhotoRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              void handleMultiPhotoFiles(e.target.files);
              e.target.value = "";
            }}
          />
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              void handleMultiPhotoFiles(e.dataTransfer.files);
            }}
            onClick={() => multiPhotoRef.current?.click()}
            className="border-2 border-dashed border-[#5B2E10]/30 hover:border-[#5B2E10] bg-amber-50/30 rounded-xl p-6 text-center cursor-pointer transition space-y-2"
          >
            {isUploadingMulti ? (
              <div className="inline-flex items-center gap-2 font-semibold text-[#5B2E10]">
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Rasmlar yuklanmoqda va AI tahlil qilmoqda...</span>
              </div>
            ) : (
              <>
                <Upload className="w-7 h-7 text-[#5B2E10] mx-auto" />
                <div className="font-bold text-slate-800">
                  Bir nechta mahsulot rasmlarini shu yerga tashlang yoki tanlang (20 tagacha)
                </div>
                <p className="text-[11px] text-slate-500">
                  Har bir rasm Vercel Blob ga yuklanadi va AI nom, kategoriya hamda o&apos;lchamni to&apos;ldiradi.
                </p>
              </>
            )}
          </div>
          <label className="inline-flex items-center gap-2 text-[11px] font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={autoAiOnPhotoDrop}
              onChange={(e) => setAutoAiOnPhotoDrop(e.target.checked)}
            />
            <span>Yuklangan rasmlarni AI Vision bilan avtomatik nomlash &amp; kategoriyalash</span>
          </label>
        </div>
      )}

      {/* Tab 2: Telegram Chat Text Parser */}
      {tab === "telegram" && (
        <div className="space-y-3">
          <textarea
            rows={6}
            value={telegramText}
            onChange={(e) => setTelegramText(e.target.value)}
            placeholder={`Telegram yoki WhatsApp yozishmasini shundayligicha nusxalab qo'ying:\n\n[13/12/2026 09:12] Umida Bultakova:\n115 ming 19 smlik\nBanan va snikrs nachinkali\n\n60 ming bento tortlar\nTo'y torti 650 ming 40 smlik diametri`}
            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px]"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] text-slate-500">
              AI &amp; parser narxlarni (&quot;115 ming&quot; → 115,000), o&apos;lchamlarni (&quot;19 smlik&quot;) va nomlarni avtomatik ajratadi.
            </span>
            <button
              type="button"
              disabled={isParsingText}
              onClick={() => void handleParseTelegramText()}
              className="px-4 py-2 bg-[#5B2E10] hover:bg-[#432009] text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {isParsingText ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
              <span>Matndan Mahsulotlarni Ajratish</span>
            </button>
          </div>
        </div>
      )}

      {/* Tab 3: Excel / CSV Importer */}
      {tab === "csv" && (
        <div className="space-y-3">
          <input
            ref={csvFileRef}
            type="file"
            accept=".csv,.tsv,.txt"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                const txt = await f.text();
                handleParseSpreadsheetText(txt);
              }
              e.target.value = "";
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadTemplateCsv}
              className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>CSV Shablon Yuklab Olish</span>
            </button>
            <button
              type="button"
              onClick={() => csvFileRef.current?.click()}
              className="px-3 py-2 bg-[#5B2E10] hover:bg-[#432009] text-white font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>.CSV Fayl Yuklash</span>
            </button>
          </div>
          <textarea
            rows={4}
            value={csvPasteText}
            onChange={(e) => setCsvPasteText(e.target.value)}
            placeholder="Yoki Excel / Google Sheets dan jadval qatorlarini nusxalab shu yerga tashlang..."
            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-mono text-[11px]"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                handleParseSpreadsheetText(csvPasteText);
                setCsvPasteText("");
              }}
              className="px-3.5 py-2 bg-slate-900 text-white font-semibold rounded-lg cursor-pointer"
            >
              Jadvalni O&apos;qish
            </button>
          </div>
        </div>
      )}

      {/* Preview & Inline Editing Table */}
      {rows.length > 0 && (
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <span className="font-bold text-slate-900">
              Tayyorlangan qatorlar: {rows.length} ta
            </span>
            <button
              type="button"
              onClick={() => setRows([])}
              className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Ro&apos;yxatni tozalash
            </button>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left text-[11px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                <tr>
                  <th className="px-2.5 py-2">Rasm &amp; AI Fon</th>
                  <th className="px-2.5 py-2">Mahsulot nomi</th>
                  <th className="px-2.5 py-2">Kategoriya</th>
                  <th className="px-2.5 py-2">Hamkor</th>
                  <th className="px-2.5 py-2">O&apos;lcham</th>
                  <th className="px-2.5 py-2">Tannarx (so&apos;m)</th>
                  <th className="px-2.5 py-2">Mijoz narxi</th>
                  <th className="px-2.5 py-2 text-right">O&apos;chirish</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const pNum = parseShortPriceClient(r.partnerPrice);
                  const liveFinal =
                    pNum >= 1000
                      ? computeCustomerPrice({
                          partnerPrice: pNum,
                          markupType: r.markupType,
                          markupValue: Number(r.markupValue || 0),
                        }).finalPrice
                      : 0;
                  return (
                    <tr key={r.uid} className="hover:bg-slate-50/70">
                      <td className="px-2.5 py-2">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              activeRowUidRef.current = r.uid;
                              rowPhotoInputRef.current?.click();
                            }}
                            className="relative w-10 h-10 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0 cursor-pointer group"
                            title="Rasmni almashtirish"
                          >
                            <img src={r.imageUrl} alt={r.name} className="w-full h-full object-cover" />
                            <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center text-white">
                              <ImagePlus className="w-3.5 h-3.5" />
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={r.isPolishing || r.imageUrl === DEFAULT_CAKE_IMG}
                            onClick={() => void handlePolishRowPhoto(r.uid)}
                            title="AI Studio fon"
                            className="px-2 py-1 rounded bg-amber-50 border border-amber-200 text-amber-800 hover:bg-amber-100 font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
                          >
                            {r.isPolishing ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wand2 className="w-3 h-3" />
                            )}
                            <span>Fon</span>
                          </button>
                        </div>
                      </td>
                      <td className="px-2.5 py-2 min-w-[180px]">
                        <div className="relative">
                          <input
                            value={r.name}
                            onChange={(e) =>
                              setRows((prev) =>
                                prev.map((x) => (x.uid === r.uid ? { ...x, name: e.target.value } : x))
                              )
                            }
                            className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                          />
                          {r.isAnalyzing && (
                            <span className="text-[10px] text-amber-700 inline-flex items-center gap-1 mt-0.5">
                              <Loader2 className="w-2.5 h-2.5 animate-spin" /> AI nomlamoqda...
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-2.5 py-2">
                        <select
                          value={r.category}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) => (x.uid === r.uid ? { ...x, category: e.target.value } : x))
                            )
                          }
                          className="px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                        >
                          {catList.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2.5 py-2">
                        <select
                          value={r.restaurantId}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.uid === r.uid ? { ...x, restaurantId: e.target.value } : x
                              )
                            )
                          }
                          className="px-2 py-1.5 bg-white border border-slate-200 rounded-md max-w-[140px]"
                        >
                          <option value="">-- Tanlang --</option>
                          {restaurants.map((rest) => (
                            <option key={rest.id} value={String(rest.id)}>
                              {rest.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-2.5 py-2 w-24">
                        <input
                          value={r.weight}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) => (x.uid === r.uid ? { ...x, weight: e.target.value } : x))
                            )
                          }
                          className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-md"
                        />
                      </td>
                      <td className="px-2.5 py-2 w-28">
                        <input
                          value={r.partnerPrice}
                          onChange={(e) =>
                            setRows((prev) =>
                              prev.map((x) =>
                                x.uid === r.uid ? { ...x, partnerPrice: e.target.value } : x
                              )
                            )
                          }
                          className="w-full px-2 py-1.5 bg-white border border-slate-200 rounded-md font-mono font-bold"
                        />
                      </td>
                      <td className="px-2.5 py-2 font-mono font-bold text-emerald-700 whitespace-nowrap">
                        {liveFinal > 0 ? `${liveFinal.toLocaleString()} so'm` : "-"}
                      </td>
                      <td className="px-2.5 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setRows((prev) => prev.filter((x) => x.uid !== r.uid))}
                          className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                          aria-label="O'chirish"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={isSubmittingBulk}
              onClick={() => void handleBulkSave()}
              className="px-5 py-2.5 bg-[#5B2E10] hover:bg-[#432009] text-white font-bold rounded-xl inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {isSubmittingBulk ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>
                {rows.length} ta Mahsulotni {defaultIsDraft ? "Qoralamaga" : "Katalogga"} Qo&apos;shish
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
