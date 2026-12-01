/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useState, useEffect, useMemo, useCallback } from "react";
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
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FieldError } from "@/components/FieldError";
import { DateCalendar } from "@/components/DateCalendar";
import type {
  Booking,
  BookingStatus,
  BusyRange,
  Service,
  User,
} from "@/lib/types";
import { adminUpdateBooking, fetchBarberSchedule } from "@/lib/data";
import { fetchBarberBookingsOnDate } from "@/lib/availability";
import {
  activeShiftsOn,
  busyFromBookings,
  checkStartTime,
  freeFromShifts,
  BUFFER_MINUTES,
  minutesToTime,
  timeToMinutes,
} from "@/lib/slots";
import { formatDateVN, shortBookingCode, toDateKey } from "@/lib/format";
import { getStatusLabel, getStatusBadgeVariant } from "@/lib/statusHelper";
import type { FieldErrors } from "@/lib/validation";
import { reportError } from "@/lib/errors";
import { useAsyncData } from "@/hooks/use-async-data";
import { toast } from "sonner";
import { addDays } from "date-fns";
import { Clock, Scissors } from "lucide-react";

/** Trạng thái admin được phép đặt (BE chưa hỗ trợ IN_PROGRESS). */
const EDITABLE_STATUSES: {
  value: BookingStatus;
  label: string;
  className: string;
}[] = [
  { value: "pending", label: "Chờ xác nhận", className: "text-gold" },
  { value: "confirmed", label: "Đã xác nhận", className: "text-ok" },
  { value: "completed", label: "Đã hoàn thành", className: "text-info" },
  { value: "cancelled", label: "Đã hủy", className: "text-bad" },
];

interface EditBookingModalProps {
  booking: Booking | null;
  isOpen: boolean;
  barbers: User[];
  /** Giữ để tương thích với nơi gọi; không dùng vì BE không cho đổi dịch vụ. */
  services?: Service[];
  onClose: () => void;
  onSuccess?: () => void;
}

export function EditBookingModal({
  booking,
  isOpen,
  barbers,
  onClose,
  onSuccess,
}: EditBookingModalProps) {
  // Chỉ sửa ngày, giờ và trạng thái. Thợ và dịch vụ giữ nguyên (BE không cho đổi).
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [selectedStatus, setSelectedStatus] =
    useState<BookingStatus>("pending");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (!booking) return;
    setSelectedDate(booking.date);
    setSelectedTime(booking.time);
    setSelectedStatus(booking.status);
    setErrors({});
  }, [booking]);

  const barberId = booking?.barberId ?? "";
  const duration = booking?.durationMinutes || 30;
  const selectedBarber = barbers.find((b) => b.id === barberId);
  const ready = isOpen && !!booking && !!selectedDate;

  // Ca làm việc của thợ (admin được phép đọc)
  const loadSchedule = useCallback(
    () => fetchBarberSchedule(barberId),
    [barberId],
  );
  const { data: schedule, loading: scheduleLoading } = useAsyncData(
    loadSchedule,
    {
      enabled: isOpen && !!booking,
      errorMessage: "Không tải được lịch làm việc của thợ.",
    },
  );

  // Lịch đã đặt của thợ trong ngày được chọn (để tự loại trừ chính lịch đang sửa)
  const loadBookings = useCallback(
    () => fetchBarberBookingsOnDate(barberId, selectedDate),
    [barberId, selectedDate],
  );
  const { data: dayBookings, loading: bookingsLoading } = useAsyncData(
    loadBookings,
    {
      enabled: ready,
      errorMessage: "Không tải được lịch đã đặt trong ngày.",
    },
  );

  const dayLoading = scheduleLoading || bookingsLoading;

  const shifts = useMemo(
    () =>
      schedule && selectedDate ? activeShiftsOn(schedule, selectedDate) : [],
    [schedule, selectedDate],
  );

  const busy = useMemo<BusyRange[]>(
    () => busyFromBookings(dayBookings ?? [], booking?.id),
    [dayBookings, booking?.id],
  );

  const free = useMemo(() => freeFromShifts(shifts, busy), [shifts, busy]);

  const isOriginalSlot =
    !!booking && booking.date === selectedDate && booking.time === selectedTime;

  const timeCheck = useMemo(() => {
    if (!selectedTime) {
      return { ok: false as const, message: "Vui lòng nhập giờ bắt đầu." };
    }
    return checkStartTime({
      dateKey: selectedDate,
      startTime: selectedTime,
      durationMinutes: duration,
      free,
      // Giữ nguyên khung cũ đã qua giờ thì không chặn (để admin đổi trạng thái)
      skipPastCheck: isOriginalSlot,
    });
  }, [selectedTime, selectedDate, duration, free, isOriginalSlot]);

  const isDayOff = (dateKey: string) =>
    schedule ? activeShiftsOn(schedule, dateKey).length === 0 : false;

  const minDate =
    booking && booking.date < toDateKey(new Date())
      ? booking.date
      : toDateKey(new Date());
  const maxDate = toDateKey(addDays(new Date(), 365));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;

    const nextErrors: FieldErrors = {};
    if (!selectedDate) nextErrors.date = "Vui lòng chọn ngày hẹn";
    if (!selectedTime) nextErrors.time = "Vui lòng nhập giờ bắt đầu";
    if (!selectedStatus) nextErrors.status = "Vui lòng chọn trạng thái";
    setErrors(nextErrors);
    const firstError = Object.values(nextErrors)[0];
    if (firstError) {
      toast.error(firstError);
      return;
    }
    if (!timeCheck.ok) {
      toast.error(timeCheck.message);
      return;
    }

    setIsSubmitting(true);
    try {
      await adminUpdateBooking({
        bookingId: booking.id,
        date: selectedDate,
        time: selectedTime,
        status: selectedStatus,
      });
      toast.success("Cập nhật lịch hẹn thành công!", {
        description: `Mã lịch hẹn: ${shortBookingCode(booking.id)} của khách ${booking.customerName}.`,
      });
      onSuccess?.();
      onClose();
    } catch (err) {
      reportError(err, "Không thể cập nhật lịch hẹn.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!booking) return null;

  const endPreview = timeCheck.ok
    ? minutesToTime(timeToMinutes(selectedTime) + duration)
    : "";

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto border-slate-700 bg-slate-900 text-slate-100 shadow-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between pr-6">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/20 text-gold border border-amber-500/30">
                <Scissors className="h-4 w-4" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-white">
                  Chỉnh Sửa Thông Tin Lịch Hẹn
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-400">
                  Mã phiếu:{" "}
                  <span className="font-mono text-slate-300">
                    {shortBookingCode(booking.id)}
                  </span>
                </DialogDescription>
              </div>
            </div>
            <Badge variant={getStatusBadgeVariant(selectedStatus)}>
              {getStatusLabel(selectedStatus)}
            </Badge>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          {/* Thông tin khách (chỉ xem) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-950/70 p-3.5 rounded-xl border border-slate-800 text-xs">
            <div>
              <span className="text-slate-500 block">Khách hàng</span>
              <span className="text-white font-semibold">
                {booking.customerName}
              </span>
            </div>
            {booking.customerPhone && (
              <div>
                <span className="text-slate-500 block">Số điện thoại</span>
                <span className="text-slate-200">{booking.customerPhone}</span>
              </div>
            )}
            {booking.customerEmail && (
              <div>
                <span className="text-slate-500 block">Email</span>
                <span className="text-slate-200 break-all">
                  {booking.customerEmail}
                </span>
              </div>
            )}
          </div>

          {/* Dịch vụ và thợ (chỉ xem) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <Label className="text-xs text-slate-300">Dịch vụ</Label>
              <div className="flex items-center gap-2 h-9 px-3 rounded-md border border-slate-700 bg-slate-800 text-slate-200">
                <Scissors className="h-3.5 w-3.5 text-gold shrink-0" />
                <span className="truncate">
                  {booking.services.map((s) => s.name).join(", ") || "—"} •{" "}
                  {duration} phút
                </span>
              </div>
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-slate-300">Thợ phụ trách</Label>
              <div className="flex items-center h-9 px-3 rounded-md border border-slate-700 bg-slate-800 text-slate-200">
                <span className="truncate">{selectedBarber?.name ?? "—"}</span>
              </div>
            </div>
          </div>

          {/* Trạng thái */}
          <div className="space-y-1">
            <Label className="text-xs text-slate-300">Trạng thái</Label>
            <Select
              value={selectedStatus}
              onValueChange={(v) => setSelectedStatus(v as BookingStatus)}
            >
              <SelectTrigger className="h-9 text-xs bg-slate-800 border-slate-700">
                <SelectValue placeholder="Chọn trạng thái" />
              </SelectTrigger>
              <SelectContent>
                {EDITABLE_STATUSES.map((st) => (
                  <SelectItem
                    key={st.value}
                    value={st.value}
                    className={`text-xs ${st.className}`}
                  >
                    {st.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={errors.status} />
          </div>

          {/* Ngày hẹn bằng lịch: ngày thợ nghỉ bị vô hiệu hoá */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs text-slate-300">Ngày hẹn</Label>
              <span className="text-[11px] text-gold font-mono">
                {formatDateVN(selectedDate)}
              </span>
            </div>
            <DateCalendar
              value={selectedDate}
              onChange={(key) => {
                setSelectedDate(key);
                setSelectedTime("");
              }}
              minDate={minDate}
              maxDate={maxDate}
              isDisabled={isDayOff}
            />
            <FieldError message={errors.date} />
          </div>

          {/* Tình trạng ngày */}
          <div className="space-y-2 pt-1">
            <Label className="text-xs text-slate-300 flex items-center gap-1.5 font-bold">
              <Clock className="h-3.5 w-3.5 text-gold" />
              Tình trạng ngày {formatDateVN(selectedDate)}
            </Label>
            {dayLoading ? (
              <p className="text-xs text-slate-500">Đang tải khung giờ...</p>
            ) : free.length === 0 ? (
              <p className="text-xs text-bad">
                Thợ nghỉ hoặc đã kín lịch ngày này.
              </p>
            ) : (
              <div className="space-y-1.5 rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs">
                <p>
                  <span className="text-ok">Khung trống: </span>
                  <span className="font-mono text-slate-200">
                    {free.map((r) => `${r.start}–${r.end}`).join(", ")}
                  </span>
                </p>
                <p>
                  <span className="text-slate-400">
                    Khung bận (đã có lịch, kể cả đệm {BUFFER_MINUTES}{" "}
                    phút):{" "}
                  </span>
                  <span className="font-mono text-slate-400">
                    {busy.length > 0
                      ? busy.map((r) => `${r.start}–${r.end}`).join(", ")
                      : "không có"}
                  </span>
                </p>
              </div>
            )}
          </div>

          {/* Giờ bắt đầu nhập theo từng phút */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Label
                htmlFor="edit-start-time"
                className="text-xs text-slate-300"
              >
                Giờ bắt đầu (nhập theo phút)
              </Label>
              {endPreview && (
                <span className="text-[11px] text-slate-400 font-mono">
                  Kết thúc dự kiến: {endPreview} ({duration} phút)
                </span>
              )}
            </div>
            <Input
              id="edit-start-time"
              type="time"
              step={60}
              value={selectedTime}
              disabled={dayLoading || free.length === 0}
              onChange={(e) => setSelectedTime(e.target.value)}
              className="h-9 w-full font-mono text-xs bg-slate-800 border-slate-700 sm:max-w-[200px]"
            />
            <p className={`text-xs ${timeCheck.ok ? "text-ok" : "text-bad"}`}>
              {timeCheck.ok ? "Khung giờ hợp lệ." : timeCheck.message}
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
              Hủy bỏ
            </Button>
            <Button
              type="submit"
              variant="gold"
              size="sm"
              disabled={isSubmitting || dayLoading || !timeCheck.ok}
              className="text-xs font-semibold"
            >
              {isSubmitting ? "Đang lưu..." : "Lưu Thay Đổi"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
