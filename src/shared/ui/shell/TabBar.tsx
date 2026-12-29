"use client";

import { Ellipsis } from "lucide-react";
import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { Glass } from "../../glass/Glass";
import { currentIndex, tabsOf, type NavItem } from "../nav";
import { Sheet } from "../Sheet";
import "../controls.css";
import "./shell.css";

/** The menu below 768 px: a floating capsule with up to five tabs. */
export function TabBar({ items, path, toward = path, onGo }: { items: NavItem[]; path: string; toward?: string; onGo?: (href: string) => void }) {
  const [open, setOpen] = useState(false);
  const { tabs, more } = tabsOf(items);
  const here = items[currentIndex(items, path)], next = items[currentIndex(items, toward)];
  const count = tabs.length + (more.length ? 1 : 0);
  const index = next ? (more.includes(next) ? tabs.length : tabs.indexOf(next)) : -1;
  const [last, setLast] = useState({ index, toward: "right" });
  if (last.index !== index) setLast({ index, toward: index > last.index ? "right" : "left" });

  const share = 100 / count;
  const place: CSSProperties = { left: `${index * share}%`, right: `${100 - (index + 1) * share}%` };
  return (
    <div className="tab-bar">
      <div className="scroll-edge scroll-edge--bottom" aria-hidden="true" />
      <Glass as="nav" aria-label="Menu chính" material="frosted" radius={999} className="tab-bar__body">
        <span className="tab-bar__row">
          {index >= 0 && <span data-toward={last.toward} style={place} className="nav-pill segmented__lens" />}
          {tabs.map((item, i) => (
            <Link key={item.href} href={item.href} prefetch onNavigate={() => onGo?.(item.href)} className="tab-bar__item" data-on={i === index} aria-current={item === here ? "page" : undefined}>
              <item.icon aria-hidden /><span>{item.label}</span>
            </Link>
          ))}
          {more.length > 0 && (
            <button type="button" className="tab-bar__item" data-on={index === tabs.length} aria-label="Thêm màn hình khác" aria-haspopup="dialog" aria-expanded={open}
              aria-current={here && more.includes(here) ? "true" : undefined} onClick={() => setOpen(true)}>
              <Ellipsis aria-hidden /><span>Thêm</span>
            </button>
          )}
        </span>
      </Glass>
      {more.length > 0 && (
        <Sheet open={open} onOpenChange={setOpen} title="Màn hình khác">
          <ul className="-mx-2 grid gap-1">
            {more.map((item) => (
              <li key={item.href}>
                <Link href={item.href} prefetch onNavigate={() => onGo?.(item.href)} onClick={() => setOpen(false)} aria-current={item === here ? "page" : undefined}
                  className="flex min-h-12 items-center gap-3.5 rounded-2xl px-3 text-[15px] font-medium -outline-offset-2 hover:bg-(--flat-chip) aria-[current]:bg-(--flat-chip) aria-[current]:font-semibold">
                  <item.icon aria-hidden className="size-[22px] text-(--glass-accent-ink)" />{item.label}
                </Link>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
    </div>
  );
}
