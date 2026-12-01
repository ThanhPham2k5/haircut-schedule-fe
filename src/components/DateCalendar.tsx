/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toDateKey } from "@/lib/format";
import { cn } from "@/lib/utils";

const WEEKDAY_HEADERS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/** "yyyy-MM-dd" -> Date theo giờ địa phương (tránh lệch múi giờ của new Date(string)). */
function parseDateKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

function monthIndex(d: Date): number {
  return d.getFullYear() * 12 + d.getMonth();
}

interface DateCalendarProps {
  /** Ngày đang chọn, yyyy-MM-dd */
  value: string;
  onChange: (dateKey: string) => void;
  /** Ngày nhỏ nhất được chọn, yyyy-MM-dd */
  minDate: string;
  /** Ngày lớn nhất được chọn, yyyy-MM-dd */
  maxDate: string;
  /** Ngày bị vô hiệu hoá thêm, ví dụ thợ nghỉ. */
  isDisabled?: (dateKey: string) => boolean;
}

export function DateCalendar({
  value,
  onChange,
  minDate,
  maxDate,
  isDisabled,
}: DateCalendarProps) {
  const [view, setView] = useState(() => {
    const d = parseDateKey(value || minDate);
    return { year: d.getFullYear(), month: d.getMonth() };
  });

  // Khi ngày được chọn từ bên ngoài, lịch nhảy đến đúng tháng đó
  useEffect(() => {
    const d = parseDateKey(value || minDate);
    setView({ year: d.getFullYear(), month: d.getMonth() });
  }, [value, minDate]);

  const viewIndex = view.year * 12 + view.month;
  const minIndex = monthIndex(parseDateKey(minDate));
  const maxIndex = monthIndex(parseDateKey(maxDate));

  const cells = useMemo(() => {
    const first = new Date(view.year, view.month, 1);
    const daysInMonth = new Date(view.year, view.month + 1, 0).getDate();
    const offset = (first.getDay() + 6) % 7; // tuần bắt đầu từ thứ Hai
    const list: (string | null)[] = Array.from({ length: offset }, () => null);
    for (let day = 1; day <= daysInMonth; day++) {
      list.push(toDateKey(new Date(view.year, view.month, day)));
    }
    return list;
  }, [view]);

  const goToMonth = (delta: number) =>
    setView((v) => {
      const next = new Date(v.year, v.month + delta, 1);
      return { year: next.getFullYear(), month: next.getMonth() };
    });

  const todayKey = toDateKey(new Date());

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950 p-3">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          onClick={() => goToMonth(-1)}
          disabled={viewIndex <= minIndex}
          aria-label="Tháng trước"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
        <span className="text-sm font-semibold text-white">
          Tháng {view.month + 1}/{view.year}
        </span>
        <button
          type="button"
          onClick={() => goToMonth(1)}
          disabled={viewIndex >= maxIndex}
          aria-label="Tháng sau"
          className="rounded-lg p-1.5 text-slate-300 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-1 grid grid-cols-7 gap-1">
        {WEEKDAY_HEADERS.map((h) => (
          <span
            key={h}
            className="text-center text-[11px] font-semibold text-slate-500"
          >
            {h}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((key, i) => {
          if (!key) return <span key={`empty-${i}`} />;
          const outOfRange = key < minDate || key > maxDate;
          const off = !outOfRange && !!isDisabled?.(key);
          const disabled = outOfRange || off;
          const selected = key === value;
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              title={off ? "Thợ nghỉ ngày này" : undefined}
              onClick={() => onChange(key)}
              className={cn(
                "h-9 rounded-lg text-xs font-mono transition-all",
                selected
                  ? "bg-amber-500 font-bold text-neutral-950 shadow-md"
                  : disabled
                    ? "cursor-not-allowed text-slate-600 line-through opacity-60"
                    : "cursor-pointer text-slate-200 hover:bg-slate-800",
                key === todayKey && !selected && "ring-1 ring-amber-500/50",
              )}
            >
              {Number(key.slice(8))}
            </button>
          );
        })}
      </div>

      <p className="mt-2 text-[11px] text-slate-500">
        Ô gạch ngang không đặt được: đã qua, ngoài phạm vi đặt lịch, hoặc thợ
        nghỉ.
      </p>
    </div>
  );
}
