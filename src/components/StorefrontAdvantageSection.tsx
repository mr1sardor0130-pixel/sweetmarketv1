import { useState } from "react";
import {
  ArrowRight,
  ChevronDown,
  Gift,
  Globe,
  Layers,
  Store,
  Wand2,
} from "lucide-react";
import {
  SITE_DICTIONARY,
  type AdvantageHighlightItem,
  type OccasionIdeaItem,
  type SiteLang,
} from "../lib/i18n";

export interface StorefrontAdvantageSectionProps {
  lang: SiteLang;
  variant?: "desktop" | "mobile";
  onOpenCatalog: (query?: string) => void;
  onOpenAiStudio: () => void;
}

function renderAdvantageIcon(id: AdvantageHighlightItem["id"]) {
  switch (id) {
    case "no_app":
      return <Globe className="w-4 h-4 text-[#4B2510]" aria-hidden="true" />;
    case "dual_mode":
      return <Layers className="w-4 h-4 text-[#4B2510]" aria-hidden="true" />;
    case "marketplace":
      return <Store className="w-4 h-4 text-[#4B2510]" aria-hidden="true" />;
    case "gift_suite":
      return <Gift className="w-4 h-4 text-[#4B2510]" aria-hidden="true" />;
  }
}

export default function StorefrontAdvantageSection({
  lang,
  variant = "desktop",
  onOpenCatalog,
  onOpenAiStudio,
}: StorefrontAdvantageSectionProps) {
  const dict = SITE_DICTIONARY[lang];
  const [openFaqId, setOpenFaqId] = useState<string | null>(
    dict.faq.items[0]?.id ?? null
  );

  const handleOccasionClick = (item: OccasionIdeaItem) => {
    if (item.action === "ai_cake") {
      onOpenAiStudio();
      return;
    }
    onOpenCatalog(item.query);
  };

  if (variant === "mobile") {
    return (
      <div className="space-y-6 pt-2">
        {/* Mobile 3-Step Guide */}
        <section className="bg-[#FAF6F0] rounded-3xl p-5 border border-[#E6DACB]">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-[#8A6D5B]">
            {dict.steps.eyebrow}
          </p>
          <h2 className="font-display text-[20px] font-semibold text-[#23140B] leading-snug mt-1 text-balance">
            {dict.steps.title}
          </h2>
          <div className="mt-4 divide-y divide-[#E6DACB]">
            {dict.steps.items.map((step) => (
              <div key={step.number} className="py-3.5 first:pt-1 last:pb-1 flex gap-3.5 items-start">
                <span className="font-display text-[17px] font-semibold text-[#8A5127] tabular-nums shrink-0 pt-0.5">
                  {step.number}.
                </span>
                <div className="min-w-0">
                  <h3 className="text-[13.5px] font-semibold text-[#23140B] leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-[12px] text-[#5D473A] leading-relaxed mt-1">
                    {step.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Mobile Advantages */}
        <section className="bg-white rounded-3xl p-5 border border-[#E6DACB]">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-[#8A6D5B]">
            {dict.advantages.eyebrow}
          </p>
          <h2 className="font-display text-[20px] font-semibold text-[#23140B] leading-snug mt-1 text-balance">
            {dict.advantages.title}
          </h2>
          <div className="mt-4 grid grid-cols-1 gap-3">
            {dict.advantages.items.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-[#FAF6F0] p-4 border border-[#EDE2D4]"
              >
                <div className="flex items-center justify-between gap-2 text-[11px] text-[#8A6D5B]">
                  <span className="font-semibold">{item.kicker}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#4B2510] tabular-nums truncate">
                    {item.metric}
                  </span>
                </div>
                <h3 className="text-[13.5px] font-semibold text-[#23140B] mt-1.5 flex items-center gap-2">
                  {renderAdvantageIcon(item.id)}
                  <span>{item.title}</span>
                </h3>
                <p className="text-[12px] text-[#5D473A] leading-relaxed mt-1">
                  {item.description}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Mobile Occasions */}
        <section className="bg-[#FAF6F0] rounded-3xl p-5 border border-[#E6DACB]">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-[#8A6D5B]">
            {dict.occasions.eyebrow}
          </p>
          <h2 className="font-display text-[20px] font-semibold text-[#23140B] leading-snug mt-1 text-balance">
            {dict.occasions.title}
          </h2>
          <div className="mt-3.5 grid grid-cols-2 gap-2.5">
            {dict.occasions.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOccasionClick(item)}
                className="text-left rounded-2xl bg-white hover:bg-[#F4ECE2] active:scale-[0.98] p-3 border border-[#E6DACB] transition cursor-pointer min-h-[44px]"
              >
                <p className="text-[12.5px] font-semibold text-[#23140B] flex items-center justify-between gap-1">
                  <span className="truncate">{item.label}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-[#8A5127] shrink-0" aria-hidden="true" />
                </p>
                <p className="text-[11px] text-[#6E5647] mt-0.5 line-clamp-2 leading-snug">
                  {item.subtitle}
                </p>
              </button>
            ))}
          </div>
        </section>

        {/* Mobile FAQ Accordion */}
        <section className="bg-white rounded-3xl p-5 border border-[#E6DACB]">
          <p className="text-[11px] font-semibold tracking-[0.08em] text-[#8A6D5B]">
            {dict.faq.eyebrow}
          </p>
          <h2 className="font-display text-[20px] font-semibold text-[#23140B] leading-snug mt-1 text-balance">
            {dict.faq.title}
          </h2>
          <div className="mt-3 divide-y divide-[#E6DACB]">
            {dict.faq.items.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id} className="py-3 first:pt-1 last:pb-1">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                    className="w-full text-left flex items-start justify-between gap-3 py-1 cursor-pointer min-h-[40px]"
                  >
                    <span className="text-[13px] font-semibold text-[#23140B] leading-snug">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#6E5647] shrink-0 mt-0.5 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#4B2510]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="text-[12.5px] text-[#5D473A] leading-relaxed pt-1.5 pr-4">
                      {item.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-10 pb-14">
      {/* 1. 3-Step Editorial How It Works */}
      <section className="max-w-[1380px] mx-auto px-8">
        <div className="bg-[#FAF6F0]/95 rounded-3xl p-10 border border-[#E6DACB]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#E6DACB]">
            <div className="max-w-2xl space-y-2">
              <p className="text-[12px] font-semibold tracking-[0.1em] text-[#8A6D5B]">
                {dict.steps.eyebrow}
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#23140B] leading-tight text-balance">
                {dict.steps.title}
              </h2>
            </div>
            <p className="text-[14.5px] text-[#5D473A] leading-relaxed max-w-md">
              {dict.steps.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-3 gap-10 pt-8">
            {dict.steps.items.map((step) => (
              <div key={step.number} className="space-y-3">
                <p className="font-display text-3xl font-semibold text-[#8A5127] tabular-nums">
                  {step.number}.
                </p>
                <h3 className="text-[17px] font-semibold text-[#23140B] leading-snug">
                  {step.title}
                </h3>
                <p className="text-[14.5px] text-[#5D473A] leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 2. Confident Why SweetMarket Advantage Grid */}
      <section className="max-w-[1380px] mx-auto px-8">
        <div className="bg-[#3B1B0B] text-[#FAF6F0] rounded-3xl p-10 border border-[#5B2E10]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[#5B2E10]">
            <div className="max-w-2xl space-y-2">
              <p className="text-[12px] font-semibold tracking-[0.1em] text-amber-200/90">
                {dict.advantages.eyebrow}
              </p>
              <h2 className="font-display text-3xl font-semibold text-white leading-tight text-balance">
                {dict.advantages.title}
              </h2>
            </div>
            <p className="text-[14.5px] text-[#E6D5C3] leading-relaxed max-w-md">
              {dict.advantages.subtitle}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-8 pt-8">
            {dict.advantages.items.map((item) => (
              <div key={item.id} className="space-y-2.5">
                <p className="text-[12px] text-amber-200/85 flex items-center gap-2">
                  <span>{item.kicker}</span>
                </p>
                <h3 className="text-[16.5px] font-semibold text-white leading-snug">
                  {item.title}
                </h3>
                <p className="text-[13.5px] text-[#DFD0C0] leading-relaxed">
                  {item.description}
                </p>
                <p className="pt-2 text-[12px] font-medium text-amber-200 tabular-nums border-t border-[#5B2E10]/80">
                  {item.metric}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3. Interactive Occasion & Idea Selector */}
      <section className="max-w-[1380px] mx-auto px-8">
        <div className="bg-[#FAF6F0]/95 rounded-3xl p-10 border border-[#E6DACB]">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-7">
            <div className="max-w-2xl space-y-2">
              <p className="text-[12px] font-semibold tracking-[0.1em] text-[#8A6D5B]">
                {dict.occasions.eyebrow}
              </p>
              <h2 className="font-display text-3xl font-semibold text-[#23140B] leading-tight text-balance">
                {dict.occasions.title}
              </h2>
              <p className="text-[14.5px] text-[#5D473A] leading-relaxed">
                {dict.occasions.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onOpenAiStudio}
                className="px-5 py-2.5 rounded-xl bg-[#4B2510] hover:bg-[#3B1B0B] text-white text-[13.5px] font-semibold inline-flex items-center gap-2 transition cursor-pointer whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <span>{dict.occasions.ctaAiLabel}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenCatalog("")}
                className="px-5 py-2.5 rounded-xl bg-white hover:bg-[#F4ECE2] text-[#23140B] border border-[#D8C9B8] text-[13.5px] font-semibold transition cursor-pointer whitespace-nowrap shrink-0"
              >
                {dict.occasions.ctaCatalogLabel}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            {dict.occasions.items.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleOccasionClick(item)}
                className="group text-left bg-white hover:bg-[#F4ECE2] rounded-2xl p-5 border border-[#E6DACB] flex items-center justify-between gap-4 transition duration-150 cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-[15.5px] font-semibold text-[#23140B] truncate">
                    {item.label}
                  </p>
                  <p className="text-[13px] text-[#6E5647] mt-1 line-clamp-2 leading-snug">
                    {item.subtitle}
                  </p>
                </div>
                <ArrowRight
                  className="w-4 h-4 text-[#8A5127] group-hover:translate-x-0.5 transition-transform shrink-0"
                  aria-hidden="true"
                />
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* 4. Interactive SEO FAQ Accordion */}
      <section className="max-w-[1380px] mx-auto px-8">
        <div className="bg-[#FAF6F0]/95 rounded-3xl p-10 border border-[#E6DACB] grid grid-cols-12 gap-10">
          <div className="col-span-4 space-y-3">
            <p className="text-[12px] font-semibold tracking-[0.1em] text-[#8A6D5B]">
              {dict.faq.eyebrow}
            </p>
            <h2 className="font-display text-3xl font-semibold text-[#23140B] leading-tight text-balance">
              {dict.faq.title}
            </h2>
            <p className="text-[14.5px] text-[#5D473A] leading-relaxed">
              {dict.faq.subtitle}
            </p>
          </div>

          <div className="col-span-8 divide-y divide-[#E6DACB] border-t border-b border-[#E6DACB]">
            {dict.faq.items.map((item) => {
              const isOpen = openFaqId === item.id;
              return (
                <div key={item.id}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqId(isOpen ? null : item.id)}
                    className="w-full py-4 text-left flex items-center justify-between gap-6 hover:text-[#4B2510] transition cursor-pointer"
                  >
                    <span className="text-[15px] font-semibold text-[#23140B] leading-snug">
                      {item.question}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#6E5647] shrink-0 transition-transform duration-200 ${
                        isOpen ? "rotate-180 text-[#4B2510]" : ""
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-4 pr-10 text-[14px] text-[#5D473A] leading-relaxed max-w-3xl">
                      {item.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
