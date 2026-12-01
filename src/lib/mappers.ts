import type {
  Booking,
  BookingServiceItem,
  BookingStatus,
  BarberScheduleDay,
  Service,
  User,
  UserRole,
} from "./types";
import { timeToMinutes, trimTime } from "./slots";

// ----- Kiểu dữ liệu trả về từ GraphQL của BE gốc (đúng tên field trong schema.graphqls) -----
export type GqlUserRole = "ADMIN" | "CUSTOMER" | "BARBER";
export type GqlBookingStatus =
  | "PENDING"
  | "CONFIRMED"
  | "COMPLETED"
  | "CANCELLED";

export interface GqlUser {
  id: string;
  fullName: string;
  email?: string | null;
  phone?: string | null;
  role: GqlUserRole;
  isActive: boolean;
  createdAt?: string | null;
}

export interface GqlService {
  id: string;
  name: string;
  description?: string | null;
  price: number | string;
  durationMinutes: number;
  isActive?: boolean | null;
}

export interface GqlBookingService {
  id: string;
  serviceId: string;
  serviceName: string;
  priceAtBooking: number | string;
}

export interface GqlBooking {
  id: string;
  customerId: string;
  barberId: string;
  bookingDate: string;
  startTime: string;
  endTime: string;
  totalPrice: number | string;
  status: GqlBookingStatus;
  createdAt: string;
  services: GqlBookingService[];
}

export interface GqlBarberSchedule {
  id: string;
  barberId: string;
  dateOfWeek: number;
  startTime: string;
  endTime: string;
  isOff: boolean;
}

// ----- Chuyển đổi enum giữa FE (chữ thường) và BE (chữ hoa) -----
const STATUS_FROM_GQL: Record<GqlBookingStatus, BookingStatus> = {
  PENDING: "pending",
  CONFIRMED: "confirmed",
  COMPLETED: "completed",
  CANCELLED: "cancelled",
};

const STATUS_TO_GQL: Record<
  Exclude<BookingStatus, "in_progress">,
  GqlBookingStatus
> = {
  pending: "PENDING",
  confirmed: "CONFIRMED",
  completed: "COMPLETED",
  cancelled: "CANCELLED",
};

const ROLE_FROM_GQL: Record<GqlUserRole, UserRole> = {
  ADMIN: "admin",
  BARBER: "barber",
  CUSTOMER: "customer",
};

const ROLE_TO_GQL: Record<UserRole, GqlUserRole> = {
  admin: "ADMIN",
  barber: "BARBER",
  customer: "CUSTOMER",
};

export const toGqlRole = (r: UserRole): GqlUserRole => ROLE_TO_GQL[r];

/** BE: trạng thái không có "in_progress" nên hàm này trả về null cho giá trị đó. */
export function toGqlStatus(s: BookingStatus): GqlBookingStatus | null {
  return s === "in_progress" ? null : STATUS_TO_GQL[s];
}

/**
 * Thứ trong tuần:
 *  - BE: 0 = Thứ Hai ... 6 = Chủ nhật
 *  - FE (giữ như cũ, theo Date.getDay()): 0 = Chủ nhật ... 6 = Thứ bảy
 */
export const beDayToFe = (beDay: number): number => (beDay + 1) % 7;
export const feDayToBe = (feDay: number): number => (feDay + 6) % 7;

// ----- Mapper -----
export function mapUser(row: GqlUser): User {
  return {
    id: String(row.id),
    name: row.fullName,
    email: row.email ?? "",
    phone: row.phone ?? "",
    role: ROLE_FROM_GQL[row.role],
    isEmailVerified: true, // BE chỉ tạo tài khoản sau khi xác nhận email
    isLocked: !row.isActive,
    createdAt: row.createdAt ?? undefined,
  };
}

/** Thợ công khai: chỉ lấy các trường hiển thị, không giữ email/SĐT. */
export function mapPublicBarber(row: GqlUser): User {
  return {
    id: String(row.id),
    name: row.fullName,
    email: "",
    phone: "",
    role: "barber",
    isLocked: !row.isActive,
  };
}

export function mapService(row: GqlService): Service {
  return {
    id: String(row.id),
    name: row.name,
    tagline: "", // BE chưa có (đã chốt: ẩn)
    description: row.description ?? "",
    price: Number(row.price),
    durationMinutes: row.durationMinutes,
    category: "haircut", // BE chưa có (đã chốt: ẩn)
    iconName: "Scissors", // BE chưa có (đã chốt: ẩn)
    popular: false, // BE chưa có (đã chốt: ẩn)
    isActive: row.isActive ?? true,
  };
}

export function mapBooking(row: GqlBooking): Booking {
  const services: BookingServiceItem[] = row.services.map((s) => ({
    serviceId: String(s.serviceId),
    name: s.serviceName,
    priceAtBooking: Number(s.priceAtBooking),
  }));
  const start = trimTime(row.startTime);
  const end = trimTime(row.endTime);
  return {
    id: String(row.id),
    customerId: String(row.customerId),
    // BE gốc không trả tên/email/SĐT khách (đã chốt: không hiển thị)
    customerName: "Khách hàng",
    customerEmail: "",
    customerPhone: "",
    barberId: String(row.barberId),
    barberName: "",
    barberEmail: "",
    barberPhone: "",
    services,
    serviceId: services[0]?.serviceId ?? "",
    serviceName:
      services.length > 0
        ? services.map((s) => s.name).join(" + ")
        : "Dịch vụ tóc",
    date: row.bookingDate,
    time: start,
    endTime: end,
    durationMinutes: timeToMinutes(end) - timeToMinutes(start),
    price: Number(row.totalPrice),
    status: STATUS_FROM_GQL[row.status],
    notes: undefined, // BE gốc không có ghi chú (đã chốt: bỏ)
    createdAt: row.createdAt,
  };
}

export function mapSchedule(row: GqlBarberSchedule): BarberScheduleDay {
  return {
    barberId: String(row.barberId),
    dayOfWeek: beDayToFe(row.dateOfWeek),
    startTime: trimTime(row.startTime),
    endTime: trimTime(row.endTime),
    isOff: row.isOff,
  };
}
