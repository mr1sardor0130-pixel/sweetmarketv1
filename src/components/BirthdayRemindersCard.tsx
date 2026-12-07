import React, { useMemo, useState } from "react";
import { CakeSlice, Calendar, Plus, Trash2, Users } from "lucide-react";
import type { BirthdayReminderRecord } from "../types/storefront";

const RELATION_OPTIONS = ["Do'st", "Oila", "Hamkasb", "Sevimli inson", "Boshqa"] as const;

const NOTIFY_OPTIONS = [
  { value: 0, label: "O'sha kuni" },
  { value: 1, label: "1 kun oldin" },
  { value: 3, label: "3 kun oldin" },
  { value: 7, label: "7 kun oldin" },
];

const MONTHS_UZ = [
  "Yanvar",
  "Fevral",
  "Mart",
  "Aprel",
  "May",
  "Iyun",
  "Iyul",
  "Avgust",
  "Sentyabr",
  "Oktyabr",
  "Noyabr",
  "Dekabr",
];

function computeDaysUntilBirthday(month: number, day: number): number {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(now.getFullYear(), Math.max(0, month - 1), Math.max(1, day));
  if (target < today) {
    target = new Date(now.getFullYear() + 1, Math.max(0, month - 1), Math.max(1, day));
  }
  return Math.round((target.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
}

export interface BirthdayRemindersCardProps {
  variant?: "mobile" | "desktop";
  reminders: BirthdayReminderRecord[];
  onAddReminder: (input: {
    friendName: string;
    relation: string;
    birthDate: string;
    notifyDaysBefore: number;
    notes?: string;
  }) => Promise<boolean>;
  onDeleteReminder: (id: number) => Promise<void>;
  onOrderCakeForFriend?: (friendName: string) => void;
}

export default function BirthdayRemindersCard({
  variant = "mobile",
  reminders,
  onAddReminder,
  onDeleteReminder,
  onOrderCakeForFriend,
}: BirthdayRemindersCardProps) {
  const isDesktop = variant === "desktop";
  const [showAddForm, setShowAddForm] = useState(reminders.length === 0);
  const [friendName, setFriendName] = useState("");
  const [relation, setRelation] = useState<string>("Do'st");
  const [birthDate, setBirthDate] = useState("");
  const [notifyDaysBefore, setNotifyDaysBefore] = useState<number>(3);
  const [notes, setNotes] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const sortedReminders = useMemo(() => {
    return [...reminders]
      .map((r) => ({
        ...r,
        daysLeft: computeDaysUntilBirthday(r.birthMonth, r.birthDay),
      }))
      .sort((a, b) => a.daysLeft - b.daysLeft);
  }, [reminders]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!friendName.trim() || !birthDate.trim() || isSubmitting) return;
    setIsSubmitting(true);
    try {
      const ok = await onAddReminder({
        friendName: friendName.trim(),
        relation,
        birthDate,
        notifyDaysBefore,
        notes: notes.trim() || undefined,
      });
      if (ok) {
        setFriendName("");
        setBirthDate("");
        setNotes("");
        setShowAddForm(false);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className={
        isDesktop
          ? "bg-white rounded-2xl p-6 border border-[#E6DACB] space-y-4"
          : "bg-white rounded-[24px] p-4 border border-[#EADBC9] shadow-xs space-y-3"
      }
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-amber-50 border border-amber-200 text-[#5B2E10] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h4 className={isDesktop ? "font-display text-lg font-semibold text-[#23140B]" : "text-xs font-black text-gray-900"}>
              Yaqinlar tug&apos;ilgan kun eslatmalari
            </h4>
            <p className="text-[10.5px] text-[#6E5647] truncate">
              Eslatmalar Telegram orqali yuboriladi va tort yozuvida ishlatiladi
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowAddForm((v) => !v)}
          className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#5B2E10] hover:bg-[#4B2510] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{showAddForm ? "Yopish" : "Qo'shish"}</span>
        </button>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleSubmit}
          className="bg-[#FAF6F0] border border-[#E6DACB] rounded-2xl p-3.5 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-[#3B1B0B] mb-1">
                Do&apos;st yoki yaqiningiz ismi
              </label>
              <input
                type="text"
                required
                maxLength={60}
                value={friendName}
                onChange={(e) => setFriendName(e.target.value)}
                placeholder="Masalan: Aziza"
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-medium"
              />
            </div>
            <div>
              <label className="block text-[10.5px] font-bold text-[#3B1B0B] mb-1">
                Tug&apos;ilgan sana
              </label>
              <input
                type="date"
                required
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-[#3B1B0B] mb-1">
                Kimingiz bo&apos;ladi?
              </label>
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value)}
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold"
              >
                {RELATION_OPTIONS.map((rel) => (
                  <option key={rel} value={rel}>
                    {rel}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-[#3B1B0B] mb-1">
                Qachon eslatilsin?
              </label>
              <select
                value={notifyDaysBefore}
                onChange={(e) => setNotifyDaysBefore(Number(e.target.value))}
                className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs font-semibold"
              >
                {NOTIFY_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <input
              type="text"
              maxLength={120}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Yoqtirgan torti yoki qisqa izoh (ixtiyoriy)"
              className="w-full bg-white border border-[#E0D2C1] rounded-xl px-3 py-2 text-xs"
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting || !friendName.trim() || !birthDate.trim()}
            className="w-full min-h-[42px] py-2.5 bg-[#5B2E10] hover:bg-[#4B2510] text-white text-xs font-extrabold rounded-xl cursor-pointer disabled:opacity-50"
          >
            {isSubmitting ? "Saqlanmoqda..." : "Eslatmani Saqlash"}
          </button>
        </form>
      )}

      {sortedReminders.length === 0 ? (
        <div className="bg-[#FAF6F0] border border-[#EFE6DA] rounded-2xl p-3.5 text-center text-xs text-[#6E5647]">
          Hozircha do&apos;stlar tug&apos;ilgan kun eslatmalari kiritilmagan. Qo&apos;shsangiz, yaqinlashganda eslatamiz!
        </div>
      ) : (
        <div className="space-y-2">
          {sortedReminders.map((rem) => {
            const monthLabel = MONTHS_UZ[Math.max(0, rem.birthMonth - 1)] || "";
            const daysBadge =
              rem.daysLeft === 0
                ? "Bugun!"
                : rem.daysLeft === 1
                ? "Ertaga"
                : `${rem.daysLeft} kun qoldi`;
            return (
              <div
                key={rem.id}
                className="p-3 rounded-2xl bg-[#FAF6F0] border border-[#E7D5C3] flex items-center justify-between gap-2.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-extrabold text-[#23140B] truncate">
                      {rem.friendName}
                    </span>
                    <span className="text-[10.5px] font-semibold text-[#6E5647]">
                      · {rem.relation}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[11px] text-[#5B2E10] mt-0.5 tabular-nums flex-wrap">
                    <span className="inline-flex items-center gap-1 font-bold">
                      <Calendar className="w-3 h-3" />
                      {rem.birthDay} {monthLabel}
                    </span>
                    <span className="text-[#6E5647]">· {daysBadge}</span>
                    <span className="text-[#8A6D5B]">
                      · {rem.notifyDaysBefore === 0 ? "O'sha kuni" : `${rem.notifyDaysBefore} kun oldin`}
                    </span>
                  </div>
                  {rem.notes && (
                    <p className="text-[10.5px] text-[#6E5647] mt-0.5 truncate">{rem.notes}</p>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {onOrderCakeForFriend && (
                    <button
                      type="button"
                      onClick={() => onOrderCakeForFriend(rem.friendName)}
                      className="min-h-[36px] px-2.5 py-1.5 rounded-xl bg-white hover:bg-amber-50 border border-[#D8C9B8] text-[10.5px] font-bold text-[#5B2E10] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <CakeSlice className="w-3.5 h-3.5" />
                      <span>Tort</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteReminder(rem.id)}
                    aria-label="Eslatmani o'chirish"
                    className="min-h-[36px] min-w-[36px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 flex items-center justify-center cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
