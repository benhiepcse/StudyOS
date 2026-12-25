import type { Profile } from "./liquidGlass";

export type Material = "clear" | "frosted" | "tinted" | "elevated" | "interactive" | "dense";

export type Module = "dashboard" | "courses" | "tasks" | "calendar" | "focus" | "hub"
  | "analytics" | "documents" | "ai" | "grades" | "goals" | "exams";

// The optics of all glass, spec 6.2. The other half is in ui/tokens.css: colours, rim, light, springs and durations.
// Fills are in glass.css, one class per material.
const THICKNESS = 1; // bezel ÷ corner radius
const DISPLACEMENT = { bevel: 4, convex: 5 }; // tenths of the bezel
/** How much more the shortest waves bend than the middle ones, and the longest less. */
export const DISPERSION = 0.05;
/** px, the short side. Only bodies up to this size, such as buttons, split the colours: on cards it took a third more time
    per frame while scrolling. */
export const DISPERSION_MAX_SIDE = 50;
/** × the bend while a body is pressed. */
export const PRESS_BEND = 1.15;
const BLUR: Record<Material, number> = { clear: 1, frosted: 14, tinted: 3, elevated: 12, interactive: 1, dense: 18 };
// More blur than this hides the split colours, so frosted, elevated and dense glass does not pay for them.
const DISPERSION_BLUR = 3;

/** Optics of a material on a body whose circular corner radius is `radius` (half the height for a capsule). */
export function optics(material: Material, radius: number, shape: "bevel" | "convex" = "bevel"):
  { bezel: number; displacement: number; blur: number; dispersion: number; profile: Profile } {
  // Dividing by 10 last keeps 24 px at exactly 9.6.
  const bezel = radius * THICKNESS, blur = BLUR[material];
  return { bezel, displacement: (bezel * DISPLACEMENT[shape]) / 10, blur, dispersion: blur > DISPERSION_BLUR ? 0 : DISPERSION, profile: shape };
}
