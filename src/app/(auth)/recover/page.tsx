import type { Metadata } from "next";
import { RecoverCard } from "@/modules/identity/ui/RecoverCard";

export const metadata: Metadata = { title: "Quên mật khẩu · StudyOS" };

// Set by /auth/callback.
const PROBLEMS: Record<string, string> = {
  link: "Liên kết đã hết hạn, đã được dùng, hoặc mở ở trình duyệt khác. Nhập email để nhận liên kết mới.",
  rate_limited: "Có quá nhiều lượt thử. Đợi vài phút rồi gửi lại yêu cầu ở đây.",
};

export default async function RecoverPage({ searchParams }: { searchParams: Promise<{ error?: string | string[] }> }) {
  const { error } = await searchParams;
  return <RecoverCard problem={typeof error === "string" && Object.hasOwn(PROBLEMS, error) ? PROBLEMS[error] : undefined} />;
}
