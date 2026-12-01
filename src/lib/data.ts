"use client";

import { gql, gqlAnonymous, type AuthPayload } from "@/lib/graphql";
import { API_URL } from "@/lib/env";
import { AppError } from "@/lib/errors";
import {
  feDayToBe,
  mapBooking,
  mapPublicBarber,
  mapSchedule,
  mapService,
  mapUser,
  toGqlRole,
  toGqlStatus,
  type GqlBarberSchedule,
  type GqlBooking,
  type GqlService,
  type GqlUser,
} from "@/lib/mappers";
import { trimTime } from "@/lib/slots";
import type {
  BarberScheduleDay,
  Booking,
  BookingStatus,
  Service,
  User,
  UserRole,
} from "@/lib/types";

// =====================================================================
// Phân trang: lấy hết mọi trang của một danh sách
// =====================================================================
interface PageInfo {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

const PAGE_SIZE = 50;

async function fetchAll<T>(
  load: (
    page: number,
    limit: number,
  ) => Promise<{ items: T[]; pageInfo: PageInfo }>,
): Promise<T[]> {
  const out: T[] = [];
  let page = 1;
  for (;;) {
    const res = await load(page, PAGE_SIZE);
    out.push(...res.items);
    if (res.items.length === 0 || page >= res.pageInfo.pages) break;
    page += 1;
  }
  return out;
}

const SERVICE_FIELDS = `id name description price durationMinutes`;

// =====================================================================
// Dịch vụ
// =====================================================================
export interface ServiceInput {
  name: string;
  /** Không còn được lưu (BE chưa có). Giữ trong kiểu để không phải đổi nơi gọi. */
  tagline?: string;
  description: string;
  price: number;
  durationMinutes: number;
  /** Không còn được lưu (BE chưa có). */
  popular?: boolean;
}

/** activeOnly = true: dịch vụ đang mở (công khai). Ngược lại: toàn bộ dịch vụ (chỉ admin). */
export async function fetchServices(
  options: { activeOnly?: boolean } = {},
): Promise<Service[]> {
  if (options.activeOnly) {
    const items = await fetchAll(async (page, limit) => {
      const data = await gql<{
        services: { items: GqlService[]; pageInfo: PageInfo };
      }>(
        `query Services($page: Int, $limit: Int) {
          services(page: $page, limit: $limit) { items { ${SERVICE_FIELDS} } pageInfo { total page limit pages } }
        }`,
        { page, limit },
      );
      return data.services;
    });
    return items.map(mapService);
  }

  const items = await fetchAll(async (page, limit) => {
    const data = await gql<{
      adminServices: { items: GqlService[]; pageInfo: PageInfo };
    }>(
      `query AdminServices($page: Int, $limit: Int) {
        adminServices(page: $page, limit: $limit) { items { ${SERVICE_FIELDS} isActive } pageInfo { total page limit pages } }
      }`,
      { page, limit },
    );
    return data.adminServices;
  });
  return items.map(mapService);
}

export async function createService(input: ServiceInput): Promise<void> {
  await gql(
    `mutation CreateService($input: CreateServiceInput!) {
      createService(input: $input) { id }
    }`,
    {
      input: {
        name: input.name,
        description: input.description || "Chăm sóc tóc chuẩn quý ông.",
        price: input.price,
        durationMinutes: input.durationMinutes,
      },
    },
  );
}

export async function updateService(
  id: string,
  input: ServiceInput,
): Promise<void> {
  await gql(
    `mutation UpdateService($id: ID!, $input: UpdateServiceInput!) {
      updateService(id: $id, input: $input) { id }
    }`,
    {
      id,
      input: {
        name: input.name,
        description: input.description,
        price: input.price,
        durationMinutes: input.durationMinutes,
      },
    },
  );
}

/** BE không có xoá dịch vụ: dùng tạm ngưng (isActive = false). */
export async function setServiceActive(
  id: string,
  isActive: boolean,
): Promise<void> {
  await gql(
    `mutation SetServiceActive($id: ID!, $input: UpdateServiceInput!) {
      updateService(id: $id, input: $input) { id }
    }`,
    { id, input: { isActive } },
  );
}

// =====================================================================
// Thợ & người dùng
// =====================================================================

/** Danh sách thợ công khai. activeOnly = chỉ thợ đang nhận lịch. Chỉ giữ tên và trạng thái. */
export async function fetchBarbers(
  options: { activeOnly?: boolean } = {},
): Promise<User[]> {
  const items = await fetchAll(async (page, limit) => {
    const data = await gql<{
      barbers: { items: GqlUser[]; pageInfo: PageInfo };
    }>(
      `query Barbers($page: Int, $limit: Int, $isActive: Boolean) {
        barbers(page: $page, limit: $limit, isActive: $isActive) {
          items { id fullName isActive }
          pageInfo { total page limit pages }
        }
      }`,
      { page, limit, isActive: options.activeOnly ? true : null },
    );
    return data.barbers;
  });
  return items.map(mapPublicBarber);
}

const USER_FIELDS = `id fullName email phone role isActive createdAt`;

/** Dành cho admin: toàn bộ hồ sơ theo vai trò. */
export async function fetchProfilesByRole(role: UserRole): Promise<User[]> {
  const items = await fetchAll(async (page, limit) => {
    const data = await gql<{ users: { items: GqlUser[]; pageInfo: PageInfo } }>(
      `query UsersByRole($page: Int, $limit: Int, $role: UserRole) {
        users(page: $page, limit: $limit, role: $role) { items { ${USER_FIELDS} } pageInfo { total page limit pages } }
      }`,
      { page, limit, role: toGqlRole(role) },
    );
    return data.users;
  });
  return items.map(mapUser);
}

/** Hồ sơ của chính người đang đăng nhập. */
export async function fetchMe(): Promise<User> {
  const data = await gql<{ me: GqlUser }>(`query Me { me { ${USER_FIELDS} } }`);
  return mapUser(data.me);
}

/** Hồ sơ theo id: chính mình dùng `me`, người khác chỉ admin mới xem được. */
export async function fetchProfile(userId: string): Promise<User | null> {
  const me = await fetchMe();
  if (me.id === userId) return me;
  const data = await gql<{ user: GqlUser | null }>(
    `query UserById($id: ID!) { user(id: $id) { ${USER_FIELDS} } }`,
    { id: userId },
  );
  return data.user ? mapUser(data.user) : null;
}

export interface ProfilePatch {
  fullName: string;
  phone: string;
  /** Không còn được lưu (BE chưa có). */
  specialty?: string;
  /** Không còn được lưu (BE chưa có). */
  bio?: string;
}

/** Sửa hồ sơ. Nếu là chính mình thì dùng updateMyProfile, còn lại là admin dùng updateUser. */
export async function updateProfile(
  userId: string,
  patch: ProfilePatch,
): Promise<User> {
  const me = await fetchMe();
  if (me.id === userId) {
    const data = await gql<{ updateMyProfile: GqlUser }>(
      `mutation UpdateMyProfile($input: UpdateProfileInput!) {
        updateMyProfile(input: $input) { ${USER_FIELDS} }
      }`,
      { input: { fullName: patch.fullName, phone: patch.phone } },
    );
    return mapUser(data.updateMyProfile);
  }

  const data = await gql<{ updateUser: GqlUser }>(
    `mutation AdminUpdateUser($id: ID!, $input: UpdateUserInput!) {
      updateUser(id: $id, input: $input) { ${USER_FIELDS} }
    }`,
    { id: userId, input: { fullName: patch.fullName, phone: patch.phone } },
  );
  return mapUser(data.updateUser);
}

export async function updateMyPassword(
  oldPassword: string,
  newPassword: string,
): Promise<void> {
  await gql(
    `mutation UpdateMyPassword($input: UpdatePasswordInput!) { updateMyPassword(input: $input) }`,
    { input: { oldPassword, newPassword } },
  );
}

export interface AdminCreateUserInput {
  role: "barber" | "customer";
  fullName: string;
  email: string;
  phone: string;
  password: string;
  /** Không còn được lưu (BE chưa có). */
  specialty?: string;
  /** Không còn được lưu (BE chưa có). */
  bio?: string;
}

export async function adminCreateUser(
  input: AdminCreateUserInput,
): Promise<void> {
  await gql(
    `mutation AdminCreateUser($fullName: String!, $email: String!, $phone: String!, $password: String!, $role: UserRole!) {
      createUser(fullName: $fullName, email: $email, phone: $phone, password: $password, role: $role) { id }
    }`,
    {
      fullName: input.fullName,
      email: input.email,
      phone: input.phone,
      password: input.password,
      role: toGqlRole(input.role),
    },
  );
}

// =====================================================================
// Lịch làm việc của thợ (chỉ ADMIN và BARBER đọc/ghi được ở BE)
// =====================================================================

/** Lấy toàn bộ ca làm việc của thợ. Thứ được đổi về quy ước FE (0 = Chủ nhật). */
export async function fetchBarberSchedule(
  barberId: string,
): Promise<BarberScheduleDay[]> {
  const rows = await fetchAll(async (page, limit) => {
    const data = await gql<{
      barberSchedules: { items: GqlBarberSchedule[]; pageInfo: PageInfo };
    }>(
      `query BarberSchedules($barberId: ID!, $page: Int, $limit: Int) {
        barberSchedules(barberId: $barberId, page: $page, limit: $limit) {
          items { id barberId dateOfWeek startTime endTime isOff }
          pageInfo { total page limit pages }
        }
      }`,
      { barberId, page, limit },
    );
    return data.barberSchedules;
  });
  return rows.map(mapSchedule).sort((a, b) => a.dayOfWeek - b.dayOfWeek);
}

/** Lưu 7 ngày: ngày đã có thì sửa, chưa có thì tạo. BE đổi thứ sang quy ước của BE khi gửi. */
export async function saveBarberSchedule(
  barberId: string,
  days: BarberScheduleDay[],
): Promise<void> {
  const existing = await fetchAll(async (page, limit) => {
    const data = await gql<{
      barberSchedules: { items: GqlBarberSchedule[]; pageInfo: PageInfo };
    }>(
      `query BarberSchedulesForSave($barberId: ID!, $page: Int, $limit: Int) {
        barberSchedules(barberId: $barberId, page: $page, limit: $limit) {
          items { id dateOfWeek }
          pageInfo { total page limit pages }
        }
      }`,
      { barberId, page, limit },
    );
    return data.barberSchedules;
  });

  for (const d of days) {
    const beDay = feDayToBe(d.dayOfWeek);
    const input = {
      startTime: d.startTime,
      endTime: d.endTime,
      isOff: d.isOff,
    };
    const row = existing.find((r) => r.dateOfWeek === beDay);
    if (row) {
      await gql(
        `mutation UpdateBarberSchedule($barberId: ID!, $scheduleId: ID!, $input: UpdateBarberScheduleInput!) {
          updateBarberSchedule(barberId: $barberId, scheduleId: $scheduleId, input: $input) { id }
        }`,
        {
          barberId,
          scheduleId: row.id,
          input: { ...input, dateOfWeek: beDay },
        },
      );
    } else {
      await gql(
        `mutation CreateBarberSchedule($barberId: ID!, $input: CreateBarberScheduleInput!) {
          createBarberSchedule(barberId: $barberId, input: $input) { id }
        }`,
        { barberId, input: { ...input, dateOfWeek: beDay } },
      );
    }
  }
}

// =====================================================================
// Lịch hẹn
// =====================================================================

const BOOKING_FIELDS = `
  id customerId barberId bookingDate startTime endTime totalPrice status createdAt
  services { id serviceId serviceName priceAtBooking }
`;

/** Các lịch hẹn mà người đăng nhập được phép xem (BE tự lọc theo vai trò). */
export async function fetchBookings(): Promise<Booking[]> {
  const items = await fetchAll(async (page, limit) => {
    const data = await gql<{
      bookings: { items: GqlBooking[]; pageInfo: PageInfo };
    }>(
      `query Bookings($page: Int, $limit: Int) {
        bookings(page: $page, limit: $limit) { items { ${BOOKING_FIELDS} } pageInfo { total page limit pages } }
      }`,
      { page, limit },
    );
    return data.bookings;
  });
  return items
    .map(mapBooking)
    .sort((a, b) =>
      a.date === b.date ? (a.time < b.time ? 1 : -1) : a.date < b.date ? 1 : -1,
    );
}

export interface CreateBookingInput {
  barberId: string;
  date: string;
  time: string;
  serviceIds: string[];
  /** Không còn được lưu (BE gốc chưa có ghi chú). */
  notes?: string;
}

/** Trả về id lịch hẹn vừa tạo. Giá và giờ kết thúc do BE tính. */
export async function createBooking(
  input: CreateBookingInput,
): Promise<string> {
  const data = await gql<{ createBooking: { id: string } }>(
    `mutation CreateBooking($input: CreateBookingInput!) {
      createBooking(input: $input) { id }
    }`,
    {
      input: {
        barberId: input.barberId,
        bookingDate: input.date,
        startTime: input.time,
        serviceIds: input.serviceIds.map((id) => {
          const n = Number(id);
          if (!Number.isInteger(n)) throw new AppError("Dịch vụ không hợp lệ.");
          return n;
        }),
      },
    },
  );
  return String(data.createBooking.id);
}

/** Đổi trạng thái lịch. Hủy đi qua cancelBooking. */
export async function setBookingStatus(
  bookingId: string,
  status: BookingStatus,
): Promise<void> {
  if (status === "cancelled") {
    await gql(
      `mutation CancelBooking($bookingId: ID!) { cancelBooking(bookingId: $bookingId) { id } }`,
      { bookingId },
    );
    return;
  }
  const gqlStatus = toGqlStatus(status);
  if (!gqlStatus) throw new AppError("Trạng thái này chưa được hỗ trợ.");
  await gql(
    `mutation UpdateBookingStatus($bookingId: ID!, $status: BookingStatus!) {
      updateBookingStatus(bookingId: $bookingId, status: $status) { id }
    }`,
    { bookingId, status: gqlStatus },
  );
}

/** Đổi ngày / giờ bắt đầu của lịch (giữ nguyên thợ và dịch vụ). */
export async function rescheduleBooking(
  bookingId: string,
  date: string,
  time: string,
): Promise<void> {
  await gql(
    `mutation RescheduleBooking($bookingId: ID!, $input: RescheduleBookingInput!) {
      rescheduleBooking(bookingId: $bookingId, input: $input) { id }
    }`,
    { bookingId, input: { bookingDate: date, startTime: time } },
  );
}

export interface AdminUpdateBookingInput {
  bookingId: string;
  /** Chỉ đổi được ngày, giờ và trạng thái. Thợ và dịch vụ bị bỏ qua. */
  barberId?: string;
  date: string;
  time: string;
  serviceIds?: string[];
  status: BookingStatus;
  /** Không còn được lưu (BE gốc chưa có ghi chú). */
  notes?: string;
}

/** Admin sửa lịch: đổi ngày/giờ, rồi đổi trạng thái nếu trạng thái khác hiện tại. */
export async function adminUpdateBooking(
  input: AdminUpdateBookingInput,
): Promise<void> {
  const current = await gql<{
    booking: { status: string; bookingDate: string; startTime: string } | null;
  }>(
    `query CurrentBooking($id: ID!) { booking(id: $id) { status bookingDate startTime } }`,
    { id: input.bookingId },
  );
  const row = current.booking;
  if (!row) throw new AppError("Không tìm thấy lịch hẹn.");

  if (
    row.bookingDate !== input.date ||
    trimTime(row.startTime) !== input.time
  ) {
    await rescheduleBooking(input.bookingId, input.date, input.time);
  }
  const currentStatus = row.status.toLowerCase();
  if (currentStatus !== input.status) {
    await setBookingStatus(input.bookingId, input.status);
  }
}

// =====================================================================
// Xác thực
// =====================================================================

export interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

export async function registerRequest(
  input: RegisterInput,
): Promise<{ message: string; email: string }> {
  const data = await gqlAnonymous<{
    register: { message: string; email: string };
  }>(
    `mutation Register($input: RegisterInput!) {
      register(input: $input) { message email }
    }`,
    { input },
  );
  return data.register;
}

export async function confirmRegistrationRequest(
  token: string,
): Promise<AuthPayload> {
  const data = await gqlAnonymous<{ confirmRegistration: AuthPayload }>(
    `mutation ConfirmRegistration($token: String!) {
      confirmRegistration(token: $token) { email accessToken refreshToken accessExpiresAt refreshExpiresAt tokenType }
    }`,
    { token },
  );
  return data.confirmRegistration;
}

export async function loginRequest(
  email: string,
  password: string,
): Promise<AuthPayload> {
  const data = await gqlAnonymous<{ login: AuthPayload }>(
    `mutation Login($email: String!, $password: String!) {
      login(email: $email, password: $password) { email accessToken refreshToken accessExpiresAt refreshExpiresAt tokenType }
    }`,
    { email, password },
  );
  return data.login;
}

/** Thu hồi refresh token ở phía server (lỗi bị bỏ qua: đăng xuất ở FE vẫn phải thành công). */
export async function logoutRequest(refreshToken: string): Promise<void> {
  try {
    await gqlAnonymous(
      `mutation Logout($refreshToken: String!) { logout(refreshToken: $refreshToken) }`,
      {
        refreshToken,
      },
    );
  } catch {
    /* bỏ qua */
  }
}

/** Địa chỉ mở luồng đăng nhập Google của backend (bỏ phần /graphql khỏi API_URL). */
export function socialLoginUrl(provider: "google" = "google"): string {
  const base = API_URL.replace(/\/graphql\/?$/, "");
  return `${base}/oauth2/authorization/${provider}`;
}

/** Đổi mã một lần từ backend lấy token phiên. */
export async function exchangeSocialLoginRequest(
  code: string,
): Promise<AuthPayload> {
  const data = await gqlAnonymous<{ exchangeSocialLogin: AuthPayload }>(
    `mutation ExchangeSocialLogin($code: String!) {
      exchangeSocialLogin(code: $code) { email accessToken refreshToken accessExpiresAt refreshExpiresAt tokenType }
    }`,
    { code },
  );
  return data.exchangeSocialLogin;
}

/** Gửi yêu cầu đặt lại mật khẩu. BE luôn trả cùng một thông báo, không cho biết email có tồn tại hay không. */
export async function requestPasswordResetRequest(
  email: string,
): Promise<string> {
  const data = await gqlAnonymous<{
    requestPasswordReset: { message: string };
  }>(
    `mutation RequestPasswordReset($email: String!) {
      requestPasswordReset(email: $email) { message }
    }`,
    { email },
  );
  return data.requestPasswordReset.message;
}

/** Đặt mật khẩu mới bằng token trong email. Token chỉ dùng được một lần. */
export async function resetPasswordRequest(
  token: string,
  newPassword: string,
): Promise<boolean> {
  const data = await gqlAnonymous<{ resetPassword: boolean }>(
    `mutation ResetPassword($token: String!, $newPassword: String!) {
      resetPassword(token: $token, newPassword: $newPassword)
    }`,
    { token, newPassword },
  );
  return data.resetPassword;
}

// ---------------- Thiết bị đăng nhập ----------------
export interface DeviceSession {
  id: string;
  createdAt: string;
  lastActivityAt: string;
  expiredAt: string;
}

/** Các phiên còn hiệu lực của tài khoản hiện tại (chưa thu hồi, chưa hết hạn). */
export async function fetchActiveDevices(): Promise<DeviceSession[]> {
  const data = await gql<{ activeDevices: DeviceSession[] }>(
    `query ActiveDevices {
      activeDevices { id createdAt lastActivityAt expiredAt }
    }`,
  );
  return data.activeDevices.map((d) => ({ ...d, id: String(d.id) }));
}

/** Thu hồi mọi phiên của tài khoản, kể cả phiên hiện tại. */
export async function logoutAllRequest(): Promise<boolean> {
  const data = await gql<{ logoutAll: boolean }>(
    `mutation LogoutAll { logoutAll }`,
  );
  return data.logoutAll;
}

/** Khóa hoặc mở khóa tài khoản (BE: updateUser với isActive; isActive = false là khóa). */
export async function setUserActive(
  userId: string,
  isActive: boolean,
): Promise<User> {
  const data = await gql<{ updateUser: GqlUser }>(
    `mutation AdminSetUserActive($id: ID!, $input: UpdateUserInput!) {
      updateUser(id: $id, input: $input) { ${USER_FIELDS} }
    }`,
    { id: userId, input: { isActive } },
  );
  return mapUser(data.updateUser);
}
