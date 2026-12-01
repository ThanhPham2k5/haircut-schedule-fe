"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { z } from "zod";
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Lock,
  Scissors,
} from "lucide-react";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/ThemeToggle";
import { PasswordInput } from "@/components/PasswordInput";
import { FieldError, errorRing } from "@/components/FieldError";
import { resetPasswordRequest } from "@/lib/data";
import { getErrorMessage, reportError } from "@/lib/errors";
import { validateWithToast, type FieldErrors } from "@/lib/validation";

/**
 * Quy tắc theo BE (ValidationUtils.requirePassword): 8 đến 32 ký tự.
 * Trang đăng ký và đổi mật khẩu hiện dùng quy tắc khác ở FE, cần thống nhất sau.
 */
const resetSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, "Mật khẩu phải có tối thiểu 8 ký tự")
      .max(32, "Mật khẩu tối đa 32 ký tự"),
    confirmPassword: z.string().min(1, "Vui lòng nhập lại mật khẩu mới"),
  })
  .refine((v) => v.newPassword === v.confirmPassword, {
    message: "Mật khẩu nhập lại không khớp",
    path: ["confirmPassword"],
  });

/** Trang đích của link trong email đặt lại mật khẩu: FRONTEND_URL/reset-password/{token} */
export default function ResetPasswordPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? "";
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);
  const [serverError, setServerError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError("");
    const result = validateWithToast(
      resetSchema,
      { newPassword, confirmPassword },
      setErrors,
    );
    if (!result.success) return;

    setSubmitting(true);
    try {
      await resetPasswordRequest(token, result.data.newPassword);
      setDone(true);
      toast.success("Đặt lại mật khẩu thành công.");
    } catch (err) {
      const message = getErrorMessage(
        err,
        "Liên kết không đúng hoặc đã hết hạn. Vui lòng yêu cầu link mới.",
      );
      setServerError(message);
      reportError(err, message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-background text-slate-100">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <main className="flex-1 flex items-center justify-center p-4 py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="text-center space-y-3">
            <Link
              href="/"
              className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-500 text-neutral-950 shadow-md mx-auto"
            >
              <Scissors className="h-6 w-6 -rotate-45" />
            </Link>
            <h1 className="text-xl font-bold text-white">Đặt lại mật khẩu</h1>
          </div>

          <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-6 shadow-xl backdrop-blur-md">
            {done ? (
              <div className="space-y-4 text-center">
                <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
                <p className="text-sm text-slate-300">
                  Mật khẩu đã được đổi. Vui lòng đăng nhập lại bằng mật khẩu
                  mới.
                </p>
                <div className="flex flex-col gap-2 pt-2">
                  <Button variant="gold" asChild className="text-xs">
                    <Link href="/auth/customer">Đăng nhập khách hàng</Link>
                  </Button>
                  <Button
                    variant="outline"
                    asChild
                    className="text-xs border-slate-700"
                  >
                    <Link href="/auth/barber">Đăng nhập thợ cắt tóc</Link>
                  </Button>
                  <Button
                    variant="outline"
                    asChild
                    className="text-xs border-slate-700"
                  >
                    <Link href="/auth/admin">Đăng nhập quản trị</Link>
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {serverError && (
                  <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div className="space-y-2">
                      <p>{serverError}</p>
                      <Link href="/auth/forgot-password" className="underline">
                        Yêu cầu link mới
                      </Link>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-300 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-gold" />
                    Mật khẩu mới
                  </Label>
                  <PasswordInput
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Từ 8 đến 32 ký tự"
                    className={`h-10 text-xs bg-slate-950 border-slate-800 ${errorRing(errors.newPassword)}`}
                  />
                  <FieldError message={errors.newPassword} />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-300 flex items-center gap-1.5">
                    <Lock className="h-3.5 w-3.5 text-gold" />
                    Nhập lại mật khẩu mới
                  </Label>
                  <PasswordInput
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Nhập lại mật khẩu"
                    className={`h-10 text-xs bg-slate-950 border-slate-800 ${errorRing(errors.confirmPassword)}`}
                  />
                  <FieldError message={errors.confirmPassword} />
                </div>

                <Button
                  type="submit"
                  variant="gold"
                  disabled={submitting || !token}
                  className="w-full h-10 text-xs font-semibold"
                >
                  {submitting ? "Đang lưu..." : "Đặt mật khẩu mới"}
                  {!submitting && <ArrowRight className="h-4 w-4 ml-1" />}
                </Button>
              </form>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
