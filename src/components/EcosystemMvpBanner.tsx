import React from "react";
import { Info } from "lucide-react";

interface EcosystemPartnerItem {
  id: string;
  name: string;
  subtitle: string;
  logoUrl: string;
  href: string;
  logoClassName: string;
  showWordmark: boolean;
}

const ECOSYSTEM_ITEMS: EcosystemPartnerItem[] = [
  {
    id: "yoshlar-ventures",
    name: "Yoshlar Ventures",
    subtitle: "Venchur fondi",
    logoUrl: "/assets/ecosystem/yoshlar-ventures.png",
    href: "https://yoshlarventures.uz",
    logoClassName: "h-9 w-9 object-contain shrink-0",
    showWordmark: true,
  },
  {
    id: "it-park",
    name: "IT Park Uzbekistan",
    subtitle: "Texnopark ekotizimi",
    logoUrl: "/assets/ecosystem/it-park.svg",
    href: "https://it-park.uz",
    logoClassName: "h-8 w-auto max-w-[146px] object-contain shrink-0",
    showWordmark: false,
  },
  {
    id: "uzcombinator",
    name: "UzCombinator",
    subtitle: "Startap akseleratori",
    logoUrl: "/assets/ecosystem/uzcombinator.png",
    href: "https://uzcombinator.uz",
    logoClassName: "h-9 w-9 rounded-lg object-cover shrink-0",
    showWordmark: true,
  },
];

interface EcosystemMvpBannerProps {
  variant?: "desktop" | "mobile";
}

export const EcosystemMvpBanner: React.FC<EcosystemMvpBannerProps> = ({
  variant = "desktop",
}) => {
  const isMobile = variant === "mobile";
  // Repeat sequence so horizontal marquee loops seamlessly across wide monitors
  const trackItems = [...ECOSYSTEM_ITEMS, ...ECOSYSTEM_ITEMS, ...ECOSYSTEM_ITEMS];

  return (
    <section
      aria-label="MVP holati va ekotizim"
      className={
        isMobile
          ? "w-full pt-1 pb-2"
          : "relative z-10 max-w-[1380px] mx-auto px-8 mt-12"
      }
    >
      <div
        className={`rounded-2xl border border-[#E6DACB] bg-white/95 shadow-xs overflow-hidden ${
          isMobile ? "p-3.5 space-y-3" : "px-6 py-5 space-y-4"
        }`}
      >
        {/* Official MVP Notice */}
        <div
          className={`flex items-start gap-2.5 border-l-2 border-[#D97706] pl-3 ${
            isMobile ? "text-[11.5px] leading-snug" : "text-[13.5px] leading-relaxed"
          }`}
        >
          <Info className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
          <p className="text-[#3C2111] font-medium">
            SweetMarket hozirda MVP va sinov bosqichida. Tijorat faoliyati tegishli yuridik rasmiylashtirish jarayonlari yakunlanganidan so&lsquo;ng boshlanadi.
          </p>
        </div>

        {/* Ecosystem Carousel Banner */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <span
              className={`font-semibold uppercase tracking-wider text-[#7A624E] ${
                isMobile ? "text-[10px]" : "text-[11px]"
              }`}
            >
              Ekotizim va startap hamjamiyati
            </span>
          </div>

          <div className="relative overflow-hidden py-1 sm-marquee-mask">
            <div className="sm-marquee-track flex items-center gap-3 w-max">
              {[0, 1].map((dupIdx) => (
                <div
                  key={dupIdx}
                  aria-hidden={dupIdx === 1}
                  className="flex items-center gap-3 pr-3"
                >
                  {trackItems.map((item, idx) => (
                    <a
                      key={`${dupIdx}-${item.id}-${idx}`}
                      href={item.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      tabIndex={dupIdx === 1 ? -1 : 0}
                      title={`${item.name} — ${item.subtitle}`}
                      className={`group flex items-center gap-3 rounded-xl border border-[#EDE3D5] bg-[#FAF7F2] hover:bg-white hover:border-[#C9B39B] transition shrink-0 ${
                        isMobile ? "px-3.5 py-2.5 min-w-[168px]" : "px-5 py-3 min-w-[214px]"
                      }`}
                    >
                      <img
                        src={item.logoUrl}
                        alt={item.name}
                        loading="lazy"
                        className={item.logoClassName}
                      />
                      {item.showWordmark && (
                        <div className="min-w-0 leading-tight">
                          <div
                            className={`font-bold text-[#2B1508] group-hover:text-[#5B2E10] whitespace-nowrap ${
                              isMobile ? "text-[12.5px]" : "text-[14px]"
                            }`}
                          >
                            {item.name}
                          </div>
                          <div
                            className={`text-[#7A624E] whitespace-nowrap ${
                              isMobile ? "text-[10px]" : "text-[11px]"
                            }`}
                          >
                            {item.subtitle}
                          </div>
                        </div>
                      )}
                    </a>
                  ))}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};

export default EcosystemMvpBanner;
