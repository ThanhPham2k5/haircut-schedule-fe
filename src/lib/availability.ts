"use client";

import { gql } from "@/lib/graphql";
import { fetchBarberSchedule } from "@/lib/data";
import { mapBooking, type GqlBooking } from "@/lib/mappers";
import { mergeRanges, trimTime } from "@/lib/slots";
import type { BarberScheduleDay, Booking, BusyRange } from "@/lib/types";

const BOOKING_FIELDS = `
  id customerId barberId bookingDate startTime endTime totalPrice status createdAt
  services { id serviceId serviceName priceAtBooking }
`;

/**
 * Khung trống của thợ trong ngày, do BE tính (đã trừ ca nghỉ, lịch đã đặt và đệm).
 * Dùng cho KHÁCH vì khách không xem được lịch của người khác.
 * slotDurationMinutes = 1 để khung trống chính xác đến từng phút.
 */
export async function fetchBarberFree(
  barberId: string,
  dateKey: string,
): Promise<BusyRange[]> {
  const data = await gql<{
    availableSlots: {
      availableSlots: { startTime: string; endTime: string }[] | null;
    };
  }>(
    `query AvailableSlots($barberId: ID!, $bookingDate: Date!, $slotDurationMinutes: Int) {
      availableSlots(barberId: $barberId, bookingDate: $bookingDate, slotDurationMinutes: $slotDurationMinutes) {
        availableSlots { startTime endTime }
      }
    }`,
    { barberId, bookingDate: dateKey, slotDurationMinutes: 1 },
  );
  return mergeRanges(
    (data.availableSlots.availableSlots ?? []).map((s) => ({
      start: trimTime(s.startTime),
      end: trimTime(s.endTime),
    })),
  );
}

/**
 * Ca làm việc của thợ. BE chỉ cho ADMIN và BARBER đọc.
 * Khách sẽ nhận null thay vì lỗi, để không hiện thông báo lỗi trên trang đặt lịch.
 */
export async function fetchBarberScheduleOrNull(
  barberId: string,
): Promise<BarberScheduleDay[] | null> {
  try {
    return await fetchBarberSchedule(barberId);
  } catch {
    return null;
  }
}

/** Lịch hẹn của thợ trong một ngày. Chỉ ADMIN và BARBER xem được (BE tự lọc). */
export async function fetchBarberBookingsOnDate(
  barberId: string,
  dateKey: string,
): Promise<Booking[]> {
  const items: GqlBooking[] = [];
  let page = 1;
  for (;;) {
    const data = await gql<{
      bookings: { items: GqlBooking[]; pageInfo: { pages: number } };
    }>(
      `query BarberBookingsOnDate($page: Int, $limit: Int, $bookingDate: Date, $barberId: ID) {
        bookings(page: $page, limit: $limit, bookingDate: $bookingDate, barberId: $barberId) {
          items { ${BOOKING_FIELDS} }
          pageInfo { total page limit pages }
        }
      }`,
      { page, limit: 50, bookingDate: dateKey, barberId },
    );
    items.push(...data.bookings.items);
    if (
      data.bookings.items.length === 0 ||
      page >= data.bookings.pageInfo.pages
    ) {
      break;
    }
    page += 1;
  }
  return items.map(mapBooking);
}
