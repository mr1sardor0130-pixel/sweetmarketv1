import React, { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Phone,
  Plus,
  Send,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { toSafeHref } from "../lib/safeUrl";
import type { BirthdayReminderRecord } from "../types/storefront";

export interface OnboardingModalProps {
  open: boolean;
  onClose: () => void;
  userName: string;
  userPhone: string;
  userBirthDate: string;
  reminders: BirthdayReminderRecord[];
  telegramContactDeepLink: string | null;
  telegramContactCode: string | null;
  isCreatingContactLink: boolean;
  supportsWebAppContact: boolean;
  onRequestWebAppContact: () => void;
  onStartTelegramContactLink: () => Promise<void>;
  onSaveContactPhone: (phone: string) => Promise<{ ok: boolean; error?: string }>;
  onSaveOwnBirthday: (birthDate: string, favoriteFlavor?: string) => Promise<void>;
  onAddReminder: (input: {
    friendName: string;
    relation: string;
    birthDate: string;
    notifyDaysBefore: number;
  }) => Promise<boolean>;
  onDeleteReminder: (id: number) => Promise<void>;
  onCompleteOnboarding: () => Promise<void>;
}

export default function OnboardingModal({
  open,
  onClose,
  userName,
  userPhone,
  userBirthDate,
  reminders,
  telegramContactDeepLink,
  telegramContactCode,
  isCreatingContactLink,
  supportsWebAppContact,
  onRequestWebAppContact,
  onStartTelegramContactLink,
  onSaveContactPhone,
  onSaveOwnBirthday,
  onAddReminder,
  onDeleteReminder,
  onCompleteOnboarding,
}: OnboardingModalProps) {
  const [step, setStep] = useState<number>(0);
  const [phoneInput, setPhoneInput] = useState<string>(
    userPhone && userPhone !== "Kiritilmagan" ? userPhone : ""
  );
  const [isSavingPhone, setIsSavingPhone] = useState<boolean>(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [birthDateInput, setBirthDateInput] = useState<string>(userBirthDate || "");
  const [friendName, setFriendName] = useState<string>("");
  const [relation, setRelation] = useState<string>("Do'st");
  const [friendBirthDate, setFriendBirthDate] = useState<string>("");
  const [notifyDaysBefore, setNotifyDaysBefore] = useState<number>(3);
  const [isSavingBirth, setIsSavingBirth] = useState<boolean>(false);
  const [isAddingFriend, setIsAddingFriend] = useState<boolean>(false);
  const [isCompleting, setIsCompleting] = useState<boolean>(false);

  useEffect(() => {
    if (!open) return;
    setPhoneInput(userPhone && userPhone !== "Kiritilmagan" ? userPhone : "");
    setPhoneError(null);
    setBirthDateInput(userBirthDate || "");
  }, [open, userPhone, userBirthDate]);

  if (!open) return null;

  const hasValidPhone = Boolean(
    userPhone && userPhone !== "Kiritilmagan" && userPhone.replace(/\D/g, "").length >= 7
  );

  const safeLink = toSafeHref(telegramContactDeepLink);

  const handleSaveManualPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = phoneInput.trim();
    const digits = trimmed.replace(/\D/g, "").length;
    if (digits < 7 || digits > 15) {
      setPhoneError("Telefon raqami kamida 7 ta raqamdan iborat bo'lishi kerak (+998 90 123 45 67).");
      return;
    }
    setPhoneError(null);
    setIsSavingPhone(true);
    try {
      const res = await onSaveContactPhone(trimmed);
      if (!res.ok) {
        setPhoneError(res.error || "Telefon raqamini saqlab bo'lmadi.");
      }
    } finally {
      setIsSavingPhone(false);
    }
  };

  const handleSaveBirthAndNext = async () => {
    if (birthDateInput.trim()) {
      setIsSavingBirth(true);
      try {
        await onSaveOwnBirthday(birthDateInput.trim());
      } finally {
        setIsSavingBirth(false);
      }
    }
    setStep(2);
  };

  const handleAddFriendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim() || !friendBirthDate.trim() || isAddingFriend) return;
    setIsAddingFriend(true);
    try {
      const ok = await onAddReminder({
        friendName: friendName.trim(),
        relation,
        birthDate: friendBirthDate,
        notifyDaysBefore,
      });
      if (ok) {
        setFriendName("");
        setFriendBirthDate("");
      }
    } finally {
      setIsAddingFriend(false);
    }
  };

  const handleFinish = async () => {
    setIsCompleting(true);
    try {
      await onCompleteOnboarding();
    } finally {
      setIsCompleting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[55] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
      <div className="bg-white w-full max-w-md rounded-[28px] p-5 shadow-2xl border border-[#EADBC9] max-h-[90vh] overflow-y-auto no-scrollbar space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-[#5B2E10] text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-black text-[#23140B]">
                Xush kelibsiz, {userName}!
              </h3>
              <p className="text-[11px] text-[#6E5647]">
                {step + 1}/3 qadam · Qulay buyurtma va bayram eslatmalari uchun
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Keyinroq"
            className="w-8 h-8 rounded-full bg-[#FAF6F0] hover:bg-[#EFE6DA] flex items-center justify-center text-[#5B2E10] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Step Indicator */}
        <div className="grid grid-cols-3 gap-1.5">
          {["1. Kontakt raqam", "2. Tug'ilgan kun", "3. Do'stlar eslatmasi"].map((label, idx) => (
            <button
              key={label}
              type="button"
              onClick={() => setStep(idx)}
              className={`min-h-[36px] px-2 py-1 rounded-xl text-[10.5px] font-bold border transition cursor-pointer ${
                step === idx
                  ? "bg-[#5B2E10] text-white border-[#5B2E10]"
                  : step > idx
                  ? "bg-amber-50 text-[#5B2E10] border-[#D9C3AA]"
                  : "bg-[#FAF6F0] text-[#6E5647] border-[#E7D5C3]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Step 0: Manual Phone Input + Telegram Contact Sharing */}
        {step === 0 && (
          <div className="space-y-4">
            <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#3B1B0B]">
                <Phone className="w-4 h-4 text-[#5B2E10]" />
                <span>Telefon raqamingizni kiriting yoki Telegramdan ulang</span>
              </div>

              {hasValidPhone && (
                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2 text-xs font-bold text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="tabular-nums">Saqlangan raqam: {userPhone}</span>
                </div>
              )}

              <form onSubmit={handleSaveManualPhone} className="space-y-2">
                <label className="block text-[11px] font-bold text-[#5D473A]">
                  Aloqa uchun telefon raqam
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="tel"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      if (phoneError) setPhoneError(null);
                    }}
                    placeholder="+998 90 123 45 67"
                    className="flex-1 min-w-0 min-h-[44px] bg-white border border-[#E0D2C1] rounded-xl px-3.5 py-2 text-xs font-bold tabular-nums focus:outline-none focus:border-[#5B2E10]"
                  />
                  <button
                    type="submit"
                    disabled={isSavingPhone}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#5B2E10] hover:bg-[#4B2510] text-white text-xs font-extrabold cursor-pointer disabled:opacity-60 shrink-0"
                  >
                    {isSavingPhone ? "..." : "Saqlash"}
                  </button>
                </div>
                {phoneError && (
                  <p className="text-[11px] font-semibold text-rose-600">{phoneError}</p>
                )}
              </form>

              {!hasValidPhone && (
                <div className="space-y-2.5 pt-2 border-t border-[#E6DACB]">
                  <p className="text-[11px] text-[#6E5647]">
                    Yoki 1 bosishda Telegram Contact orqali ulashing:
                  </p>
                  {supportsWebAppContact && (
                    <button
                      type="button"
                      onClick={onRequestWebAppContact}
                      className="w-full min-h-[44px] py-2.5 bg-sky-500 hover:bg-sky-600 text-white text-xs font-extrabold rounded-2xl flex items-center justify-center gap-2 cursor-pointer transition"
                    >
                      <Phone className="w-4 h-4" />
                      <span>Telegram Contact Ulashish (1 bosishda)</span>
                    </button>
                  )}

                  {!safeLink ? (
                    <button
                      type="button"
                      disabled={isCreatingContactLink}
                      onClick={onStartTelegramContactLink}
                      className="w-full min-h-[44px] py-2.5 bg-white hover:bg-sky-50 border border-sky-300 text-sky-700 text-xs font-extrabold rounded-2xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition"
                    >
                      {isCreatingContactLink ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Send className="w-4 h-4" />
                      )}
                      <span>
                        {isCreatingContactLink
                          ? "Bot havolasi tayyorlanmoqda..."
                          : "Telegram Bot orqali Contact Ulashish"}
                      </span>
                    </button>
                  ) : (
                    <div className="bg-sky-50 border border-sky-200 rounded-2xl p-3.5 space-y-2.5 text-center">
                      <p className="text-[11.5px] font-bold text-sky-900">
                        Telegram botda &quot;Telefon raqamimni yuborish&quot; tugmasini bosing — sahifa avtomatik yangilanadi!
                      </p>
                      <a
                        href={safeLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full min-h-[44px] py-2.5 bg-sky-500 hover:bg-sky-600 text-white text-xs font-extrabold rounded-xl flex items-center justify-center gap-2 transition"
                      >
                        <Send className="w-4 h-4" />
                        <span>Telegram Botni Ochish ({telegramContactCode})</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 text-xs font-bold text-[#6E5647] hover:text-[#23140B] cursor-pointer"
              >
                Keyinroq
              </button>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#5B2E10] hover:bg-[#4B2510] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>{hasValidPhone ? "Keyingi qadam" : "Davom etish"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 1: Own Birthday */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#3B1B0B]">
                <Calendar className="w-4 h-4 text-[#5B2E10]" />
                <span>O&apos;z tug&apos;ilgan kuningizni kiriting</span>
              </div>
              <p className="text-xs text-[#5D473A] leading-relaxed">
                Tug&apos;ilgan kuningizda sizga maxsus tabrik va bayram bonus sovg&apos;alari tayyorlab qo&apos;yamiz.
              </p>
              <input
                type="date"
                value={birthDateInput}
                onChange={(e) => setBirthDateInput(e.target.value)}
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3.5 py-2.5 text-xs font-bold tabular-nums"
              />
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(0)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E0D2C1] text-xs font-bold text-[#4B2510] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Orqaga</span>
              </button>
              <button
                type="button"
                disabled={isSavingBirth}
                onClick={handleSaveBirthAndNext}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#5B2E10] hover:bg-[#4B2510] text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <span>{isSavingBirth ? "Saqlanmoqda..." : "Saqlash va Davom etish"}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Friends & Family Birthday Reminders */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-extrabold text-[#3B1B0B]">
                <Users className="w-4 h-4 text-[#5B2E10]" />
                <span>Do&apos;stlar va yaqinlar tug&apos;ilgan kunlari</span>
              </div>
              <p className="text-[11.5px] text-[#5D473A] leading-relaxed">
                Yaqinlaringiz sanasini kiritsangiz, bayramdan oldin eslatamiz va tortga ism yozishda 1 bosishda chiqaramiz.
              </p>

              <form onSubmit={handleAddFriendSubmit} className="space-y-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={friendName}
                    onChange={(e) => setFriendName(e.target.value)}
                    placeholder="Ismi (masalan: Sardor)"
                    className="bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-medium"
                  />
                  <input
                    type="date"
                    required
                    value={friendBirthDate}
                    onChange={(e) => setFriendBirthDate(e.target.value)}
                    className="bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold tabular-nums"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={relation}
                    onChange={(e) => setRelation(e.target.value)}
                    className="bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <option value="Do'st">Do&apos;st</option>
                    <option value="Oila">Oila</option>
                    <option value="Hamkasb">Hamkasb</option>
                    <option value="Sevimli inson">Sevimli inson</option>
                  </select>
                  <select
                    value={notifyDaysBefore}
                    onChange={(e) => setNotifyDaysBefore(Number(e.target.value))}
                    className="bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <option value={0}>O&apos;sha kuni</option>
                    <option value={1}>1 kun oldin</option>
                    <option value={3}>3 kun oldin</option>
                    <option value={7}>7 kun oldin</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={isAddingFriend || !friendName.trim() || !friendBirthDate.trim()}
                  className="w-full min-h-[40px] py-2 bg-white hover:bg-amber-50 border border-[#5B2E10] text-[#5B2E10] text-xs font-extrabold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isAddingFriend ? "Qo'shilmoqda..." : "Ro'yxatga qo'shish"}</span>
                </button>
              </form>

              {reminders.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-[#E6DACB]">
                  {reminders.map((rem) => (
                    <div
                      key={rem.id}
                      className="flex items-center justify-between bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-[#23140B] truncate">
                        {rem.friendName} · {rem.relation} ({String(rem.birthDay).padStart(2, "0")}.
                        {String(rem.birthMonth).padStart(2, "0")})
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteReminder(rem.id)}
                        aria-label="O'chirish"
                        className="text-rose-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E0D2C1] text-xs font-bold text-[#4B2510] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Orqaga</span>
              </button>
              <button
                type="button"
                disabled={isCompleting}
                onClick={handleFinish}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isCompleting ? "Saqlanmoqda..." : "Tayyor, Boshladik!"}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
