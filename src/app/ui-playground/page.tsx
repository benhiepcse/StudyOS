import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Playground } from "./Playground";

export const metadata: Metadata = { title: "Bộ giao diện StudyOS" };

/** Shows every shared component in every state. Development only. */
export default function UiPlayground() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Playground />;
}
