"use client";

import { createContext, use, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type ElementType,
  type ReactNode } from "react";
import { flushSync } from "react-dom";
import { SQUIRCLE_RADIUS, squircleCorners } from "./liquidGlass";
import { GlassScope } from "./scope";
import { DISPERSION_MAX_SIDE, optics, type Material, type Module } from "./materials";
import { useGlassFilter } from "./useGlassFilter";
import "./pointer";
import "./glass.css";

/** Adjusts every Glass below it, portals included. Anything left out keeps the material's own value. */
export interface GlassTuningValue {
  /** × the bend. A bevel stops growing at 1.25 and a convex body at 1.33, where the backdrop would start to fold. */
  refraction?: number;
  /** × the split of the colours in the bezel. Only small bodies with little blur have one. */
  dispersion?: number;
  /** × the blur. */
  blur?: number;
  /** × every fill: 0.5 is the clear end, 2 the tinted end. */
  amount?: number;
  /** × the module colour of tinted glass. */
  tint?: number;
  /** Where the key light is, in degrees clockwise from the top. Default top-left (315), set in tokens.css. */
  light?: number;
}
const SETTLED = 120; // ms without a change of size

export const GlassTuning = createContext<GlassTuningValue>({});

interface GlassOwnProps<T extends ElementType> {
  as?: T;
  material: Material;
  /** Corner radius in px. Half the height or more (999 for any size) is a capsule or circle; less is a squircle. */
  radius: number;
  /** Colours tinted glass; the primary colour when left out. */
  module?: Module;
  shape?: "bevel" | "convex";
  /** Reacts to being pressed and to the mouse over it. On by default for the interactive material. */
  interactive?: boolean;
  /** For a body that animates its size: it is plain frost while it moves, and its bend is drawn once, when it stands still. */
  settle?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}
export type GlassProps<T extends ElementType = "div"> =
  GlassOwnProps<T> & Omit<ComponentPropsWithRef<T>, keyof GlassOwnProps<T>>;

/** A glass body that measures itself. Children are flat and laid out by the element itself. Never nest Glass
    in Glass: the shared controls look at GlassScope and turn flat inside it. */
export function Glass<T extends ElementType = "div">({ as, material, radius, module, shape,
  interactive = material === "interactive", settle = false, className = "", style, children, ...rest }: GlassProps<T>) {
  const Host: ElementType = as ?? "div";
  const tuning = use(GlassTuning);
  const optic = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  useLayoutEffect(() => {
    const measure = (width: number, height: number) => {
      // Whole px, rounded up so that no strip of the body is left without filter.
      const w = Math.ceil(width - 0.01), h = Math.ceil(height - 0.01);
      setSize((old) => (w > 0 && h > 0 ? (old?.w === w && old.h === h ? old : { w, h }) : null));
    };
    // The first size, before the first paint. The computed size, unlike the bounding box, ignores an opening animation.
    const { width, height } = getComputedStyle(optic.current!);
    measure(parseFloat(width), parseFloat(height));
    // The observer reports at most once per frame, before paint; flushSync gets the new filter into that same frame.
    let first = true;
    let timer: ReturnType<typeof setTimeout>;
    const observer = new ResizeObserver(([entry]) => {
      const { inlineSize, blockSize } = entry!.borderBoxSize[0]!;
      if (settle && !first) {
        // On a slow device frames can be further apart than SETTLED, so the animation itself is asked as well.
        const draw = () => {
          if (optic.current!.parentElement!.getAnimations().length) timer = setTimeout(draw, SETTLED);
          else measure(inlineSize, blockSize);
        };
        clearTimeout(timer);
        setSize(null);
        timer = setTimeout(draw, SETTLED);
      } else flushSync(() => measure(inlineSize, blockSize));
      first = false;
    });
    observer.observe(optic.current!);
    return () => { observer.disconnect(); clearTimeout(timer); };
  }, [settle]);

  const half = size ? Math.min(size.w, size.h) / 2 : 999;
  const squircle = radius < half;
  const bend = optics(material, Math.min(radius, half), shape);
  const drawSquircle = squircle && squircleCorners;
  useGlassFilter(optic, size && {
    ...size, ...bend,
    displacement: bend.displacement * (tuning.refraction ?? 1),
    blur: bend.blur * (tuning.blur ?? 1),
    dispersion: 2 * half <= DISPERSION_MAX_SIDE ? bend.dispersion * (tuning.dispersion ?? 1) : 0,
    radius: drawSquircle ? Math.min(radius * SQUIRCLE_RADIUS, half) : bend.bezel,
    corner: drawSquircle ? "squircle" : "round",
  });

  const angle = tuning.light === undefined ? null : (tuning.light * Math.PI) / 180;
  const vars = {
    "--radius": squircle ? undefined : `${radius}px`,
    "--radius-round": squircle ? `${radius}px` : undefined,
    "--radius-squircle": squircle ? `${radius * SQUIRCLE_RADIUS}px` : undefined,
    "--glass-module": module && `var(--mod-${module})`,
    "--glass-amount": tuning.amount,
    "--glass-blur": tuning.blur,
    "--glass-tint": tuning.tint,
    // The direction from the lit edge inwards, scaled so that the default diagonal is 1, 1.
    "--glass-light-x": angle === null ? undefined : (-Math.sin(angle) * Math.SQRT2).toFixed(4),
    "--glass-light-y": angle === null ? undefined : (Math.cos(angle) * Math.SQRT2).toFixed(4),
  };
  return (
    <Host {...rest} style={{ ...vars, ...style }}
      className={`glass glass--${material} ${squircle ? "glass--squircle" : ""} ${interactive ? "glass--press" : ""} ${className}`}>
      <span ref={optic} className="glass__optic" />
      <span className="glass__glow" />
      {/* pointer.ts may have written on it before React took over the page. */}
      <span className="glass__rim" suppressHydrationWarning />
      <GlassScope value="inside">{children}</GlassScope>
    </Host>
  );
}
