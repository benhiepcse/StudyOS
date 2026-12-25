"use client";

import { Bell, Plus, Search } from "lucide-react";
import { useState, type MouseEvent } from "react";
import { AccountMenu } from "@/modules/identity/ui/AccountMenu";
import { IconButton } from "@/shared/ui/IconButton";
import { NAV } from "@/shared/ui/nav";
import { TabBar } from "@/shared/ui/shell/TabBar";
import { ThemeButton } from "@/shared/ui/shell/ThemeButton";
import { TopBar } from "@/shared/ui/shell/TopBar";
import { toast } from "@/shared/ui/Toast";
import { Section } from "./Section";

/** The bars with the screens of the app, as wide as the window, because they follow its width. */
export function ShellDemo() {
  const [path, setPath] = useState("/today");
  /** Moves the pill without leaving the page. The rows of the menu are elsewhere in the document, but React brings their presses here. */
  const follow = (e: MouseEvent) => {
    const href = (e.target as Element).closest("a")?.getAttribute("href");
    if (!href) return;
    e.preventDefault();
    setPath(href);
    // A menu only closes for a press that nobody stopped, so close it the way the keyboard does.
    if ((e.target as Element).closest("[role=menu]")) e.target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  };
  const say = (what: string) => () => toast({ title: `Đã bấm ${what}` });
  return (
    <div data-testid="shell-demo" onClickCapture={follow} className="mt-14">
      <div className="mx-auto max-w-6xl px-4 sm:px-6"><Section title="Khung app" note="Từ 768 px, menu nằm trong thanh trên. Dưới mức đó là thanh tab ở dưới." /></div>
      {/* `contain` makes this box the screen of the bars, one of which is fixed. */}
      <div className="shell h-44 min-h-0! [contain:layout] md:h-24">
        <TopBar items={NAV} path={path} tools={<>
          <IconButton label="Tìm nhanh" size="touch" onClick={say("Tìm nhanh")}><Search aria-hidden /></IconButton>
          <IconButton label="Thêm nhanh" size="touch" onClick={say("Thêm nhanh")}><Plus aria-hidden /></IconButton>
          <IconButton label="Thông báo" size="touch" onClick={say("Thông báo")}><Bell aria-hidden /></IconButton>
          <ThemeButton /><AccountMenu />
        </>} />
        <TabBar items={NAV} path={path} />
      </div>
    </div>
  );
}
