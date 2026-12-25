import type { Metadata } from "next";
import { SignInCard } from "@/modules/identity/ui/SignInCard";

export const metadata: Metadata = { title: "Đăng nhập · StudyOS" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string | string[] }> }) {
  const { next } = await searchParams;
  return <SignInCard next={typeof next === "string" ? next : undefined} />;
}
