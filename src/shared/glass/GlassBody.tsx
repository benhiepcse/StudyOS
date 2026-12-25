"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { SQUIRCLE_RADIUS, squircleCorners, type Profile } from "./liquidGlass";
import { useGlassFilter } from "./useGlassFilter";
import "./glass.css";

interface GlassBodyProps {
  /** Whole CSS px: the displacement map is drawn at exactly this size. */
  w: number;
  h: number;
  /** Radius of the circular corner; squircles scale it up themselves. */
  radius: number;
  bezel: number;
  displacement: number;
  blur: number;
  profile?: Profile;
  squircle?: boolean;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}

/** One glass body of a fixed size. Never nest one inside another: a backdrop-filter hides the page from its children. */
export function GlassBody({ w, h, radius, bezel, displacement, blur, profile = "bevel", squircle = false,
  className = "", style, children }: GlassBodyProps) {
  const optic = useRef<HTMLSpanElement>(null);
  const squircleRadius = Math.min(radius * SQUIRCLE_RADIUS, w / 2, h / 2);

  const drawSquircle = squircle && squircleCorners;
  useGlassFilter(optic, { w, h, radius: drawSquircle ? squircleRadius : radius, bezel, displacement, blur, profile,
    corner: drawSquircle ? "squircle" : "round" });

  const corners = squircle
    ? { "--radius-round": `${radius}px`, "--radius-squircle": `${squircleRadius}px` }
    : { "--radius": `${radius}px` };
  return (
    <span className={`glass ${squircle ? "glass--squircle" : ""} ${className}`}
      style={{ width: w, height: h, ...corners, ...style } as CSSProperties}>
      <span ref={optic} className="glass__optic" />
      <span className="glass__glow" />
      <span className="glass__rim" />
      {children && <span className="glass__content">{children}</span>}
    </span>
  );
}
