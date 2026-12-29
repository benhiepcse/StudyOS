"use client";

import Link from "next/link";
import { currentIndex, GROUPS, screensOf, type NavItem } from "../nav";
import { usePill } from "./pill";
import "./shell.css";

/** The screens of the open part of the app, from 768 px. It stands still while the pages under it change. */
export function SubNav({ items, path, toward, onGo }: { items: NavItem[]; path: string; toward: string; onGo: (href: string) => void }) {
  const here = items[currentIndex(items, path)], next = items[currentIndex(items, toward)];
  const row = usePill<HTMLUListElement>(next?.href), group = GROUPS.find(({ key }) => key === here?.group);
  return group && (
    <nav aria-label={group.label} className="sub-nav">
      <ul ref={row} key={group.key}>
        {screensOf(items, group.key).map((item) => (
          <li key={item.href}>
            <Link href={item.href} prefetch onNavigate={() => onGo(item.href)} className="sub-nav__item" data-on={item === next} aria-current={item === here ? "page" : undefined}>
              {item === next && <span className="nav-pill" />}{item.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
