import type { Metadata } from "next";
import { GuideScreen } from "@/modules/guide/ui/GuideScreen";

export const metadata: Metadata = { title: "Hướng dẫn · StudyOS" };

export default function GuidePage() {
  return <GuideScreen />;
}
