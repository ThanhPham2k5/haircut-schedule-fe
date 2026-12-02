"use client";

import React, { useState, useMemo, useCallback } from "react";
import { subDays } from "date-fns";
import { toast } from "sonner";
import {
  Calendar,
  Clock,
  Check,
  CheckCircle2,
  XCircle,
  Star,
  History,
} from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { AuthGuard } from "@/components/AuthGuard";
import { UserAvatar } from "@/components/UserAvatar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  fetchBarberSchedule,
  fetchBookings,
  setBookingStatus,
} from "@/lib/data";
import { formatVND, formatDateVN, toDateKey } from "@/lib/format";
import { timeToMinutes } from "@/lib/slots";
import { getStatusLabel, getStatusBadgeVariant } from "@/lib/statusHelper";
import { reportError } from "@/lib/errors";
import { useAsyncData } from "@/hooks/use-async-data";
import { useAuth } from "@/providers/auth-provider";
import { useConfirm } from "@/components/useConfirm";
import type { Booking, BarberScheduleDay, BookingStatus } from "@/lib/types";

/** Tên thứ theo quy ước FE: 0 = Chủ nhật. */
const DAY_NAMES: Record<number, string> = {
  0: "Chủ nhật",
  1: "Thứ Hai",
  2: "Thứ Ba",
  3: "Thứ Tư",
  4: "Thứ Năm",
  5: "Thứ Sáu",
  6: "Thứ Bảy",
};
/** Thứ hiển thị từ Thứ Hai đến Chủ nhật. */
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/**
 * Đơn thuộc một ca: chưa bị hủy, từ hôm nay trở đi, rơi vào đúng thứ của ca
 * và giờ bắt đầu nằm trong khoảng [startTime, endTime).
 */
function bookingsInShift(
  bookings: Booking[],
  shift: BarberScheduleDay,
  todayKey: string,
): Booking[] {
  const start = timeToMinutes(shift.startTime);
  const end = timeToMinutes(shift.endTime);
  return bookings
    .filter((b) => {
      if (b.status === "cancelled") return false;
      if (b.date < todayKey) return false;
      if (new Date(`${b.date}T00:00:00`).getDay() !== shift.dayOfWeek)
        return false;
      const t = timeToMinutes(b.time);
      return t >= start && t < end;
    })
    .sort((x, y) => (x.date + x.time).localeCompare(y.date + y.time));
}

/** Số đơn hiển thị mỗi trang trong lịch sử. */
const PAST_PAGE_SIZE = 10;

export default function BarberSchedulePage() {
  return (
    <AuthGuard allowedRoles={["barber"]} pageTitle="Ca làm việc của thợ">
      <ScheduleContent />
    </AuthGuard>
  );
}

function ScheduleContent() {
  const { user } = useAuth();
  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [pastDate, setPastDate] = useState<string>("");
  const [pastPage, setPastPage] = useState<number>(1);
  const { ask, confirmDialog } = useConfirm();

  // RLS chỉ trả về lịch hẹn của chính thợ đang đăng nhập
  const loadBookings = useCallback(() => fetchBookings(), []);
  const {
    data: bookings = [],
    loading: loadingBookings,
    reload,
  } = useAsyncData(loadBookings, {
    errorMessage: "Không tải được lịch làm việc.",
  });

  // Ca làm việc theo tuần của chính thợ
  const barberId = user?.id;
  const loadSchedule = useCallback(
    () => fetchBarberSchedule(barberId as string),
    [barberId],
  );
  const { data: schedule = [], loading: loadingSchedule } = useAsyncData(
    loadSchedule,
    {
      enabled: Boolean(barberId),
      errorMessage: "Không tải được ca làm việc.",
    },
  );

  const shifts = useMemo(
    () =>
      schedule
        .filter((s) => !s.isOff)
        .sort(
          (a, b) =>
            WEEK_ORDER.indexOf(a.dayOfWeek) - WEEK_ORDER.indexOf(b.dayOfWeek),
        ),
    [schedule],
  );

  // Mặc định: ca của hôm nay nếu có, không thì ca đầu tiên trong tuần
  const todayDow = new Date().getDay();
  const activeDay =
    selectedDay !== null && shifts.some((s) => s.dayOfWeek === selectedDay)
      ? selectedDay
      : (shifts.find((s) => s.dayOfWeek === todayDow)?.dayOfWeek ??
        shifts[0]?.dayOfWeek ??
        null);
  const currentShift = shifts.find((s) => s.dayOfWeek === activeDay) ?? null;

  const todayKey = toDateKey(new Date());
  const shiftRows = useMemo(
    () =>
      currentShift ? bookingsInShift(bookings, currentShift, todayKey) : [],
    [bookings, currentShift, todayKey],
  );

  // Nhóm đơn theo ngày
  const groups = useMemo(() => {
    const map = new Map<string, Booking[]>();
    shiftRows.forEach((b) => {
      const list = map.get(b.date) ?? [];
      list.push(b);
      map.set(b.date, list);
    });
    return Array.from(map.entries());
  }, [shiftRows]);

  // Thống kê của ca đang chọn
  const stats = useMemo(() => {
    const completed = shiftRows.filter((b) => b.status === "completed").length;
    const waiting = shiftRows.filter(
      (b) => b.status === "confirmed" || b.status === "pending",
    ).length;
    const totalRev = shiftRows
      .filter((b) => b.status === "completed")
      .reduce((sum, b) => sum + b.price, 0);
    return { total: shiftRows.length, completed, waiting, totalRev };
  }, [shiftRows]);

  const yesterdayKey = toDateKey(subDays(new Date(), 1));

  // Đơn đã qua (trước hôm nay), mới nhất lên trên, lọc theo ngày nếu đã chọn
  const pastRows = useMemo(
    () =>
      bookings
        .filter((b) => b.date < todayKey && (!pastDate || b.date === pastDate))
        .sort((x, y) => (y.date + y.time).localeCompare(x.date + x.time)),
    [bookings, todayKey, pastDate],
  );

  const pastTotalPages = Math.max(
    1,
    Math.ceil(pastRows.length / PAST_PAGE_SIZE),
  );
  const currentPastPage = Math.min(pastPage, pastTotalPages);

  const pastPageRows = useMemo(
    () =>
      pastRows.slice(
        (currentPastPage - 1) * PAST_PAGE_SIZE,
        currentPastPage * PAST_PAGE_SIZE,
      ),
    [pastRows, currentPastPage],
  );

  const pastGroups = useMemo(() => {
    const map = new Map<string, Booking[]>();
    pastPageRows.forEach((b) => {
      const list = map.get(b.date) ?? [];
      list.push(b);
      map.set(b.date, list);
    });
    return Array.from(map.entries());
  }, [pastPageRows]);

  // Doanh thu của đơn đã qua chỉ tính từ đơn đã hoàn thành
  const pastStats = useMemo(() => {
    const completed = pastRows.filter((b) => b.status === "completed");
    return {
      total: pastRows.length,
      cancelled: pastRows.filter((b) => b.status === "cancelled").length,
      completed: completed.length,
      revenue: completed.reduce((sum, b) => sum + b.price, 0),
    };
  }, [pastRows]);

  const handleUpdateStatus = async (
    bookingId: string,
    status: BookingStatus,
  ) => {
    setBusyId(bookingId);
    try {
      await setBookingStatus(bookingId, status);
      toast.success(`Đã chuyển trạng thái: ${getStatusLabel(status)}`);
      await reload();
    } catch (err) {
      reportError(err, "Không cập nhật được trạng thái.");
    } finally {
      setBusyId(null);
    }
  };

  const renderBooking = (booking: Booking, readOnly = false) => {
    const working = busyId === booking.id;
    return (
      <div
        key={booking.id}
        className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
          booking.status === "completed"
            ? "bg-slate-950/60 border-slate-800/60 opacity-80"
            : "bg-slate-900 border-slate-800"
        }`}
      >
        <div className="flex items-center gap-3 md:w-36 shrink-0">
          <span className="h-8 px-2 flex items-center justify-center rounded-lg text-xs font-mono font-bold bg-amber-500/15 text-gold border border-amber-500/40">
            {booking.time}–{booking.endTime}
          </span>
        </div>

        <div className="flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-bold text-white text-sm">
              {booking.customerName}
            </span>
            {booking.customerPhone && (
              <span className="text-xs text-slate-400">
                ({booking.customerPhone})
              </span>
            )}
            <Badge
              variant={getStatusBadgeVariant(booking.status)}
              className="text-[10px]"
            >
              {getStatusLabel(booking.status)}
            </Badge>
          </div>

          <div className="text-xs text-slate-400 flex items-center gap-2">
            <span className="text-slate-200 font-medium">
              {booking.serviceName}
            </span>
            <span>•</span>
            <span className="font-mono text-gold font-bold">
              {formatVND(booking.price)}
            </span>
            <span>•</span>
            <span className="font-mono">{booking.durationMinutes}p</span>
          </div>

          {booking.status === "pending" && (
            <p className="text-[11px] text-gold">
              Đơn mới đang chờ bạn xác nhận.
            </p>
          )}

          {booking.notes && (
            <p className="text-[11px] text-gold/80 italic">
              Yêu cầu khách: &ldquo;{booking.notes}&rdquo;
            </p>
          )}
        </div>

        {!readOnly && (
          <div className="flex items-center gap-1.5 self-end md:self-center">
            {booking.status === "pending" && (
              <Button
                size="sm"
                variant="emerald"
                disabled={working}
                onClick={() => handleUpdateStatus(booking.id, "confirmed")}
                className="h-8 px-3 text-xs font-semibold"
              >
                <Check className="h-3.5 w-3.5 mr-1" />
                {working ? "Đang xác nhận..." : "Xác nhận đơn"}
              </Button>
            )}

            {booking.status === "confirmed" && (
              <Button
                size="sm"
                variant="secondary"
                disabled={working}
                onClick={() => handleUpdateStatus(booking.id, "completed")}
                className="h-7 px-2.5 text-xs bg-emerald-600 text-[#fff] hover:bg-emerald-500"
              >
                <CheckCircle2 className="h-3.5 w-3.5 mr-1" />
                Cắt xong
              </Button>
            )}

            {booking.status !== "completed" && (
              <Button
                size="sm"
                variant="outline"
                disabled={working}
                onClick={() =>
                  ask({
                    title: "Hủy đơn này?",
                    description:
                      "Dùng khi khách không đến hoặc không thể cắt. Khung giờ sẽ được mở lại.",
                    confirmLabel: "Hủy đơn",
                    cancelLabel: "Quay lại",
                    destructive: true,
                    onConfirm: () =>
                      void handleUpdateStatus(booking.id, "cancelled"),
                  })
                }
                className="h-7 px-2.5 text-xs border-slate-700 text-slate-300 hover:text-bad hover:border-bad"
                title="Khách không đến / Hủy đơn"
              >
                <XCircle className="h-3.5 w-3.5 mr-1" />
                Hủy đơn
              </Button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-slate-100">
      <Navbar />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 py-8 space-y-6">
        {/* Hồ sơ thợ */}
        <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-5 shadow-xl flex items-center gap-4">
          <UserAvatar name={user?.name} role="barber" size="xl" />
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-white">{user?.name}</h1>
              <Badge variant="gold" className="text-[10px]">
                Master Barber
              </Badge>
            </div>
            {user?.specialty && (
              <p className="text-xs text-gold font-medium">{user.specialty}</p>
            )}
            <div className="flex items-center gap-2 text-xs text-slate-400 mt-1">
              {user?.rating != null && (
                <>
                  <span className="flex items-center gap-1 text-slate-200">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-gold" />
                    {user.rating} ({user.reviewCount ?? 0} lượt đánh giá)
                  </span>
                  <span>•</span>
                </>
              )}
              <span>SĐT: {user?.phone}</span>
            </div>
          </div>
        </div>

        {/* CÁC CA LÀM VIỆC TRONG TUẦN */}
        <div className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 shadow-xl space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Calendar className="h-4 w-4 text-gold" />
            Ca Làm Việc Trong Tuần
          </h2>

          {loadingSchedule && schedule.length === 0 ? (
            <p className="text-xs text-slate-500">Đang tải ca làm việc...</p>
          ) : shifts.length === 0 ? (
            <p className="text-xs text-slate-500">
              Bạn chưa có ca làm việc nào. Vui lòng liên hệ quản lý để được xếp
              lịch.
            </p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {WEEK_ORDER.map((day) => {
                const shift = shifts.find((s) => s.dayOfWeek === day);
                if (!shift) {
                  return (
                    <div
                      key={day}
                      className="p-3 rounded-xl border border-dashed border-slate-800 text-center"
                    >
                      <p className="text-xs text-slate-600">{DAY_NAMES[day]}</p>
                      <p className="text-[11px] text-slate-700 mt-1">Nghỉ</p>
                    </div>
                  );
                }
                const active = shift.dayOfWeek === activeDay;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelectedDay(day)}
                    className={`p-3 rounded-xl border text-center transition-all ${
                      active
                        ? "bg-amber-500/15 border-amber-500/50 shadow-md"
                        : "bg-slate-950/60 border-slate-800 hover:border-slate-600"
                    }`}
                  >
                    <p
                      className={`text-xs font-bold ${active ? "text-gold" : "text-slate-200"}`}
                    >
                      {DAY_NAMES[day]}
                    </p>
                    <p className="text-[11px] font-mono text-slate-400 mt-1">
                      {shift.startTime}–{shift.endTime}
                    </p>
                    {day === todayDow && (
                      <span className="inline-block mt-1.5 text-[10px] text-emerald-400">
                        Hôm nay
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* THỐNG KÊ CA ĐANG CHỌN */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
            <span className="text-xs text-slate-400 block font-medium">
              Tổng số khách ca này
            </span>
            <span className="text-2xl font-bold text-white mt-1 block">
              {stats.total}{" "}
              <span className="text-xs text-slate-500 font-normal">lượt</span>
            </span>
          </div>
          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
            <span className="text-xs text-slate-400 block font-medium">
              Đã hoàn thành
            </span>
            <span className="text-2xl font-bold text-info mt-1 block">
              {stats.completed}{" "}
              <span className="text-xs text-slate-500 font-normal">khách</span>
            </span>
          </div>
          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
            <span className="text-xs text-slate-400 block font-medium">
              Chờ phục vụ
            </span>
            <span className="text-2xl font-bold text-gold mt-1 block">
              {stats.waiting}{" "}
              <span className="text-xs text-slate-500 font-normal">khách</span>
            </span>
          </div>
          <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
            <span className="text-xs text-slate-400 block font-medium">
              Doanh thu (đã hoàn thành)
            </span>
            <span className="text-xl font-bold text-ok font-mono mt-1 block">
              {formatVND(stats.totalRev)}
            </span>
          </div>
        </div>

        {/* ĐƠN TRONG CA ĐANG CHỌN */}
        <div className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 shadow-xl space-y-4">
          <h2 className="text-base font-bold text-white flex items-center gap-2">
            <Clock className="h-4 w-4 text-gold" />
            {currentShift
              ? `Đơn Trong Ca ${DAY_NAMES[currentShift.dayOfWeek]} (${currentShift.startTime}–${currentShift.endTime})`
              : "Đơn Trong Ca"}
          </h2>

          {loadingBookings && bookings.length === 0 && (
            <p className="text-xs text-slate-500">Đang tải đơn đặt...</p>
          )}

          {!currentShift ? (
            <p className="text-xs text-slate-500 italic">
              Chọn một ca ở trên để xem các đơn đặt trong ca đó.
            </p>
          ) : shiftRows.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              Chưa có đơn nào trong ca này từ hôm nay trở đi.
            </p>
          ) : (
            <div className="space-y-5">
              {groups.map(([date, list]) => (
                <div key={date} className="space-y-2">
                  <p className="text-xs font-bold text-gold font-mono">
                    {formatDateVN(date)}
                    {date === todayKey && (
                      <span className="ml-2 text-emerald-400">Hôm nay</span>
                    )}
                  </p>
                  {list.map((b) => renderBooking(b))}
                </div>
              ))}
            </div>
          )}
        </div>
        {/* LỊCH SỬ ĐƠN ĐÃ QUA */}
        <div className="bg-slate-900/80 rounded-2xl border border-slate-800 p-5 shadow-xl space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <History className="h-4 w-4 text-gold" />
              Lịch Sử Đơn Đã Qua
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-400">Chọn ngày:</span>
              <input
                type="date"
                value={pastDate}
                max={yesterdayKey}
                onChange={(e) => {
                  setPastDate(e.target.value);
                  setPastPage(1);
                }}
                className="bg-slate-950 border border-slate-800 text-xs px-2.5 py-1 rounded-lg text-slate-200 focus:outline-none focus:border-amber-400"
              />
              {pastDate && (
                <>
                  <span className="text-xs text-gold font-mono">
                    ({formatDateVN(pastDate)})
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setPastDate("");
                      setPastPage(1);
                    }}
                    className="h-7 text-xs border-slate-700"
                  >
                    Xoá lọc
                  </Button>
                </>
              )}
            </div>
          </div>

          <p className="text-[11px] text-slate-500">
            {pastDate
              ? "Thống kê theo ngày đã chọn."
              : "Thống kê trên tất cả đơn đã qua."}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 block font-medium">
                Tổng số ca
              </span>
              <span className="text-2xl font-bold text-white mt-1 block">
                {pastStats.total}
              </span>
            </div>
            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 block font-medium">
                Số ca hủy
              </span>
              <span className="text-2xl font-bold text-bad mt-1 block">
                {pastStats.cancelled}
              </span>
            </div>
            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 block font-medium">
                Số ca hoàn thành
              </span>
              <span className="text-2xl font-bold text-info mt-1 block">
                {pastStats.completed}
              </span>
            </div>
            <div className="bg-slate-950/70 p-4 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 block font-medium">
                Doanh thu (đã hoàn thành)
              </span>
              <span className="text-xl font-bold text-ok font-mono mt-1 block">
                {formatVND(pastStats.revenue)}
              </span>
            </div>
          </div>

          {pastRows.length === 0 ? (
            <p className="text-xs text-slate-500 italic">
              {pastDate
                ? "Không có đơn nào trong ngày này."
                : "Chưa có đơn nào trong quá khứ."}
            </p>
          ) : (
            <>
              <div className="space-y-5">
                {pastGroups.map(([date, list]) => (
                  <div key={date} className="space-y-2">
                    <p className="text-xs font-bold text-gold font-mono">
                      {formatDateVN(date)}
                    </p>
                    {list.map((b) => renderBooking(b, true))}
                  </div>
                ))}
              </div>

              {pastTotalPages > 1 && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-800">
                  <span className="text-xs text-slate-400">
                    Trang {currentPastPage}/{pastTotalPages} • {pastRows.length}{" "}
                    đơn
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPastPage <= 1}
                      onClick={() => setPastPage(currentPastPage - 1)}
                      className="h-7 text-xs border-slate-700"
                    >
                      Trước
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={currentPastPage >= pastTotalPages}
                      onClick={() => setPastPage(currentPastPage + 1)}
                      className="h-7 text-xs border-slate-700"
                    >
                      Sau
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </main>

      <Footer />
      {confirmDialog}
    </div>
  );
}
