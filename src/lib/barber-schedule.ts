"use client";

import { gql } from "@/lib/graphql";
import { beDayToFe, feDayToBe, type GqlBarberSchedule } from "@/lib/mappers";
import { trimTime } from "@/lib/slots";

/** Một dòng ca trong BE, đã đổi thứ sang quy ước FE (0 = Chủ nhật). */
export interface ScheduleRow {
  id: string;
  dayOfWeek: number;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isOff: boolean;
}

/** Trạng thái mong muốn của một ngày. */
export interface DayTarget {
  dayOfWeek: number;
  isOff: boolean;
  startTime: string;
  endTime: string;
}

const SCHEDULE_FIELDS = `id dateOfWeek startTime endTime isOff`;

/** Toàn bộ ca của thợ (admin và thợ đọc được). */
export async function fetchScheduleRows(
  barberId: string,
): Promise<ScheduleRow[]> {
  const items: GqlBarberSchedule[] = [];
  let page = 1;
  for (;;) {
    const data = await gql<{
      barberSchedules: {
        items: GqlBarberSchedule[];
        pageInfo: { pages: number };
      };
    }>(
      `query AdminBarberSchedules($barberId: ID!, $page: Int, $limit: Int) {
        barberSchedules(barberId: $barberId, page: $page, limit: $limit) {
          items { ${SCHEDULE_FIELDS} }
          pageInfo { total page limit pages }
        }
      }`,
      { barberId, page, limit: 50 },
    );
    items.push(...data.barberSchedules.items);
    if (
      data.barberSchedules.items.length === 0 ||
      page >= data.barberSchedules.pageInfo.pages
    ) {
      break;
    }
    page += 1;
  }
  return items.map((r) => ({
    id: String(r.id),
    dayOfWeek: beDayToFe(r.dateOfWeek),
    startTime: trimTime(r.startTime),
    endTime: trimTime(r.endTime),
    isOff: r.isOff,
  }));
}

async function updateRow(
  barberId: string,
  scheduleId: string,
  input: { startTime?: string; endTime?: string; isOff?: boolean },
): Promise<void> {
  await gql(
    `mutation AdminUpdateBarberSchedule($barberId: ID!, $scheduleId: ID!, $input: UpdateBarberScheduleInput!) {
      updateBarberSchedule(barberId: $barberId, scheduleId: $scheduleId, input: $input) { id }
    }`,
    { barberId, scheduleId, input },
  );
}

/**
 * Lưu trạng thái của MỘT ngày theo mô hình một ca mỗi ngày:
 * - chưa có dòng nào: tạo mới;
 * - đã có: cập nhật dòng chính; các dòng bật thừa trong cùng ngày được tắt.
 */
export async function saveScheduleDay(
  barberId: string,
  target: DayTarget,
  rowsOfDay: ScheduleRow[],
): Promise<void> {
  const input = {
    startTime: target.startTime,
    endTime: target.endTime,
    isOff: target.isOff,
  };

  if (rowsOfDay.length === 0) {
    await gql(
      `mutation AdminCreateBarberSchedule($barberId: ID!, $input: CreateBarberScheduleInput!) {
        createBarberSchedule(barberId: $barberId, input: $input) { id }
      }`,
      {
        barberId,
        input: { ...input, dateOfWeek: feDayToBe(target.dayOfWeek) },
      },
    );
    return;
  }

  const primary = rowsOfDay.find((r) => !r.isOff) ?? rowsOfDay[0];
  await updateRow(barberId, primary.id, input);

  for (const extra of rowsOfDay) {
    if (extra.id !== primary.id && !extra.isOff) {
      await updateRow(barberId, extra.id, { isOff: true });
    }
  }
}

/** Xoá một dòng ca (BE: deleteBarberSchedule). Ngày không còn dòng nào thì coi như không có lịch. */
export async function deleteScheduleRow(
  barberId: string,
  scheduleId: string,
): Promise<void> {
  await gql(
    `mutation AdminDeleteBarberSchedule($barberId: ID!, $scheduleId: ID!) {
      deleteBarberSchedule(barberId: $barberId, scheduleId: $scheduleId)
    }`,
    { barberId, scheduleId },
  );
}
