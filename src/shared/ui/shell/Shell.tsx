"use client";

import { usePathname } from "next/navigation";
import { createContext, use, useState, ViewTransition, type ReactNode } from "react";
import { currentIndex, NAV, pageMove, screensOf } from "../nav";
import { SubNav } from "./SubNav";
import { TabBar } from "./TabBar";
import { TopBar } from "./TopBar";
import "./shell.css";

/** `weekStart` is 0 for Sunday, 1 for Monday. Dates and times are shown in `timezone`, whatever the clock of the device says. */
export interface Person { id: string; name: string; email: string; timezone: string; weekStart: number }
const PersonContext = createContext<Person>({ id: "", name: "", email: "", timezone: "Asia/Ho_Chi_Minh", weekStart: 1 });
/** Who is signed in. */
export const usePerson = () => use(PersonContext);

/** The frame of the signed-in app: the bar with the menu and the `tools` on every screen, <main> for the page, and on a phone the tab bar. */
export function Shell({ person, tools, children }: { person: Person; tools: ReactNode; children: ReactNode }) {
  const path = usePathname();
  const [last, setLast] = useState({ path, move: "page-right" });
  if (last.path !== path) setLast({ path, move: pageMove(NAV, last.path, path) });
  // Where a press on the menu leads. It counts until the page changes, whichever way that happens.
  const [aim, setAim] = useState<{ from: string; to: string }>();
  const toward = aim?.from === path ? aim.to : path, bars = { items: NAV, path, toward, onGo: (to: string) => setAim({ from: path, to }) };
  const here = NAV[currentIndex(NAV, path)], hasRow = here?.group && screensOf(NAV, here.group).length > 1;
  return (
    <PersonContext value={person}>
      <div className="shell" data-sub={hasRow ? (path === here.href ? "beside" : "above") : undefined}>
        <TopBar {...bars} tools={tools} />
        {hasRow && <SubNav {...bars} />}
        <main className="shell__main">
          {/* The old page fades where it is; the new one comes from the side it lies on. The bars stand still. */}
          <ViewTransition key={path} enter={last.move} exit="page-out" default="none"><div>{children}</div></ViewTransition>
        </main>
        <TabBar {...bars} />
      </div>
    </PersonContext>
  );
}
