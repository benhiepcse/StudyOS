import type { Metadata } from "next";
import { ResetCard } from "@/modules/identity/ui/ResetCard";

export const metadata: Metadata = { title: "Đặt mật khẩu mới · StudyOS" };

export default function ResetPage() {
  return <ResetCard />;
}
