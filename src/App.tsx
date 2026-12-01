import React, { useId, useState } from "react";
import {
  BrainCircuit,
  CheckCircle2,
  Crown,
  Home,
  LogOut,
  MapPin,
  Package,
  PackageOpen,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Ticket,
  User,
  X,
} from "lucide-react";
import { useAdaptiveViewport } from "./utils/useAdaptiveViewport";

function ModernHeartIcon({
  active = false,
  className = "w-4 h-4",
}: {
  active?: boolean;
  className?: string;
}) {
  const uid = useId();
  const gradId = `heart-grad-${uid}`;
  const strokeId = `heart-stroke-${uid}`;

  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M12 20.5C12 20.5 3.5 15.2 3.5 9.1C3.5 6.2 5.7 4 8.4 4C10.1 4 11.4 4.8 12 6C12.6 4.8 13.9 4 15.6 4C18.3 4 20.5 6.2 20.5 9.1C20.5 15.2 12 20.5 12 20.5Z"
        fill={active ? `url(#${gradId})` : "currentColor"}
        fillOpacity={active ? 1 : 0.14}
        stroke={active ? `url(#${strokeId})` : "currentColor"}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M7.2 7.6C6.4 8.2 6 9.1 6 10"
        stroke={active ? "#FFE4E6" : "currentColor"}
        strokeOpacity={active ? 0.85 : 0.55}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <defs>
        <linearGradient id={gradId} x1="3.5" y1="4" x2="20.5" y2="20.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FB7185" />
          <stop offset="1" stopColor="#E11D48" />
        </linearGradient>
        <linearGradient id={strokeId} x1="3.5" y1="4" x2="20.5" y2="20.5" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F43F5E" />
          <stop offset="1" stopColor="#BE123C" />
        </linearGradient>
      </defs>
    </svg>
  );
}

interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  rating: number;
  image: string;
  seller: string;
}

const PRODUCTS: Product[] = [
  {
    id: "1",
    name: "Qirollik Tug'ilgan Kun Torti",
    category: "Tortlar",
    price: 185000,
    rating: 4.9,
    image: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
    seller: "Zira Pastry",
  },
  {
    id: "2",
    name: "Eksklyuziv Shokolad To'plami",
    category: "Shokolad",
    price: 145000,
    rating: 4.8,
    image: "/src/assets/images/product_chocolates_1796101392911.jpg",
    seller: "Belgian Choco",
  },
  {
    id: "3",
    name: "Milliy Paxlava va Pishiriqlar",
    category: "Milliy",
    price: 95000,
    rating: 5.0,
    image: "/src/assets/images/product_traditional_baklava_1796101393499.jpg",
    seller: "Samarqand Qandolat",
  },
  {
    id: "4",
    name: "Bayramona Sovg'a Savati",
    category: "Sovg'alar",
    price: 350000,
    rating: 4.9,
    image: "/src/assets/images/product_gift_basket_1796101393052.jpg",
    seller: "SweetMarket Lab",
  },
];

export default function App() {
  const { isCompactHeight, isKeyboardOpen } = useAdaptiveViewport();
  const [activeTab, setActiveTab] = useState<string>("home"); // home | search | ai_cake | profile
  const [cartCount, setCartCount] = useState<number>(2);
  const [favorites, setFavorites] = useState<{ [key: string]: boolean }>({
    "1": true,
    "2": false,
  });
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Barchasi");
  const [showOrdersModal, setShowOrdersModal] = useState<boolean>(false);
  const [showFavoritesModal, setShowFavoritesModal] = useState<boolean>(false);
  const [showCartModal, setShowCartModal] = useState<boolean>(false);
  const [showAddressModal, setShowAddressModal] = useState<boolean>(false);
  const [showPromoModal, setShowPromoModal] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // Profile editable info
  const [userName] = useState<string>("Sardorbek");
  const [userPhone] = useState<string>("+998 90 123 45 67");
  const [userAddress, setUserAddress] = useState<string>("Toshkent sh., Amir Temur ko'chasi 15-uy");
  const [bonusCoins, setBonusCoins] = useState<number>(45000);
  const [promoCodeInput, setPromoCodeInput] = useState<string>("");

  // AI Cake Builder state
  const [cakeFlavor, setCakeFlavor] = useState<string>("Shokoladli");
  const [cakeSize, setCakeSize] = useState<string>("1.5 kg");
  const [cakeTopping, setCakeTopping] = useState<string>("Mevali va Oltin");
  const [customCakeCreated, setCustomCakeCreated] = useState<boolean>(false);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2500);
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = !prev[id];
      showToastMsg(next ? "Sevimlilarga qo'shildi" : "Sevimlilardan olib tashlandi");
      return { ...prev, [id]: next };
    });
  };

  const addToCart = (productName: string) => {
    setCartCount((c) => c + 1);
    showToastMsg(`"${productName}" savatchaga qo'shildi!`);
  };

  const filteredProducts = PRODUCTS.filter((p) => {
    const matchesCat = selectedCategory === "Barchasi" || p.category === selectedCategory;
    const matchesSearch =
      p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      p.seller.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCat && matchesSearch;
  });

  return (
    <div className="w-full h-[var(--app-vh)] overflow-hidden flex justify-center items-center sm:py-4 sm:px-4 text-gray-900 antialiased bg-radial-[at_50%_20%] from-[#EFE8E1] to-[#E3D9CF]">
      {/* Adaptive Mobile Shell & Desktop iPhone 15 Pro Enclosure */}
      <main className="w-full h-full max-w-full sm:max-w-[420px] sm:h-[min(915px,calc(var(--app-vh)-2rem))] bg-[#FAF8F5] rounded-none sm:rounded-[52px] shadow-[0_25px_60px_-15px_rgba(40,20,10,0.35)] relative overflow-hidden flex flex-col border-0 sm:border-[7px] sm:border-[#1D1B1A]">
        
        {/* Toast Notification */}
        {toast && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-50 bg-[#5B2E10] text-white px-4 py-2.5 rounded-2xl shadow-xl text-xs font-bold animate-bounce flex items-center space-x-2 border border-white/20 backdrop-blur-md">
            <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0" />
            <span>{toast}</span>
          </div>
        )}

        {/* Cart Modal */}
        {showCartModal && (
          <div className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end animate-fadeIn">
            <div className="bg-white w-full rounded-t-[36px] p-6 shadow-2xl animate-slideUp border-t border-amber-100">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-black text-gray-900">Savatcha</h3>
                <button
                  onClick={() => setShowCartModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 hover:bg-gray-200 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3 mb-6 max-h-[40vh] overflow-y-auto no-scrollbar">
                <div className="flex items-center justify-between p-3 bg-amber-50/50 rounded-2xl border border-amber-100">
                  <div className="flex items-center space-x-3">
                    <img
                      src="/src/assets/images/product_cake_birthday_1796101392891.jpg"
                      alt="Qirollik Torti"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-xl object-cover shadow-xs"
                    />
                    <div>
                      <h4 className="font-bold text-sm text-gray-900">Qirollik Torti</h4>
                      <p className="text-xs text-gray-500">1 dona · 185,000 so'm</p>
                    </div>
                  </div>
                  <span className="font-extrabold text-[#5B2E10] tabular-nums">185,000 so'm</span>
                </div>
              </div>
              <div className="border-t border-gray-100 pt-4 mb-6 flex justify-between items-center">
                <span className="text-sm font-bold text-gray-500">Jami summa:</span>
                <span className="text-xl font-black text-[#5B2E10] tabular-nums">185,000 so'm</span>
              </div>
              <button
                onClick={() => {
                  showToastMsg("Buyurtma muvaffaqiyatli rasmiylashtirildi!");
                  setCartCount(0);
                  setShowCartModal(false);
                }}
                className="w-full bg-[#5B2E10] text-white py-3.5 rounded-2xl font-bold shadow-lg hover:bg-[#4D2409] transition active:scale-95 cursor-pointer flex items-center justify-center space-x-2"
              >
                <ShoppingBag className="w-4 h-4" />
                <span>Buyurtma Berish</span>
              </button>
            </div>
          </div>
        )}

        {/* Orders Modal */}
        {showOrdersModal && (
          <div className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end animate-fadeIn">
            <div className="bg-white w-full rounded-t-[36px] p-6 shadow-2xl animate-slideUp border-t border-amber-100 max-h-[70vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-black text-gray-900">Buyurtmalarim</h3>
                <button
                  onClick={() => setShowOrdersModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 hover:bg-gray-200 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-4">
                <div className="p-4 bg-amber-50/60 rounded-2xl border border-amber-200/60">
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-bold text-sm text-[#6F3A17]">#SW-92814</span>
                    <span className="text-[11px] font-bold bg-amber-200 text-[#6F3A17] px-2.5 py-0.5 rounded-full">Yetkazilmoqda</span>
                  </div>
                  <p className="text-xs text-gray-600 mb-1">Qirollik Tug'ilgan Kun Torti (1.8 kg)</p>
                  <div className="flex justify-between items-center text-xs font-semibold text-gray-500 pt-2 border-t border-amber-100 tabular-nums">
                    <span>185,000 so'm</span>
                    <span>Bugun, 14:30</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Favorites Modal */}
        {showFavoritesModal && (
          <div className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end animate-fadeIn">
            <div className="bg-white w-full rounded-t-[36px] p-6 shadow-2xl animate-slideUp border-t border-amber-100 max-h-[70vh] overflow-y-auto">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-black text-gray-900">Sevimlilar</h3>
                <button
                  onClick={() => setShowFavoritesModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 hover:bg-gray-200 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3">
                {PRODUCTS.filter((p) => favorites[p.id]).map((p) => (
                  <div key={p.id} className="flex items-center justify-between p-3 bg-amber-50/50 rounded-2xl border border-amber-100">
                    <div className="flex items-center space-x-3">
                      <img src={p.image} alt={p.name} referrerPolicy="no-referrer" className="w-12 h-12 rounded-xl object-cover" />
                      <div>
                        <h4 className="font-bold text-sm text-gray-900">{p.name}</h4>
                        <p className="text-xs text-[#6F3A17] font-bold tabular-nums">{p.price.toLocaleString()} so'm</p>
                      </div>
                    </div>
                    <button onClick={() => addToCart(p.name)} className="px-3 py-1.5 bg-[#6F3A17] text-white text-xs font-bold rounded-xl cursor-pointer">
                      Qo'shish
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Address Modal */}
        {showAddressModal && (
          <div className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end animate-fadeIn">
            <div className="bg-white w-full rounded-t-[36px] p-6 shadow-2xl animate-slideUp border-t border-amber-100">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-black text-gray-900">Yetkazib berish manzili</h3>
                <button
                  onClick={() => setShowAddressModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Manzilingizni kiriting</label>
                  <input
                    type="text"
                    value={userAddress}
                    onChange={(e) => setUserAddress(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold"
                  />
                </div>
                <button
                  onClick={() => {
                    setShowAddressModal(false);
                    showToastMsg("Manzil muvaffaqiyatli saqlandi!");
                  }}
                  className="w-full py-3 bg-[#6F3A17] text-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  Saqlash
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Promo Code Modal */}
        {showPromoModal && (
          <div className="absolute inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end animate-fadeIn">
            <div className="bg-white w-full rounded-t-[36px] p-6 shadow-2xl animate-slideUp border-t border-amber-100">
              <div className="flex justify-between items-center mb-4">
                <h3 className="text-lg font-black text-gray-900">Promokod kiritish</h3>
                <button
                  onClick={() => setShowPromoModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Promokod</label>
                  <input
                    type="text"
                    placeholder="Masalan: SWEET2026"
                    value={promoCodeInput}
                    onChange={(e) => setPromoCodeInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold uppercase"
                  />
                </div>
                <button
                  onClick={() => {
                    setShowPromoModal(false);
                    if (promoCodeInput.trim()) {
                      setBonusCoins((prev) => prev + 20000);
                      showToastMsg("Tabriklaymiz! 20,000 so'm bonus qo'shildi!");
                    }
                  }}
                  className="w-full py-3 bg-gradient-to-r from-amber-500 to-rose-500 text-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  Promokodni Faollashtirish
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Pinned Top Header Section (Always Fixed) */}
        <header
          className={`shrink-0 bg-[#5B2E10] text-white px-4 sm:px-6 header-curve shadow-[0_12px_28px_-6px_rgba(77,36,9,0.35)] relative z-20 overflow-hidden pt-[max(0.85rem,env(safe-area-inset-top))] sm:pt-5 ${
            isCompactHeight ? "pb-4" : "pb-5"
          }`}
        >
          <img
            src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#4D2409]/70 via-[#5B2E10]/65 to-[#4D2409]/85 pointer-events-none"></div>
          <div className="relative z-10 flex justify-between items-center gap-2 mb-3">
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] tracking-wider uppercase font-semibold text-amber-200/75">Manzil</span>
              <button
                onClick={() => setShowAddressModal(true)}
                className="flex items-center space-x-1.5 cursor-pointer mt-0.5 text-left group min-w-0"
              >
                <div className="w-5 h-5 rounded-full bg-amber-400/20 flex items-center justify-center shrink-0">
                  <MapPin className="w-3 h-3 text-[#F5C29A]" />
                </div>
                <span className="text-[14px] sm:text-[15px] font-bold tracking-tight text-white group-hover:text-amber-100 transition truncate">
                  Toshkent, O'zbekiston
                </span>
              </button>
            </div>

            {/* Top Icons: Buyurtmalarim & Sevimlilar */}
            <div className="flex items-center space-x-1.5 sm:space-x-2 shrink-0">
              <button
                onClick={() => setShowOrdersModal(true)}
                aria-label="Buyurtmalarim"
                className="px-2.5 sm:px-3 h-9 sm:h-10 rounded-2xl bg-white/15 backdrop-blur-md hover:bg-white/25 active:scale-95 transition flex items-center space-x-1.5 text-white border border-white/10 shadow-sm cursor-pointer"
              >
                <Package className="w-3.5 h-3.5 text-amber-200 shrink-0" />
                <span className="text-[11px] font-bold whitespace-nowrap">Buyurtmalar</span>
              </button>
              <button
                onClick={() => setShowFavoritesModal(true)}
                aria-label="Sevimlilar"
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl bg-white/15 backdrop-blur-md hover:bg-white/25 active:scale-95 transition flex items-center justify-center text-rose-300 border border-white/10 shadow-sm cursor-pointer shrink-0"
              >
                <ModernHeartIcon active className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>

          {/* Modern Search Bar Frame */}
          <div className="relative z-10 mt-1.5">
            <div className="w-full rounded-[22px] bg-white/95 backdrop-blur-xl p-1.5 pl-2 border border-white/75 shadow-[0_12px_28px_-6px_rgba(29,11,3,0.38)] ring-1 ring-amber-100/40 focus-within:bg-white focus-within:ring-2 focus-within:ring-amber-300/90 transition-all flex items-center gap-2">
              <div className="w-8 h-8 rounded-[15px] bg-gradient-to-br from-[#6F3A17] to-[#9A5628] text-white flex items-center justify-center shrink-0 shadow-xs">
                <Search className="w-4 h-4" />
              </div>
              <input
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  if (activeTab !== "search") setActiveTab("search");
                }}
                className="w-full min-w-0 bg-transparent border-none p-0 text-[13.5px] text-gray-900 placeholder-[#9D8F86] focus:ring-0 focus:outline-none font-medium"
                placeholder="Tortlar, shokolad, sovg'alar qidirish..."
                type="text"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Qidiruvni tozalash"
                  className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveTab("search")}
                aria-label="Katalog va filtrlar"
                className="w-8 h-8 rounded-[15px] bg-[#FAF4EE] hover:bg-[#F3E7DA] text-[#6F3A17] border border-[#E9D7C5] flex items-center justify-center shrink-0 transition cursor-pointer"
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Scrollable Middle Content Layer */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain no-scrollbar pb-5">

          {/* TAB CONTENT: HOME vs SEARCH vs AI CAKE vs PROFILE */}
          {activeTab === "home" && (
            <div className="px-5 pt-4 space-y-6">
              
              {/* Special Offers Section - Smaller, Compact & Glossy */}
              <section>
                <div className="flex justify-between items-center mb-2 px-0.5">
                  <h2 className="text-[16px] font-extrabold text-gray-900 tracking-tight">Maxsus Takliflar</h2>
                </div>

                <div className="bg-gradient-to-r from-amber-50 via-rose-50 to-amber-100/60 p-3.5 rounded-2xl relative overflow-hidden shadow-sm border border-amber-200/60 flex items-center justify-between group">
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/50 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-700 pointer-events-none transform -skew-x-12 translate-x-full group-hover:translate-x-[-200%]"></div>
                  
                  <div className="z-10 max-w-[60%] flex flex-col items-start">
                    <span className="bg-amber-200/80 text-[#6F3A17] text-[9px] font-bold px-2 py-0.5 rounded-full mb-1">
                      Chegirma -40%
                    </span>
                    <h3 className="text-xs font-black text-gray-900">Bayramona Shokolad</h3>
                    <p className="text-[10px] text-gray-600 mb-2">Faqat bugun buyurtma bering!</p>
                    <button
                      onClick={() => addToCart("Bayramona Shokolad")}
                      className="bg-[#6F3A17] text-white text-[10px] font-bold px-3 py-1.5 rounded-full shadow-xs hover:brightness-110 active:scale-95 cursor-pointer"
                    >
                      Buyurtma
                    </button>
                  </div>

                  <div className="w-20 h-20 rounded-2xl overflow-hidden shadow-sm border-2 border-white shrink-0">
                    <img
                      src="/src/assets/images/product_chocolates_1796101392911.jpg"
                      alt="Bayramona Shokolad"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>
              </section>

              {/* Categories Section - With Real Photo Thumbnails */}
              <section>
                <div className="flex justify-between items-center mb-3 px-0.5">
                  <h2 className="text-[17px] font-extrabold text-gray-900 tracking-tight">Kategoriyalar</h2>
                </div>

                <div className="grid grid-cols-4 gap-2.5">
                  {[
                    { name: "Tortlar", img: "/src/assets/images/product_cake_birthday_1796101392891.jpg" },
                    { name: "Shokolad", img: "/src/assets/images/product_chocolates_1796101392911.jpg" },
                    { name: "Milliy", img: "/src/assets/images/product_traditional_baklava_1796101393499.jpg" },
                    { name: "Sovg'alar", img: "/src/assets/images/product_gift_basket_1796101393052.jpg" },
                  ].map((cat) => (
                    <button
                      key={cat.name}
                      onClick={() => {
                        setSelectedCategory(selectedCategory === cat.name ? "Barchasi" : cat.name);
                        showToastMsg(`${cat.name} kategoriyasi tanlandi`);
                      }}
                      className={`flex flex-col items-center group focus:outline-none cursor-pointer min-w-0 ${
                        selectedCategory === cat.name ? "scale-105" : ""
                      }`}
                    >
                      <div className={`w-full aspect-square max-w-[72px] rounded-2xl overflow-hidden shadow-sm group-hover:shadow-md transition-all transform group-active:scale-90 border-2 ${
                        selectedCategory === cat.name ? "border-[#6F3A17] ring-2 ring-[#6F3A17]/20" : "border-white"
                      }`}>
                        <img src={cat.img} alt={cat.name} referrerPolicy="no-referrer" className="w-full h-full object-cover group-hover:scale-110 transition duration-300" />
                      </div>
                      <span className="mt-1.5 text-[11px] font-bold text-gray-800 tracking-tight truncate w-full text-center">{cat.name}</span>
                    </button>
                  ))}
                </div>
              </section>

              {/* Featured Products Section */}
              <section>
                <div className="flex justify-between items-center mb-3 px-0.5">
                  <h2 className="text-[17px] font-extrabold text-gray-900 tracking-tight">Saralangan Mahsulotlar</h2>
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  {filteredProducts.map((p) => (
                    <article key={p.id} className="bg-white rounded-3xl p-3 shadow-ios-card border border-[#EFEAE2] flex flex-col group cursor-pointer hover:shadow-ios-float transition-all">
                      <div className="relative w-full aspect-[4/3.5] rounded-2xl overflow-hidden bg-neutral-100 mb-2.5">
                        <img src={p.image} alt={p.name} referrerPolicy="no-referrer" className="w-full h-full object-cover group-hover:scale-105 transition duration-500" />
                        <div className="absolute top-2.5 left-2.5 bg-white/85 backdrop-blur-md px-2 py-0.5 rounded-full flex items-center space-x-1 shadow-xs">
                          <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                          <span className="text-[11px] font-bold text-gray-900 tabular-nums">{p.rating}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(p.id);
                          }}
                          aria-label="Sevimlilarga qo'shish"
                          className="absolute top-2.5 right-2.5 w-7 h-7 rounded-full bg-white/85 backdrop-blur-md flex items-center justify-center shadow-xs cursor-pointer text-gray-500 hover:text-rose-500 transition-colors"
                        >
                          <ModernHeartIcon active={Boolean(favorites[p.id])} className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="px-0.5 flex flex-col flex-1 justify-between">
                        <div>
                          <h3 className="font-bold text-gray-900 text-[14px] truncate">{p.name}</h3>
                          <p className="text-[11px] text-gray-400 font-medium">{p.seller}</p>
                        </div>
                        <div className="flex items-center justify-between mt-2.5 pt-1">
                          <span className="font-extrabold text-[#6F3A17] text-[14px] tabular-nums">{p.price.toLocaleString()} so'm</span>
                          <button
                            onClick={() => addToCart(p.name)}
                            aria-label="Savatga qo'shish"
                            className="w-7 h-7 rounded-full bg-[#6F3A17] text-white flex items-center justify-center hover:bg-[#4D2409] active:scale-85 transition cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}

          {activeTab === "search" && (
            <div className="px-5 pt-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xl font-black text-gray-900">Katalog va Qidiruv</h2>
                <span className="text-[11px] font-bold text-[#6F3A17] bg-amber-100/80 px-2.5 py-1 rounded-full tabular-nums">
                  {filteredProducts.length} ta mahsulot
                </span>
              </div>

              <div className="w-full rounded-[22px] bg-white p-1.5 pl-2 border border-[#E7D5C3] shadow-[0_10px_24px_-6px_rgba(91,46,16,0.14)] focus-within:border-[#6F3A17] focus-within:ring-4 focus-within:ring-[#6F3A17]/10 transition-all flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-[16px] bg-gradient-to-br from-[#6F3A17] to-[#9A5628] text-white flex items-center justify-center shrink-0 shadow-xs">
                  <Search className="w-4 h-4" />
                </div>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Mahsulot nomi yoki sotuvchi bo'yicha izlash..."
                  className="w-full bg-transparent border-none p-0 text-sm text-gray-900 placeholder-[#9D8F86] focus:ring-0 focus:outline-none font-medium"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Tozalash"
                    className="w-8 h-8 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                {["Barchasi", "Tortlar", "Shokolad", "Milliy", "Sovg'alar"].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                      selectedCategory === cat
                        ? "bg-[#6F3A17] text-white shadow-xs"
                        : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>

              {filteredProducts.length > 0 ? (
                <div className="grid grid-cols-2 gap-3.5 pt-1">
                  {filteredProducts.map((p) => (
                    <div key={p.id} className="bg-white p-3 rounded-2xl border border-[#EFEAE2] shadow-xs flex flex-col justify-between">
                      <div>
                        <img src={p.image} alt={p.name} referrerPolicy="no-referrer" className="w-full h-28 object-cover rounded-xl mb-2" />
                        <h4 className="font-bold text-xs truncate text-gray-900">{p.name}</h4>
                        <p className="text-[10px] text-gray-400 font-medium">{p.seller}</p>
                        <p className="text-xs font-extrabold text-[#6F3A17] mt-1 tabular-nums">{p.price.toLocaleString()} so'm</p>
                      </div>
                      <button onClick={() => addToCart(p.name)} className="w-full mt-2.5 py-1.5 bg-[#6F3A17] hover:bg-[#5B2E10] text-white text-xs font-bold rounded-xl transition cursor-pointer">
                        Savatga qo'shish
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="bg-white rounded-3xl p-6 text-center border border-[#EFEAE2] shadow-xs">
                  <p className="text-sm font-bold text-gray-800">Mos shirinlik topilmadi</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSelectedCategory("Barchasi");
                    }}
                    className="mt-3 px-4 py-2 bg-[#6F3A17] text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Filtrlarni tozalash
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "ai_cake" && (
            <div className="px-5 pt-6 space-y-5">
              <div className="text-center bg-gradient-to-r from-amber-100 to-rose-100 p-5 rounded-3xl border border-amber-200 shadow-sm">
                <div className="w-12 h-12 rounded-2xl bg-white/80 backdrop-blur-md border border-amber-200/80 shadow-xs flex items-center justify-center mx-auto mb-2.5">
                  <BrainCircuit className="w-6 h-6 text-[#6F3A17]" />
                </div>
                <h2 className="text-lg font-black text-gray-900">AI Orzuingizdagi Tortni Yarating</h2>
                <p className="text-xs text-gray-600 mt-1">O'zingiz xohlagan ta'm va dizaynni tanlang, sun'iy intellekt tayyorlab beradi.</p>
              </div>

              <div className="space-y-4 bg-white p-5 rounded-3xl border border-gray-200">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Asosiy Ta'm (Flavor)</label>
                  <select
                    value={cakeFlavor}
                    onChange={(e) => setCakeFlavor(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  >
                    <option value="Shokoladli">Shokoladli Truffle</option>
                    <option value="Vanilli">Vanilli Qaymoqli</option>
                    <option value="Mevali">Mevali yogurt</option>
                    <option value="Asalli Medovik">Asalli Medovik</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Hajmi (Size)</label>
                  <select
                    value={cakeSize}
                    onChange={(e) => setCakeSize(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  >
                    <option value="1.0 kg">1.0 kg (2-4 kishi)</option>
                    <option value="1.5 kg">1.5 kg (5-8 kishi)</option>
                    <option value="2.5 kg">2.5 kg (10-15 kishi)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Bezak (Topping)</label>
                  <select
                    value={cakeTopping}
                    onChange={(e) => setCakeTopping(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  >
                    <option value="Mevali va Oltin">Yangi mevalar va Oltin barg</option>
                    <option value="Makaron va Gullar">Fransuz makaronlari va gullar</option>
                    <option value="Shokoladli Glazur">Qora shokoladli glazur</option>
                  </select>
                </div>

                <button
                  onClick={() => {
                    setCustomCakeCreated(true);
                    showToastMsg("AI maxsus tortingiz tayyorlandi!");
                  }}
                  className="w-full py-3.5 bg-gradient-to-r from-[#6F3A17] to-[#8E4D20] text-white font-bold text-xs rounded-2xl shadow-md cursor-pointer"
                >
                  AI Dizaynini Generatsiya Qilish
                </button>
              </div>

              {customCakeCreated && (
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 text-center">
                  <p className="text-xs font-bold text-emerald-800 mb-2 flex items-center justify-center gap-1.5">
                    <BrainCircuit className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>Sizning tanlovingiz: {cakeFlavor}, {cakeSize}, {cakeTopping}</span>
                  </p>
                  <button onClick={() => addToCart(`Maxsus AI Tort (${cakeFlavor})`)} className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl cursor-pointer">
                    Savatchaga Qo'shish (210,000 so'm)
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "profile" && (
            <div className="px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Profile Image Banner & Avatar */}
              <div className="relative rounded-3xl overflow-hidden shadow-lg border border-amber-200/50 bg-[#5B2E10] text-white p-5">
                <div className="absolute inset-0 opacity-30 mix-blend-overlay">
                  <img src="/src/assets/images/hero_sweets_market_1796101392976.jpg" alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                </div>
                <div className="relative z-10 flex items-center space-x-4">
                  <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-md shrink-0">
                    <img src="/src/assets/images/product_cake_birthday_1796101392891.jpg" alt={userName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div>
                    <h3 className="font-extrabold text-base tracking-tight text-white">{userName}</h3>
                    <p className="text-[11px] text-amber-200">{userPhone}</p>
                    <span className="inline-flex items-center gap-1 mt-1 bg-white/25 text-[9px] font-bold px-2.5 py-0.5 rounded-full backdrop-blur-md">
                      <Crown className="w-3 h-3 text-amber-300" />
                      <span>VIP Shirinlik Ishqibozi</span>
                    </span>
                  </div>
                </div>
              </div>

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div className="bg-white p-3 rounded-2xl border border-amber-100 shadow-xs text-center">
                  <span className="block text-base font-black text-[#6F3A17] tabular-nums">12</span>
                  <span className="text-[10px] font-semibold text-gray-500">Buyurtmalar</span>
                </div>
                <div className="bg-white p-3 rounded-2xl border border-amber-100 shadow-xs text-center">
                  <span className="block text-base font-black text-amber-600 tabular-nums">{bonusCoins.toLocaleString()}</span>
                  <span className="text-[10px] font-semibold text-gray-500">Bonus so'm</span>
                </div>
                <div className="bg-white p-3 rounded-2xl border border-amber-100 shadow-xs text-center">
                  <span className="block text-base font-black text-rose-500 tabular-nums">4</span>
                  <span className="text-[10px] font-semibold text-gray-500">Sevimlilar</span>
                </div>
              </div>

              {/* Visual Cards Grid with Photos & Modern Icons */}
              <div className="grid grid-cols-2 gap-3">
                {/* Card 1: Mening buyurtmalarim */}
                <div
                  onClick={() => setShowOrdersModal(true)}
                  className="bg-white p-4 rounded-3xl border border-amber-100 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <div className="absolute top-2 right-2 w-10 h-10 rounded-xl overflow-hidden opacity-30 group-hover:opacity-60 transition">
                    <img src="/src/assets/images/product_cake_birthday_1796101392891.jpg" alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-amber-100 text-[#6F3A17] flex items-center justify-center mb-3 shadow-xs">
                    <PackageOpen className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-xs text-gray-900 mb-0.5">Buyurtmalar</h4>
                    <p className="text-[10px] text-gray-500">Faol va tarix</p>
                  </div>
                </div>

                {/* Card 2: Sevimlilar */}
                <div
                  onClick={() => setShowFavoritesModal(true)}
                  className="bg-white p-4 rounded-3xl border border-amber-100 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <div className="absolute top-2 right-2 w-10 h-10 rounded-xl overflow-hidden opacity-30 group-hover:opacity-60 transition">
                    <img src="/src/assets/images/product_chocolates_1796101392911.jpg" alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center mb-3 shadow-xs">
                    <ModernHeartIcon active className="w-4.5 h-4.5" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-xs text-gray-900 mb-0.5">Sevimlilar</h4>
                    <p className="text-[10px] text-gray-500">Saqlanganlar</p>
                  </div>
                </div>

                {/* Card 3: Yetkazib berish manzili */}
                <div
                  onClick={() => setShowAddressModal(true)}
                  className="bg-white p-4 rounded-3xl border border-amber-100 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <div className="absolute top-2 right-2 w-10 h-10 rounded-xl overflow-hidden opacity-30 group-hover:opacity-60 transition">
                    <img src="/src/assets/images/product_traditional_baklava_1796101393499.jpg" alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center mb-3 shadow-xs">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-xs text-gray-900 mb-0.5">Manzil</h4>
                    <p className="text-[10px] text-gray-500 truncate">{userAddress}</p>
                  </div>
                </div>

                {/* Card 4: Promokod va Bonuslar */}
                <div
                  onClick={() => setShowPromoModal(true)}
                  className="bg-white p-4 rounded-3xl border border-amber-100 shadow-sm hover:shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <div className="absolute top-2 right-2 w-10 h-10 rounded-xl overflow-hidden opacity-30 group-hover:opacity-60 transition">
                    <img src="/src/assets/images/product_gift_basket_1796101393052.jpg" alt="" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                  </div>
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-600 flex items-center justify-center mb-3 shadow-xs">
                    <Ticket className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="font-extrabold text-xs text-gray-900 mb-0.5">Promokod</h4>
                    <p className="text-[10px] text-gray-500">Bonus olish</p>
                  </div>
                </div>
              </div>

              {/* Logout button */}
              <button
                onClick={() => showToastMsg("Hisobdan chiqildi")}
                className="w-full py-3 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-bold rounded-2xl transition cursor-pointer flex items-center justify-center space-x-2 shadow-xs"
              >
                <LogOut className="w-4 h-4" />
                <span>Hisobdan chiqish</span>
              </button>
            </div>
          )}
        </div>

        {/* Pinned Bottom Navigation: Bosh sahifa | Search | Tort yaratish (AI) | Savat | Profil */}
        {!isKeyboardOpen && (
          <div className="shrink-0 relative z-30 px-3 sm:px-4 pt-1.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-5 bg-gradient-to-t from-[#FAF8F5] via-[#FAF8F5]/95 to-transparent">
            <nav className="relative overflow-hidden bg-[#4D2409] p-1.5 sm:p-2 rounded-[34px] border border-amber-200/40 shadow-[0_14px_35px_rgba(61,28,7,0.42)] grid grid-cols-5 items-center gap-1 sm:gap-1.5">
              {/* Navbar Background Image & Frosted Cocoa Overlay */}
              <img
                src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-65 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#3D1C07]/80 via-[#5B2E10]/65 to-[#3D1C07]/80 backdrop-blur-[2px] pointer-events-none"></div>

              {/* 1. Bosh sahifa */}
              <button
                onClick={() => setActiveTab("home")}
                aria-label="Asosiy"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "home"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <Home className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Asosiy</span>
              </button>

              {/* 2. Search */}
              <button
                onClick={() => setActiveTab("search")}
                aria-label="Qidirish"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "search"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <Search className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Qidirish</span>
              </button>

              {/* 3. Tort yaratish (AI) */}
              <button
                onClick={() => setActiveTab("ai_cake")}
                aria-label="AI Tort"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "ai_cake"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <BrainCircuit className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">AI Tort</span>
              </button>

              {/* 4. Savat */}
              <button
                onClick={() => setShowCartModal(true)}
                aria-label="Savatcha"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  showCartModal
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <div className="relative inline-flex items-center justify-center">
                  <ShoppingBag className="w-4 h-4 shrink-0" />
                  {cartCount > 0 && (
                    <span className="w-4 h-4 bg-rose-500 text-white rounded-full text-[9px] font-bold flex items-center justify-center absolute -top-1.5 -right-2.5 shadow-xs tabular-nums">
                      {cartCount}
                    </span>
                  )}
                </div>
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Savat</span>
              </button>

              {/* 5. Profil */}
              <button
                onClick={() => setActiveTab("profile")}
                aria-label="Profil"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "profile"
                    ? "bg-white text-[#5B2E10] shadow-md shadow-black/25 border border-white"
                    : "bg-white/20 backdrop-blur-md text-white hover:bg-white/30 border border-white/25 shadow-xs"
                }`}
              >
                <User className="w-4 h-4 shrink-0" />
                <span className="text-[9px] font-bold leading-none mt-1 whitespace-nowrap">Profil</span>
              </button>
            </nav>
          </div>
        )}

        {/* Desktop Frame Home Indicator Line */}
        <div className="hidden sm:block absolute bottom-1.5 left-1/2 -translate-x-1/2 w-36 h-[4.5px] bg-black/85 rounded-full z-40 pointer-events-none"></div>
      </main>
    </div>
  );
}
