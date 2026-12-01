/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { UserAvatar } from "@/components/UserAvatar";
import { useConfirm } from "@/components/useConfirm";
import { useAsyncData } from "@/hooks/use-async-data";
import {
  fetchScheduleRows,
  saveScheduleDay,
  deleteScheduleRow,
  type DayTarget,
  type ScheduleRow,
} from "@/lib/barber-schedule";
import { formatDateVN, toDateKey } from "@/lib/format";
import { reportError } from "@/lib/errors";
import { timeToMinutes } from "@/lib/slots";
import type { Booking, User } from "@/lib/types";

/** Thứ hiển thị: từ Thứ Hai đến Chủ nhật (quy ước FE: 0 = Chủ nhật). */
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_LABEL: Record<number, string> = {
  0: "Chủ nhật",
  1: "Thứ Hai",
  2: "Thứ Ba",
  3: "Thứ Tư",
  4: "Thứ Năm",
  5: "Thứ Sáu",
  6: "Thứ Bảy",
};
const DEFAULT_START = "08:00";
const DEFAULT_END = "20:00";
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Mỗi phần tử ứng với một ngày, index = dayOfWeek (0..6). */
type WeekDraft = DayTarget[];

function buildWeek(rows: ScheduleRow[]): WeekDraft {
  return [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const dayRows = rows.filter((r) => r.dayOfWeek === day);
    const active = dayRows.find((r) => !r.isOff);
    if (!active) {
      return {
        dayOfWeek: day,
        isOff: true,
        startTime: DEFAULT_START,
        endTime: DEFAULT_END,
      };
    }
    return {
      dayOfWeek: day,
      isOff: false,
      startTime: active.startTime,
      endTime: active.endTime,
    };
  });
}

function validateDay(d: DayTarget): string | null {
  if (d.isOff) return null;
  if (!TIME_PATTERN.test(d.startTime) || !TIME_PATTERN.test(d.endTime)) {
    return "Giờ không hợp lệ (dạng HH:mm).";
  }
  if (timeToMinutes(d.startTime) >= timeToMinutes(d.endTime)) {
    return "Giờ kết thúc phải sau giờ bắt đầu.";
  }
  return null;
}

function isChanged(a: DayTarget, b: DayTarget): boolean {
  if (a.isOff !== b.isOff) return true;
  if (a.isOff) return false;
  return a.startTime !== b.startTime || a.endTime !== b.endTime;
}

/** Lịch đang đặt (chờ xác nhận / đã nhận) từ hôm nay trở đi mà nằm ngoài ca mới. */
function findConflicts(
  bookings: Booking[],
  barberId: string,
  changed: DayTarget[],
  todayKey: string,
): Booking[] {
  const byDay = new Map(changed.map((d) => [d.dayOfWeek, d]));
  return bookings
    .filter((b) => {
      if (b.barberId !== barberId) return false;
      if (b.status !== "pending" && b.status !== "confirmed") return false;
      if (b.date < todayKey) return false;
      const d = byDay.get(new Date(`${b.date}T00:00:00`).getDay());
      if (!d) return false;
      if (d.isOff) return true;
      return b.time < d.startTime || b.endTime > d.endTime;
    })
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
}

/** Lịch đang đặt (chờ xác nhận / đã nhận) từ hôm nay trở đi, rơi vào ngày `day` và chồng lên một trong các khung giờ. */
function findBookingsInWindows(
  bookings: Booking[],
  barberId: string,
  day: number,
  windows: { start: string; end: string }[],
  todayKey: string,
): Booking[] {
  return bookings
    .filter((b) => {
      if (b.barberId !== barberId) return false;
      if (b.status !== "pending" && b.status !== "confirmed") return false;
      if (b.date < todayKey) return false;
      if (new Date(`${b.date}T00:00:00`).getDay() !== day) return false;
      return windows.some((w) => b.time < w.end && b.endTime > w.start);
    })
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
}

interface BarberScheduleEditorProps {
  barbers: User[];
  bookings: Booking[];
}

export function BarberScheduleEditor({
  barbers,
  bookings,
}: BarberScheduleEditorProps) {
  const { ask, confirmDialog } = useConfirm();
  const [barberId, setBarberId] = useState("");
  const [draft, setDraft] = useState<WeekDraft>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!barberId && barbers.length > 0) setBarberId(barbers[0].id);
  }, [barbers, barberId]);

  const loadRows = useCallback(() => fetchScheduleRows(barberId), [barberId]);
  const {
    data: rows,
    loading,
    reload,
  } = useAsyncData(loadRows, {
    enabled: Boolean(barberId),
    errorMessage: "Không tải được lịch làm việc của thợ.",
  });

  const currentRows = useMemo(() => rows ?? [], [rows]);
  const original = useMemo(() => buildWeek(currentRows), [currentRows]);

  useEffect(() => {
    setDraft(buildWeek(currentRows));
  }, [currentRows]);

  // Ngày có nhiều ca đang bật (dữ liệu cũ): sẽ được gộp về một ca khi lưu
  const extraDays = useMemo(
    () =>
      new Set(
        DAY_ORDER.filter(
          (day) =>
            currentRows.filter((r) => r.dayOfWeek === day && !r.isOff).length >
            1,
        ),
      ),
    [currentRows],
  );

  const targets = useMemo(
    () =>
      draft.filter(
        (d) =>
          isChanged(d, original[d.dayOfWeek]) || extraDays.has(d.dayOfWeek),
      ),
    [draft, original, extraDays],
  );

  const hasInvalid = draft.some((d) => !!validateDay(d));
  const noRows = !loading && currentRows.length === 0;

  const barberName = barbers.find((b) => b.id === barberId)?.name ?? "";

  const hasRows = (day: number) => currentRows.some((r) => r.dayOfWeek === day);

  const runDelete = async (dayRows: ScheduleRow[], day: number) => {
    setSaving(true);
    try {
      for (const r of dayRows) {
        await deleteScheduleRow(barberId, r.id);
      }
      toast.success(`Đã xoá lịch ${DAY_LABEL[day]} của ${barberName}.`);
    } catch (err) {
      reportError(err, "Không xoá được lịch làm việc.");
    } finally {
      setSaving(false);
      reload();
    }
  };

  const handleDeleteDay = (day: number) => {
    const dayRows = currentRows.filter((r) => r.dayOfWeek === day);
    if (dayRows.length === 0) return;

    const windows = dayRows
      .filter((r) => !r.isOff)
      .map((r) => ({ start: r.startTime, end: r.endTime }));
    const conflicts =
      windows.length === 0
        ? []
        : findBookingsInWindows(
            bookings,
            barberId,
            day,
            windows,
            toDateKey(new Date()),
          );

    const removeDay = () => void runDelete(dayRows, day);

    if (conflicts.length === 0) {
      ask({
        title: `Xoá lịch ${DAY_LABEL[day]}?`,
        description: `${barberName} sẽ không nhận khách vào ${DAY_LABEL[day]} nữa, cho đến khi bạn tạo lại lịch.`,
        destructive: true,
        confirmLabel: "Xoá lịch",
        onConfirm: removeDay,
      });
      return;
    }

    const preview = conflicts
      .slice(0, 8)
      .map(
        (b) =>
          `${formatDateVN(b.date)} ${b.time}–${b.endTime} (${b.customerName})`,
      )
      .join("; ");
    ask({
      title: `${conflicts.length} lịch đặt sẽ bị ảnh hưởng`,
      description: `${preview}${conflicts.length > 8 ? "; ..." : ""}. Sau khi xoá lịch ${DAY_LABEL[day]}, các lịch này sẽ nằm ngoài ca làm việc. Bạn vẫn muốn xoá?`,
      destructive: true,
      confirmLabel: "Vẫn xoá",
      onConfirm: removeDay,
    });
  };

  const updateDay = (day: number, patch: Partial<DayTarget>) =>
    setDraft((prev) =>
      prev.map((d) => (d.dayOfWeek === day ? { ...d, ...patch } : d)),
    );

  const persist = async (toSave: DayTarget[]) => {
    setSaving(true);
    try {
      for (const d of toSave) {
        const rowsOfDay = currentRows.filter(
          (r) => r.dayOfWeek === d.dayOfWeek,
        );
        await saveScheduleDay(barberId, d, rowsOfDay);
      }
      toast.success(`Đã lưu lịch làm việc của ${barberName}.`);
    } catch (err) {
      reportError(err, "Không lưu được lịch làm việc.");
    } finally {
      setSaving(false);
      reload();
    }
  };

  const handleSave = () => {
    const bad = draft
      .map((d) => ({ d, err: validateDay(d) }))
      .find((x) => x.err);
    if (bad) {
      toast.error(`${DAY_LABEL[bad.d.dayOfWeek]}: ${bad.err}`);
      return;
    }
    if (targets.length === 0) {
      toast.info("Không có thay đổi nào.");
      return;
    }

    const conflicts = findConflicts(
      bookings,
      barberId,
      targets,
      toDateKey(new Date()),
    );
    if (conflicts.length === 0) {
      void persist(targets);
      return;
    }

    const preview = conflicts
      .slice(0, 8)
      .map(
        (b) =>
          `${formatDateVN(b.date)} ${b.time}–${b.endTime} (${b.customerName})`,
      )
      .join("; ");
    ask({
      title: `${conflicts.length} lịch đặt sẽ nằm ngoài ca mới`,
      description: `${preview}${conflicts.length > 8 ? "; ..." : ""}. Bạn vẫn muốn lưu lịch này?`,
      destructive: true,
      onConfirm: () => void persist(targets),
    });
  };

  return (
    <>
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-white">
              Lịch Làm Việc Của Thợ
            </h2>
            <p className="text-xs text-slate-400">
              Mỗi ngày một ca. Ngày nghỉ thì khách không đặt được lịch.
            </p>
          </div>
          <div className="w-full sm:w-64 space-y-1">
            <Label className="text-xs text-slate-300">Chọn thợ</Label>
            <Select value={barberId} onValueChange={(v) => setBarberId(v)}>
              <SelectTrigger className="h-9 text-xs bg-slate-800 border-slate-700">
                <SelectValue placeholder="Chọn thợ" />
              </SelectTrigger>
              <SelectContent>
                {barbers.map((b) => (
                  <SelectItem key={b.id} value={b.id} className="text-xs">
                    {b.name}
                    {b.isLocked ? " (đã khoá)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {barberId && (
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <UserAvatar name={barberName} role="barber" size="sm" />
            <span className="font-semibold">{barberName}</span>
          </div>
        )}

        {noRows && barberId && (
          <p className="text-xs text-gold">
            {barberName} chưa có lịch. Bật làm việc cho các ngày cần nhận khách,
            chọn giờ rồi bấm Lưu lịch tuần.
          </p>
        )}

        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
          {loading ? (
            <p className="text-xs text-slate-500">Đang tải lịch...</p>
          ) : (
            DAY_ORDER.map((day) => {
              const d = draft[day];
              if (!d) return null;
              const err = validateDay(d);
              return (
                <div
                  key={day}
                  className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800"
                >
                  <span className="w-24 text-xs font-semibold text-slate-200">
                    {DAY_LABEL[day]}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant={d.isOff ? "outline" : "gold"}
                    className="h-8 w-28 text-xs"
                    onClick={() => updateDay(day, { isOff: !d.isOff })}
                  >
                    {d.isOff ? "Nghỉ" : "Làm việc"}
                  </Button>
                  <div className="flex items-center gap-2">
                    <Input
                      type="time"
                      step={60}
                      value={d.startTime}
                      disabled={d.isOff}
                      onChange={(e) =>
                        updateDay(day, { startTime: e.target.value })
                      }
                      className="h-8 w-32 font-mono text-xs bg-slate-800 border-slate-700"
                    />
                    <span className="text-xs text-slate-500">→</span>
                    <Input
                      type="time"
                      step={60}
                      value={d.endTime}
                      disabled={d.isOff}
                      onChange={(e) =>
                        updateDay(day, { endTime: e.target.value })
                      }
                      className="h-8 w-32 font-mono text-xs bg-slate-800 border-slate-700"
                    />
                  </div>
                  {err && <span className="text-[11px] text-bad">{err}</span>}
                  {!hasRows(day) && (
                    <span className="text-[11px] text-slate-500">
                      Chưa có lịch
                    </span>
                  )}
                  {hasRows(day) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={saving}
                      onClick={() => handleDeleteDay(day)}
                      className="h-8 text-xs gap-1.5 border-slate-700 text-bad sm:ml-auto"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Xoá lịch
                    </Button>
                  )}
                  {extraDays.has(day) && (
                    <span className="text-[11px] text-gold">
                      Đang có nhiều ca, sẽ gộp về một ca khi lưu.
                    </span>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="flex justify-end">
          <Button
            type="button"
            variant="gold"
            size="sm"
            disabled={saving || loading || targets.length === 0 || hasInvalid}
            onClick={handleSave}
            className="text-xs font-semibold"
          >
            {saving
              ? "Đang lưu..."
              : `Lưu lịch tuần${targets.length > 0 ? ` (${targets.length} ngày thay đổi)` : ""}`}
          </Button>
        </div>
      </div>
      {confirmDialog}
    </>
  );
}
