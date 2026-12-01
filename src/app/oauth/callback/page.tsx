/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, ArrowLeft, Scissors } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/providers/auth-provider";
import { exchangeSocialLoginRequest, fetchMe, logoutRequest } from "@/lib/data";
import { clearTokens, saveTokens } from "@/lib/session";
import { getErrorMessage } from "@/lib/errors";

/** Khoá sessionStorage do trang đăng nhập khách ghi trước khi chuyển sang Google. */
const REDIRECT_KEY = "post-login-redirect";
const DEFAULT_TARGET = "/customer/booking";

/** Trang đích của backend sau khi đăng nhập Google: /oauth/callback#code=... */
export default function OAuthCallbackPage() {
  const router = useRouter();
  const { refreshProfile } = useAuth();
  const [status, setStatus] = useState<"working" | "error">("working");
  const [message, setMessage] = useState("");
  // Mã chỉ dùng được một lần: tránh đổi hai lần khi React chạy effect 2 lần (StrictMode)
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const code = params.get("code");
    // Xoá mã khỏi thanh địa chỉ ngay khi đọc xong
    window.history.replaceState(null, "", window.location.pathname);

    if (!code) {
      setStatus("error");
      setMessage("Thiếu mã đăng nhập Google. Vui lòng thử lại.");
      return;
    }

    const run = async () => {
      let refreshToken: string | null = null;
      try {
        const payload = await exchangeSocialLoginRequest(code);
        refreshToken = payload.refreshToken;
        saveTokens({
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
        });

        const me = await fetchMe();
        if (me.isLocked) {
          throw new Error(
            "Tài khoản của bạn đã bị khóa. Vui lòng liên hệ quản lý salon.",
          );
        }
        if (me.role !== "customer") {
          throw new Error(
            "Email này thuộc tài khoản thợ hoặc quản trị. Vui lòng đăng nhập ở cổng tương ứng.",
          );
        }

        await refreshProfile();
        toast.success(`Chào mừng quý khách ${me.name}!`);

        let target = DEFAULT_TARGET;
        try {
          const saved = sessionStorage.getItem(REDIRECT_KEY);
          if (saved && saved.startsWith("/") && !saved.startsWith("//")) {
            target = saved;
          }
          sessionStorage.removeItem(REDIRECT_KEY);
        } catch {
          /* sessionStorage không khả dụng: về trang mặc định */
        }
        router.replace(target);
      } catch (err) {
        // Thu hồi phiên vừa tạo nếu đăng nhập không được chấp nhận
        if (refreshToken) await logoutRequest(refreshToken);
        clearTokens();
        setStatus("error");
        setMessage(
          getErrorMessage(err, "Đăng nhập bằng Google không thành công."),
        );
      }
    };
    void run();
  }, [refreshProfile, router]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-slate-100">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <main className="flex-1 flex items-center justify-center p-4 py-12">
        <div className="w-full max-w-sm space-y-6 text-center">
          <div className="flex justify-center">
            <div className="h-12 w-12 rounded-xl bg-gradient-to-br from-amber-500 to-yellow-500 flex items-center justify-center shadow-lg shadow-amber-500/25">
              <Scissors className="h-6 w-6 text-neutral-950" />
            </div>
          </div>

          {status === "working" ? (
            <p className="text-sm text-slate-300">
              Đang hoàn tất đăng nhập bằng Google...
            </p>
          ) : (
            <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-6 shadow-xl space-y-4">
              <div className="flex items-center justify-center gap-2 text-bad">
                <AlertCircle className="h-5 w-5" />
                <span className="text-sm font-semibold">
                  Không thể đăng nhập
                </span>
              </div>
              <p className="text-xs text-slate-400">{message}</p>
              <Button
                asChild
                variant="gold"
                className="w-full h-10 text-xs font-semibold"
              >
                <Link href="/auth/customer">
                  <ArrowLeft className="h-4 w-4 mr-1" />
                  Quay lại đăng nhập
                </Link>
              </Button>
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
