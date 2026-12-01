"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { toast } from "sonner";
import { LogOut, RefreshCw, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useConfirm } from "@/components/useConfirm";
import { useAsyncData } from "@/hooks/use-async-data";
import { useAuth } from "@/providers/auth-provider";
import { fetchActiveDevices, logoutAllRequest } from "@/lib/data";
import { reportError } from "@/lib/errors";

function formatTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : format(date, "dd/MM/yyyy HH:mm");
}

/** Danh sách thiết bị đang đăng nhập và nút đăng xuất khỏi tất cả thiết bị. */
export function DeviceSessions() {
  const router = useRouter();
  const { signOut } = useAuth();
  const { ask, confirmDialog } = useConfirm();
  const [loggingOut, setLoggingOut] = React.useState(false);

  const {
    data: devices,
    loading,
    reload,
  } = useAsyncData(fetchActiveDevices, {
    errorMessage: "Không tải được danh sách thiết bị đăng nhập.",
  });

  const runLogoutAll = async () => {
    setLoggingOut(true);
    try {
      await logoutAllRequest();
      // Phiên hiện tại cũng đã bị thu hồi: xoá trạng thái đăng nhập ở trình duyệt
      await signOut();
      toast.success("Đã đăng xuất khỏi tất cả thiết bị.");
      router.replace("/");
    } catch (err) {
      reportError(
        err,
        "Không đăng xuất được khỏi các thiết bị. Vui lòng thử lại.",
      );
      setLoggingOut(false);
    }
  };

  const handleLogoutAll = () => {
    ask({
      title: "Đăng xuất khỏi tất cả thiết bị?",
      description:
        "Mọi phiên đăng nhập của tài khoản sẽ bị thu hồi, kể cả thiết bị bạn đang dùng.",
      destructive: true,
      confirmLabel: "Đăng xuất tất cả",
      onConfirm: () => void runLogoutAll(),
    });
  };

  const list = devices ?? [];

  return (
    <>
      <section className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 shadow-xl space-y-4">
        <div className="flex items-center justify-between border-b border-slate-800 pb-2">
          <h2 className="text-sm font-bold text-white">Thiết Bị Đăng Nhập</h2>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={loading}
            onClick={() => void reload()}
            className="h-8 text-xs gap-1.5"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Tải lại
          </Button>
        </div>

        {loading && devices === undefined ? (
          <p className="text-xs text-slate-500">Đang tải danh sách...</p>
        ) : list.length === 0 ? (
          <p className="text-xs text-slate-500">
            Chưa có thiết bị nào đang đăng nhập.
          </p>
        ) : (
          <ul className="space-y-2">
            {list.map((d) => (
              <li
                key={d.id}
                className="flex items-start gap-3 p-3 rounded-xl bg-slate-950/60 border border-slate-800"
              >
                <Smartphone className="h-4 w-4 text-gold mt-0.5 shrink-0" />
                <div className="text-xs space-y-0.5 min-w-0">
                  <p className="text-slate-200">
                    Đăng nhập lúc {formatTime(d.createdAt)}
                  </p>
                  <p className="text-slate-400">
                    Hoạt động gần nhất: {formatTime(d.lastActivityAt)}
                  </p>
                  <p className="text-slate-500">
                    Hết hạn: {formatTime(d.expiredAt)}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}

        <div className="flex justify-end pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={loggingOut || list.length === 0}
            onClick={handleLogoutAll}
            className="text-xs font-semibold gap-1.5 border-slate-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            {loggingOut
              ? "Đang đăng xuất..."
              : "Đăng xuất khỏi tất cả thiết bị"}
          </Button>
        </div>
      </section>
      {confirmDialog}
    </>
  );
}
