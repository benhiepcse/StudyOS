import type { ReactNode } from "react";
import { Spheres } from "@/shared/glass/Spheres";

/** The pages that open without a session: one card in the middle of the spheres. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <Spheres vivid />
      <main className="grid min-h-dvh grid-cols-[minmax(0,1fr)] place-items-center px-4 py-8">{children}</main>
    </>
  );
}
