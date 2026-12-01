"use client";

import React, { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { z } from "zod";
import { ArrowLeft, ArrowRight, Mail, Scissors } from "lucide-react";
import { Footer } from "@/components/Footer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ThemeToggle } from "@/components/ThemeToggle";
import { FieldError, errorRing } from "@/components/FieldError";
import { requestPasswordResetRequest } from "@/lib/data";
import { reportError } from "@/lib/errors";
import { emailSchema } from "@/lib/schemas";
import { validateWithToast, type FieldErrors } from "@/lib/validation";

const forgotSchema = z.object({ email: emailSchema });

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [sentMessage, setSentMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = validateWithToast(forgotSchema, { email }, setErrors);
    if (!result.success) return;

    setSubmitting(true);
    try {
      const message = await requestPasswordResetRequest(result.data.email);
      setSentMessage(message);
      toast.success("Đã gửi yêu cầu. Vui lòng kiểm tra hộp thư.");
    } catch (err) {
      reportError(err, "Không gửi được yêu cầu. Vui lòng thử lại.");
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
            <h1 className="text-xl font-bold text-white">Quên mật khẩu</h1>
            <p className="text-xs text-slate-400">
              Nhập email tài khoản, chúng tôi sẽ gửi link để đặt lại mật khẩu.
            </p>
          </div>

          <div className="bg-slate-900/90 rounded-2xl border border-slate-800 p-6 shadow-xl backdrop-blur-md">
            {sentMessage ? (
              <div className="space-y-4 text-center">
                <p className="text-sm text-slate-300">{sentMessage}</p>
                <p className="text-xs text-slate-500">
                  Link có hiệu lực trong thời gian giới hạn và chỉ dùng được một
                  lần.
                </p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                <div className="space-y-1.5">
                  <Label className="text-xs text-slate-300 flex items-center gap-1.5">
                    <Mail className="h-3.5 w-3.5 text-gold" />
                    Địa chỉ Email
                  </Label>
                  <Input
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="vidu@gmail.com"
                    className={`h-10 text-xs bg-slate-950 border-slate-800 ${errorRing(errors.email)}`}
                  />
                  <FieldError message={errors.email} />
                </div>

                <Button
                  type="submit"
                  variant="gold"
                  disabled={submitting}
                  className="w-full h-10 text-xs font-semibold"
                >
                  {submitting ? "Đang gửi..." : "Gửi link đặt lại"}
                  {!submitting && <ArrowRight className="h-4 w-4 ml-1" />}
                </Button>
              </form>
            )}
          </div>

          <div className="text-center text-xs text-slate-400">
            <Link
              href="/auth/customer"
              className="inline-flex items-center gap-1 hover:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại đăng nhập
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
