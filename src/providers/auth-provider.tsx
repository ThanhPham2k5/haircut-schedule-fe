"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AppError } from "@/lib/errors";
import { AUTH_EXPIRED_EVENT, type AuthPayload } from "@/lib/graphql";
import { clearTokens, getTokens, saveTokens } from "@/lib/session";
import {
  confirmRegistrationRequest,
  fetchMe,
  loginRequest,
  logoutRequest,
  registerRequest,
  updateMyPassword,
  updateProfile as updateProfileRequest,
  type ProfilePatch,
} from "@/lib/data";
import type { User, UserRole } from "@/lib/types";

const ROLE_NAMES: Record<UserRole, string> = {
  admin: "Quản trị viên",
  barber: "Thợ cắt tóc",
  customer: "Khách hàng",
};

export interface RegisterInput {
  fullName: string;
  email: string;
  phone: string;
  password: string;
}

interface AuthContextValue {
  user: User | null;
  /** true khi đang khôi phục phiên / tải hồ sơ lần đầu */
  loading: boolean;
  signIn: (
    email: string,
    password: string,
    requiredRole?: UserRole,
  ) => Promise<User>;
  /** Gửi email chứa link xác nhận. Khách bấm link để kích hoạt tài khoản. */
  signUp: (input: RegisterInput) => Promise<{ email: string; message: string }>;
  /** Xác nhận tài khoản bằng token trong link email, rồi đăng nhập luôn. */
  confirmEmail: (token: string) => Promise<User>;
  signOut: () => Promise<void>;
  updateProfile: (patch: ProfilePatch) => Promise<User>;
  changePassword: (oldPassword: string, newPassword: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function storeSession(payload: AuthPayload) {
  saveTokens({
    accessToken: payload.accessToken,
    refreshToken: payload.refreshToken,
  });
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);

  // 1) Khôi phục phiên từ token đã lưu (nếu có)
  useEffect(() => {
    let cancelled = false;
    if (!getTokens()) {
      setInitializing(false);
      return;
    }
    fetchMe()
      .then((me) => {
        if (!cancelled) setUser(me);
      })
      .catch(() => {
        if (!cancelled) setUser(null);
        clearTokens();
      })
      .finally(() => {
        if (!cancelled) setInitializing(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  // 2) Phiên hết hạn ở bất kỳ đâu trong app -> đăng xuất giao diện
  useEffect(() => {
    const onExpired = () => setUser(null);
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, []);

  const signIn = useCallback<AuthContextValue["signIn"]>(
    async (email, password, requiredRole) => {
      const payload = await loginRequest(email, password);
      storeSession(payload);

      let me: User;
      try {
        me = await fetchMe();
      } catch (err) {
        clearTokens();
        throw err;
      }
      if (me.isLocked) {
        await logoutRequest(payload.refreshToken);
        clearTokens();
        throw new AppError(
          "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản lý salon.",
        );
      }
      if (requiredRole && me.role !== requiredRole) {
        await logoutRequest(payload.refreshToken);
        clearTokens();
        throw new AppError(
          `Tài khoản này là ${ROLE_NAMES[me.role]}. Không thể đăng nhập tại đây.`,
        );
      }
      setUser(me);
      return me;
    },
    [],
  );

  const signUp = useCallback<AuthContextValue["signUp"]>(async (input) => {
    return registerRequest(input);
  }, []);

  const confirmEmail = useCallback<AuthContextValue["confirmEmail"]>(
    async (token) => {
      const payload = await confirmRegistrationRequest(token);
      storeSession(payload);
      const me = await fetchMe();
      setUser(me);
      return me;
    },
    [],
  );

  const signOut = useCallback(async () => {
    const tokens = getTokens();
    if (tokens) await logoutRequest(tokens.refreshToken);
    clearTokens();
    setUser(null);
  }, []);

  const updateProfile = useCallback<AuthContextValue["updateProfile"]>(
    async (patch) => {
      const me = await fetchMe();
      const updated = await updateProfileRequest(me.id, patch);
      setUser(updated);
      return updated;
    },
    [],
  );

  const changePassword = useCallback<AuthContextValue["changePassword"]>(
    async (oldPassword, newPassword) => {
      await updateMyPassword(oldPassword, newPassword);
    },
    [],
  );

  const refreshProfile = useCallback(async () => {
    setReloadKey((k) => k + 1);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading: initializing,
      signIn,
      signUp,
      confirmEmail,
      signOut,
      updateProfile,
      changePassword,
      refreshProfile,
    }),
    [
      user,
      initializing,
      signIn,
      signUp,
      confirmEmail,
      signOut,
      updateProfile,
      changePassword,
      refreshProfile,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth phải được dùng bên trong <AuthProvider>");
  return ctx;
}

export { ROLE_NAMES };
