"use client";

import React, { useCallback, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DateCalendar } from "@/components/DateCalendar";
import type { Booking, BusyRange } from "@/lib/types";
import { rescheduleBooking } from "@/lib/data";
import { fetchBarberFree } from "@/lib/availability";
import {
  BUFFER_MINUTES,
  checkStartTime,
  mergeRanges,
  minutesToTime,
  timeToMinutes,
  trimTime,
} from "@/lib/slots";
import { formatDateVN, shortBookingCode, toDateKey } from "@/lib/format";
import { reportError } from "@/lib/errors";
import { useAsyncData } from "@/hooks/use-async-data";
import { addDays } from "date-fns";
import { toast } from "sonner";
import { Clock, Scissors } from "lucide-react";

interface RescheduleBookingModalProps {
  /** Lịch cần đổi. Chỉ mở khi lịch còn ở trạng thái chờ hoặc đã xác nhận. */
  booking: Booking;
  barberName?: string;
  onClose: () => void;
  onSuccess?: () => void;
}

/**
 * Khách đổi ngày và giờ bắt đầu của lịch đã đặt.
 * Thợ và dịch vụ giữ nguyên (BE không cho đổi).
 * BE chỉ chặn lịch đã hoàn thành hoặc đã hủy; kiểm tra quá khứ và trùng lịch làm ở FE và BE.
 */
export function RescheduleBookingModal({
  booking,
  barberName,
  onClose,
  onSuccess,
}: RescheduleBookingModalProps) {
  const originalTime = trimTime(booking.time);
  const originalEnd = trimTime(booking.endTime);
  const durationMinutes =
    booking.durationMinutes > 0
      ? booking.durationMinutes
      : timeToMinutes(originalEnd) - timeToMinutes(originalTime);

  const [selectedDate, setSelectedDate] = useState<string>(booking.date);
  const [selectedTime, setSelectedTime] = useState<string>(originalTime);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const todayKey = toDateKey(new Date());
  const minDate = todayKey;
  const maxDate = toDateKey(addDays(new Date(), 365));

  // Khung trống của thợ trong ngày được chọn (BE đã trừ lịch đặt và đệm)
  const loadFree = useCallback(
    () => fetchBarberFree(booking.barberId, selectedDate),
    [booking.barberId, selectedDate],
  );
  const {
    data: free = [],
    loading: freeLoading,
    reload: reloadFree,
  } = useAsyncData(loadFree, {
    errorMessage: "Không tải được khung giờ trống.",
  });

  // BE tính lịch PENDING/CONFIRMED là bận cả phần đệm sau lịch, nên lịch hiện tại của khách
  // đang chặn [bắt đầu, kết thúc + đệm] trong ngày gốc. Trả lại đúng khoảng đó để khách giữ
  // nguyên hoặc dời trong ngày, giống cách admin bỏ qua chính lịch đang sửa.
  const sameDay = selectedDate === booking.date;
  const freeForCheck = useMemo<BusyRange[]>(() => {
    if (!sameDay) return free;
    const ownEnd = timeToMinutes(originalEnd);
    const bufferEnd = ownEnd + BUFFER_MINUTES;
    // Phần đệm chỉ được trả lại khi BE đang có khung trống ngay sau đệm, tức là còn nằm trong ca.
    // Trường hợp ngược lại (hết ca hoặc sát lịch khác) thì giữ phần đệm bận để không nhận giờ sai.
    const bufferIsOpen =
      bufferEnd <= 24 * 60 &&
      free.some((r) => timeToMinutes(r.start) === bufferEnd);
    const releasedEnd = bufferIsOpen ? minutesToTime(bufferEnd) : originalEnd;
    return mergeRanges([...free, { start: originalTime, end: releasedEnd }]);
  }, [free, sameDay, originalTime, originalEnd]);

  const timeCheck = useMemo(() => {
    if (!selectedTime) {
      return { ok: false as const, message: "Vui lòng nhập giờ bắt đầu." };
    }
    return checkStartTime({
      dateKey: selectedDate,
      startTime: selectedTime,
      durationMinutes,
      free: freeForCheck,
    });
  }, [selectedDate, selectedTime, durationMinutes, freeForCheck]);

  const unchanged =
    selectedDate === booking.date && selectedTime === originalTime;

  const handleDateChange = (key: string) => {
    setSelectedDate(key);
    setSelectedTime("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!timeCheck.ok) {
      return;
    }
    if (unchanged) {
      onClose();
      return;
    }

    setIsSubmitting(true);
    try {
      await rescheduleBooking(booking.id, selectedDate, selectedTime);
      toast.success("Đã đổi lịch hẹn", {
        description: `Lịch ${shortBookingCode(booking.id)} mới: ${selectedTime} ngày ${formatDateVN(selectedDate)}.`,
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      reportError(err, "Không đổi được lịch hẹn. Vui lòng thử lại.");
      // Khung vừa bị người khác đặt hoặc thợ có thay đổi: tải lại khung trống
      void reloadFree();
    } finally {
      setIsSubmitting(false);
    }
  };

  const endPreview = (() => {
    if (!timeCheck.ok) return "";
    const end = timeToMinutes(selectedTime) + durationMinutes;
    const h = String(Math.floor(end / 60)).padStart(2, "0");
    const m = String(end % 60).padStart(2, "0");
    return `${h}:${m}`;
  })();

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md bg-slate-900 border-slate-800 text-slate-100 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-white">Đổi Lịch Hẹn</DialogTitle>
          <DialogDescription className="text-xs text-slate-400">
            Mã lịch hẹn: {shortBookingCode(booking.id)}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-slate-300">Dịch vụ</Label>
              <div className="flex items-center h-9 px-3 rounded-md border border-slate-700 bg-slate-800 text-xs text-slate-200">
                <Scissors className="h-3.5 w-3.5 text-gold shrink-0 mr-1.5" />
                <span className="truncate">
                  {booking.services.map((s) => s.name).join(", ") ||
                    booking.serviceName}{" "}
                  • {durationMinutes} phút
                </span>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-300">Thợ cắt tóc</Label>
              <div className="flex items-center h-9 px-3 rounded-md border border-slate-700 bg-slate-800 text-xs text-slate-200">
                <span className="truncate">{barberName ?? "—"}</span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-slate-300">Ngày hẹn mới</Label>
              <span className="text-[11px] text-gold font-mono">
                {formatDateVN(selectedDate)}
              </span>
            </div>
            <DateCalendar
              value={selectedDate}
              onChange={handleDateChange}
              minDate={minDate}
              maxDate={maxDate}
            />
          </div>

          <div className="space-y-2 pt-1">
            <Label className="text-xs text-slate-300 flex items-center gap-1.5 font-bold">
              <Clock className="h-3.5 w-3.5 text-gold" />
              Khung trống ngày {formatDateVN(selectedDate)}
            </Label>
            {freeLoading ? (
              <p className="text-xs text-slate-500">Đang tải khung giờ...</p>
            ) : freeForCheck.length === 0 ? (
              <p className="text-xs text-bad">
                Thợ nghỉ hoặc đã kín lịch ngày này.
              </p>
            ) : (
              <p className="text-xs font-mono text-slate-200 rounded-xl border border-slate-800 bg-slate-950/80 p-3">
                {freeForCheck.map((r) => `${r.start}–${r.end}`).join(", ")}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label
                htmlFor="reschedule-start-time"
                className="text-xs text-slate-300"
              >
                Giờ bắt đầu mới (nhập theo phút)
              </Label>
              {endPreview && (
                <span className="text-[11px] text-slate-400 font-mono">
                  Kết thúc dự kiến: {endPreview} ({durationMinutes} phút)
                </span>
              )}
            </div>
            <Input
              id="reschedule-start-time"
              type="time"
              step={60}
              value={selectedTime}
              disabled={freeLoading || freeForCheck.length === 0}
              onChange={(e) => setSelectedTime(e.target.value)}
              className="h-9 w-full font-mono text-xs bg-slate-800 border-slate-700 sm:max-w-[200px]"
            />
            <p className={`text-xs ${timeCheck.ok ? "text-ok" : "text-bad"}`}>
              {timeCheck.ok
                ? unchanged
                  ? "Đây là lịch hiện tại của bạn."
                  : "Khung giờ hợp lệ."
                : timeCheck.message}
            </p>
          </div>

          <DialogFooter className="pt-2 gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              className="border-slate-700 text-xs"
            >
              Đóng
            </Button>
            <Button
              type="submit"
              variant="gold"
              size="sm"
              disabled={isSubmitting || freeLoading || !timeCheck.ok}
              className="text-xs font-semibold"
            >
              {isSubmitting ? "Đang lưu..." : "Xác nhận đổi lịch"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
