import React, { useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  X,
} from "lucide-react";
import {
  AI_CAKE_CATEGORIES,
  AI_CAKE_SIZES,
  BIRTHDAY_EXTRAS,
  BIRTHDAY_INSCRIPTION_PRESETS,
  CAKE_FILLINGS,
  CAKE_SHAPES,
  CAKE_SWEETNESS_LEVELS,
  computeBirthdayExtrasSummary,
  computeCakeVolumeAndWeight,
  DIMENSION_PRESETS,
  GIFT_GENDER_OPTIONS,
  GIFT_RECIPIENT_OPTIONS,
  INSCRIPTION_COLORS,
} from "../lib/cakeRules";
import type { AiCakeDraftRecord, BirthdayReminderRecord, PartnerRestaurant } from "../types/storefront";

export interface AiCakeStudioWizardProps {
  variant?: "mobile" | "desktop";
  wizardStep: number;
  setWizardStep: React.Dispatch<React.SetStateAction<number>>;
  cakeCategory: string;
  setCakeCategory: (v: string) => void;
  cakeFlavor: string;
  setCakeFlavor: (v: string) => void;
  cakeSize: string;
  setCakeSize: (v: string) => void;
  cakeSizeMode: "preset" | "custom";
  setCakeSizeMode: (v: "preset" | "custom") => void;
  cakeHeightCm: number;
  setCakeHeightCm: (v: number) => void;
  cakeWidthCm: number;
  setCakeWidthCm: (v: number) => void;
  cakeShape: string;
  setCakeShape: (v: string) => void;
  cakeFilling: string;
  setCakeFilling: (v: string) => void;
  cakeSweetness: string;
  setCakeSweetness: (v: string) => void;
  inscriptionColor: string;
  setInscriptionColor: (v: string) => void;
  cakeTopping: string;
  setCakeTopping: (v: string) => void;
  cakeOccasion: string;
  setCakeOccasion: (v: string) => void;
  targetGender?: string;
  setTargetGender?: (v: string) => void;
  targetRecipient?: string;
  setTargetRecipient?: (v: string) => void;
  cakeInscription: string;
  setCakeInscription: (v: string) => void;
  birthdayExtras: string[];
  toggleBirthdayExtra: (extraId: string) => void;
  customCakePrompt: string;
  setCustomCakePrompt: (v: string) => void;
  selectedAiModel:
    | "black-forest-labs/FLUX.1-schnell"
    | "black-forest-labs/FLUX.1-dev"
    | "gpt-image-2.5-flare";
  setSelectedAiModel: (
    m: "black-forest-labs/FLUX.1-schnell" | "black-forest-labs/FLUX.1-dev" | "gpt-image-2.5-flare"
  ) => void;
  refImageBase64: string | null;
  customCakeImageUrl: string | null;
  onUploadCakeRefImage: (file: File) => void;
  onClearRefPreview: () => void;
  isGeneratingAiCake: boolean;
  aiCakeError: string | null;
  handleGenerateAiCake: () => Promise<void> | void;
  geminiAdvisorPrompt: string;
  setGeminiAdvisorPrompt: (v: string) => void;
  geminiAdvisorReply: string;
  isAskingGemini: boolean;
  handleAskGeminiAdvisor: () => Promise<void> | void;
  drafts: AiCakeDraftRecord[];
  activeDraftId: number | null;
  isSavingDraft: boolean;
  onSaveDraft: (customTitle?: string) => Promise<void> | void;
  onLoadDraft: (draft: AiCakeDraftRecord) => void;
  onDeleteDraft: (draftId: number) => Promise<void> | void;
  onNewDraft: () => void;
  birthdayReminders: BirthdayReminderRecord[];
  aiCakeEligibleRestaurants?: PartnerRestaurant[];
  preferredRestaurantId?: number | null;
  setPreferredRestaurantId?: (id: number | null) => void;
}

const WIZARD_STEPS = [
  { id: 0, shortLabel: "1. Tur", title: "Qanday tort yoki shirinlik yaratamiz?" },
  { id: 1, shortLabel: "2. Ta'm", title: "Qaysi ta'm va bezak yoqadi?" },
  { id: 2, shortLabel: "3. Yozuv", title: "Bayram va tort ustidagi yozuv" },
  { id: 3, shortLabel: "4. AI Rasm", title: "Dizayn tafsiloti va AI rasm" },
];

const FLAVOR_OPTIONS = [
  { value: "Shokoladli", label: "Shokoladli Truffle", note: "Boy kakao ta'mi" },
  { value: "Vanilli", label: "Vanilli Qaymoqli", note: "Mayin va yengil" },
  { value: "Mevali", label: "Mevali Yogurt", note: "Yangi rezavorlar" },
  { value: "Asalli Medovik", label: "Asalli Medovik", note: "Tabiiy asal ta'mi" },
  { value: "Pistali", label: "Xandon Pistali", note: "Noyob pista krem" },
];

const TOPPING_OPTIONS = [
  { value: "Mevali va Oltin", label: "Mevalar va Oltin barg" },
  { value: "Makaron va Gullar", label: "Makaron va Gullar" },
  { value: "Shokoladli Glazur", label: "Qora shokolad glazur" },
  { value: "Velvet Krem", label: "Qizil baxmal krem" },
];

const OCCASION_OPTIONS = [
  "Tug'ilgan kun",
  "To'y va Marosim",
  "Bayramona tantana",
  "VIP sovg'a",
];

export default function AiCakeStudioWizard(props: AiCakeStudioWizardProps) {
  const {
    variant = "mobile",
    wizardStep,
    setWizardStep,
    cakeCategory,
    setCakeCategory,
    cakeFlavor,
    setCakeFlavor,
    cakeSize,
    setCakeSize,
    cakeSizeMode,
    setCakeSizeMode,
    cakeHeightCm,
    setCakeHeightCm,
    cakeWidthCm,
    setCakeWidthCm,
    cakeShape,
    setCakeShape,
    cakeFilling,
    setCakeFilling,
    cakeSweetness,
    setCakeSweetness,
    inscriptionColor,
    setInscriptionColor,
    cakeTopping,
    setCakeTopping,
    cakeOccasion,
    setCakeOccasion,
    targetGender = "unisex",
    setTargetGender,
    targetRecipient = "all",
    setTargetRecipient,
    cakeInscription,
    setCakeInscription,
    birthdayExtras,
    toggleBirthdayExtra,
    customCakePrompt,
    setCustomCakePrompt,
    selectedAiModel,
    setSelectedAiModel,
    refImageBase64,
    customCakeImageUrl,
    onUploadCakeRefImage,
    onClearRefPreview,
    isGeneratingAiCake,
    aiCakeError,
    handleGenerateAiCake,
    geminiAdvisorPrompt,
    setGeminiAdvisorPrompt,
    geminiAdvisorReply,
    isAskingGemini,
    handleAskGeminiAdvisor,
    drafts,
    activeDraftId,
    isSavingDraft,
    onSaveDraft,
    onLoadDraft,
    onDeleteDraft,
    onNewDraft,
    birthdayReminders,
    aiCakeEligibleRestaurants = [],
    preferredRestaurantId = null,
    setPreferredRestaurantId,
  } = props;

  const isDesktop = variant === "desktop";
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [showDraftsDrawer, setShowDraftsDrawer] = useState(false);
  const [showAdvisor, setShowAdvisor] = useState(false);
  const [draftTitleInput, setDraftTitleInput] = useState("");
  const [showSaveTitleBox, setShowSaveTitleBox] = useState(false);

  const clampedStep = Math.max(0, Math.min(3, wizardStep));
  const currentMeta = WIZARD_STEPS[clampedStep];
  const volumeInfo = computeCakeVolumeAndWeight({
    shape: cakeShape,
    heightCm: cakeHeightCm,
    widthCm: cakeWidthCm,
  });
  const extrasSummary = computeBirthdayExtrasSummary(birthdayExtras);

  const goPrev = () => setWizardStep((s) => Math.max(0, s - 1));
  const goNext = () => setWizardStep((s) => Math.min(3, s + 1));

  return (
    <div
      className={
        isDesktop
          ? "bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-5 min-w-0 overflow-hidden"
          : "bg-white rounded-3xl p-4 sm:p-5 border border-[#EADBC9] shadow-xs space-y-4 min-w-0 overflow-hidden"
      }
    >
      {/* Top Drafts & Progress Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#F1E8DC]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#8A6D5B]">
            Qadam {clampedStep + 1} / 4
          </span>
          {activeDraftId && (
            <span className="text-[11px] font-semibold text-[#5B2E10] truncate">
              · Qoralama tahrirlanmoqda
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 flex-wrap">
          {drafts.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDraftsDrawer((v) => !v)}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#FAF6F0] hover:bg-[#F2E8DC] border border-[#E0D2C1] text-[11px] font-bold text-[#4B2510] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>Qoralamalar ({drafts.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={isSavingDraft}
            onClick={() => {
              if (showSaveTitleBox) {
                onSaveDraft(draftTitleInput.trim() || undefined);
                setShowSaveTitleBox(false);
                setDraftTitleInput("");
              } else {
                setShowSaveTitleBox(true);
              }
            }}
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-[11px] font-bold text-[#5B2E10] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {isSavingDraft ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Bookmark className="w-3.5 h-3.5" />}
            <span>{showSaveTitleBox ? "Saqlash ✓" : "Qoralamaga saqlash"}</span>
          </button>
        </div>
      </div>

      {/* Inline Draft Name Box */}
      {showSaveTitleBox && (
        <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            type="text"
            maxLength={80}
            value={draftTitleInput}
            onChange={(e) => setDraftTitleInput(e.target.value)}
            placeholder="Qoralama nomi (ixtiyoriy, masalan: Aziza tug'ilgan kuni)"
            className="flex-1 bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-medium focus:outline-none focus:border-[#5B2E10]"
          />
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={isSavingDraft}
              onClick={async () => {
                await onSaveDraft(draftTitleInput.trim() || undefined);
                setShowSaveTitleBox(false);
                setDraftTitleInput("");
              }}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#5B2E10] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
            >
              Saqlash
            </button>
            <button
              type="button"
              onClick={() => {
                setShowSaveTitleBox(false);
                setDraftTitleInput("");
              }}
              className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white border border-[#E0D2C1] text-xs font-semibold text-gray-600 cursor-pointer"
            >
              Bekor
            </button>
          </div>
        </div>
      )}

      {/* Saved Drafts List Drawer */}
      {showDraftsDrawer && drafts.length > 0 && (
        <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-extrabold text-[#3B1B0B]">
              Saqlangan qoralamalar — xohlagan joydan davom eting
            </p>
            <div className="flex items-center gap-2">
              {activeDraftId && (
                <button
                  type="button"
                  onClick={() => {
                    onNewDraft();
                    setShowDraftsDrawer(false);
                  }}
                  className="text-[11px] font-bold text-[#5B2E10] hover:underline cursor-pointer whitespace-nowrap"
                >
                  + Yangi boshlash
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowDraftsDrawer(false)}
                aria-label="Yopish"
                className="p-1 text-gray-500 hover:text-gray-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="space-y-2 max-h-56 overflow-y-auto no-scrollbar">
            {drafts.map((d) => {
              const isCurrent = activeDraftId === d.id;
              return (
                <div
                  key={d.id}
                  className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                    isCurrent
                      ? "bg-amber-50/90 border-[#5B2E10]"
                      : "bg-white border-[#E7D5C3]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onLoadDraft(d);
                      setShowDraftsDrawer(false);
                    }}
                    className="min-w-0 flex-1 text-left cursor-pointer"
                  >
                    <p className="text-xs font-bold text-[#23140B] truncate">{d.title}</p>
                    <p className="text-[10.5px] text-[#6E5647] tabular-nums">
                      {(d.stepIndex ?? 0) + 1}/4 qadam · {d.payloadJson?.cakeCategory || "Tortlar"} ·{" "}
                      {d.payloadJson?.cakeFlavor || "Shokoladli"}
                    </p>
                  </button>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadDraft(d);
                        setShowDraftsDrawer(false);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-[#5B2E10] text-white text-[10.5px] font-bold cursor-pointer whitespace-nowrap"
                    >
                      Davom etish
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDraft(d.id)}
                      aria-label="Qoralamani o'chirish"
                      className="p-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Clickable Stepper Bar */}
      <div className="space-y-2">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
          {WIZARD_STEPS.map((st) => {
            const active = clampedStep === st.id;
            const passed = clampedStep > st.id;
            return (
              <button
                key={st.id}
                type="button"
                onClick={() => setWizardStep(st.id)}
                className={`min-h-[44px] sm:min-h-[40px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer flex items-center justify-center gap-1 min-w-0 ${
                  active
                    ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                    : passed
                    ? "bg-amber-50 text-[#5B2E10] border-[#D9C3AA]"
                    : "bg-[#FAF6F0] text-[#6E5647] border-[#E7D5C3] hover:bg-[#F3ECE2]"
                }`}
              >
                {passed && <Check className="w-3 h-3 shrink-0" />}
                <span className="truncate">{st.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Thin continuous progress line */}
        <div className="w-full h-1.5 bg-[#EFE6DA] rounded-full overflow-hidden">
          <div
            className="h-full bg-[#5B2E10] rounded-full transition-all duration-300"
            style={{ width: `${((clampedStep + 1) / 4) * 100}%` }}
          />
        </div>
      </div>

      {/* Step Question Title */}
      <div>
        <h3 className={isDesktop ? "font-display text-2xl font-semibold text-[#23140B]" : "text-base font-black text-[#23140B]"}>
          {currentMeta.title}
        </h3>
        <p className="text-[11.5px] text-[#6E5647] mt-0.5">
          {clampedStep === 0 && "Faqat 1 qatli qandolat · kerakli shakl va o'lchamni tanlang"}
          {clampedStep === 1 && "Tayyor mazali variantlardan birini bosing — 10 soniyada tanlanadi"}
          {clampedStep === 2 && "Tort ustiga ism yoki tabrik yozuvi va shamlar qo'shing"}
          {clampedStep === 3 && "Barcha tanlovlaringiz tayyor! Xohlasangiz rasm yuklab AI dizayn yarating"}
        </p>
      </div>

      {/* STEP 0: Gender, Recipient, Category, Shape & Dimensions */}
      {clampedStep === 0 && (
        <div className="space-y-4">
          {setTargetGender && setTargetRecipient && (
            <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 space-y-3">
              <div>
                <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
                  Kim uchun maxsus sovg&apos;a? (Jinsga ajratish)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {GIFT_GENDER_OPTIONS.filter((g) => g.id !== "all").map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setTargetGender(g.id)}
                      className={`min-h-[44px] px-2.5 py-1.5 rounded-xl border text-[11.5px] font-bold cursor-pointer transition whitespace-nowrap ${
                        targetGender === g.id
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                      }`}
                    >
                      {g.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
                  Sovg&apos;a oluvchi (AI uslubini moslashtiradi)
                </label>
                <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap">
                  {GIFT_RECIPIENT_OPTIONS.map((rec) => (
                    <button
                      key={rec.id}
                      type="button"
                      onClick={() => {
                        setTargetRecipient(rec.id);
                        if (rec.id === "lover") {
                          setCakeShape("Yurakcha");
                          if (!cakeInscription.trim()) setCakeInscription(rec.sampleInscription);
                        } else if (rec.id === "parents") {
                          if (!cakeInscription.trim()) setCakeInscription(rec.sampleInscription);
                        } else if (rec.id === "kids") {
                          setTargetGender("kids");
                          if (!cakeInscription.trim()) setCakeInscription(rec.sampleInscription);
                        }
                      }}
                      className={`min-h-[40px] px-3 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition whitespace-nowrap shrink-0 ${
                        targetRecipient === rec.id
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                      }`}
                    >
                      {rec.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
              1. Qandolat turi
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {AI_CAKE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCakeCategory(cat)}
                  className={`min-h-[44px] py-2 px-2.5 rounded-xl border text-xs font-bold transition cursor-pointer min-w-0 last:col-span-2 sm:last:col-span-1 ${
                    cakeCategory === cat
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
              2. Shakli (1 qatli)
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CAKE_SHAPES.map((shp) => (
                <button
                  key={shp}
                  type="button"
                  onClick={() => setCakeShape(shp)}
                  className={`min-h-[44px] py-2 px-2.5 rounded-xl border text-xs font-bold cursor-pointer transition min-w-0 last:col-span-2 sm:last:col-span-1 ${
                    cakeShape === shp
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                  }`}
                >
                  {shp}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11.5px] font-extrabold text-[#3B1B0B]">
                3. O&apos;lcham yoki vazn
              </span>
              <div className="inline-flex bg-white border border-[#E0D2C1] rounded-xl p-0.5">
                <button
                  type="button"
                  onClick={() => setCakeSizeMode("custom")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    cakeSizeMode === "custom" ? "bg-[#5B2E10] text-white" : "text-[#6E5647]"
                  }`}
                >
                  Aniq sm
                </button>
                <button
                  type="button"
                  onClick={() => setCakeSizeMode("preset")}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                    cakeSizeMode === "preset" ? "bg-[#5B2E10] text-white" : "text-[#6E5647]"
                  }`}
                >
                  Vazn (kg)
                </button>
              </div>
            </div>

            {cakeSizeMode === "custom" ? (
              <>
                <div className="flex flex-wrap gap-1.5">
                  {DIMENSION_PRESETS.map((pr) => (
                    <button
                      key={pr.label}
                      type="button"
                      onClick={() => {
                        setCakeHeightCm(pr.heightCm);
                        setCakeWidthCm(pr.widthCm);
                        setCakeShape(pr.shape);
                      }}
                      className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer tabular-nums ${
                        cakeHeightCm === pr.heightCm && cakeWidthCm === pr.widthCm
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-white text-[#4B2510] border-[#E0D2C1] hover:bg-amber-50"
                      }`}
                    >
                      {pr.label}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[#6E5647] mb-1">
                      Balandlik (5–22 sm)
                    </label>
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="number"
                        min={5}
                        max={22}
                        value={cakeHeightCm}
                        onChange={(e) =>
                          setCakeHeightCm(Math.max(5, Math.min(22, Number(e.target.value) || 5)))
                        }
                        className="w-14 shrink-0 bg-white border border-[#E0D2C1] rounded-xl px-2 py-2 text-xs font-extrabold tabular-nums text-center"
                      />
                      <input
                        type="range"
                        min={5}
                        max={22}
                        value={cakeHeightCm}
                        onChange={(e) => setCakeHeightCm(Number(e.target.value))}
                        className="flex-1 min-w-0 w-full accent-[#5B2E10]"
                      />
                    </div>
                  </div>

                  <div className="min-w-0">
                    <label className="block text-[11px] font-bold text-[#6E5647] mb-1">
                      Kenglik (16–65 sm)
                    </label>
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="number"
                        min={16}
                        max={65}
                        value={cakeWidthCm}
                        onChange={(e) =>
                          setCakeWidthCm(Math.max(16, Math.min(65, Number(e.target.value) || 16)))
                        }
                        className="w-14 shrink-0 bg-white border border-[#E0D2C1] rounded-xl px-2 py-2 text-xs font-extrabold tabular-nums text-center"
                      />
                      <input
                        type="range"
                        min={16}
                        max={65}
                        value={cakeWidthCm}
                        onChange={(e) => setCakeWidthCm(Number(e.target.value))}
                        className="flex-1 min-w-0 w-full accent-[#5B2E10]"
                      />
                    </div>
                  </div>
                </div>

                <p className="text-[11.5px] font-semibold text-[#5B2E10] tabular-nums">
                  {volumeInfo.heightCm} × {volumeInfo.widthCm} sm · Taxminan {volumeInfo.estimatedKg} kg (
                  {volumeInfo.minServings}–{volumeInfo.maxServings} kishiga)
                </p>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {AI_CAKE_SIZES.map((sz) => (
                  <button
                    key={sz.value}
                    type="button"
                    onClick={() => setCakeSize(sz.value)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-left text-xs font-bold cursor-pointer transition ${
                      cakeSize === sz.value
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-white text-[#23140B] border-[#E0D2C1]"
                    }`}
                  >
                    {sz.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* STEP 1: Flavor, Filling, Topping & Sweetness */}
      {clampedStep === 1 && (
        <div className="space-y-4">
          <div>
            <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
              1. Asosiy biskvit va krem ta&apos;mi
            </label>
            <div className="grid grid-cols-2 gap-2">
              {FLAVOR_OPTIONS.map((flv) => (
                <button
                  key={flv.value}
                  type="button"
                  onClick={() => setCakeFlavor(flv.value)}
                  className={`min-h-[48px] px-3 py-2 rounded-xl border text-left transition cursor-pointer ${
                    cakeFlavor === flv.value
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                  }`}
                >
                  <span className="block text-xs font-extrabold">{flv.label}</span>
                  <span
                    className={`block text-[10px] ${
                      cakeFlavor === flv.value ? "text-amber-200" : "text-[#6E5647]"
                    }`}
                  >
                    {flv.note}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
              2. Ichki nachinka
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CAKE_FILLINGS.map((fill) => (
                <button
                  key={fill}
                  type="button"
                  onClick={() => setCakeFilling(fill)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-[11.5px] font-bold cursor-pointer transition ${
                    cakeFilling === fill
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1] hover:bg-[#F3ECE2]"
                  }`}
                >
                  {fill}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
                3. Tashqi bezak
              </label>
              <div className="grid grid-cols-2 gap-1.5">
                {TOPPING_OPTIONS.map((top) => (
                  <button
                    key={top.value}
                    type="button"
                    onClick={() => setCakeTopping(top.value)}
                    className={`min-h-[42px] px-2.5 py-1.5 rounded-xl border text-[11px] font-bold cursor-pointer transition ${
                      cakeTopping === top.value
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1]"
                    }`}
                  >
                    {top.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
                4. Shirinlik darajasi
              </label>
              <div className="grid grid-cols-1 gap-1.5">
                {CAKE_SWEETNESS_LEVELS.map((sw) => (
                  <button
                    key={sw}
                    type="button"
                    onClick={() => setCakeSweetness(sw)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-left text-[11.5px] font-bold cursor-pointer transition ${
                      cakeSweetness === sw
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1]"
                    }`}
                  >
                    {sw}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 2: Occasion, Friends' Birthdays Shortcut, Inscription & Extras */}
      {clampedStep === 2 && (
        <div className="space-y-4">
          <div>
            <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-2">
              1. Qaysi bayram uchun?
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {OCCASION_OPTIONS.map((occ) => (
                <button
                  key={occ}
                  type="button"
                  onClick={() => setCakeOccasion(occ)}
                  className={`min-h-[42px] px-2.5 py-2 rounded-xl border text-[11.5px] font-bold cursor-pointer transition ${
                    cakeOccasion === occ
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1]"
                  }`}
                >
                  {occ}
                </button>
              ))}
            </div>
          </div>

          {birthdayReminders.length > 0 && (
            <div className="bg-amber-50/70 border border-amber-200 rounded-2xl p-3 space-y-2">
              <p className="text-[11px] font-extrabold text-[#5B2E10]">
                Saqlangan yaqinlaringizdan birini tanlang (1 bosishda yozuv qo&apos;yiladi):
              </p>
              <div className="flex flex-wrap gap-1.5">
                {birthdayReminders.slice(0, 6).map((rem) => (
                  <button
                    key={rem.id}
                    type="button"
                    onClick={() => {
                      setCakeOccasion("Tug'ilgan kun");
                      setCakeInscription(`${rem.friendName}, tug'ilgan kuning bilan!`.slice(0, 40));
                    }}
                    className="min-h-[34px] px-2.5 py-1 rounded-xl bg-white border border-amber-300 hover:bg-amber-100 text-[11px] font-bold text-[#5B2E10] cursor-pointer whitespace-nowrap"
                  >
                    {rem.friendName} · {String(rem.birthDay).padStart(2, "0")}.
                    {String(rem.birthMonth).padStart(2, "0")}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11.5px] font-bold text-[#3B1B0B]">
                  2. Tort ustiga ism / tabrik yozuvi (ixtiyoriy)
                </label>
                <span className="text-[10px] text-[#6E5647] tabular-nums">
                  {cakeInscription.length}/40
                </span>
              </div>
              <input
                type="text"
                maxLength={40}
                value={cakeInscription}
                onChange={(e) => setCakeInscription(e.target.value)}
                placeholder="Masalan: Aziza 25 yosh! yoki Tug'ilgan kuning bilan!"
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2.5 text-xs font-medium focus:outline-none focus:border-[#5B2E10]"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {Array.from(
                new Set([
                  ...(GIFT_RECIPIENT_OPTIONS.find((r) => r.id === targetRecipient)?.id &&
                  targetRecipient !== "all"
                    ? [
                        GIFT_RECIPIENT_OPTIONS.find((r) => r.id === targetRecipient)!
                          .sampleInscription,
                      ]
                    : []),
                  ...BIRTHDAY_INSCRIPTION_PRESETS,
                ])
              ).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCakeInscription(preset)}
                  className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10.5px] font-bold border cursor-pointer ${
                    cakeInscription === preset
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-white text-[#4B2510] border-[#E0D2C1]"
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-[11px] font-bold text-[#3B1B0B]">Krem yozuv rangi:</span>
              <div className="flex flex-wrap gap-1.5">
                {INSCRIPTION_COLORS.map((clr) => (
                  <button
                    key={clr.id}
                    type="button"
                    onClick={() => setInscriptionColor(clr.id)}
                    className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer flex items-center gap-1.5 ${
                      inscriptionColor === clr.id
                        ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                        : "bg-white text-[#23140B] border-[#E0D2C1]"
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/15"
                      style={{ backgroundColor: clr.hex }}
                    />
                    <span>{clr.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-[#E6DACB]">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold text-[#3B1B0B]">
                  Bayram qo&apos;shimchalari (ixtiyoriy)
                </span>
                {extrasSummary.totalAmount > 0 && (
                  <span className="text-[11px] font-extrabold text-[#5B2E10] tabular-nums">
                    +{extrasSummary.totalAmount.toLocaleString()} so&apos;m
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {BIRTHDAY_EXTRAS.map((extra) => {
                  const selected = birthdayExtras.includes(extra.id);
                  return (
                    <button
                      key={extra.id}
                      type="button"
                      onClick={() => toggleBirthdayExtra(extra.id)}
                      className={`min-h-[36px] px-2.5 py-1 rounded-xl text-[11px] font-bold border transition cursor-pointer tabular-nums ${
                        selected
                          ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                          : "bg-white text-[#23140B] border-[#E0D2C1] hover:bg-amber-50"
                      }`}
                    >
                      {extra.shortLabel} · +{(extra.price / 1000).toFixed(0)}k
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STEP 3: Final Summary, Reference Image, AI Model & Generate */}
      {clampedStep === 3 && (
        <div className="space-y-4">
          {/* Compact Verification Summary */}
          <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 text-xs space-y-1">
            <p className="font-extrabold text-[#3B1B0B]">Tanlovlaringiz xulosasi:</p>
            <p className="text-[#5D473A] leading-relaxed tabular-nums">
              {cakeCategory} · {cakeShape} ·{" "}
              {cakeSizeMode === "custom" ? `${cakeHeightCm}×${cakeWidthCm} sm` : cakeSize} ·{" "}
              {cakeFlavor} · {cakeTopping} · {cakeOccasion}
              {cakeInscription.trim() ? ` · "${cakeInscription.trim()}"` : ""}
            </p>
          </div>

          <div>
            <label className="block text-[11.5px] font-bold text-[#3B1B0B] mb-1.5">
              Qo&apos;shimcha istak yoki dizayn izohi (ixtiyoriy)
            </label>
            <textarea
              rows={2}
              value={customCakePrompt}
              onChange={(e) => setCustomCakePrompt(e.target.value)}
              placeholder="Masalan: oq krem ustida oltin bezaklar, qulupnay va malinali qatlam..."
              className="w-full bg-[#FAF6F0] border border-[#E0D2C1] rounded-xl p-3 text-xs font-medium resize-none focus:outline-none focus:border-[#5B2E10]"
            />
          </div>

          {/* Opt-in Partner Restaurant Selector */}
          <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 space-y-2">
            <label className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#3B1B0B]">
              <Store className="w-3.5 h-3.5 text-[#5B2E10] shrink-0" />
              <span>Qaysi hamkor tayyorlab bersin? (AI tort rejimini yoqqanlar)</span>
            </label>
            {aiCakeEligibleRestaurants.length > 0 && setPreferredRestaurantId ? (
              <select
                value={preferredRestaurantId ?? ""}
                onChange={(e) =>
                  setPreferredRestaurantId(e.target.value ? Number(e.target.value) : null)
                }
                className="w-full min-h-[44px] bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold text-[#23140B] focus:outline-none focus:border-[#5B2E10]"
              >
                <option value="">✨ AI eng mos hamkorni avtomatik tanlasin</option>
                {aiCakeEligibleRestaurants.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.partnerCategory || "Restoran"}) · {r.rating}★ · min{" "}
                    {Math.max(3, Number(r.customDeliveryHoursMin ?? 3))} soat tayyorlash
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Hozircha kabinetida &quot;AI tort tayyorlash&quot; rejimini yoqqan hamkorlar
                yo&apos;q. Tayyor rasmdan keyin ham faol hamkorni tanlashingiz mumkin.
              </p>
            )}
          </div>

          {/* Reference Upload */}
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUploadCakeRefImage(f);
                e.target.value = "";
              }}
            />
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-3">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 min-w-0 min-h-[44px] py-2.5 px-3 bg-amber-50/70 hover:bg-amber-100/70 border border-dashed border-amber-300 rounded-xl text-xs font-bold text-[#5B2E10] flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <ImagePlus className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {refImageBase64 || customCakeImageUrl
                    ? "Namuna rasm biriktirildi (Almashtirish)"
                    : "O'z namunangizni yuklang (ixtiyoriy)"}
                </span>
              </button>
              {(refImageBase64 || customCakeImageUrl) && (
                <div className="relative shrink-0">
                  <img
                    src={refImageBase64 || customCakeImageUrl || ""}
                    alt="Tanlangan tort namunasi"
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-xl object-cover border border-amber-200"
                  />
                  <button
                    type="button"
                    onClick={onClearRefPreview}
                    aria-label="Namuna rasmni o'chirish"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-rose-600 text-white flex items-center justify-center shadow-xs cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Collapsible AI Confectionery Advisor */}
          <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3">
            <button
              type="button"
              onClick={() => setShowAdvisor((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-[#5B2E10] cursor-pointer"
            >
              <span>Maslahat kerakmi? (AI Shirinlik Maslahatchisi)</span>
              <span>{showAdvisor ? "Yopish" : "Ochish"}</span>
            </button>
            {showAdvisor && (
              <div className="mt-2.5 space-y-2">
                <div className="flex flex-col sm:flex-row gap-1.5">
                  <input
                    type="text"
                    value={geminiAdvisorPrompt}
                    onChange={(e) => setGeminiAdvisorPrompt(e.target.value)}
                    placeholder="Masalan: 25 kishilik kam shakar tort tavsiya qil..."
                    className="flex-1 min-w-0 bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={isAskingGemini}
                    onClick={handleAskGeminiAdvisor}
                    className="min-h-[40px] px-3.5 py-2 bg-[#5B2E10] text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {isAskingGemini ? "..." : "So'rash"}
                  </button>
                </div>
                {geminiAdvisorReply && (
                  <p className="text-[11.5px] text-[#3B1B0B] leading-relaxed bg-white border border-[#E0D2C1] rounded-xl p-2.5 whitespace-pre-line">
                    {geminiAdvisorReply}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* AI Model Selector */}
          <div>
            <label className="block text-[11px] font-bold text-[#6E5647] mb-1.5">
              AI rasm yaratish modeli
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { id: "black-forest-labs/FLUX.1-schnell" as const, name: "FLUX.1 Schnell", desc: "Tezkor" },
                { id: "black-forest-labs/FLUX.1-dev" as const, name: "FLUX.1 Dev", desc: "Pro sifat" },
                { id: "gpt-image-2.5-flare" as const, name: "GPT Image 2.5", desc: "HD Studio" },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedAiModel(m.id)}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-left transition cursor-pointer min-w-0 flex sm:block items-center justify-between ${
                    selectedAiModel === m.id
                      ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                      : "bg-[#FAF6F0] text-[#23140B] border-[#E0D2C1]"
                  }`}
                >
                  <span className="block text-[11.5px] font-extrabold truncate">{m.name}</span>
                  <span
                    className={`block text-[10px] shrink-0 ${
                      selectedAiModel === m.id ? "text-amber-200" : "text-[#6E5647]"
                    }`}
                  >
                    {m.desc}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] text-[#5D473A]">
            <ShieldCheck className="w-4 h-4 text-[#5B2E10] shrink-0" />
            <span>Faqat 1 qatli qandolat · Kamida 3 soat tayyorlash + yetkazish (~3 soat 45 daq+)</span>
          </div>

          <button
            type="button"
            disabled={isGeneratingAiCake}
            onClick={handleGenerateAiCake}
            className="w-full min-h-[48px] py-3.5 bg-gradient-to-r from-[#5B2E10] to-[#8E4D20] text-white font-extrabold text-xs sm:text-sm rounded-2xl shadow-md cursor-pointer disabled:opacity-65 flex items-center justify-center gap-2 transition"
          >
            {isGeneratingAiCake ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI tort rasmini yaratmoqda...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-amber-300" />
                <span>AI Tort Rasmini Yaratish</span>
              </>
            )}
          </button>

          {aiCakeError && (
            <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl flex items-start gap-2 text-xs text-rose-700 font-semibold">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{aiCakeError}</span>
            </div>
          )}
        </div>
      )}

      {/* Step Footer Navigation */}
      <div className="pt-3 border-t border-[#F1E8DC] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={goPrev}
          disabled={clampedStep === 0}
          className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E0D2C1] bg-white hover:bg-[#FAF6F0] text-xs font-bold text-[#4B2510] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Orqaga</span>
        </button>

        {clampedStep < 3 ? (
          <button
            type="button"
            onClick={goNext}
            className="flex-1 sm:flex-none min-h-[44px] px-5 py-2.5 rounded-xl bg-[#5B2E10] hover:bg-[#4B2510] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer transition whitespace-nowrap"
          >
            <span>Keyingi qadam</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setWizardStep(0)}
            className="min-h-[44px] px-3.5 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#F2E8DC] text-xs font-bold text-[#5B2E10] cursor-pointer whitespace-nowrap"
          >
            1-qadamga qaytish
          </button>
        )}
      </div>
    </div>
  );
}
