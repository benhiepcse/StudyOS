import type { CSSProperties } from "react";
import { GlassBody } from "../glass/GlassBody";
import "./app-icon.css";

export type AppIconAppearance = "default" | "dark" | "clear" | "tinted";

interface AppIconProps {
  /** Clear and tinted follow the app's light or dark theme; default and dark are fixed. */
  appearance?: AppIconAppearance;
  size?: number;
  label?: string;
}

/** StudyOS icon: a planner page with a "done" disc, as glass layers over a colour or clear background. */
export function AppIcon({ appearance = "default", size = 128, label = "StudyOS" }: AppIconProps) {
  const px = (share: number) => Math.round(size * share);
  const s = px(1), page = px(0.56), disc = px(0.4);
  const bezel = Math.max(px(0.1), 2);
  const optics = { bezel, displacement: bezel * 0.5, blur: 1, profile: "convex" as const };
  const clearBase = appearance === "clear" || appearance === "tinted";
  const at = (x: number, y: number) => ({ left: px(x), top: px(y) });

  return (
    <span className={`app-icon app-icon--${appearance}`} role="img" aria-label={label}
      style={{ width: s, height: s, "--icon": `${s}px` } as CSSProperties}>
      {clearBase
        ? <GlassBody className="app-icon__base" w={s} h={s} radius={px(0.225)} squircle {...optics} />
        : <span className="app-icon__base app-icon__base--colour" />}
      <GlassBody className="app-icon__page" w={page} h={page} radius={px(0.12)} squircle {...optics} style={at(0.17, 0.16)} />
      <GlassBody className="app-icon__disc" w={disc} h={disc} radius={disc / 2} {...optics} style={at(0.46, 0.46)}>
        <svg className="app-icon__check" width={disc} height={disc} viewBox="0 0 40 40" aria-hidden="true">
          <path d="M12.5 20.8l5.2 5.2 10-11.4" fill="none" stroke="currentColor" strokeWidth="4.2"
            strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </GlassBody>
    </span>
  );
}
