"use client";

import { setMotion } from "@/shared/ui/motion";
import { Segmented } from "@/shared/ui/Segmented";
import { useMotion } from "@/shared/ui/useDeviceChoice";

const LEVELS = [{ value: "off" as const, label: "Tắt" }, { value: "calm" as const, label: "Nhẹ" }, { value: "rich" as const, label: "Đầy đủ" }];

/** How the backdrop moves. Off by default: a moving backdrop costs work on every frame. */
export function MotionSetting() {
  return (
    <div className="grid gap-1.5">
      <p className="text-[0.8125rem] font-semibold">Chuyển động của nền</p>
      <Segmented label="Chuyển động của nền" options={LEVELS} value={useMotion()} onValueChange={setMotion} />
      <p className="text-[0.8125rem] text-(--text-2)">Đầy đủ thì nền còn lệch nhẹ theo chuột. Máy chạy chậm hoặc nóng thì nên để Tắt. Nếu máy đang bật Giảm chuyển động, nền luôn đứng yên.</p>
    </div>
  );
}
