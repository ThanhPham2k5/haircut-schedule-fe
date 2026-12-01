/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Scissors } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useAuth } from "@/providers/auth-provider";
import { getErrorMessage } from "@/lib/errors";

/**
 * Trang đích của link trong email xác nhận đăng ký do backend gửi:
 * FRONTEND_URL/confirmation/{token}
 */
export default function ConfirmationPage() {
  const router = useRouter();
  const params = useParams<{ token: string }>();
  const { confirmEmail } = useAuth();
  const [status, setStatus] = useState<"working" | "done" | "error">("working");
  const [message, setMessage] = useState("");
  // Token chỉ dùng được một lần: tránh gọi hai lần khi React chạy effect 2 lần (StrictMode)
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const token = params?.token;
    if (!token) {
      setStatus("error");
      setMessage("Liên kết xác nhận không hợp lệ hoặc thiếu mã.");
      return;
    }

    confirmEmail(token)
      .then(() => {
        setStatus("done");
        toast.success(
          "Xác nhận email thành công! Chào mừng bạn đến với Vanguard Barber.",
        );
        router.replace("/customer/booking");
      })
      .catch((err) => {
        setStatus("error");
        setMessage(
          getErrorMessage(
            err,
            "Liên kết không đúng hoặc đã hết hạn. Vui lòng đăng ký lại hoặc liên hệ salon.",
          ),
        );
      });
  }, [confirmEmail, router, params]);

  return (
    <div className="min-h-screen flex flex-col bg-background text-slate-100">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <main className="flex-1 flex items-center justify-center p-4 py-12">
        <div className="w-full max-w-md space-y-6 text-center">
          <Link
            href="/"
            className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-neutral-950 shadow-md mx-auto"
          >
            <Scissors className="h-6 w-6 -rotate-45" />
          </Link>

          <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-6 shadow-xl space-y-4">
            {status === "working" && (
              <p className="text-sm text-slate-300">
                Đang xác nhận email của bạn...
              </p>
            )}

            {status === "done" && (
              <>
                <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
                <p className="text-sm text-slate-300">
                  Đang chuyển bạn đến trang đặt lịch...
                </p>
              </>
            )}

            {status === "error" && (
              <>
                <AlertCircle className="h-10 w-10 text-rose-400 mx-auto" />
                <h1 className="text-base font-bold text-white">
                  Không xác nhận được email
                </h1>
                <p className="text-xs text-slate-400">{message}</p>
                <div className="flex flex-col gap-2 pt-2">
                  <Button variant="gold" asChild className="text-xs">
                    <Link href="/auth/customer?mode=register">Đăng ký lại</Link>
                  </Button>
                  <Button
                    variant="outline"
                    asChild
                    className="text-xs border-slate-700"
                  >
                    <Link href="/auth/customer">Về trang đăng nhập</Link>
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
