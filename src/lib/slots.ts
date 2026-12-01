import { toDateKey } from "./format";
import type { Booking, BusyRange, BarberScheduleDay } from "./types";

/** Các mốc giờ cố định dùng cho màn hình lịch làm việc của thợ (không dùng để đặt lịch nữa). */
export const ALL_TIME_SLOTS = [
  "08:30",
  "09:30",
  "10:30",
  "11:30",
  "13:30",
  "14:30",
  "15:30",
  "16:30",
  "17:30",
  "18:30",
  "19:30",
];

/** Đệm sau mỗi lịch đã đặt. Khớp BUFFER_MINUTES ở BE (chỉ cộng vào SAU lịch cũ). */
export const BUFFER_MINUTES = 10;

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":");
  return Number(h) * 60 + Number(m);
}

export function minutesToTime(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** "09:30:00" (kiểu time của Postgres) -> "09:30" */
export function trimTime(value: string): string {
  return value.slice(0, 5);
}

export interface ShiftWindow {
  startTime: string;
  endTime: string;
}

/**
 * Các ca đang hoạt động của thợ trong ngày (bỏ ca isOff).
 * dayOfWeek trong BarberScheduleDay đã theo quy ước FE (0 = Chủ nhật).
 */
export function activeShiftsOn(
  schedule: BarberScheduleDay[],
  dateKey: string,
): ShiftWindow[] {
  const dayOfWeek = new Date(`${dateKey}T00:00:00`).getDay();
  return schedule
    .filter((s) => s.dayOfWeek === dayOfWeek && !s.isOff)
    .map((s) => ({ startTime: s.startTime, endTime: s.endTime }));
}

interface Span {
  s: number;
  e: number;
}

function toSpans(ranges: BusyRange[]): Span[] {
  return ranges
    .map((r) => ({ s: timeToMinutes(r.start), e: timeToMinutes(r.end) }))
    .filter((x) => x.e > x.s)
    .sort((a, b) => a.s - b.s);
}

function fromSpans(spans: Span[]): BusyRange[] {
  return spans.map((sp) => ({
    start: minutesToTime(sp.s),
    end: minutesToTime(sp.e),
  }));
}

/** Gộp các khoảng chồng hoặc liền nhau, xếp theo thời gian. */
export function mergeRanges(ranges: BusyRange[]): BusyRange[] {
  const out: Span[] = [];
  for (const sp of toSpans(ranges)) {
    const last = out[out.length - 1];
    if (last && sp.s <= last.e) last.e = Math.max(last.e, sp.e);
    else out.push({ s: sp.s, e: sp.e });
  }
  return fromSpans(out);
}

/**
 * Khung trống của ADMIN = các ca làm việc trừ đi các khoảng bận.
 * Không gộp khung của hai ca liền nhau, vì BE yêu cầu lịch nằm trọn trong MỘT ca.
 */
export function freeFromShifts(
  shifts: ShiftWindow[],
  busy: BusyRange[],
): BusyRange[] {
  const blocked = toSpans(busy);
  const free: Span[] = [];
  for (const shift of shifts) {
    let cursor = timeToMinutes(shift.startTime);
    const end = timeToMinutes(shift.endTime);
    for (const b of blocked) {
      if (b.e <= cursor || b.s >= end) continue;
      if (b.s > cursor) free.push({ s: cursor, e: b.s });
      cursor = Math.max(cursor, b.e);
    }
    if (cursor < end) free.push({ s: cursor, e: end });
  }
  return fromSpans(free.sort((a, b) => a.s - b.s));
}

/** Các khoảng không khả dụng nằm giữa khung trống đầu và cuối trong ngày. */
export function gapsBetween(free: BusyRange[]): BusyRange[] {
  const spans = toSpans(free);
  const gaps: BusyRange[] = [];
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].s > spans[i - 1].e) {
      gaps.push({
        start: minutesToTime(spans[i - 1].e),
        end: minutesToTime(spans[i].s),
      });
    }
  }
  return gaps;
}

/** Khoảng bận của các lịch PENDING/CONFIRMED, cộng đệm sau mỗi lịch (giống BE). */
export function busyFromBookings(
  bookings: Pick<Booking, "id" | "time" | "endTime" | "status">[],
  excludeId?: string,
): BusyRange[] {
  return bookings
    .filter(
      (b) =>
        b.id !== excludeId &&
        (b.status === "pending" || b.status === "confirmed"),
    )
    .map((b) => ({
      start: b.time,
      end: minutesToTime(timeToMinutes(b.endTime) + BUFFER_MINUTES),
    }));
}

export type TimeCheck = { ok: true } | { ok: false; message: string };

export interface CheckStartTimeInput {
  /** yyyy-MM-dd */
  dateKey: string;
  /** HH:mm */
  startTime: string;
  durationMinutes: number;
  /** Khung trống trong ngày (đã trừ lịch và đệm) */
  free: BusyRange[];
  now?: Date;
  /** true khi admin giữ đúng khung cũ đã qua giờ */
  skipPastCheck?: boolean;
}

/**
 * Kiểm tra giờ bắt đầu theo đúng quy tắc BE:
 * - đúng định dạng, không kéo sang ngày hôm sau;
 * - không ở quá khứ;
 * - [bắt đầu, kết thúc) nằm trọn trong MỘT khung trống.
 */
export function checkStartTime(input: CheckStartTimeInput): TimeCheck {
  const {
    dateKey,
    startTime,
    durationMinutes,
    free,
    now = new Date(),
    skipPastCheck = false,
  } = input;

  if (!TIME_PATTERN.test(startTime)) {
    return { ok: false, message: "Giờ bắt đầu không hợp lệ (dạng HH:mm)." };
  }
  if (durationMinutes <= 0) {
    return { ok: false, message: "Vui lòng chọn dịch vụ trước khi chọn giờ." };
  }

  const start = timeToMinutes(startTime);
  const end = start + durationMinutes;
  if (end > 24 * 60) {
    return { ok: false, message: "Lịch không được kéo sang ngày hôm sau." };
  }

  if (!skipPastCheck) {
    const todayKey = toDateKey(now);
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    if (dateKey < todayKey || (dateKey === todayKey && start <= nowMinutes)) {
      return { ok: false, message: "Giờ này đã qua, vui lòng chọn giờ khác." };
    }
  }

  const fits = free.some(
    (r) => start >= timeToMinutes(r.start) && end <= timeToMinutes(r.end),
  );
  if (!fits) {
    return {
      ok: false,
      message: `Khoảng ${startTime}–${minutesToTime(end)} không khả dụng: ngoài ca làm việc hoặc chồng lên lịch đã đặt (kể cả đệm ${BUFFER_MINUTES} phút).`,
    };
  }
  return { ok: true };
}
