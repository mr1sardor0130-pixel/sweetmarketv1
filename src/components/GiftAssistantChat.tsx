import React, { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  BadgeCheck,
  Check,
  ExternalLink,
  Gift,
  Plus,
  RotateCcw,
  Send,
  ShoppingBag,
  Sparkles,
  Star,
  Wand2,
  X,
} from "lucide-react";
import type { Product } from "../types/storefront";

export interface GiftChatUnderstood {
  budgetTargetUzs: number;
  budgetMinUzs: number;
  budgetMaxUzs: number;
  budgetLabel: string;
  occasion: string;
  recipient: string;
  recipientLabel: string;
  gender: string;
  categories: string[];
  matchedKeywords?: string[];
}

export interface GiftChatRecommendation {
  product: Product;
  reason: string;
  fitLabel: string;
  withinBudget: boolean;
}

export interface GiftChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  understood?: GiftChatUnderstood;
  orderGuidance?: string;
  recommendations?: GiftChatRecommendation[];
  quickReplies?: string[];
  suggestCustomAiCake?: boolean;
  errorText?: string;
}

interface GiftAssistantChatProps {
  isOpen: boolean;
  onClose: () => void;
  messages: GiftChatMessage[];
  setMessages: React.Dispatch<React.SetStateAction<GiftChatMessage[]>>;
  isDesktop?: boolean;
  cartCount: number;
  cartSubtotal: number;
  onOpenProduct: (product: Product) => void;
  onAddToCart: (product: Product) => Promise<void> | void;
  onGoToCheckout: () => void;
  onOpenAiCakeStudio: (prefill?: { occasion?: string; recipient?: string; gender?: string }) => void;
  authToken?: string | null;
}

const STARTER_PROMPTS = [
  "Tug'ilgan kun uchun do'stimga 300 ming so'mlik sovg'a kerak",
  "Onajonim uchun 200 ming so'mgacha shirinlik va sovg'a to'plami",
  "Sevgilimga romantik tort yoki shokolad kerak, budjet 350 ming",
  "Bolalar bayrami uchun 150 ming so'm atrofidagi shirinliklar",
];

const FALLBACK_IMAGE = "/src/assets/images/product_cake_birthday_1796101392891.jpg";

export default function GiftAssistantChat({
  isOpen,
  onClose,
  messages,
  setMessages,
  isDesktop = false,
  cartCount,
  cartSubtotal,
  onOpenProduct,
  onAddToCart,
  onGoToCheckout,
  onOpenAiCakeStudio,
  authToken,
}: GiftAssistantChatProps) {
  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const scrollBottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => {
      scrollBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }, 60);
    return () => clearTimeout(t);
  }, [isOpen, messages.length, isLoading]);

  useEffect(() => {
    if (isOpen && isDesktop) {
      const t = setTimeout(() => inputRef.current?.focus(), 120);
      return () => clearTimeout(t);
    }
  }, [isOpen, isDesktop]);

  if (!isOpen) return null;

  const sendPrompt = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || isLoading) return;

    const userMsg: GiftChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: clean,
    };

    const historySnapshot = messages
      .filter((m) => !m.errorText)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setIsLoading(true);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch("/api/ai/gift-assistant", {
        method: "POST",
        headers,
        credentials: "include",
        body: JSON.stringify({
          message: clean,
          history: historySnapshot,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data?.error || "Sovg'a tavsiyalarini yuklab bo'lmadi.");
      }

      const assistantMsg: GiftChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        text: data.reply || "Katalogimizdan sizga mos variantlarni tanladim:",
        understood: data.understood,
        orderGuidance: data.orderGuidance,
        recommendations: Array.isArray(data.recommendations) ? data.recommendations : [],
        quickReplies: Array.isArray(data.quickReplies) ? data.quickReplies : [],
        suggestCustomAiCake: Boolean(data.suggestCustomAiCake),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "assistant",
          text: err?.message || "AI maslahatchi bilan bog'lanishda xatolik yuz berdi.",
          errorText: err?.message || "Xatolik",
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleQuickAdd = async (prod: Product) => {
    if (addingId) return;
    setAddingId(prod.id);
    try {
      await onAddToCart(prod);
      setAddedIds((prev) => ({ ...prev, [prod.id]: true }));
    } finally {
      setAddingId(null);
    }
  };

  const latestAssistantWithContext = [...messages]
    .reverse()
    .find((m) => m.role === "assistant" && m.understood);

  return (
    <div
      className={`fixed inset-0 z-50 flex ${
        isDesktop ? "justify-end bg-black/45 backdrop-blur-xs" : "items-end justify-center bg-black/50"
      }`}
      role="dialog"
      aria-modal="true"
      aria-label="AI Sovg'a Maslahatchisi"
    >
      <div className="flex-1 h-full" onClick={onClose} />

      <section
        className={`bg-[#FAF6F0] flex flex-col overflow-hidden shadow-2xl ${
          isDesktop
            ? "w-full max-w-[560px] h-full border-l border-[#E0D2C1]"
            : "w-full max-w-[440px] h-[92dvh] rounded-t-[28px] border-t border-[#E0D2C1]"
        }`}
      >
        {/* Top Header */}
        <header className="shrink-0 bg-[#4B2510] text-white px-5 py-4 flex items-center justify-between gap-3 border-b border-[#3B1B0B]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-300/20 border border-amber-200/35 flex items-center justify-center shrink-0">
              <Gift className="w-5 h-5 text-amber-200" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-[17px] font-bold leading-tight truncate">
                AI Sovg&apos;a Maslahatchisi
              </h2>
              <p className="text-[11.5px] text-amber-100/85 truncate">
                Tezkor avto-maslahatchi · Budjet, kategoriya va 3–4 ta aniq tanlov
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => setMessages([])}
                title="Suhbatni yangilash"
                aria-label="Suhbatni yangilash"
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-amber-100 flex items-center justify-center transition cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Yopish"
              className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Conversation Feed */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {messages.length === 0 && (
            <div className="space-y-4">
              <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#E6DACB] space-y-2.5">
                <div className="flex items-center gap-2 text-[#4B2510]">
                  <Sparkles className="w-4 h-4 text-[#8A5127] shrink-0" />
                  <h3 className="text-[14px] font-bold">
                    Kimga va qanday budjetga sovg&apos;a qidiryapsiz?
                  </h3>
                </div>
                <p className="text-[13px] text-[#5D473A] leading-relaxed">
                  Vaziyat, kimgaligi va budjetni yozing — SweetMarket katalogidan eng mos{" "}
                  <span className="font-semibold text-[#23140B]">3–5 ta variantni</span>{" "}
                  saralab, mahsulot sahifasi va buyurtma berishgacha olib boraman.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B] px-1">
                  Tayyor misollar (1 bosishda sinab ko&apos;ring)
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {STARTER_PROMPTS.map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => sendPrompt(sample)}
                      className="text-left px-4 py-3 rounded-2xl bg-white hover:bg-[#F5ECE0] border border-[#E6DACB] text-[13px] font-medium text-[#23140B] flex items-center justify-between gap-3 transition cursor-pointer min-h-[44px]"
                    >
                      <span className="leading-snug">&ldquo;{sample}&rdquo;</span>
                      <ArrowRight className="w-4 h-4 text-[#8A5127] shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {messages.map((msg) => (
            <div key={msg.id} className="space-y-2.5">
              {msg.role === "user" ? (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#4B2510] text-white px-4 py-3 text-[13.5px] leading-relaxed shadow-2xs">
                    {msg.text}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* AI Assistant Reply + Extracted Budget & Categories */}
                  <div
                    className={`rounded-2xl rounded-tl-sm px-4 py-3.5 border ${
                      msg.errorText
                        ? "bg-rose-50 border-rose-200 text-rose-900"
                        : "bg-white border-[#E6DACB] text-[#23140B]"
                    }`}
                  >
                    {msg.understood && (
                      <div className="pb-2.5 mb-2.5 border-b border-[#EFE5D8] space-y-1 text-[12px] text-[#6E5647]">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className="font-semibold text-[#4B2510] tabular-nums">
                            Budjet: {msg.understood.budgetLabel}
                          </span>
                          <span>·</span>
                          <span>{msg.understood.occasion}</span>
                          <span>·</span>
                          <span>{msg.understood.recipientLabel}</span>
                          {msg.understood.categories.length > 0 && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-[#23140B]">
                                {msg.understood.categories.join(", ")}
                              </span>
                            </>
                          )}
                        </div>
                        {msg.understood.matchedKeywords && msg.understood.matchedKeywords.length > 0 && (
                          <p className="text-[11px] text-[#8A6D5B] leading-snug">
                            <span className="font-semibold text-[#5D473A]">Aniqlangan parametrlar:</span>{" "}
                            {msg.understood.matchedKeywords.join(" · ")}
                          </p>
                        )}
                      </div>
                    )}

                    <p className="text-[13.5px] leading-relaxed">{msg.text}</p>
                  </div>

                  {/* 3–5 Grounded Product Recommendations */}
                  {msg.recommendations && msg.recommendations.length > 0 && (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#8A6D5B] px-1 tabular-nums">
                        Katalogdan saralangan {msg.recommendations.length} ta variant
                      </p>

                      {msg.recommendations.map((rec, idx) => {
                        const prod = rec.product;
                        const isAdded = Boolean(addedIds[prod.id]);
                        const isAdding = addingId === prod.id;
                        return (
                          <article
                            key={`${msg.id}-${prod.id}-${idx}`}
                            className="bg-white rounded-2xl border border-[#E6DACB] p-3 sm:p-3.5 hover:border-[#C5AD93] transition"
                          >
                            <div className="flex gap-3">
                              <button
                                type="button"
                                onClick={() => onOpenProduct(prod)}
                                className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden bg-[#EDE2D4] shrink-0 border border-[#EFE5D8] cursor-pointer focus:outline-none"
                              >
                                <img
                                  src={prod.image || FALLBACK_IMAGE}
                                  alt={prod.name}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = FALLBACK_IMAGE;
                                  }}
                                  className="w-full h-full object-cover"
                                />
                              </button>

                              <div className="flex-1 min-w-0 flex flex-col justify-between">
                                <div>
                                  <div className="flex items-start justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProduct(prod)}
                                      className="text-left text-[14px] font-bold text-[#23140B] hover:text-[#4B2510] leading-snug line-clamp-2 cursor-pointer"
                                    >
                                      {prod.name}
                                    </button>
                                    <span className="text-[13.5px] font-extrabold text-[#4B2510] tabular-nums whitespace-nowrap shrink-0">
                                      {prod.price.toLocaleString()} so&apos;m
                                    </span>
                                  </div>

                                  <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11.5px] text-[#6E5647]">
                                    <span className="font-medium text-[#3B1B0B] inline-flex items-center gap-1">
                                      {prod.seller}
                                      {prod.sellerVerified && (
                                        <BadgeCheck className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                                      )}
                                    </span>
                                    <span>·</span>
                                    <span>{prod.category}</span>
                                    <span>·</span>
                                    <span className="inline-flex items-center gap-0.5 tabular-nums">
                                      <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                                      {prod.rating.toFixed(1)}
                                    </span>
                                    {rec.fitLabel && (
                                      <>
                                        <span>·</span>
                                        <span
                                          className={`font-semibold ${
                                            rec.withinBudget ? "text-emerald-700" : "text-amber-700"
                                          }`}
                                        >
                                          {rec.fitLabel}
                                        </span>
                                      </>
                                    )}
                                  </div>

                                  <p className="mt-1.5 text-[12px] text-[#5D473A] leading-relaxed">
                                    {rec.reason}
                                  </p>
                                </div>

                                <div className="mt-3 flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => onOpenProduct(prod)}
                                    className="min-h-[40px] flex-1 px-3 py-2 rounded-xl bg-[#FAF6F0] hover:bg-[#EFE5D8] text-[#23140B] border border-[#D8C9B8] text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap"
                                  >
                                    <span>Mahsulot sahifasi</span>
                                    <ExternalLink className="w-3.5 h-3.5 text-[#8A5127]" />
                                  </button>

                                  <button
                                    type="button"
                                    disabled={isAdding}
                                    onClick={() => handleQuickAdd(prod)}
                                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-[12px] font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer whitespace-nowrap ${
                                      isAdded
                                        ? "bg-emerald-700 text-white"
                                        : "bg-[#4B2510] hover:bg-[#3B1B0B] text-white"
                                    }`}
                                  >
                                    {isAdded ? (
                                      <>
                                        <Check className="w-3.5 h-3.5" />
                                        <span>Savatda</span>
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="w-3.5 h-3.5" />
                                        <span>{isAdding ? "Qo'shilmoqda..." : "Savatga qo'shish"}</span>
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}

                  {/* Order Guidance & Optional Custom 1-Tier AI Cake CTA */}
                  {msg.orderGuidance && !msg.errorText && (
                    <div className="rounded-2xl bg-[#F4ECE2] border border-[#E2D3C0] px-4 py-3 text-[12px] text-[#4B2510] space-y-2">
                      <p className="leading-relaxed">{msg.orderGuidance}</p>
                      {msg.suggestCustomAiCake && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenAiCakeStudio({
                              occasion: msg.understood?.occasion,
                              recipient: msg.understood?.recipient,
                              gender: msg.understood?.gender,
                            })
                          }
                          className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FAF6F0] border border-[#D8C9B8] text-[#4B2510] text-[12px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Wand2 className="w-3.5 h-3.5 text-[#8A5127]" />
                          <span>1 qatli maxsus AI tort yasash</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Quick Replies */}
                  {msg.quickReplies && msg.quickReplies.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {msg.quickReplies.map((qr) => (
                        <button
                          key={qr}
                          type="button"
                          disabled={isLoading}
                          onClick={() => {
                            if (qr.toLowerCase().includes("ai tort")) {
                              onOpenAiCakeStudio({
                                occasion: latestAssistantWithContext?.understood?.occasion,
                                recipient: latestAssistantWithContext?.understood?.recipient,
                                gender: latestAssistantWithContext?.understood?.gender,
                              });
                            } else if (qr.toLowerCase().includes("savatchaga")) {
                              onGoToCheckout();
                            } else {
                              sendPrompt(qr);
                            }
                          }}
                          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white hover:bg-[#F5ECE0] border border-[#E0D2C1] text-[11.5px] font-semibold text-[#3B1B0B] transition cursor-pointer"
                        >
                          {qr}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="rounded-2xl bg-white border border-[#E6DACB] px-4 py-3.5 space-y-2 animate-pulse">
              <p className="text-[12.5px] font-semibold text-[#6E5647]">
                So&apos;rovingiz tahlil qilinmoqda va katalogdan eng mos sovg&apos;alar saralanmoqda...
              </p>
              <div className="h-3 bg-[#EFE5D8] rounded w-3/4" />
              <div className="h-3 bg-[#EFE5D8] rounded w-1/2" />
            </div>
          )}

          <div ref={scrollBottomRef} />
        </div>

        {/* Sticky Order Assistance Bar (when Cart has items) */}
        {cartCount > 0 && (
          <div className="shrink-0 bg-[#EFE5D8] border-t border-[#DFCEBA] px-4 py-2.5 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[12px] font-bold text-[#23140B] tabular-nums truncate">
                Savatchada {cartCount} ta mahsulot · {cartSubtotal.toLocaleString()} so&apos;m
              </p>
              <p className="text-[11px] text-[#6E5647] truncate">
                Rasmiylashtirish va TolovGo to&apos;lovga tayyor
              </p>
            </div>
            <button
              type="button"
              onClick={onGoToCheckout}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[12px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>Buyurtma berish</span>
            </button>
          </div>
        )}

        {/* Chat Input Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(inputText);
          }}
          className="shrink-0 bg-white border-t border-[#E6DACB] px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2"
        >
          <input
            ref={inputRef}
            type="text"
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            maxLength={500}
            placeholder="Masalan: Do'stimga 300 ming so'mlik sovg'a..."
            className="flex-1 min-w-0 min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF6F0] border border-[#E0D2C1] text-[13.5px] text-[#23140B] placeholder-[#9D8576] focus:outline-none focus:border-[#4B2510]"
          />
          <button
            type="submit"
            disabled={isLoading || inputText.trim().length < 2}
            aria-label="Yuborish"
            className="min-w-[44px] min-h-[44px] px-4 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] disabled:opacity-45 text-white font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </section>
    </div>
  );
}
