import React, { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Banknote,
  Bell,
  Bookmark,
  BrainCircuit,
  Calendar,
  Camera,
  CheckCircle2,
  ChefHat,
  Clock,
  Copy,
  CreditCard,
  Crown,
  ExternalLink,
  Gift,
  Headphones,
  Home,
  ImagePlus,
  Layers,
  LogOut,
  MapPin,
  Minus,
  Package,
  PackageOpen,
  Pencil,
  Phone,
  Plus,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  Star,
  Tag,
  Ticket,
  Trash2,
  Truck,
  User,
  Wallet,
  X,
} from "lucide-react";
import { useAdaptiveViewport } from "./utils/useAdaptiveViewport";

declare global {
  interface Window {
    Telegram?: {
      WebApp?: {
        initData?: string;
        initDataUnsafe?: {
          user?: {
            id?: number;
            first_name?: string;
            last_name?: string;
            username?: string;
            photo_url?: string;
          };
        };
        ready: () => void;
        expand: () => void;
      };
    };
  }
}

interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  rating: number;
  image: string;
  seller: string;
  weight?: string;
  prepTime?: string;
  description?: string;
  tags?: string[];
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
    weight: "1.5 kg",
    prepTime: "45 daqiqa",
    description: "Mayin shokoladli biskvit, tabiiy qaymoqli krem va yangi rezavorlar uyg'unligi.",
    tags: ["Halol", "Yangi pishirilgan", "Tantana uchun"],
  },
  {
    id: "2",
    name: "Eksklyuziv Shokolad To'plami",
    category: "Shokolad",
    price: 145000,
    rating: 4.8,
    image: "/src/assets/images/product_chocolates_1796101392911.jpg",
    seller: "Belgian Choco",
    weight: "420 gr",
    prepTime: "25 daqiqa",
    description: "Belgiya qora va sutli shokoladidan tayyorlangan qo'l mehnati praline to'plami.",
    tags: ["Belgiya kakaosi", "Sovg'abop", "Premium"],
  },
  {
    id: "3",
    name: "Milliy Paxlava va Pishiriqlar",
    category: "Milliy",
    price: 95000,
    rating: 5.0,
    image: "/src/assets/images/product_traditional_baklava_1796101393499.jpg",
    seller: "Samarqand Qandolat",
    weight: "800 gr",
    prepTime: "30 daqiqa",
    description: "Tabiiy tog' asali, xandon pista va yong'oq bilan qat-qat pishirilgan klassik paxlava.",
    tags: ["Tabiiy asal", "Xandon pista", "Milliy ta'm"],
  },
  {
    id: "4",
    name: "Bayramona Sovg'a Savati",
    category: "Sovg'alar",
    price: 350000,
    rating: 4.9,
    image: "/src/assets/images/product_gift_basket_1796101393052.jpg",
    seller: "SweetMarket Lab",
    weight: "2.2 kg",
    prepTime: "50 daqiqa",
    description: "Shokolad, makaronlar, asal va maxsus tabrik otkritkasi bilan bezatilgan VIP savat.",
    tags: ["VIP qadoq", "Bepul yetkazish", "Top tanlov"],
  },
];

interface CartEntry {
  id: string;
  productId?: number | null;
  name: string;
  image: string;
  unitPrice: number;
  quantity: number;
}

interface OrderEntry {
  id: string;
  orderNumber: string;
  summary: string;
  totalAmount: number;
  status: string;
  dateLabel: string;
  image: string;
  deliveryAddress: string;
  paymentMethod: string;
  items: { name: string; quantity: number; unitPrice: number; image?: string }[];
}

interface TelegramAuthSessionUI {
  code: string;
  sessionToken: string;
  deepLink: string | null;
  botUsername: string | null;
}

export default function App() {
  const { isCompactHeight, isKeyboardOpen } = useAdaptiveViewport();
  const [activeTab, setActiveTab] = useState<string>("home"); // home | search | ai_cake | cart | orders | profile
  const [productsList, setProductsList] = useState<Product[]>(PRODUCTS);
  const [cartItemsList, setCartItemsList] = useState<CartEntry[]>([
    {
      id: "init-1",
      productId: 1,
      name: "Qirollik Tug'ilgan Kun Torti",
      image: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      unitPrice: 185000,
      quantity: 1,
    },
  ]);
  const [ordersList, setOrdersList] = useState<OrderEntry[]>([
    {
      id: "init-ord-1",
      orderNumber: "#SW-92814",
      summary: "Qirollik Tug'ilgan Kun Torti (1 dona)",
      totalAmount: 185000,
      status: "Yetkazilmoqda",
      dateLabel: "Bugun, 14:30",
      image: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
      deliveryAddress: "Toshkent sh., Amir Temur ko'chasi 15-uy",
      paymentMethod: "Payme",
      items: [
        {
          name: "Qirollik Tug'ilgan Kun Torti",
          quantity: 1,
          unitPrice: 185000,
          image: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
        },
      ],
    },
    {
      id: "init-ord-2",
      orderNumber: "#SW-91402",
      summary: "Eksklyuziv Shokolad To'plami (1 dona), Milliy Paxlava (1 dona)",
      totalAmount: 240000,
      status: "Yetkazildi",
      dateLabel: "Kecha, 18:15",
      image: "/src/assets/images/product_chocolates_1796101392911.jpg",
      deliveryAddress: "Toshkent sh., Amir Temur ko'chasi 15-uy",
      paymentMethod: "Uzcard / Humo",
      items: [
        {
          name: "Eksklyuziv Shokolad To'plami",
          quantity: 1,
          unitPrice: 145000,
          image: "/src/assets/images/product_chocolates_1796101392911.jpg",
        },
        {
          name: "Milliy Paxlava va Pishiriqlar",
          quantity: 1,
          unitPrice: 95000,
          image: "/src/assets/images/product_traditional_baklava_1796101393499.jpg",
        },
      ],
    },
  ]);
  const [favorites, setFavorites] = useState<{ [key: string]: boolean }>({
    "1": true,
    "4": true,
  });
  const [favCategory, setFavCategory] = useState<string>("Barchasi");
  const [favSort, setFavSort] = useState<"default" | "price_asc" | "price_desc" | "rating">("default");
  const [favOccasionTags, setFavOccasionTags] = useState<{ [key: string]: string }>({
    "1": "Tug'ilgan kun",
    "4": "VIP sovg'a",
  });
  const [expandedFavId, setExpandedFavId] = useState<string | null>("1");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<string>("Barchasi");
  const [orderFilter, setOrderFilter] = useState<"all" | "active" | "done">("all");
  const [showAddressModal, setShowAddressModal] = useState<boolean>(false);
  const [showPromoModal, setShowPromoModal] = useState<boolean>(false);
  const [showTelegramAuthModal, setShowTelegramAuthModal] = useState<boolean>(false);
  const [showEditProfileModal, setShowEditProfileModal] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // Auth & Profile state (session token stored only in React memory)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [isTelegramVerified, setIsTelegramVerified] = useState<boolean>(false);
  const [telegramUsername, setTelegramUsername] = useState<string | null>(null);
  const [botUsername, setBotUsername] = useState<string | null>(null);
  const [telegramAuthSession, setTelegramAuthSession] = useState<TelegramAuthSessionUI | null>(null);
  const [telegramAuthPhoneInput, setTelegramAuthPhoneInput] = useState<string>("");
  const [isCreatingAuthCode, setIsCreatingAuthCode] = useState<boolean>(false);

  const [userName, setUserName] = useState<string>("Sardorbek");
  const [userPhone, setUserPhone] = useState<string>("+998 90 123 45 67");
  const [userAddress, setUserAddress] = useState<string>("Toshkent sh., Amir Temur ko'chasi 15-uy");
  const [userBirthDate, setUserBirthDate] = useState<string>("14-May");
  const [favoriteFlavor, setFavoriteFlavor] = useState<string>("Belgiya shokoladi & Qulupnay");
  const [paymentMethod, setPaymentMethod] = useState<string>("Payme");
  const [notifyOrders, setNotifyOrders] = useState<boolean>(true);
  const [notifyPromos, setNotifyPromos] = useState<boolean>(true);
  const [useBonusInCart, setUseBonusInCart] = useState<boolean>(false);
  const [userAvatar, setUserAvatar] = useState<string>("/src/assets/images/product_cake_birthday_1796101392891.jpg");
  const [bonusCoins, setBonusCoins] = useState<number>(45000);
  const [promoCodeInput, setPromoCodeInput] = useState<string>("");
  const [isUploadingAvatar, setIsUploadingAvatar] = useState<boolean>(false);

  const [editNameInput, setEditNameInput] = useState<string>("Sardorbek");
  const [editPhoneInput, setEditPhoneInput] = useState<string>("+998 90 123 45 67");
  const [editAddressInput, setEditAddressInput] = useState<string>("Toshkent sh., Amir Temur ko'chasi 15-uy");
  const [editBirthInput, setEditBirthInput] = useState<string>("14-May");
  const [editFlavorInput, setEditFlavorInput] = useState<string>("Belgiya shokoladi & Qulupnay");

  // AI Cake Builder state
  const [cakeFlavor, setCakeFlavor] = useState<string>("Shokoladli");
  const [cakeSize, setCakeSize] = useState<string>("1.5 kg");
  const [cakeTopping, setCakeTopping] = useState<string>("Mevali va Oltin");
  const [customCakeImageUrl, setCustomCakeImageUrl] = useState<string | null>(null);
  const [isUploadingCakePhoto, setIsUploadingCakePhoto] = useState<boolean>(false);
  const [customCakeCreated, setCustomCakeCreated] = useState<boolean>(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const cakePhotoInputRef = useRef<HTMLInputElement | null>(null);

  const cartCount = cartItemsList.reduce((acc, item) => acc + item.quantity, 0);
  const cartSubtotal = cartItemsList.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const deliveryFee = cartSubtotal === 0 || cartSubtotal >= 200000 ? 0 : 15000;
  const appliedBonus = useBonusInCart ? Math.min(bonusCoins, Math.floor(cartSubtotal * 0.5)) : 0;
  const cartTotal = Math.max(0, cartSubtotal + deliveryFee - appliedBonus);

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  };

  const applyAuthenticatedUser = (user: any, token?: string) => {
    if (token) setAuthToken(token);
    if (!user) return;
    setIsTelegramVerified(true);
    if (user.firstName) setUserName(user.firstName);
    if (user.phone) setUserPhone(user.phone);
    if (user.address) setUserAddress(user.address);
    if (user.photoUrl) setUserAvatar(user.photoUrl);
    if (user.telegramUsername) setTelegramUsername(user.telegramUsername);
    if (typeof user.bonusCoins === "number") setBonusCoins(user.bonusCoins);
  };

  const fetchBootstrap = async (tokenOverride?: string | null) => {
    try {
      const headers: Record<string, string> = {};
      const activeToken = tokenOverride ?? authToken;
      if (activeToken) {
        headers.Authorization = `Bearer ${activeToken}`;
      }
      const res = await fetch("/api/bootstrap", { headers });
      if (!res.ok) return;
      const data = await res.json();
      if (data.botUsername) setBotUsername(data.botUsername);

      if (Array.isArray(data.products) && data.products.length > 0) {
        const mappedProducts: Product[] = data.products.map((p: any) => ({
          id: String(p.id),
          name: p.name,
          category: p.category,
          price: Number(p.price),
          rating: Number(p.rating || 4.9),
          image: p.imageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg",
          seller: p.seller,
        }));
        setProductsList(mappedProducts);
      }

      if (data.user) {
        applyAuthenticatedUser(data.user);
      }

      if (Array.isArray(data.favoriteProductIds)) {
        const nextFavs: { [key: string]: boolean } = {};
        data.favoriteProductIds.forEach((pid: number) => {
          nextFavs[String(pid)] = true;
        });
        setFavorites(nextFavs);
      }

      if (Array.isArray(data.orders) && data.orders.length > 0) {
        setOrdersList(
          data.orders.map((o: any) => {
            const parsedItems = Array.isArray(o.itemsJson) ? o.itemsJson : [];
            return {
              id: String(o.id),
              orderNumber: o.orderNumber,
              summary: parsedItems.length
                ? parsedItems.map((i: any) => `${i.name} (${i.quantity})`).join(", ")
                : "Buyurtma",
              totalAmount: Number(o.totalAmount || 0),
              status:
                o.status === "delivering"
                  ? "Yetkazilmoqda"
                  : o.status === "delivered"
                  ? "Yetkazildi"
                  : o.status,
              dateLabel: o.createdAt
                ? new Date(o.createdAt).toLocaleDateString("uz-UZ")
                : "Bugun",
              image: "/src/assets/images/product_cake_birthday_1796101392891.jpg",
              deliveryAddress: o.deliveryAddress || userAddress,
              paymentMethod,
              items: parsedItems.map((i: any) => ({
                name: String(i.name || "Shirinlik"),
                quantity: Number(i.quantity || 1),
                unitPrice: Number(i.unitPrice || 0),
              })),
            };
          })
        );
      }
    } catch {
      // Keep graceful local UI fallback if backend env vars are not yet added
    }
  };

  useEffect(() => {
    const tg = window.Telegram?.WebApp;
    if (tg) {
      try {
        tg.ready();
        tg.expand();
      } catch {
        // Ignore non-Telegram environments
      }
    }

    const init = async () => {
      if (tg?.initData) {
        try {
          const authRes = await fetch("/api/auth/telegram-webapp", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ initData: tg.initData }),
          });
          if (authRes.ok) {
            const authData = await authRes.json();
            applyAuthenticatedUser(authData.user, authData.token);
            await fetchBootstrap(authData.token);
            return;
          }
        } catch {
          // Fall through to standard bootstrap
        }
      }
      await fetchBootstrap(null);
    };

    init();
  }, []);

  useEffect(() => {
    if (!showTelegramAuthModal || !telegramAuthSession?.sessionToken) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(
          `/api/auth/telegram-code/status?sessionToken=${encodeURIComponent(
            telegramAuthSession.sessionToken
          )}`
        );
        if (!res.ok) return;
        const data = await res.json();
        if (data.status === "verified" && data.token && data.user) {
          applyAuthenticatedUser(data.user, data.token);
          setShowTelegramAuthModal(false);
          setTelegramAuthSession(null);
          showToastMsg("Telegram orqali muvaffaqiyatli kirdingiz!");
          await fetchBootstrap(data.token);
        }
      } catch {
        // Retry on next interval
      }
    }, 2500);
    return () => clearInterval(timer);
  }, [showTelegramAuthModal, telegramAuthSession]);

  const startTelegramAuthCode = async () => {
    setIsCreatingAuthCode(true);
    try {
      const res = await fetch("/api/auth/telegram-code/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: telegramAuthPhoneInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        showToastMsg(data.error || "Kod yaratish uchun Neon bazani ulang");
        return;
      }
      setTelegramAuthSession({
        code: data.code,
        sessionToken: data.sessionToken,
        deepLink: data.deepLink,
        botUsername: data.botUsername,
      });
    } catch {
      showToastMsg("Server bilan bog'lanishda xatolik");
    } finally {
      setIsCreatingAuthCode(false);
    }
  };

  const handleBlobFileUpload = async (
    file: File,
    purpose: "avatar" | "custom_cake"
  ) => {
    if (!file.type.startsWith("image/")) {
      showToastMsg("Faqat rasm fayli tanlang");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToastMsg("Rasm hajmi 5 MB dan oshmasligi kerak");
      return;
    }

    if (purpose === "avatar") setIsUploadingAvatar(true);
    else setIsUploadingCakePhoto(true);

    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("Faylni o'qib bo'lmadi"));
        reader.readAsDataURL(file);
      });

      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (authToken) {
        headers.Authorization = `Bearer ${authToken}`;
      }

      const res = await fetch("/api/blob/upload", {
        method: "POST",
        headers,
        body: JSON.stringify({
          dataBase64,
          contentType: file.type,
          originalName: file.name,
          purpose,
        }),
      });
      const data = await res.json();

      if (!res.ok) {
        showToastMsg(data.error || "Blob yuklashda xatolik");
        return;
      }

      if (purpose === "avatar") {
        setUserAvatar(data.url);
        showToastMsg("Profil rasmi Blob bazasiga saqlandi!");
      } else {
        setCustomCakeImageUrl(data.url);
        showToastMsg("Tort rasmi Blob bazasiga yuklandi!");
      }
    } catch {
      showToastMsg("Rasm yuklashda xatolik yuz berdi");
    } finally {
      if (purpose === "avatar") setIsUploadingAvatar(false);
      else setIsUploadingCakePhoto(false);
    }
  };

  const toggleFavorite = async (id: string) => {
    setFavorites((prev) => {
      const next = !prev[id];
      showToastMsg(next ? "Sevimlilarga qo'shildi" : "Sevimlilardan olib tashlandi");
      return { ...prev, [id]: next };
    });

    if (authToken && /^\d+$/.test(id)) {
      try {
        await fetch("/api/favorites/toggle", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ productId: Number(id) }),
        });
      } catch {
        // Keep optimistic UI state
      }
    }
  };

  const addToCart = async (
    productName: string,
    unitPrice = 145000,
    image = "/src/assets/images/product_chocolates_1796101392911.jpg",
    productId?: string
  ) => {
    setCartItemsList((prev) => {
      const idx = prev.findIndex((i) => i.name === productName);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
        return copy;
      }
      return [
        ...prev,
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          productId: productId && /^\d+$/.test(productId) ? Number(productId) : null,
          name: productName,
          image,
          unitPrice,
          quantity: 1,
        },
      ];
    });
    showToastMsg(`"${productName}" savatchaga qo'shildi!`);

    if (authToken) {
      try {
        await fetch("/api/cart/add", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            productId: productId && /^\d+$/.test(productId) ? Number(productId) : null,
            customTitle: productName,
            unitPrice,
          }),
        });
      } catch {
        // Keep optimistic UI state
      }
    }
  };

  const updateCartQuantity = async (itemId: string, delta: number) => {
    const target = cartItemsList.find((i) => i.id === itemId);
    if (!target) return;
    const nextQty = target.quantity + delta;

    setCartItemsList((prev) =>
      nextQty <= 0
        ? prev.filter((i) => i.id !== itemId)
        : prev.map((i) => (i.id === itemId ? { ...i, quantity: nextQty } : i))
    );

    if (nextQty <= 0) {
      showToastMsg(`"${target.name}" savatchadan olib tashlandi`);
    }

    if (authToken) {
      try {
        await fetch("/api/cart/update", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            productId: target.productId ?? null,
            customTitle: target.name,
            quantity: Math.max(0, nextQty),
          }),
        });
      } catch {
        // Keep optimistic UI state
      }
    }
  };

  const removeCartItem = async (itemId: string) => {
    const target = cartItemsList.find((i) => i.id === itemId);
    if (!target) return;
    await updateCartQuantity(itemId, -target.quantity);
  };

  const handleReorder = (ord: OrderEntry) => {
    if (!ord.items || !ord.items.length) {
      addToCart(ord.summary, ord.totalAmount, ord.image);
      setActiveTab("cart");
      return;
    }
    setCartItemsList((prev) => {
      const updated = [...prev];
      ord.items.forEach((ordItem) => {
        const idx = updated.findIndex((c) => c.name === ordItem.name);
        if (idx >= 0) {
          updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + ordItem.quantity };
        } else {
          updated.push({
            id: `re-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            name: ordItem.name,
            image: ordItem.image || ord.image,
            unitPrice: ordItem.unitPrice,
            quantity: ordItem.quantity,
          });
        }
      });
      return updated;
    });
    showToastMsg(`${ord.orderNumber} mahsulotlari savatchaga qayta qo'shildi!`);
    setActiveTab("cart");
  };

  const openEditProfile = () => {
    setEditNameInput(userName);
    setEditPhoneInput(userPhone);
    setEditAddressInput(userAddress);
    setEditBirthInput(userBirthDate);
    setEditFlavorInput(favoriteFlavor);
    setShowEditProfileModal(true);
  };

  const saveProfileChanges = async () => {
    const nextName = editNameInput.trim() || userName;
    const nextPhone = editPhoneInput.trim() || userPhone;
    const nextAddress = editAddressInput.trim() || userAddress;
    const nextBirth = editBirthInput.trim() || userBirthDate;
    const nextFlavor = editFlavorInput.trim() || favoriteFlavor;

    setUserName(nextName);
    setUserPhone(nextPhone);
    setUserAddress(nextAddress);
    setUserBirthDate(nextBirth);
    setFavoriteFlavor(nextFlavor);

    if (authToken) {
      try {
        await fetch("/api/profile", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            firstName: nextName,
            phone: nextPhone,
            address: nextAddress,
          }),
        });
      } catch {
        // Keep local update
      }
    }

    setShowEditProfileModal(false);
    showToastMsg("Profil ma'lumotlari saqlandi!");
  };

  const handlePlaceOrder = async () => {
    if (!cartItemsList.length) {
      showToastMsg("Savatcha bo'sh");
      return;
    }

    const orderSummary = cartItemsList
      .map((i) => `${i.name} (${i.quantity} dona)`)
      .join(", ");
    const snapshotItems = cartItemsList.map((i) => ({
      name: i.name,
      quantity: i.quantity,
      unitPrice: i.unitPrice,
      image: i.image,
    }));
    const leadImage = cartItemsList[0]?.image || "/src/assets/images/product_cake_birthday_1796101392891.jpg";
    const finalTotal = cartTotal;

    if (appliedBonus > 0) {
      setBonusCoins((prev) => Math.max(0, prev - appliedBonus));
    } else {
      setBonusCoins((prev) => prev + Math.round(finalTotal * 0.05));
    }

    if (authToken) {
      try {
        const res = await fetch("/api/orders", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            deliveryAddress: userAddress,
            items: snapshotItems,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          if (data.order) {
            setOrdersList((prev) => [
              {
                id: String(data.order.id),
                orderNumber: data.order.orderNumber,
                summary: orderSummary,
                totalAmount: finalTotal,
                status: "Yetkazilmoqda",
                dateLabel: "Hozirgina",
                image: leadImage,
                deliveryAddress: userAddress,
                paymentMethod,
                items: snapshotItems,
              },
              ...prev,
            ]);
          }
        }
      } catch {
        // Fallback local record below
      }
    } else {
      setOrdersList((prev) => [
        {
          id: `local-${Date.now()}`,
          orderNumber: `#SW-${Math.floor(10000 + Math.random() * 89999)}`,
          summary: orderSummary,
          totalAmount: finalTotal,
          status: "Yetkazilmoqda",
          dateLabel: "Hozirgina",
          image: leadImage,
          deliveryAddress: userAddress,
          paymentMethod,
          items: snapshotItems,
        },
        ...prev,
      ]);
    }

    showToastMsg("Buyurtma muvaffaqiyatli rasmiylashtirildi!");
    setCartItemsList([]);
    setUseBonusInCart(false);
    setActiveTab("orders");
  };

  const filteredProducts = productsList.filter((p) => {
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

        {/* Address Modal */}
        {showAddressModal && (
          <div className="absolute inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white w-full rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-black text-gray-900">Yetkazib berish manzili</h3>
                </div>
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
                  onClick={async () => {
                    if (authToken) {
                      try {
                        await fetch("/api/profile", {
                          method: "PATCH",
                          headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${authToken}`,
                          },
                          body: JSON.stringify({ address: userAddress }),
                        });
                      } catch {
                        // Ignore
                      }
                    }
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

        {/* Edit Profile Modal */}
        {showEditProfileModal && (
          <div className="absolute inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white w-full rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100 max-h-[85%] overflow-y-auto no-scrollbar">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-amber-50 text-[#6F3A17] flex items-center justify-center border border-amber-200">
                    <Pencil className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-black text-gray-900">Profilni tahrirlash</h3>
                </div>
                <button
                  onClick={() => setShowEditProfileModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">To'liq ism</label>
                  <input
                    type="text"
                    value={editNameInput}
                    onChange={(e) => setEditNameInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Telefon raqam</label>
                  <input
                    type="tel"
                    value={editPhoneInput}
                    onChange={(e) => setEditPhoneInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-gray-700 mb-1">Asosiy manzil</label>
                  <input
                    type="text"
                    value={editAddressInput}
                    onChange={(e) => setEditAddressInput(e.target.value)}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Tug'ilgan kun</label>
                    <input
                      type="text"
                      value={editBirthInput}
                      onChange={(e) => setEditBirthInput(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">Sevimli ta'm</label>
                    <input
                      type="text"
                      value={editFlavorInput}
                      onChange={(e) => setEditFlavorInput(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-2.5 text-xs font-semibold"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={saveProfileChanges}
                  className="w-full mt-2 py-3 bg-[#6F3A17] hover:bg-[#5B2E10] text-white font-bold text-xs rounded-xl shadow-md transition cursor-pointer"
                >
                  O'zgarishlarni saqlash
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Promo Code Modal */}
        {showPromoModal && (
          <div className="absolute inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white w-full rounded-[30px] p-5 shadow-2xl animate-slideUp border border-amber-100">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                    <Ticket className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-black text-gray-900">Promokod kiritish</h3>
                </div>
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
                  onClick={async () => {
                    const code = promoCodeInput.trim();
                    setShowPromoModal(false);
                    if (!code) return;
                    if (authToken) {
                      try {
                        const res = await fetch("/api/profile/promo", {
                          method: "POST",
                          headers: {
                            "Content-Type": "application/json",
                            Authorization: `Bearer ${authToken}`,
                          },
                          body: JSON.stringify({ code }),
                        });
                        if (res.ok) {
                          const data = await res.json();
                          if (data.user?.bonusCoins) setBonusCoins(data.user.bonusCoins);
                          showToastMsg("Tabriklaymiz! 20,000 so'm bonus qo'shildi!");
                          return;
                        }
                      } catch {
                        // Fallback below
                      }
                    }
                    setBonusCoins((prev) => prev + 20000);
                    showToastMsg("Tabriklaymiz! 20,000 so'm bonus qo'shildi!");
                  }}
                  className="w-full py-3 bg-gradient-to-r from-amber-500 to-rose-500 text-white font-bold text-xs rounded-xl cursor-pointer"
                >
                  Promokodni Faollashtirish
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Telegram Special Numeric Auth Modal */}
        {showTelegramAuthModal && (
          <div className="absolute inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
            <div className="bg-white w-full rounded-[30px] p-5 shadow-2xl animate-slideUp border border-sky-100 max-h-[85%] overflow-y-auto no-scrollbar">
              <div className="flex justify-between items-center mb-4">
                <div className="flex items-center space-x-2">
                  <div className="w-8 h-8 rounded-xl bg-sky-500 text-white flex items-center justify-center">
                    <Send className="w-4 h-4" />
                  </div>
                  <h3 className="text-base font-black text-gray-900">Telegram orqali kirish</h3>
                </div>
                <button
                  onClick={() => setShowTelegramAuthModal(false)}
                  aria-label="Yopish"
                  className="w-8 h-8 rounded-full bg-gray-100 flex items-center justify-center text-gray-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {!telegramAuthSession ? (
                <div className="space-y-4">
                  <p className="text-xs text-gray-600 leading-relaxed">
                    Telefon raqamingizni kiriting va maxsus 6 xonali Telegram tasdiqlash kodini oling.
                  </p>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Telefon raqam</label>
                    <input
                      type="tel"
                      placeholder="+998 90 123 45 67"
                      value={telegramAuthPhoneInput}
                      onChange={(e) => setTelegramAuthPhoneInput(e.target.value)}
                      className="w-full bg-gray-50 border border-gray-200 rounded-xl p-3 text-xs font-semibold"
                    />
                  </div>
                  <button
                    onClick={startTelegramAuthCode}
                    disabled={isCreatingAuthCode}
                    className="w-full py-3.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-2xl shadow-md transition cursor-pointer disabled:opacity-60"
                  >
                    {isCreatingAuthCode ? "Kod yaratilmoqda..." : "Maxsus 6 Xonali Kod Olish"}
                  </button>
                </div>
              ) : (
                <div className="space-y-4 text-center">
                  <p className="text-xs text-gray-600">
                    Ushbu maxsus raqamni Telegram botga yuboring yoki pastdagi tugma orqali tasdiqlang:
                  </p>
                  <div className="flex items-center justify-center gap-2 bg-sky-50 border border-sky-200 rounded-2xl py-3.5 px-4">
                    <span className="text-2xl font-black tracking-[0.28em] text-sky-700 tabular-nums">
                      {telegramAuthSession.code}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(telegramAuthSession.code);
                        showToastMsg("Maxsus kod nusxalandi");
                      }}
                      aria-label="Kodni nusxalash"
                      className="w-8 h-8 rounded-xl bg-white text-sky-600 border border-sky-200 flex items-center justify-center cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {telegramAuthSession.deepLink && (
                    <a
                      href={telegramAuthSession.deepLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full py-3.5 bg-sky-500 hover:bg-sky-600 text-white font-bold text-xs rounded-2xl shadow-md flex items-center justify-center gap-2 transition"
                    >
                      <Send className="w-4 h-4" />
                      <span>Telegram Botda Tasdiqlash</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}

                  <p className="text-[11px] text-gray-400">
                    Telegram botda tasdiqlashingiz bilan avtomatik kirilasiz...
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Pinned Top Header Section (Always Fixed) */}
        <header
          className={`shrink-0 bg-[#5B2E10] text-white header-curve shadow-[0_12px_28px_-6px_rgba(77,36,9,0.35)] relative z-20 overflow-hidden ${
            isCompactHeight ? "pb-3.5" : "pb-4"
          }`}
        >
          <img
            src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
            alt=""
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover opacity-25 mix-blend-luminosity pointer-events-none"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[#4D2409]/70 via-[#5B2E10]/65 to-[#4D2409]/85 pointer-events-none"></div>
          <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-amber-100/20 to-transparent pointer-events-none"></div>

          {/* Top Header Content Directly Over Cocoa Background */}
          <div className="relative z-10 px-4 sm:px-6 pt-[max(0.75rem,env(safe-area-inset-top))] sm:pt-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex flex-col items-start">
                <button
                  type="button"
                  onClick={() => setActiveTab("home")}
                  aria-label="SweetMarket bosh sahifa"
                  className="active:scale-95 transition cursor-pointer shrink-0 flex items-center"
                >
                  <img
                    src="/assets/aistudio/sweetmarket_logo_navbar.png"
                    alt="SweetMarket - Shirinliklar dunyosi"
                    referrerPolicy="no-referrer"
                    className="h-9 sm:h-10 w-auto max-w-[185px] sm:max-w-[215px] object-contain drop-shadow-[0_2px_8px_rgba(0,0,0,0.45)]"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => setShowAddressModal(true)}
                  className="mt-1 inline-flex items-center gap-1 text-left hover:opacity-85 transition cursor-pointer max-w-full"
                >
                  <MapPin className="w-3 h-3 text-[#F5C29A] shrink-0" />
                  <span className="text-[11px] font-semibold text-amber-100/90 truncate">
                    {userAddress}
                  </span>
                </button>
              </div>

              {/* Top Icons: Buyurtmalarim & Sevimlilar */}
              <div className="flex items-center space-x-1.5 shrink-0 pt-0.5">
                <button
                  onClick={() => setActiveTab(activeTab === "orders" ? "home" : "orders")}
                  aria-label="Buyurtmalarim"
                  className={`px-2.5 sm:px-3 h-9 rounded-2xl active:scale-95 transition flex items-center space-x-1.5 backdrop-blur-md border shadow-xs cursor-pointer ${
                    activeTab === "orders"
                      ? "bg-white text-[#5B2E10] border-white"
                      : "bg-white/15 hover:bg-white/25 text-white border-white/15"
                  }`}
                >
                  <Package className={`w-3.5 h-3.5 shrink-0 ${activeTab === "orders" ? "text-[#5B2E10]" : "text-amber-200"}`} />
                  <span className="text-[11px] font-bold whitespace-nowrap">Buyurtmalar</span>
                  {ordersList.some((o) => o.status !== "Yetkazildi") && (
                    <span className="w-1.5 h-1.5 rounded-full bg-amber-300 shrink-0" />
                  )}
                </button>
                <button
                  onClick={() => setActiveTab(activeTab === "favorites" ? "home" : "favorites")}
                  aria-label="Sevimlilar"
                  className={`relative w-9 h-9 rounded-2xl active:scale-95 transition flex items-center justify-center backdrop-blur-md border shadow-xs cursor-pointer shrink-0 ${
                    activeTab === "favorites"
                      ? "bg-white text-[#5B2E10] border-white"
                      : "bg-white/15 hover:bg-white/25 text-white border-white/15"
                  }`}
                >
                  <Bookmark
                    className={`w-4 h-4 ${
                      activeTab === "favorites" ? "fill-[#5B2E10] text-[#5B2E10]" : "fill-amber-200/90 text-amber-200"
                    }`}
                  />
                  {Object.values(favorites).filter(Boolean).length > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-amber-400 text-[#4D2409] text-[9px] font-black flex items-center justify-center shadow-xs tabular-nums">
                      {Object.values(favorites).filter(Boolean).length}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Modern Search Bar Frame */}
            <div className="relative z-10 mt-2.5">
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
          </div>
        </header>

        {/* Scrollable Middle Content Layer */}
        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-y-contain no-scrollbar pb-5">

          {/* TAB CONTENT: HOME vs SEARCH vs AI CAKE vs PROFILE */}
          {activeTab === "home" && (
            <div className="px-5 pt-4 space-y-6">
              
              {/* Special Offers Section - Compact, Glossy & Live Liquid Droplet */}
              <section>
                <div className="flex justify-between items-center mb-2 px-0.5">
                  <h2 className="text-[16px] font-extrabold text-gray-900 tracking-tight">Maxsus Takliflar</h2>
                </div>

                <div className="animate-droplet-live bg-[#3D1C07] p-3.5 relative overflow-hidden shadow-[0_12px_26px_-6px_rgba(77,36,9,0.48)] border-2 border-amber-200/55 ring-1 ring-white/30 flex items-center justify-between group">
                  {/* Full-bleed Background Image */}
                  <img
                    src="/src/assets/images/product_chocolates_1796101392911.jpg"
                    alt="Bayramona Shokolad"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-110 transition duration-500 pointer-events-none"
                  />
                  {/* Cocoa Gradient Overlay for Crisp Contrast */}
                  <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/78 to-[#3D1C07]/30 pointer-events-none"></div>
                  {/* Liquid Droplet Specular Top Highlight */}
                  <div className="absolute inset-x-3 top-1 h-2.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  {/* Continuous Glossy Shine Sweep */}
                  <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/40 to-transparent pointer-events-none"></div>

                  <div className="relative z-10 max-w-[75%] flex flex-col items-start">
                    <span className="bg-amber-300/90 text-[#4D2409] text-[9px] font-extrabold px-2 py-0.5 rounded-full mb-1 shadow-xs">
                      Chegirma -40%
                    </span>
                    <h3 className="text-xs font-black text-white drop-shadow-xs">Bayramona Shokolad</h3>
                    <p className="text-[10px] text-amber-100/90 mb-2">Faqat bugun buyurtma bering!</p>
                    <button
                      onClick={() =>
                        addToCart(
                          "Bayramona Shokolad",
                          145000,
                          "/src/assets/images/product_chocolates_1796101392911.jpg",
                          "2"
                        )
                      }
                      className="bg-white text-[#5B2E10] text-[10px] font-extrabold px-3.5 py-1.5 rounded-full shadow-sm hover:bg-amber-50 active:scale-95 transition cursor-pointer"
                    >
                      Buyurtma
                    </button>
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
                  ].map((cat, idx) => (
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
                      <div
                        style={{ animationDelay: `${idx * 350}ms` }}
                        className={`animate-droplet-live relative w-full aspect-square max-w-[72px] overflow-hidden shadow-md group-hover:shadow-lg transition-all transform group-active:scale-90 border-2 ${
                          selectedCategory === cat.name ? "border-[#6F3A17] ring-2 ring-[#6F3A17]/30" : "border-white/90"
                        }`}
                      >
                        <img src={cat.img} alt={cat.name} referrerPolicy="no-referrer" className="w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-300" />
                        <div className="absolute inset-x-2 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/45 to-transparent pointer-events-none"></div>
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
                  {filteredProducts.map((p, idx) => (
                    <article
                      key={p.id}
                      style={{ animationDelay: `${idx * 420}ms` }}
                      className="animate-droplet-live bg-[#3D1C07] p-3 min-h-[195px] relative overflow-hidden shadow-[0_12px_24px_-6px_rgba(77,36,9,0.4)] border-2 border-amber-200/50 ring-1 ring-white/25 flex flex-col justify-between group cursor-pointer"
                    >
                      <img
                        src={p.image}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-[#3D1C07]/45 to-[#240F03]/92 pointer-events-none"></div>
                      <div className="absolute inset-x-3 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                      <div
                        style={{ animationDelay: `${idx * 600}ms` }}
                        className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"
                      ></div>

                      <div className="relative z-10 flex items-center justify-between">
                        <div className="bg-white/85 backdrop-blur-md px-2 py-0.5 rounded-full flex items-center space-x-1 shadow-xs">
                          <Star className="w-3 h-3 text-amber-500 fill-amber-500" />
                          <span className="text-[11px] font-bold text-gray-900 tabular-nums">{p.rating}</span>
                        </div>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(p.id);
                          }}
                          aria-label="Sevimlilarga qo'shish"
                          className={`w-7 h-7 rounded-full backdrop-blur-md flex items-center justify-center shadow-xs cursor-pointer transition-colors ${
                            favorites[p.id]
                              ? "bg-amber-300 text-[#4D2409]"
                              : "bg-white/85 text-gray-600 hover:text-[#6F3A17]"
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${favorites[p.id] ? "fill-[#4D2409]" : ""}`} />
                        </button>
                      </div>

                      <div className="relative z-10 pt-8">
                        <h3 className="font-extrabold text-white text-[13.5px] leading-tight truncate drop-shadow-xs">{p.name}</h3>
                        <p className="text-[10.5px] text-amber-200/90 font-medium mt-0.5">{p.seller}</p>
                        <div className="flex items-center justify-between mt-2">
                          <span className="font-black text-amber-200 text-[13px] tabular-nums drop-shadow-xs">{p.price.toLocaleString()} so'm</span>
                          <button
                            onClick={() => addToCart(p.name, p.price, p.image, p.id)}
                            aria-label="Savatga qo'shish"
                            className="w-7 h-7 rounded-full bg-white text-[#5B2E10] flex items-center justify-center hover:bg-amber-50 active:scale-85 transition cursor-pointer shadow-sm"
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
                  {filteredProducts.map((p, idx) => (
                    <div
                      key={p.id}
                      style={{ animationDelay: `${idx * 380}ms` }}
                      className="animate-droplet-live bg-[#3D1C07] p-3 min-h-[180px] relative overflow-hidden border-2 border-amber-200/50 shadow-[0_10px_22px_-6px_rgba(77,36,9,0.38)] flex flex-col justify-between group"
                    >
                      <img
                        src={p.image}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none"
                      />
                      <div className="absolute inset-0 bg-gradient-to-b from-black/15 via-[#3D1C07]/55 to-[#240F03]/92 pointer-events-none"></div>
                      <div className="absolute inset-x-3 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                      <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                      <div className="relative z-10 flex justify-between items-center">
                        <span className="text-[10px] font-bold bg-white/85 text-[#5B2E10] px-2 py-0.5 rounded-full shadow-xs">{p.category}</span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleFavorite(p.id);
                          }}
                          aria-label="Sevimlilarga qo'shish"
                          className={`w-7 h-7 rounded-full backdrop-blur-md flex items-center justify-center shadow-xs cursor-pointer transition-colors ${
                            favorites[p.id]
                              ? "bg-amber-300 text-[#4D2409]"
                              : "bg-white/85 text-gray-600 hover:text-[#6F3A17]"
                          }`}
                        >
                          <Bookmark className={`w-3.5 h-3.5 ${favorites[p.id] ? "fill-[#4D2409]" : ""}`} />
                        </button>
                      </div>

                      <div className="relative z-10 pt-8">
                        <h4 className="font-extrabold text-xs truncate text-white">{p.name}</h4>
                        <p className="text-[10px] text-amber-200/85 font-medium">{p.seller}</p>
                        <p className="text-xs font-black text-amber-200 mt-1 tabular-nums">{p.price.toLocaleString()} so'm</p>
                        <button onClick={() => addToCart(p.name, p.price, p.image, p.id)} className="w-full mt-2 py-1.5 bg-white hover:bg-amber-50 text-[#5B2E10] text-xs font-extrabold rounded-xl transition cursor-pointer shadow-sm">
                          Savatga qo'shish
                        </button>
                      </div>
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
              <div className="animate-droplet-live relative overflow-hidden text-center bg-[#3D1C07] p-5 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.45)] group">
                <img
                  src="/src/assets/images/product_cake_birthday_1796101392891.jpg"
                  alt="AI Tort"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-[#291204]/78 via-[#4A220A]/78 to-[#291204]/90 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"></div>
                <div className="relative z-10">
                  <div className="w-12 h-12 rounded-2xl bg-white/90 backdrop-blur-md border border-amber-200/80 shadow-xs flex items-center justify-center mx-auto mb-2.5">
                    <BrainCircuit className="w-6 h-6 text-[#6F3A17]" />
                  </div>
                  <h2 className="text-lg font-black text-white">AI Orzuingizdagi Tortni Yarating</h2>
                  <p className="text-xs text-amber-100/90 mt-1">O'zingiz xohlagan ta'm va dizaynni tanlang, sun'iy intellekt tayyorlab beradi.</p>
                </div>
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

                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Tort namunasi rasmi (ixtiyoriy)</label>
                  <input
                    ref={cakePhotoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleBlobFileUpload(f, "custom_cake");
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => cakePhotoInputRef.current?.click()}
                    disabled={isUploadingCakePhoto}
                    className="w-full py-2.5 px-3 bg-amber-50/70 hover:bg-amber-100/70 border border-dashed border-amber-300 rounded-xl text-xs font-bold text-[#6F3A17] flex items-center justify-center gap-2 cursor-pointer transition disabled:opacity-60"
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>
                      {isUploadingCakePhoto
                        ? "Blob bazasiga yuklanmoqda..."
                        : customCakeImageUrl
                        ? "Boshqa rasm yuklash"
                        : "Namuna rasm yuklash"}
                    </span>
                  </button>
                  {customCakeImageUrl && (
                    <div className="mt-2 relative rounded-xl overflow-hidden border border-amber-200 h-24">
                      <img src={customCakeImageUrl} alt="Tort namunasi" referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>

                <button
                  onClick={async () => {
                    setCustomCakeCreated(true);
                    try {
                      await fetch("/api/ai-cakes", {
                        method: "POST",
                        headers: {
                          "Content-Type": "application/json",
                          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
                        },
                        body: JSON.stringify({
                          flavor: cakeFlavor,
                          size: cakeSize,
                          topping: cakeTopping,
                          imageUrl: customCakeImageUrl,
                        }),
                      });
                    } catch {
                      // Graceful fallback
                    }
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
                  <button
                    onClick={() =>
                      addToCart(
                        `Maxsus AI Tort (${cakeFlavor})`,
                        210000,
                        customCakeImageUrl || "/src/assets/images/product_cake_birthday_1796101392891.jpg"
                      )
                    }
                    className="px-4 py-2 bg-emerald-600 text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Savatchaga Qo'shish (210,000 so'm)
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "cart" && (
            <div className="px-4 sm:px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Cocoa Glass Savat Hero Banner */}
              <div className="animate-droplet-live relative overflow-hidden bg-[#3D1C07] p-4 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.42)] flex items-center justify-between">
                <img
                  src="/src/assets/images/product_gift_basket_1796101393052.jpg"
                  alt="Savatcha"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/80 to-[#3D1C07]/55 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                <div className="relative z-10 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/95 text-[#5B2E10] flex items-center justify-center shadow-sm shrink-0">
                    <ShoppingBag className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-white leading-tight">Savatchangiz</h2>
                    <p className="text-[11px] text-amber-200/90 font-medium">
                      {cartCount > 0 ? `${cartCount} ta shirinlik tanlangan` : "Hozircha bo'sh"}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab("search")}
                  className="relative z-10 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold border border-white/25 backdrop-blur-md transition cursor-pointer shrink-0"
                >
                  + Qo'shish
                </button>
              </div>

              {cartItemsList.length > 0 ? (
                <>
                  {/* Cart Item Cards */}
                  <div className="space-y-3">
                    {cartItemsList.map((item) => (
                      <div
                        key={item.id}
                        className="bg-white rounded-[24px] p-3 border border-[#EADBC9] shadow-[0_6px_18px_-6px_rgba(77,36,9,0.12)] flex items-center gap-3"
                      >
                        <img
                          src={item.image}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-16 rounded-2xl object-cover shrink-0 border border-amber-100"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-extrabold text-xs text-gray-900 leading-snug truncate">
                              {item.name}
                            </h3>
                            <button
                              type="button"
                              onClick={() => removeCartItem(item.id)}
                              aria-label="O'chirish"
                              className="w-7 h-7 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <p className="text-[11px] text-gray-500 font-medium mt-0.5 tabular-nums">
                            {item.unitPrice.toLocaleString()} so'm / dona
                          </p>
                          <div className="flex items-center justify-between mt-2">
                            <div className="inline-flex items-center bg-[#FAF4EE] border border-[#E7D5C3] rounded-xl p-0.5">
                              <button
                                type="button"
                                onClick={() => updateCartQuantity(item.id, -1)}
                                aria-label="Kamaytirish"
                                className="w-6 h-6 rounded-lg bg-white text-[#5B2E10] flex items-center justify-center shadow-2xs hover:bg-amber-50 transition cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="px-2.5 text-xs font-extrabold text-[#5B2E10] tabular-nums">
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateCartQuantity(item.id, 1)}
                                aria-label="Ko'paytirish"
                                className="w-6 h-6 rounded-lg bg-[#6F3A17] text-white flex items-center justify-center shadow-2xs hover:bg-[#5B2E10] transition cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="font-black text-xs text-[#5B2E10] tabular-nums">
                              {(item.unitPrice * item.quantity).toLocaleString()} so'm
                            </span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Delivery Address & Payment Quick Card */}
                  <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                          <MapPin className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">Yetkazib berish manzili</p>
                          <p className="text-xs font-bold text-gray-800 truncate">{userAddress}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowAddressModal(true)}
                        className="text-[11px] font-extrabold text-[#6F3A17] bg-amber-50 hover:bg-amber-100 px-2.5 py-1 rounded-xl shrink-0 cursor-pointer transition"
                      >
                        O'zgartirish
                      </button>
                    </div>

                    <div className="border-t border-gray-100 pt-3">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-2">To'lov usuli</p>
                      <div className="grid grid-cols-2 gap-2">
                        {["Payme", "Click", "Uzcard / Humo", "Naqd pul"].map((method) => (
                          <button
                            key={method}
                            type="button"
                            onClick={() => setPaymentMethod(method)}
                            className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                              paymentMethod === method
                                ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                                : "bg-[#FAF8F5] text-gray-700 border-[#E7D5C3] hover:bg-amber-50"
                            }`}
                          >
                            {method === "Naqd pul" ? (
                              <Banknote className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <CreditCard className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span className="truncate">{method}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    {bonusCoins > 0 && (
                      <div className="border-t border-gray-100 pt-3 flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                            <Gift className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="text-xs font-bold text-gray-800">Bonuslardan foydalanish</p>
                            <p className="text-[10px] text-gray-500 tabular-nums">
                              Mavjud: {bonusCoins.toLocaleString()} so'm
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setUseBonusInCart((v) => !v)}
                          aria-label="Bonusdan foydalanish"
                          className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                            useBonusInCart ? "bg-[#6F3A17]" : "bg-gray-200"
                          }`}
                        >
                          <div
                            className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                              useBonusInCart ? "translate-x-5" : "translate-x-0"
                            }`}
                          />
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Checkout Breakdown Card */}
                  <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-sm space-y-2.5">
                    <div className="flex justify-between text-xs text-gray-600 font-medium">
                      <span>Mahsulotlar ({cartCount} dona)</span>
                      <span className="font-bold text-gray-900 tabular-nums">{cartSubtotal.toLocaleString()} so'm</span>
                    </div>
                    <div className="flex justify-between text-xs text-gray-600 font-medium">
                      <span>Yetkazib berish</span>
                      <span className={`font-bold tabular-nums ${deliveryFee === 0 ? "text-emerald-600" : "text-gray-900"}`}>
                        {deliveryFee === 0 ? "Bepul" : `${deliveryFee.toLocaleString()} so'm`}
                      </span>
                    </div>
                    {appliedBonus > 0 && (
                      <div className="flex justify-between text-xs text-amber-700 font-semibold">
                        <span>Bonus chegirmasi</span>
                        <span className="tabular-nums">-{appliedBonus.toLocaleString()} so'm</span>
                      </div>
                    )}
                    <div className="border-t border-dashed border-gray-200 pt-2.5 flex justify-between items-center">
                      <span className="text-sm font-extrabold text-gray-900">Jami to'lov:</span>
                      <span className="text-lg font-black text-[#5B2E10] tabular-nums">{cartTotal.toLocaleString()} so'm</span>
                    </div>

                    <button
                      type="button"
                      onClick={handlePlaceOrder}
                      className="w-full mt-2 bg-gradient-to-r from-[#5B2E10] to-[#7B4018] text-white py-3.5 rounded-2xl font-extrabold text-xs shadow-lg hover:brightness-105 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-2"
                    >
                      <ShoppingBag className="w-4 h-4" />
                      <span>Buyurtma Berish</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </div>
                </>
              ) : (
                <div className="bg-white rounded-[28px] p-7 border border-[#EADBC9] text-center shadow-xs space-y-3">
                  <div className="w-14 h-14 rounded-2xl bg-amber-50 text-[#6F3A17] flex items-center justify-center mx-auto border border-amber-200">
                    <ShoppingBag className="w-7 h-7" />
                  </div>
                  <h3 className="text-sm font-black text-gray-900">Savatchangiz hozircha bo'sh</h3>
                  <p className="text-xs text-gray-500 leading-relaxed">
                    Katalogdan mazali tortlar, shokoladlar yoki sovg'a to'plamlarini tanlang.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab("search")}
                    className="px-5 py-2.5 bg-[#6F3A17] text-white text-xs font-bold rounded-2xl shadow-sm hover:bg-[#5B2E10] transition cursor-pointer inline-flex items-center gap-2"
                  >
                    <span>Katalogga o'tish</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === "orders" && (
            <div className="px-4 sm:px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Cocoa Glass Orders Hero Banner */}
              <div className="animate-droplet-live relative overflow-hidden bg-[#3D1C07] p-4 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.42)] flex items-center justify-between">
                <img
                  src="/src/assets/images/product_cake_birthday_1796101392891.jpg"
                  alt="Buyurtmalarim"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/80 to-[#3D1C07]/55 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                <div className="relative z-10 flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-white/95 text-[#5B2E10] flex items-center justify-center shadow-sm shrink-0">
                    <Package className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-black text-white leading-tight">Buyurtmalarim</h2>
                    <p className="text-[11px] text-amber-200/90 font-medium">
                      Jami {ordersList.length} ta · {ordersList.filter((o) => o.status !== "Yetkazildi").length} ta faol
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveTab("home")}
                  className="relative z-10 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold border border-white/25 backdrop-blur-md transition cursor-pointer inline-flex items-center gap-1 shrink-0"
                >
                  <ArrowLeft className="w-3 h-3" />
                  <span>Asosiy</span>
                </button>
              </div>

              {/* Filter Tabs */}
              <div className="flex items-center gap-2">
                {[
                  { id: "all", label: "Barchasi" },
                  { id: "active", label: "Faol" },
                  { id: "done", label: "Yetkazilgan" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setOrderFilter(tab.id as "all" | "active" | "done")}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition cursor-pointer ${
                      orderFilter === tab.id
                        ? "bg-[#5B2E10] text-white shadow-xs"
                        : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Orders List */}
              <div className="space-y-3.5">
                {ordersList
                  .filter((ord) => {
                    if (orderFilter === "active") return ord.status !== "Yetkazildi";
                    if (orderFilter === "done") return ord.status === "Yetkazildi";
                    return true;
                  })
                  .map((ord) => {
                    const isDone = ord.status === "Yetkazildi";
                    return (
                      <div
                        key={ord.id}
                        className="bg-white rounded-[26px] p-4 border border-[#EADBC9] shadow-[0_8px_20px_-8px_rgba(77,36,9,0.16)] space-y-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-sm text-[#5B2E10] tabular-nums">{ord.orderNumber}</span>
                            <span className="text-[11px] text-gray-400 font-medium">{ord.dateLabel}</span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-[10px] font-extrabold px-2.5 py-1 rounded-full ${
                              isDone
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                : "bg-amber-50 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {isDone ? <CheckCircle2 className="w-3 h-3" /> : <Truck className="w-3 h-3" />}
                            <span>{ord.status}</span>
                          </span>
                        </div>

                        <div className="flex items-center gap-3">
                          <img
                            src={ord.image}
                            alt={ord.orderNumber}
                            referrerPolicy="no-referrer"
                            className="w-14 h-14 rounded-2xl object-cover shrink-0 border border-amber-100"
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-gray-900 leading-snug">{ord.summary}</p>
                            <p className="text-[10px] text-gray-500 mt-1 flex items-center gap-1 truncate">
                              <MapPin className="w-3 h-3 text-emerald-600 shrink-0" />
                              <span className="truncate">{ord.deliveryAddress}</span>
                            </p>
                          </div>
                        </div>

                        {/* Live Delivery Stepper */}
                        <div className="bg-[#FAF8F5] rounded-2xl p-2.5 border border-[#EFEAE2]">
                          <div className="grid grid-cols-3 gap-1.5 text-center">
                            {[
                              { label: "Qabul qilindi", active: true },
                              { label: "Tayyorlanmoqda", active: true },
                              { label: isDone ? "Yetkazildi" : "Yo'lda", active: true },
                            ].map((step, idx) => (
                              <div key={step.label} className="space-y-1">
                                <div
                                  className={`h-1.5 rounded-full ${
                                    isDone
                                      ? "bg-emerald-500"
                                      : idx < 2
                                      ? "bg-[#6F3A17]"
                                      : "bg-amber-400 animate-pulse"
                                  }`}
                                />
                                <span className="block text-[9.5px] font-bold text-gray-700">{step.label}</span>
                              </div>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-1 border-t border-gray-100">
                          <div>
                            <span className="text-[10px] text-gray-400 font-semibold block">
                              To'lov: {ord.paymentMethod}
                            </span>
                            <span className="text-sm font-black text-[#5B2E10] tabular-nums">
                              {ord.totalAmount.toLocaleString()} so'm
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleReorder(ord)}
                            className="px-3.5 py-2 rounded-xl bg-[#FAF4EE] hover:bg-amber-100 text-[#5B2E10] border border-[#E7D5C3] text-[11px] font-extrabold inline-flex items-center gap-1.5 transition cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Qayta buyurtma</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {activeTab === "favorites" && (() => {
            const savedItems = productsList.filter((p) => favorites[p.id]);
            const recommendedItems = productsList.filter((p) => !favorites[p.id]);
            const filteredSaved = savedItems
              .filter((p) => favCategory === "Barchasi" || p.category === favCategory)
              .sort((a, b) => {
                if (favSort === "price_asc") return a.price - b.price;
                if (favSort === "price_desc") return b.price - a.price;
                if (favSort === "rating") return b.rating - a.rating;
                return 0;
              });
            const totalSavedValue = savedItems.reduce((sum, p) => sum + p.price, 0);
            const avgSavedRating = savedItems.length
              ? (savedItems.reduce((sum, p) => sum + p.rating, 0) / savedItems.length).toFixed(1)
              : "5.0";

            const addAllFavoritesToCart = () => {
              if (!savedItems.length) return;
              savedItems.forEach((p) => {
                setCartItemsList((prev) => {
                  const idx = prev.findIndex((i) => i.name === p.name);
                  if (idx >= 0) {
                    const copy = [...prev];
                    copy[idx] = { ...copy[idx], quantity: copy[idx].quantity + 1 };
                    return copy;
                  }
                  return [
                    ...prev,
                    {
                      id: `${Date.now()}-${p.id}-${Math.random().toString(36).slice(2, 5)}`,
                      productId: /^\d+$/.test(p.id) ? Number(p.id) : null,
                      name: p.name,
                      image: p.image,
                      unitPrice: p.price,
                      quantity: 1,
                    },
                  ];
                });
              });
              showToastMsg(`${savedItems.length} ta saqlangan shirinlik savatchaga qo'shildi!`);
              setActiveTab("cart");
            };

            const sortCycleLabels: Record<typeof favSort, string> = {
              default: "Saralash",
              price_asc: "Arzonroq",
              price_desc: "Qimmatroq",
              rating: "Top reyting",
            };

            const nextSort = () => {
              const order: Array<typeof favSort> = ["default", "rating", "price_asc", "price_desc"];
              const idx = order.indexOf(favSort);
              setFavSort(order[(idx + 1) % order.length]);
            };

            return (
              <div className="px-4 sm:px-5 pt-4 space-y-4 animate-fadeIn pb-6">
                {/* Cocoa Glass Favorites Hero Banner */}
                <div className="animate-droplet-live relative overflow-hidden bg-[#3D1C07] p-4 border-2 border-amber-200/55 shadow-[0_12px_26px_-6px_rgba(77,36,9,0.42)] flex items-center justify-between gap-2">
                  <img
                    src="/src/assets/images/product_chocolates_1796101392911.jpg"
                    alt="Saqlangan shirinliklar"
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/92 via-[#4A220A]/80 to-[#3D1C07]/55 pointer-events-none"></div>
                  <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/30 to-transparent pointer-events-none"></div>

                  <div className="relative z-10 flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-amber-300 text-[#4D2409] flex items-center justify-center shadow-sm shrink-0 border border-white/60">
                      <Bookmark className="w-5 h-5 fill-[#4D2409]" />
                    </div>
                    <div className="min-w-0">
                      <h2 className="text-base font-black text-white leading-tight truncate">Tanlanganlar To'plami</h2>
                      <p className="text-[11px] text-amber-200/90 font-medium truncate">
                        {savedItems.length} ta sara shirinlik · {totalSavedValue.toLocaleString()} so'm
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTab("home")}
                    className="relative z-10 px-3 py-1.5 rounded-full bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold border border-white/25 backdrop-blur-md transition cursor-pointer inline-flex items-center gap-1 shrink-0"
                  >
                    <ArrowLeft className="w-3 h-3" />
                    <span>Asosiy</span>
                  </button>
                </div>

                {/* 3-Column Analytics Strip */}
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="bg-white rounded-2xl p-2.5 border border-[#EADBC9] shadow-2xs text-center">
                    <span className="block text-sm font-black text-[#5B2E10] tabular-nums">{savedItems.length} ta</span>
                    <span className="text-[10px] font-semibold text-gray-500">Saqlangan</span>
                  </div>
                  <div className="bg-white rounded-2xl p-2.5 border border-[#EADBC9] shadow-2xs text-center">
                    <span className="block text-sm font-black text-amber-600 tabular-nums">{avgSavedRating} ★</span>
                    <span className="text-[10px] font-semibold text-gray-500">O'rtacha baho</span>
                  </div>
                  <div className="bg-white rounded-2xl p-2.5 border border-[#EADBC9] shadow-2xs text-center">
                    <span className="block text-sm font-black text-emerald-700 tabular-nums">
                      {Math.round(totalSavedValue / 1000)}k
                    </span>
                    <span className="text-[10px] font-semibold text-gray-500">Jami so'm</span>
                  </div>
                </div>

                {/* Category Filter & Sort + Add All Toolbar */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={nextSort}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#E7D5C3] text-[#5B2E10] text-[11px] font-bold inline-flex items-center gap-1.5 shadow-2xs hover:bg-amber-50 transition cursor-pointer"
                    >
                      <ArrowUpDown className="w-3.5 h-3.5" />
                      <span>{sortCycleLabels[favSort]}</span>
                    </button>

                    {savedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={addAllFavoritesToCart}
                        className="px-3.5 py-1.5 rounded-xl bg-[#5B2E10] hover:bg-[#4D2409] text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Barchasini savatga ({savedItems.length})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                    {["Barchasi", "Tortlar", "Shokolad", "Milliy", "Sovg'alar"].map((cat) => (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setFavCategory(cat)}
                        className={`px-3 py-1.5 rounded-full text-[11px] font-bold whitespace-nowrap transition cursor-pointer ${
                          favCategory === cat
                            ? "bg-[#6F3A17] text-white shadow-xs"
                            : "bg-white text-gray-700 border border-[#E7D5C3] hover:bg-amber-50"
                        }`}
                      >
                        {cat}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Detailed Saved Product Cards */}
                {filteredSaved.length > 0 ? (
                  <div className="space-y-3.5">
                    {filteredSaved.map((p) => {
                      const isExpanded = expandedFavId === p.id;
                      const activeOccasion = favOccasionTags[p.id] || "Tug'ilgan kun";
                      const prodDesc =
                        p.description ||
                        "Ustalarimiz tomonidan yangi va tabiiy masalliqlardan tayyorlangan mualliflik shirinligi.";
                      const prodWeight = p.weight || "1.0 kg";
                      const prodPrep = p.prepTime || "35 daqiqa";
                      const prodTags = p.tags || ["Halol", "Yangi", "Premium"];

                      return (
                        <article
                          key={p.id}
                          className="bg-white rounded-[26px] p-4 border border-[#EADBC9] shadow-[0_8px_20px_-8px_rgba(77,36,9,0.16)] space-y-3"
                        >
                          <div className="flex items-start gap-3">
                            <div className="relative w-20 h-20 rounded-2xl overflow-hidden shrink-0 border border-amber-100 shadow-xs">
                              <img
                                src={p.image}
                                alt={p.name}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute top-1 left-1 bg-white/90 backdrop-blur-xs px-1.5 py-0.5 rounded-full flex items-center gap-0.5 shadow-2xs">
                                <Star className="w-2.5 h-2.5 text-amber-500 fill-amber-500" />
                                <span className="text-[9.5px] font-black text-gray-900 tabular-nums">{p.rating}</span>
                              </div>
                            </div>

                            <div className="flex-1 min-w-0">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <span className="inline-block text-[9.5px] font-extrabold uppercase tracking-wide text-[#6F3A17] bg-amber-50 border border-amber-200/70 px-2 py-0.5 rounded-full mb-1">
                                    {p.category}
                                  </span>
                                  <h3 className="font-black text-sm text-gray-900 leading-snug">{p.name}</h3>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => toggleFavorite(p.id)}
                                  aria-label="Saqlanganlardan o'chirish"
                                  className="w-7 h-7 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center shrink-0 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>

                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[10.5px] text-gray-500 font-semibold">
                                <span className="inline-flex items-center gap-1">
                                  <ChefHat className="w-3 h-3 text-[#6F3A17]" />
                                  {p.seller}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-emerald-600" />
                                  {prodPrep}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <Layers className="w-3 h-3 text-amber-600" />
                                  {prodWeight}
                                </span>
                              </div>
                            </div>
                          </div>

                          {/* Expandable Composition & Occasion Tagging */}
                          <div className="bg-[#FAF8F5] rounded-2xl p-3 border border-[#EFEAE2] space-y-2.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10.5px] font-extrabold text-[#5B2E10] inline-flex items-center gap-1.5">
                                <Tag className="w-3 h-3" />
                                <span>Saqlash maqsadi: {activeOccasion}</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => setExpandedFavId(isExpanded ? null : p.id)}
                                className="text-[10px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                              >
                                {isExpanded ? "Yopish" : "Batafsil"}
                              </button>
                            </div>

                            {isExpanded && (
                              <div className="space-y-2.5 pt-1 border-t border-amber-100/80 animate-fadeIn">
                                <p className="text-[11px] text-gray-600 leading-relaxed">{prodDesc}</p>

                                <div className="flex flex-wrap gap-1.5">
                                  {prodTags.map((tag) => (
                                    <span
                                      key={tag}
                                      className="text-[9.5px] font-bold px-2 py-0.5 rounded-full bg-white border border-[#E7D5C3] text-gray-700"
                                    >
                                      {tag}
                                    </span>
                                  ))}
                                </div>

                                <div>
                                  <span className="block text-[9.5px] font-bold text-gray-400 uppercase mb-1">
                                    Vaziyatni belgilang:
                                  </span>
                                  <div className="flex flex-wrap gap-1.5">
                                    {["Tug'ilgan kun", "VIP sovg'a", "Mehmondorchilik", "Oila uchun"].map((occ) => (
                                      <button
                                        key={occ}
                                        type="button"
                                        onClick={() => {
                                          setFavOccasionTags((prev) => ({ ...prev, [p.id]: occ }));
                                          showToastMsg(`"${occ}" tegi belgilandi`);
                                        }}
                                        className={`px-2.5 py-1 rounded-xl text-[10px] font-bold transition cursor-pointer ${
                                          activeOccasion === occ
                                            ? "bg-[#5B2E10] text-white"
                                            : "bg-white text-gray-600 border border-gray-200 hover:bg-amber-50"
                                        }`}
                                      >
                                        {occ}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex items-center justify-between pt-1">
                            <div>
                              <span className="block text-[9.5px] font-semibold text-gray-400">Narxi</span>
                              <span className="text-base font-black text-[#5B2E10] tabular-nums">
                                {p.price.toLocaleString()} so'm
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => addToCart(p.name, p.price, p.image, p.id)}
                              className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-[#5B2E10] to-[#7B4018] text-white text-xs font-extrabold inline-flex items-center gap-1.5 shadow-sm hover:brightness-105 active:scale-95 transition cursor-pointer"
                            >
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>Savatga qo'shish</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="bg-white rounded-[26px] p-6 border border-[#EADBC9] text-center space-y-2.5">
                    <div className="w-12 h-12 rounded-2xl bg-amber-50 text-[#6F3A17] flex items-center justify-center mx-auto border border-amber-200">
                      <Bookmark className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-black text-gray-900">
                      {savedItems.length === 0
                        ? "Tanlanganlar ro'yxati bo'sh"
                        : "Bu kategoriyada saqlanganlar topilmadi"}
                    </h3>
                    <p className="text-xs text-gray-500">
                      {savedItems.length === 0
                        ? "Pastdagi tavsiyalardan yoki katalogdan yoqqan shirinliklarni saqlang."
                        : "Boshqa kategoriyani tanlab ko'ring."}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        if (savedItems.length === 0) setActiveTab("search");
                        else setFavCategory("Barchasi");
                      }}
                      className="px-4 py-2 bg-[#6F3A17] text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      {savedItems.length === 0 ? "Katalogga o'tish" : "Barchasini ko'rsatish"}
                    </button>
                  </div>
                )}

                {/* Recommended Items to Bookmark */}
                {recommendedItems.length > 0 && (
                  <section className="space-y-2.5 pt-1">
                    <div className="flex items-center justify-between px-0.5">
                      <h3 className="text-xs font-black text-gray-900 uppercase tracking-wide">
                        Sizga ham yoqishi mumkin
                      </h3>
                      <button
                        type="button"
                        onClick={() => setActiveTab("search")}
                        className="text-[11px] font-bold text-[#6F3A17] hover:underline cursor-pointer"
                      >
                        Barchasi
                      </button>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      {recommendedItems.map((rec) => (
                        <div
                          key={rec.id}
                          className="bg-white rounded-[22px] p-3 border border-[#EADBC9] shadow-2xs flex flex-col justify-between space-y-2"
                        >
                          <div className="relative h-24 rounded-xl overflow-hidden">
                            <img
                              src={rec.image}
                              alt={rec.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => toggleFavorite(rec.id)}
                              aria-label="Saqlash"
                              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-white/90 text-[#6F3A17] flex items-center justify-center shadow-xs hover:bg-amber-100 transition cursor-pointer"
                            >
                              <Bookmark className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          <div>
                            <h4 className="font-extrabold text-xs text-gray-900 truncate">{rec.name}</h4>
                            <p className="text-[11px] font-black text-[#6F3A17] mt-0.5 tabular-nums">
                              {rec.price.toLocaleString()} so'm
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            );
          })()}

          {activeTab === "profile" && (
            <div className="px-5 pt-4 space-y-4 animate-fadeIn pb-6">
              {/* Hidden File Input for Avatar Upload to Vercel Blob */}
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleBlobFileUpload(f, "avatar");
                  e.target.value = "";
                }}
              />

              {/* Profile Image Banner & Avatar */}
              <div className="animate-droplet-live relative overflow-hidden shadow-lg border-2 border-amber-200/55 bg-[#5B2E10] text-white p-5">
                <img src="/src/assets/images/hero_sweets_market_1796101392976.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 pointer-events-none" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#291204]/90 via-[#4A220A]/75 to-[#3D1C07]/55 pointer-events-none"></div>
                <div className="absolute inset-x-4 top-1 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"></div>
                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div className="flex items-center space-x-3.5 min-w-0">
                    <div className="relative w-16 h-16 shrink-0">
                      <div className="w-16 h-16 rounded-2xl overflow-hidden border-2 border-white shadow-md">
                        <img src={userAvatar} alt={userName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                      </div>
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        disabled={isUploadingAvatar}
                        aria-label="Profil rasmini yuklash"
                        className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-full bg-white text-[#5B2E10] shadow-md border border-amber-200 flex items-center justify-center cursor-pointer hover:bg-amber-50 transition"
                      >
                        <Camera className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-extrabold text-base tracking-tight text-white truncate">{userName}</h3>
                      <p className="text-[11px] text-amber-200 truncate">
                        {telegramUsername ? `@${telegramUsername} · ` : ""}
                        {userPhone}
                      </p>
                      <span className="inline-flex items-center gap-1 mt-1 bg-white/25 text-[9px] font-bold px-2.5 py-0.5 rounded-full backdrop-blur-md">
                        <Crown className="w-3 h-3 text-amber-300" />
                        <span>{isTelegramVerified ? "Telegram Tasdiqlangan VIP" : "VIP Oltin Mijoz"}</span>
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={openEditProfile}
                    aria-label="Profilni tahrirlash"
                    className="w-9 h-9 rounded-2xl bg-white/20 hover:bg-white/30 text-white border border-white/25 flex items-center justify-center shrink-0 transition cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Telegram Auth & Mini App Entry Card */}
              {!isTelegramVerified && (
                <button
                  type="button"
                  onClick={() => {
                    setTelegramAuthSession(null);
                    setShowTelegramAuthModal(true);
                  }}
                  className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-sky-500 to-blue-600 text-white shadow-md flex items-center justify-between cursor-pointer hover:brightness-105 active:scale-[0.99] transition"
                >
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                      <Send className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold">Telegram orqali kirish</h4>
                      <p className="text-[10px] text-sky-100">Maxsus kod orqali tezkor ro'yxatdan o'ting</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold bg-white text-sky-700 px-3 py-1 rounded-full shrink-0">
                    Ulash
                  </span>
                </button>
              )}

              {botUsername && (
                <a
                  href={`https://t.me/${botUsername}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-2.5 px-4 rounded-2xl bg-sky-50 border border-sky-200 text-sky-700 text-xs font-bold flex items-center justify-center gap-2 hover:bg-sky-100 transition"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>@{botUsername} Telegram Botni Ochish</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}

              {/* Stats Grid */}
              <div className="grid grid-cols-3 gap-2.5">
                <div style={{ animationDelay: "150ms" }} className="animate-droplet-live bg-white p-3 border border-amber-200/80 shadow-sm text-center">
                  <span className="block text-base font-black text-[#6F3A17] tabular-nums">{ordersList.length}</span>
                  <span className="text-[10px] font-semibold text-gray-500">Buyurtmalar</span>
                </div>
                <div style={{ animationDelay: "500ms" }} className="animate-droplet-live bg-white p-3 border border-amber-200/80 shadow-sm text-center">
                  <span className="block text-base font-black text-amber-600 tabular-nums">{bonusCoins.toLocaleString()}</span>
                  <span className="text-[10px] font-semibold text-gray-500">Bonus so'm</span>
                </div>
                <div style={{ animationDelay: "850ms" }} className="animate-droplet-live bg-white p-3 border border-amber-200/80 shadow-sm text-center">
                  <span className="block text-base font-black text-rose-500 tabular-nums">
                    {Object.values(favorites).filter(Boolean).length}
                  </span>
                  <span className="text-[10px] font-semibold text-gray-500">Sevimlilar</span>
                </div>
              </div>

              {/* VIP Cashback & Loyalty Progress Card */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-extrabold text-gray-900">Sodiqlik darajasi: VIP Oltin</h4>
                      <p className="text-[10px] text-gray-500">Har bir xariddan 5% cashback hisoblanadi</p>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold bg-amber-100 text-[#6F3A17] px-2.5 py-1 rounded-full">
                    75%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-amber-100 overflow-hidden">
                  <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-[#6F3A17] to-amber-500" />
                </div>
                <p className="text-[10px] text-gray-500">
                  Platina maqomi (8% cashback) uchun yana 3 ta buyurtma qoldi.
                </p>
              </div>

              {/* Shaxsiy Ma'lumotlar Kartasi */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-gray-900">Shaxsiy ma'lumotlar</h4>
                  <button
                    type="button"
                    onClick={openEditProfile}
                    className="text-[11px] font-bold text-[#6F3A17] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" />
                    <span>Tahrirlash</span>
                  </button>
                </div>
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <User className="w-3.5 h-3.5 text-[#6F3A17]" /> Ism:
                    </span>
                    <span className="font-bold text-gray-900">{userName}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-[#6F3A17]" /> Telefon:
                    </span>
                    <span className="font-bold text-gray-900 tabular-nums">{userPhone}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5 shrink-0">
                      <MapPin className="w-3.5 h-3.5 text-[#6F3A17]" /> Manzil:
                    </span>
                    <span className="font-bold text-gray-900 truncate max-w-[60%] text-right">{userAddress}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-gray-50">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-[#6F3A17]" /> Tug'ilgan kun:
                    </span>
                    <span className="font-bold text-gray-900">{userBirthDate}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-gray-500 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[#6F3A17]" /> Sevimli ta'm:
                    </span>
                    <span className="font-bold text-gray-900 truncate max-w-[58%] text-right">{favoriteFlavor}</span>
                  </div>
                </div>
              </div>

              {/* Visual Cards Grid with Full Background Photos & Live Droplet Animation */}
              <div className="grid grid-cols-2 gap-3">
                {/* Card 1: Mening buyurtmalarim */}
                <div
                  onClick={() => setActiveTab("orders")}
                  style={{ animationDelay: "200ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_cake_birthday_1796101392891.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-white/90 text-[#6F3A17] flex items-center justify-center mb-3 shadow-xs">
                    <PackageOpen className="w-4 h-4" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Buyurtmalar</h4>
                    <p className="text-[10px] text-amber-100/85">Faol va tarix</p>
                  </div>
                </div>

                {/* Card 2: Sevimlilar */}
                <div
                  onClick={() => setActiveTab("favorites")}
                  style={{ animationDelay: "550ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_chocolates_1796101392911.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-amber-300 text-[#4D2409] flex items-center justify-center mb-3 shadow-xs">
                    <Bookmark className="w-4 h-4 fill-[#4D2409]" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Sevimlilar</h4>
                    <p className="text-[10px] text-amber-100/85">Saqlanganlar</p>
                  </div>
                </div>

                {/* Card 3: Yetkazib berish manzili */}
                <div
                  onClick={() => setShowAddressModal(true)}
                  style={{ animationDelay: "900ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_traditional_baklava_1796101393499.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-white/90 text-emerald-600 flex items-center justify-center mb-3 shadow-xs">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Manzil</h4>
                    <p className="text-[10px] text-amber-100/85 truncate">{userAddress}</p>
                  </div>
                </div>

                {/* Card 4: Promokod va Bonuslar */}
                <div
                  onClick={() => setShowPromoModal(true)}
                  style={{ animationDelay: "1250ms" }}
                  className="animate-droplet-live bg-[#3D1C07] p-4 border-2 border-amber-200/50 shadow-md transition cursor-pointer flex flex-col justify-between group relative overflow-hidden"
                >
                  <img src="/src/assets/images/product_gift_basket_1796101393052.jpg" alt="" referrerPolicy="no-referrer" className="absolute inset-0 w-full h-full object-cover scale-105 group-hover:scale-115 transition duration-500 pointer-events-none" />
                  <div className="absolute inset-0 bg-gradient-to-br from-[#291204]/85 via-[#4A220A]/72 to-[#291204]/90 pointer-events-none"></div>
                  <div className="absolute inset-x-3 top-1 h-1.5 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
                  <div className="relative z-10 w-9 h-9 rounded-xl bg-white/90 text-indigo-600 flex items-center justify-center mb-3 shadow-xs">
                    <Ticket className="w-4 h-4" />
                  </div>
                  <div className="relative z-10">
                    <h4 className="font-extrabold text-xs text-white mb-0.5">Promokod</h4>
                    <p className="text-[10px] text-amber-100/85">Bonus olish</p>
                  </div>
                </div>
              </div>

              {/* To'lov usullari */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-2.5">
                <div className="flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-[#6F3A17]" />
                  <h4 className="text-xs font-black text-gray-900">Asosiy to'lov usuli</h4>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {["Payme", "Click", "Uzcard / Humo", "Naqd pul"].map((method) => (
                    <button
                      key={method}
                      type="button"
                      onClick={() => {
                        setPaymentMethod(method);
                        showToastMsg(`Asosiy to'lov usuli: ${method}`);
                      }}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold flex items-center gap-1.5 border transition cursor-pointer ${
                        paymentMethod === method
                          ? "bg-[#5B2E10] text-white border-[#5B2E10] shadow-xs"
                          : "bg-[#FAF8F5] text-gray-700 border-[#E7D5C3] hover:bg-amber-50"
                      }`}
                    >
                      {method === "Naqd pul" ? (
                        <Banknote className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <CreditCard className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span className="truncate">{method}</span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Bildirishnomalar va Do'kon Ma'lumotlari */}
              <div className="bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3">
                <h4 className="text-xs font-black text-gray-900">Bildirishnomalar va Xizmat</h4>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
                      <Bell className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-800">Buyurtma holati xabarlari</p>
                      <p className="text-[10px] text-gray-500">Telegram orqali jonli xabardor bo'ling</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifyOrders((v) => !v)}
                    aria-label="Buyurtma xabarlari"
                    className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                      notifyOrders ? "bg-[#6F3A17]" : "bg-gray-200"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        notifyOrders ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                      <Gift className="w-4 h-4" />
                    </div>
                    <div>
                      <p className="text-xs font-bold text-gray-800">Aksiya va chegirmalar</p>
                      <p className="text-[10px] text-gray-500">Bayramona takliflarni birinchi bo'lib oling</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setNotifyPromos((v) => !v)}
                    aria-label="Aksiya xabarlari"
                    className={`w-11 h-6 rounded-full p-0.5 transition cursor-pointer ${
                      notifyPromos ? "bg-[#6F3A17]" : "bg-gray-200"
                    }`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                        notifyPromos ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>

                <div className="border-t border-gray-100 pt-3 grid grid-cols-2 gap-2.5 text-[11px]">
                  <div className="bg-[#FAF8F5] rounded-2xl p-2.5 border border-[#EFEAE2]">
                    <div className="flex items-center gap-1.5 font-extrabold text-[#5B2E10] mb-0.5">
                      <Clock className="w-3.5 h-3.5" />
                      <span>Ish vaqti</span>
                    </div>
                    <p className="text-gray-600 font-medium">Har kuni 09:00 – 23:00</p>
                  </div>
                  <div className="bg-[#FAF8F5] rounded-2xl p-2.5 border border-[#EFEAE2]">
                    <div className="flex items-center gap-1.5 font-extrabold text-[#5B2E10] mb-0.5">
                      <Headphones className="w-3.5 h-3.5" />
                      <span>Aloqa markazi</span>
                    </div>
                    <p className="text-gray-600 font-medium tabular-nums">+998 71 200 00 00</p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-3 py-2 font-semibold">
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>200,000 so'mdan yuqori buyurtmalarda Toshkent bo'ylab yetkazib berish bepul</span>
                </div>

                <div className="bg-[#FFFDF9] rounded-2xl p-3 border border-[#EADBC9] flex flex-col items-center text-center">
                  <img
                    src="/assets/aistudio/sweetmarket_logo_trimmed.png"
                    alt="SweetMarket - Shirinliklar dunyosi"
                    referrerPolicy="no-referrer"
                    className="h-11 w-auto object-contain"
                  />
                  <span className="text-[10px] font-semibold text-[#6F3A17]/80 mt-1.5">
                    Rasmiy qandolat va shirinliklar bozori
                  </span>
                </div>
              </div>

              {/* Logout button */}
              <button
                onClick={() => {
                  setAuthToken(null);
                  setIsTelegramVerified(false);
                  setTelegramUsername(null);
                  showToastMsg("Hisobdan chiqildi");
                }}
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
          <div className="shrink-0 relative z-30 px-3 sm:px-4 pt-1 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:pb-5 bg-gradient-to-t from-[#FAF8F5] via-[#FAF8F5]/95 to-transparent">
            <nav className="relative z-10 overflow-hidden bg-[#4D2409] px-1.5 sm:px-2 pt-1.5 pb-1.5 sm:pb-2 rounded-[30px] border border-amber-200/55 ring-1 ring-white/25 shadow-[0_14px_35px_rgba(61,28,7,0.45)] flex flex-col gap-1.5">
              {/* Navbar Background Image, Frosted Cocoa Overlay & Stationary Glossy Sheen */}
              <img
                src="/src/assets/images/hero_sweets_market_1796101392976.jpg"
                alt=""
                referrerPolicy="no-referrer"
                className="absolute inset-0 w-full h-full object-cover opacity-65 pointer-events-none"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#3D1C07]/80 via-[#5B2E10]/65 to-[#3D1C07]/80 backdrop-blur-[2px] pointer-events-none"></div>
              <div className="absolute inset-x-5 top-0.5 h-2 rounded-full bg-gradient-to-b from-white/35 to-transparent pointer-events-none"></div>
              <div className="animate-droplet-sheen absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-amber-100/40 to-transparent pointer-events-none"></div>

              {/* Trimmed Transparent Brand Mark Directly Over Glossy Cocoa Background */}
              <button
                type="button"
                onClick={() => setActiveTab("home")}
                aria-label="SweetMarket bosh sahifa"
                className="relative z-10 mx-auto pt-0.5 flex items-center justify-center active:scale-95 transition cursor-pointer"
              >
                <img
                  src="/assets/aistudio/sweetmarket_logo_navbar.png"
                  alt="SweetMarket"
                  referrerPolicy="no-referrer"
                  className="h-4.5 w-auto object-contain opacity-95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.55)]"
                />
              </button>

              <div className="relative z-10 grid grid-cols-5 items-center gap-1 sm:gap-1.5">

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
                onClick={() => setActiveTab("cart")}
                aria-label="Savatcha"
                className={`relative z-10 w-full min-w-0 h-11 sm:h-12 flex flex-col items-center justify-center rounded-full transition-colors duration-200 cursor-pointer ${
                  activeTab === "cart"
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
              </div>
            </nav>
          </div>
        )}

        {/* Desktop Frame Home Indicator Line */}
        <div className="hidden sm:block absolute bottom-1.5 left-1/2 -translate-x-1/2 w-36 h-[4.5px] bg-black/85 rounded-full z-40 pointer-events-none"></div>
      </main>
    </div>
  );
}
