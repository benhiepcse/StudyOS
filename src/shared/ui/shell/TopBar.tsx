"use client";

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import icon from "@/app/icon.png";
import { Glass } from "../../glass/Glass";
import { Menu, MenuItem } from "../Menu";
import { currentIndex, type NavItem } from "../nav";
import "./shell.css";

/** px between a button of the bar and what it opens: clear of the bar, which is 8 px taller on each side. */
export const BAR_GAP = 16;

const WIDTHS = [1180, 900] as const;
const query = (width: number) => matchMedia(`(min-width: ${width}px)`);
const subscribe = (changed: () => void) => {
  const queries = WIDTHS.map(query);
  queries.forEach((q) => q.addEventListener("change", changed));
  return () => queries.forEach((q) => q.removeEventListener("change", changed));
};
/** The widest of WIDTHS that the window has, or 0. */
const useWidth = () => useSyncExternalStore<number>(subscribe, () => WIDTHS.find((width) => query(width).matches) ?? 0, () => WIDTHS[0]);

export interface TopBarProps {
  items: NavItem[];
  path: string;
  /** The buttons at the right end. */
  tools: ReactNode;
}

/** The bar at the top: the menu from 768 px, and at every size the logo and the tools.
    What is shown at which width, the pill included, is decided by shell.css alone, so the page is right before React runs. */
export function TopBar({ items, path, tools }: TopBarProps) {
  const row = useRef<HTMLUListElement>(null), last = useRef<{ left: number; width: number }>(null);
  const width = useWidth();
  const here = items[currentIndex(items, path)];
  const folded = items.filter(({ more }) => more === true || (more && width < more));

  // The new pill starts from where the old one was. Positions are within the row, so scrolling and resizing do not count.
  useLayoutEffect(() => {
    const pill = [...row.current!.querySelectorAll<HTMLElement>(".nav-pill")].find((el) => el.offsetWidth);
    const from = last.current;
    last.current = pill ? { left: pill.getBoundingClientRect().left - row.current!.getBoundingClientRect().left, width: pill.offsetWidth } : null;
    if (!pill || !from || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const to = last.current!, style = getComputedStyle(pill);
    const move = pill.animate({ translate: [`${from.left - to.left}px 0`, "0 0"], width: [`${from.width}px`, `${to.width}px`] },
      { duration: parseFloat(style.getPropertyValue("--time-travel")) * 1000, easing: style.getPropertyValue("--ease-slide") });
    return () => move.cancel();
  }, [here?.href]);

  return (
    <header className="top-bar">
      <div className="scroll-edge scroll-edge--top" aria-hidden="true" />
      <Glass material="frosted" radius={999} className="top-bar__body">
        <Link href={items[0]!.href} className="top-bar__logo" aria-label="StudyOS">
          {/* The approved app icon as a picture: glass is never inside glass. */}
          <img src={icon.src} alt="" width={34} height={34} />
          <span>StudyOS</span>
        </Link>
        <nav aria-label="Menu chính" className="top-bar__nav">
          <ul ref={row}>
            {items.filter(({ more }) => more !== true).map((item) => (
              <li key={item.href} data-more={item.more}>
                <Link href={item.href} className="top-bar__item" aria-current={item === here ? "page" : undefined}>
                  {item === here && <span className="nav-pill" />}{item.label}
                </Link>
              </li>
            ))}
            <li>
              <Menu gap={BAR_GAP} trigger={
                // More than "Thêm" alone, which is what the buttons that add something are called.
                <button type="button" className="top-bar__item" aria-label="Thêm màn hình khác" data-holds={here?.more} aria-current={here && folded.includes(here) ? "true" : undefined}>
                  {here?.more && <span className="nav-pill" />}Thêm<ChevronDown aria-hidden />
                </button>
              }>
                {folded.map((item) => <MenuItem key={item.href} href={item.href} current={item === here} icon={<item.icon aria-hidden />}>{item.label}</MenuItem>)}
              </Menu>
            </li>
          </ul>
        </nav>
        <div className="top-bar__tools">{tools}</div>
      </Glass>
    </header>
  );
}
