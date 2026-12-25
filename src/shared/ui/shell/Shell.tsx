"use client";

import { usePathname } from "next/navigation";
import { createContext, use, useState, ViewTransition, type ReactNode } from "react";
import { NAV, pageMove } from "../nav";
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
  return (
    <PersonContext value={person}>
      <div className="shell">
        <TopBar items={NAV} path={path} tools={tools} />
        <main className="shell__main">
          {/* The old page fades where it is; the new one comes from the side it lies on. The bars stand still. */}
          <ViewTransition key={path} enter={last.move} exit="page-out" default="none"><div>{children}</div></ViewTransition>
        </main>
        <TabBar items={NAV} path={path} />
      </div>
    </PersonContext>
  );
}
