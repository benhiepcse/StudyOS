"use client";

import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Glass } from "@/shared/glass/Glass";
import { Button } from "@/shared/ui/Button";
import { IconButton } from "@/shared/ui/IconButton";
import { versionOf } from "../domain";
import { moreOf } from "../pages";
import { useSaveProgress } from "../queries";
import { findTarget } from "../targets";
import { setTour, useTour, type Tour as TourState } from "../tour";
import "./guide.css";

const WAIT = 5000; // ms for the part to appear, on a page that is still loading
const EDGE = 12, AROUND = 6; // px from the screen, and around the lit part

/** "Chỉ cho tôi": dims the page and lights one part of it after the other. The page cannot be pressed meanwhile, so nothing
    in it changes. Next to the shell, because a tour goes from page to page. */
export function Tour() {
  const tour = useTour();
  return tour && <Running key={tour.article.id} {...tour} />;
}

function Running({ article, step, name }: TourState) {
  const router = useRouter(), path = usePathname(), save = useSaveProgress();
  const steps = article.tour!, now = steps[step]!, final = step === steps.length - 1;
  // A step without a page of its own is on the page of the one before it, or wherever the person is.
  const page = steps.slice(0, step + 1).findLast((one) => one.page)?.page, here = !page || path === page;
  const more = now.more ?? moreOf(page ?? path, now.target);
  const spot = useRef<HTMLDivElement>(null), panel = useRef<HTMLDivElement>(null), next = useRef<HTMLButtonElement>(null);
  const [missing, setMissing] = useState(-1); // the step whose part did not appear

  useEffect(() => { if (!here) router.push(page!); }, [here, page, router]);
  // What is said about one page ends with it, for example by Back.
  useEffect(() => { if (name && path !== article.id) setTour(null); }, [name, path, article.id]);

  // Written straight to the two elements: the part can move at any moment, by scrolling or because the page has loaded.
  useEffect(() => {
    let frame = 0, place = NaN, told = false;
    const since = performance.now();
    const draw = () => {
      frame = requestAnimationFrame(draw);
      if (!spot.current || !panel.current) return;
      const el = here && now.target ? findTarget(now.target) : undefined;
      // Again when what stands before it on the page has loaded and pushed it down.
      const stands = el ? el.getBoundingClientRect().top + window.scrollY : NaN;
      if (el && !(Math.abs(stands - place) < 1)) el.scrollIntoView({ block: "nearest", behavior: "instant" });
      place = stands;
      if (!el && now.target && !told && performance.now() - since > WAIT) { told = true; setMissing(step); }
      const wide = document.documentElement.clientWidth, high = window.innerHeight;
      // Whole pixels: what is measured on the screen differs by a hair while the panel slides, and would keep it going to and fro.
      const box = { width: panel.current.offsetWidth, height: panel.current.offsetHeight };
      let left = (wide - box.width) / 2, top = (high - box.height) / 2;
      spot.current.toggleAttribute("data-on", !!el);
      if (el) {
        const at = el.getBoundingClientRect();
        // Only what can be seen of a long list.
        const x = Math.max(at.left - AROUND, 4), y = Math.max(at.top - AROUND, 4);
        const right = Math.min(at.right + AROUND, wide - 4), bottom = Math.min(at.bottom + AROUND, high - 4);
        Object.assign(spot.current.style, { left: `${x}px`, top: `${y}px`, width: `${right - x}px`, height: `${bottom - y}px`,
          borderRadius: `${Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius) + AROUND || 16, (bottom - y) / 2)}px` });
        left = Math.min(Math.max((x + right - box.width) / 2, EDGE), wide - box.width - EDGE);
        const below = bottom + EDGE, above = y - EDGE - box.height;
        // A part that fills the screen has room neither below nor above: then the panel lies over its lower end.
        top = below + box.height + EDGE <= high ? below : above >= EDGE ? above : high - box.height - EDGE;
      }
      panel.current.style.translate = `${Math.round(left)}px ${Math.round(top)}px`;
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [here, now, step]);

  function go(to: number) {
    setTour({ article, step: to, name });
    next.current?.focus();
  }
  function leave(done: boolean) {
    if (!name) save({ id: article.id, version: versionOf(article), step: done ? 0 : step, status: done ? "completed" : "started" });
    setTour(null);
  }
  return (
    <D.Root open onOpenChange={() => leave(false)}>
      <D.Portal>
        <D.Overlay className="tour__page" />
        <div ref={spot} aria-hidden className="tour__spot" />
        <D.Content ref={panel} className="tour__panel" onInteractOutside={(e) => e.preventDefault()}
          onOpenAutoFocus={(e) => { e.preventDefault(); next.current?.focus(); }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            const main = document.querySelector("main");
            if (main) { main.tabIndex = -1; main.focus({ preventScroll: true }); }
          }}>
          <Glass material="elevated" radius={24} className="p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[0.8125rem] font-semibold text-(--text-2) tabular-nums">{name && `${name} · `}Bước {step + 1}/{steps.length}</p>
              <D.Close asChild><IconButton label="Thoát hướng dẫn"><X aria-hidden /></IconButton></D.Close>
            </div>
            <div aria-live="polite" className="max-h-[calc(100dvh-10rem)] overflow-y-auto">
              <D.Title className="mt-1 text-lg leading-7 font-bold">{now.title}</D.Title>
              <D.Description className="mt-1 text-[0.9375rem] leading-6">{now.text}</D.Description>
              {more && <ul className="mt-2.5 grid list-disc gap-1.5 pl-4.5 text-sm leading-[21px] marker:text-(--glass-accent-ink)">{more.map((one) => <li key={one}>{one}</li>)}</ul>}
              {missing === step && <p className="mt-2 text-[0.8125rem] leading-5 text-(--text-2)">Phần này không hiện trên màn hình của bạn. Bạn vẫn xem tiếp được.</p>}
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
              {name && <Link href="/guide" className="mr-auto rounded text-[0.8125rem] font-semibold text-(--glass-accent-ink)">Tất cả hướng dẫn</Link>}
              {step > 0 && <Button onClick={() => go(step - 1)}>Quay lại</Button>}
              <Button ref={next} variant="primary" onClick={() => (final ? leave(true) : go(step + 1))}>{final ? "Xong" : "Tiếp"}</Button>
            </div>
          </Glass>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
