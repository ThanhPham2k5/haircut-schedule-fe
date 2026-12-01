import { toast } from "sonner";

/** Lỗi nghiệp vụ phía FE với thông điệp tiếng Việt sẵn sàng hiển thị. */
export class AppError extends Error {
  code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
  }
}

export function getErrorMessage(
  error: unknown,
  fallback = "Đã có lỗi xảy ra. Vui lòng thử lại.",
): string {
  if (error instanceof AppError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/** Ghi log + hiện toast lỗi. Trả về thông điệp đã hiển thị. */
export function reportError(error: unknown, fallback?: string): string {
  const message = getErrorMessage(error, fallback);
  console.error("[app-error]", error);
  toast.error(message);
  return message;
}
