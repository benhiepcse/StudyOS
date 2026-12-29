"use client";

import * as S from "@radix-ui/react-switch";
import { useId, useRef, useState, type ComponentPropsWithRef, type PointerEvent, type ReactNode } from "react";
import { Glass } from "../glass/Glass";
import { speedOf, thrown, type Sample } from "./sheetDrag";
import { cn, joinIds } from "./utils";
import "./controls.css";

const TRAVEL = 16; // track 46 − knob 26 − 2 × inset 2

export interface SwitchProps extends Omit<ComponentPropsWithRef<typeof S.Root>, "children"> {
  label: ReactNode;
  /** A second line under the label. */
  hint?: string;
}

/** A setting that is on or off, with its label on the left. Press it, or drag the knob. */
export function Switch({ label, hint, id, disabled, className, "aria-describedby": describedBy, ...rest }: SwitchProps) {
  const own = useId();
  const switchId = id ?? own;
  const start = useRef<number | null>(null);
  const moved = useRef(false);
  const samples = useRef<Sample[]>([]);
  const [knob, setKnob] = useState<number | null>(null); // px from the off side while pressed

  const isOn = (e: PointerEvent) => e.currentTarget.getAttribute("aria-checked") === "true";
  const positionOf = (e: PointerEvent) => Math.min(Math.max((isOn(e) ? TRAVEL : 0) + e.clientX - start.current!, 0), TRAVEL);
  const release = () => { start.current = null; setKnob(null); };

  return (
    // Every press in the row is a new gesture, on the label too.
    <div onPointerDownCapture={() => { moved.current = false; }}
      className={cn("flex min-h-9 items-center pointer-coarse:min-h-11", disabled && "opacity-40", className)}>
      {/* As high as the row, and with the gap inside it, so all of that can be pressed. */}
      <label htmlFor={switchId} className="flex min-w-0 flex-1 flex-col justify-center self-stretch pr-4 text-sm">
        <span>{label}</span>
        {hint && <span id={`${switchId}-hint`} className="block text-[0.8125rem] text-(--text-2)">{hint}</span>}
      </label>
      <S.Root {...rest} id={switchId} disabled={disabled} aria-describedby={joinIds(describedBy, hint && `${switchId}-hint`)}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          start.current = e.clientX;
          samples.current = [{ at: e.timeStamp, y: e.clientX }];
          setKnob(positionOf(e));
        }}
        onPointerMove={(e) => {
          if (start.current === null) return;
          if (Math.abs(e.clientX - start.current) > 3) moved.current = true;
          samples.current.push({ at: e.timeStamp, y: e.clientX });
          setKnob(positionOf(e));
        }}
        onPointerUp={(e) => {
          if (start.current === null) return;
          // A flick counts for where it was going. The way is short, so it slows down five times as fast as a sheet.
          const flick = Math.abs(e.clientX - start.current) > 6 ? thrown(speedOf(samples.current, e.timeStamp)) / 5 : 0;
          const end = positionOf(e) + flick > TRAVEL / 2;
          release();
          if (moved.current && end !== isOn(e)) e.currentTarget.click();
        }}
        onPointerCancel={release}
        // The browser's own click after a drag must not toggle again. A click made by a key or by click() has detail 0.
        onClickCapture={(e) => {
          if (e.detail === 0 || !moved.current) return;
          moved.current = false;
          e.preventDefault();
        }}
        className="press-area [--row:36px] group control-edge h-[26px] w-[46px] shrink-0 touch-pan-y rounded-full bg-(--switch-off) transition-colors data-[state=checked]:bg-primary data-[state=checked]:after:hidden">
        {/* No pointer events: a press replaces what the knob draws, and a click needs its element to stay. */}
        <S.Thumb asChild>
          <span data-dragging={knob !== null && moved.current ? "" : undefined}
            style={knob === null ? undefined : { translate: `${knob}px 0`, scale: "1.3" }}
            className="switch__knob pointer-events-none absolute top-0.5 left-0.5 block h-[22px] w-[26px] data-[state=checked]:translate-x-4">
            {knob === null
              ? <span className="block size-full rounded-full bg-(--switch-knob) group-data-[state=checked]:bg-primary-foreground" />
              : <Glass as="span" material="interactive" interactive={false} shape="convex" radius={999} className="size-full" />}
          </span>
        </S.Thumb>
      </S.Root>
    </div>
  );
}
