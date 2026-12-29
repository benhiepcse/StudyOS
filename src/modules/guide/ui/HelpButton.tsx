"use client";

import { CircleQuestionMark } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { MenuItem } from "@/shared/ui/Menu";
import { pageGuide } from "../pages";
import { rememberPage, showPage } from "../tour";

const LOOK = "glass--press flat-button relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-(--flat-chip) [--press:1.06] max-lg:hidden [&_svg]:size-5";
const NAME = "Cách dùng trang này";

/** Shows how the page that is open is used, part by part. A page that has nothing to show leads to the guide instead.
    Narrower than 1024 px the bar has no room; the menu of the account has it then. */
export function HelpButton() {
  const path = usePathname();
  useEffect(() => rememberPage(path), [path]);
  return pageGuide(path, null)
    ? <button type="button" aria-label={NAME} title={NAME} onClick={showPage} className={LOOK}><CircleQuestionMark aria-hidden /></button>
    : <Link href="/guide" aria-label="Hướng dẫn dùng app" title="Hướng dẫn dùng app" className={LOOK}><CircleQuestionMark aria-hidden /></Link>;
}

/** The same, as a row of a menu. */
export const HelpItem = () => pageGuide(usePathname(), null) && <MenuItem icon={<CircleQuestionMark aria-hidden />} onSelect={showPage}>{NAME}</MenuItem>;
