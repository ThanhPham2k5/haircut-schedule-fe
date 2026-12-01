import { API_URL } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { clearTokens, getTokens, saveTokens } from "@/lib/session";

/** Payload của AuthResponse trong schema.graphqls */
export interface AuthPayload {
  email: string;
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  tokenType: string;
}

interface GraphqlError {
  message: string;
  extensions?: { classification?: string };
}

interface GraphqlResponse<T> {
  data?: T | null;
  errors?: GraphqlError[];
}

const SESSION_EXPIRED = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";

const REFRESH_MUTATION = `
  mutation RefreshSession($refreshToken: String!) {
    refreshToken(refreshToken: $refreshToken) {
      email accessToken refreshToken accessExpiresAt refreshExpiresAt tokenType
    }
  }
`;

/** Thông báo cho AuthProvider biết phiên đã hết hạn để xoá người dùng hiện tại. */
export const AUTH_EXPIRED_EVENT = "auth:expired";

/** Dịch thông điệp lỗi tiếng Anh của Spring/BE sang tiếng Việt. */
function translateGraphqlError(err: GraphqlError): string {
  const msg = err.message ?? "";
  const rules: [RegExp, string][] = [
    [
      /bad credentials|invalid email or password|invalid credentials/i,
      "Email hoặc mật khẩu không đúng.",
    ],
    [
      /disabled|locked/i,
      "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản lý salon.",
    ],
    [
      /overlapping/i,
      "Khung giờ vừa có người đặt trước. Vui lòng chọn khung giờ khác.",
    ],
    [
      /does not work on the requested date/i,
      "Thợ nghỉ vào ngày này. Vui lòng chọn ngày khác.",
    ],
    [/not within any schedule/i, "Khung giờ nằm ngoài ca làm việc của thợ."],
    [/must not be from the past/i, "Ngày đặt không được ở quá khứ."],
    [/inactive services/i, "Dịch vụ đã chọn không còn khả dụng."],
    [
      /requested barber is inactive|barber with id/i,
      "Thợ này hiện không nhận lịch.",
    ],
    [/service.*does not exist/i, "Dịch vụ đã chọn không còn khả dụng."],
    [
      /cannot be cancelled|was completed or cancelled/i,
      "Lịch hẹn này không thể thay đổi nữa.",
    ],
    [
      /cannot extend into the next day/i,
      "Lịch hẹn không được kéo sang ngày hôm sau.",
    ],
    [/at least one service/i, "Vui lòng chọn ít nhất một dịch vụ."],
    [/duplicate service/i, "Dịch vụ bị chọn trùng."],
    [
      /access is denied|cannot access|only the|can only/i,
      "Bạn không có quyền thực hiện thao tác này.",
    ],
    [/already|exists|duplicate/i, "Dữ liệu bị trùng với bản ghi đã có."],
  ];
  for (const [pattern, text] of rules) {
    if (pattern.test(msg)) return text;
  }
  return msg || "Đã có lỗi xảy ra. Vui lòng thử lại.";
}

function isAuthError(err: GraphqlError): boolean {
  return (
    err.extensions?.classification === "UNAUTHORIZED" ||
    /access is denied|full authentication|unauthorized|jwt/i.test(
      err.message ?? "",
    )
  );
}

async function postGraphql<T>(
  query: string,
  variables: Record<string, unknown> | undefined,
  accessToken?: string,
): Promise<GraphqlResponse<T>> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;

  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ query, variables: variables ?? {} }),
    });
  } catch {
    throw new AppError(
      "Không kết nối được máy chủ. Vui lòng kiểm tra mạng và thử lại.",
      "NETWORK",
    );
  }
  try {
    return (await res.json()) as GraphqlResponse<T>;
  } catch {
    throw new AppError(
      `Máy chủ trả về lỗi không hợp lệ (${res.status}).`,
      "HTTP",
    );
  }
}

let refreshing: Promise<boolean> | null = null;

/** Đổi refresh token lấy cặp token mới. Chỉ xoá phiên khi chính refresh token bị từ chối. */
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  const tokens = getTokens();
  if (!tokens) return Promise.resolve(false);

  refreshing = (async () => {
    try {
      const res = await postGraphql<{ refreshToken: AuthPayload }>(
        REFRESH_MUTATION,
        {
          refreshToken: tokens.refreshToken,
        },
      );
      const payload = res.data?.refreshToken;
      if (res.errors?.length || !payload) {
        clearTokens();
        window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
        return false;
      }
      saveTokens({
        accessToken: payload.accessToken,
        refreshToken: payload.refreshToken,
      });
      return true;
    } catch {
      return false; // lỗi mạng: giữ nguyên token để thử lại sau
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Gọi GraphQL với token hiện tại; tự làm mới phiên một lần khi token hết hạn. */
export async function gql<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  const hadSession = getTokens() !== null;
  let res = await postGraphql<T>(query, variables, getTokens()?.accessToken);

  if (res.errors?.some(isAuthError) && hadSession) {
    const refreshed = await refreshSession();
    if (!refreshed) throw new AppError(SESSION_EXPIRED, "UNAUTHENTICATED");
    res = await postGraphql<T>(query, variables, getTokens()?.accessToken);
  }

  if (res.errors?.length) {
    const first = res.errors[0];
    throw new AppError(
      translateGraphqlError(first),
      first.extensions?.classification,
    );
  }
  if (!res.data) throw new AppError("Máy chủ không trả về dữ liệu.");
  return res.data;
}

/** Gọi không kèm token cũ (đăng nhập, đăng ký, xác nhận email). */
export async function gqlAnonymous<T>(
  query: string,
  variables?: Record<string, unknown>,
): Promise<T> {
  const res = await postGraphql<T>(query, variables);
  if (res.errors?.length) {
    throw new AppError(
      translateGraphqlError(res.errors[0]),
      res.errors[0].extensions?.classification,
    );
  }
  if (!res.data) throw new AppError("Máy chủ không trả về dữ liệu.");
  return res.data;
}
