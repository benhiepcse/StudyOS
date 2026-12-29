"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import logo from "../../app-icon/logo.svg";
import { Glass } from "../../glass/Glass";
import { Menu, MenuItem } from "../Menu";
import { currentIndex, GROUPS, screensOf, type NavItem } from "../nav";
import { usePill } from "./pill";
import "./shell.css";

/** px between a button of the bar and what it opens: clear of the bar, which is 8 px taller on each side. */
export const BAR_GAP = 16;

export interface TopBarProps {
  items: NavItem[];
  path: string;
  /** The page that was just asked for: the pill goes there at once, before the page is here. */
  toward?: string;
  onGo?: (href: string) => void;
  /** The buttons at the right end. */
  tools: ReactNode;
}

/** The bar at the top: the logo, the parts of the app from 768 px, and the tools. */
export function TopBar({ items, path, toward = path, onGo, tools }: TopBarProps) {
  const here = items[currentIndex(items, path)], next = items[currentIndex(items, toward)], others = screensOf(items, undefined);
  const key = next && (next.group ?? "more"), row = usePill<HTMLUListElement>(key);
  return (
    <header className="top-bar">
      <div className="scroll-edge scroll-edge--top" aria-hidden="true" />
      <Glass material="frosted" radius={999} className="top-bar__body">
        <Link href={items[0]!.href} prefetch onNavigate={() => onGo?.(items[0]!.href)} className="top-bar__logo" aria-label="StudyOS">
          <img src={logo.src} alt="" width={36} height={36} /><span>StudyOS</span>
        </Link>
        <nav aria-label="Menu chính" className="top-bar__nav">
          <ul ref={row}>
            {GROUPS.map((group) => {
              const screens = screensOf(items, group.key), first = screens[0];
              return first && (
                <li key={group.key}>
                  <Link href={first.href} prefetch onNavigate={() => onGo?.(first.href)} className="top-bar__item" data-on={key === group.key}
                    aria-current={here?.group !== group.key ? undefined : screens.length > 1 ? "true" : "page"}>
                    {key === group.key && <span className="nav-pill" />}{group.label}
                  </Link>
                </li>
              );
            })}
            {others.length > 0 && (
              <li>
                <Menu gap={BAR_GAP} trigger={
                  // More than "Thêm" alone, which is what the buttons that add something are called.
                  <button type="button" className="top-bar__item top-bar__more" aria-label="Thêm màn hình khác" data-on={key === "more"} aria-current={here && !here.group ? "true" : undefined}>
                    {key === "more" && <span className="nav-pill" />}<Ellipsis aria-hidden />
                  </button>
                }>
                  {others.map((item) => <MenuItem key={item.href} href={item.href} current={item === here} icon={<item.icon aria-hidden />}>{item.label}</MenuItem>)}
                </Menu>
              </li>
            )}
          </ul>
        </nav>
        <div className="top-bar__tools">{tools}</div>
      </Glass>
    </header>
  );
}
