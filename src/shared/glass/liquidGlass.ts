import { PRESS_BEND } from "./materials";

export type Profile = "bevel" | "convex";

// Backdrop shift across the bezel, s = 0 at the outer edge .. 1 at its inner end, edge = 1. Paraxial refraction
// (IOR 1.5) through a rounded edge follows the surface slope; a finite slope at the silhouette spreads the bend over
// the whole bezel. bevel: edge 1 − (1 − s)³ → shift (1 − s)². convex: a dome over a circle.
const BEND: Record<Profile, (s: number) => number> = {
  bevel: (s) => (1 - s) ** 2,
  convex: (s) => ((1 - s) * (2 - s)) / 2,
};
// Fold limit: displacement × steepest slope must stay under the bezel, or the backdrop mirrors inside the edge.
const SLOPE: Record<Profile, number> = { bevel: 2, convex: 1.5 };

// "round" is CSS border-radius; "squircle" is CSS `corner-shape: squircle`, a superellipse with exponent 4 in the same
// corner box. The map and the element must use the same one, so the bend follows the visible edge.
export type Corner = "round" | "squircle";
export const SQUIRCLE_RADIUS = 1.7; // squircle corner box that looks as round as a circular corner of radius 1
export const squircleCorners = typeof CSS !== "undefined" && CSS.supports?.("corner-shape", "squircle") === true;

function sdShape(x: number, y: number, w: number, h: number, r: number, corner: Corner) {
  const qx = Math.abs(x - w / 2) - (w / 2 - r), qy = Math.abs(y - h / 2) - (h / 2 - r);
  if (corner === "squircle" && r > 0 && qx > 0 && qy > 0) return r * (((qx / r) ** 4 + (qy / r) ** 4) ** 0.25 - 1);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** px, the short side. The browser goes through the whole map again for every frame in which anything on the page changes, so on
    a body this large it is drawn smaller and stretched. The bend is smooth, so what is between two points is right too. */
const COARSE_FROM = 120, COARSE_BEZEL = 8; // a pixel of the map covers 1 px for each 8 px of bezel, 3 at most

const maps = new Map<string, string>();
function displacementMap(w: number, h: number, radius: number, bezel: number, profile: Profile, corner: Corner): string {
  const key = `${w}x${h}:${radius}:${bezel}:${profile}:${corner}`;
  const hit = maps.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  const step = Math.min(w, h) < COARSE_FROM ? 1 : Math.min(Math.max(Math.floor(bezel / COARSE_BEZEL), 1), 3);
  const cols = Math.ceil(w / step), rows = Math.ceil(h / step), dx = w / cols, dy = h / rows;
  canvas.width = cols; canvas.height = rows;
  const ctx = canvas.getContext("2d")!, img = ctx.createImageData(cols, rows), d = img.data;
  const bend = BEND[profile], r = Math.min(radius, w / 2, h / 2);
  new Uint32Array(d.buffer).fill(0xff808080); // no shift
  // Between the corners only the two sides bend. Skipping the rest halves the time of a large body; what is left is the PNG.
  const corners = Math.ceil(Math.max(r, bezel) / dy), side = Math.ceil(bezel / dx);
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    if (x === side && y >= corners && y < rows - corners) x = Math.max(x, cols - side);
    const px = (x + 0.5) * dx, py = (y + 0.5) * dy, depth = -sdShape(px, py, w, h, r, corner);
    if (depth <= 0 || depth >= bezel) continue;
    const nx = sdShape(px + 0.5, py, w, h, r, corner) - sdShape(px - 0.5, py, w, h, r, corner);
    const ny = sdShape(px, py + 0.5, w, h, r, corner) - sdShape(px, py - 0.5, w, h, r, corner);
    const len = Math.hypot(nx, ny) || 1, m = bend(depth / bezel), i = (y * cols + x) * 4;
    d[i] = 128 - (nx / len) * m * 127; d[i + 1] = 128 - (ny / len) * m * 127; // inward: the rim shows backdrop from further inside
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL();
  if (maps.size >= 64) maps.delete(maps.keys().next().value!); // the oldest: an animated size draws one map per frame
  maps.set(key, url);
  return url;
}

export interface GlassOptics {
  w: number; h: number; radius: number; bezel: number;
  profile: Profile; displacement: number; blur: number; saturate?: number; corner?: Corner;
  /** How far the colours split where the glass bends: 0.05 bends blue 5 % more than green, and red 5 % less. */
  dispersion?: number;
}

// Displacement → blur → saturate: feDisplacementMap samples nearest-neighbour, so the blur after it hides the jaggies.
function glassFilterSvg(id: string, o: GlassOptics): string {
  const bezel = Math.min(o.bezel, o.radius, o.w / 2, o.h / 2);
  const most = bezel / SLOPE[o.profile];
  // pointer.ts swaps scale for data-press while the body is pressed.
  const bend = (share: number, result: string) => {
    const scale = (press: number) => Math.min(o.displacement * share * press, most) * 2;
    return `<feDisplacementMap in="SourceGraphic" in2="map" scale="${scale(1)}" data-press="${scale(PRESS_BEND)}"
      xChannelSelector="R" yChannelSelector="G" result="${result}"/>`;
  };
  // One colour of the picture, bent by its own amount. Where nothing bends, the three add up to the picture again.
  const only = (colour: string, rows: string, share: number) =>
    `${bend(share, `${colour}-bent`)}<feColorMatrix in="${colour}-bent" values="${rows} 0 0 0 1 0" result="${colour}"/>`;
  const bent = o.dispersion ? `${only("green", "0 0 0 0 0 0 1 0 0 0 0 0 0 0 0", 1)}
    ${only("red", "1 0 0 0 0 0 0 0 0 0 0 0 0 0 0", 1 - o.dispersion)}
    ${only("blue", "0 0 0 0 0 0 0 0 0 0 0 0 1 0 0", 1 + o.dispersion)}
    <feBlend in="red" in2="green" mode="screen" result="red-green"/>
    <feBlend in="blue" in2="red-green" mode="screen" result="bent"/>` : bend(1, "bent");
  const map = displacementMap(o.w, o.h, o.radius, bezel, o.profile, o.corner ?? "round");
  return `<filter id="${id}" x="0" y="0" width="${o.w}" height="${o.h}" filterUnits="userSpaceOnUse"
      color-interpolation-filters="sRGB">
    <feImage href="${map}" x="0" y="0" width="${o.w}" height="${o.h}" preserveAspectRatio="none" result="map"/>
    ${bent}
    <feGaussianBlur in="bent" stdDeviation="${Math.max(o.blur, o.profile === "convex" ? 1 : 0.5)}" result="frost"/>
    <feColorMatrix in="frost" type="saturate" values="${o.saturate ?? 1.4}"/>
  </filter>`;
}

// Chromium is the only engine that renders SVG filters inside backdrop-filter. Headless Chrome fails the regex, hence
// the userAgentData test.
export const supportsSvgBackdrop = typeof navigator !== "undefined" &&
  ("userAgentData" in navigator || /\bChrome\/\d+/.test(navigator.userAgent)) &&
  !/Firefox|FxiOS|CriOS|EdgiOS/.test(navigator.userAgent);

let defs: Element | null = null;
/** Adds the filter to the page's one hidden <svg><defs> (so it parses as SVG) and returns its cleanup. */
export function mountFilter(id: string, optics: GlassOptics): () => void {
  if (!defs?.isConnected) {
    document.body.insertAdjacentHTML("beforeend",
      '<svg aria-hidden="true" style="position:absolute;width:0;height:0;pointer-events:none"><defs></defs></svg>');
    defs = document.body.lastElementChild!.firstElementChild!;
  }
  defs.insertAdjacentHTML("beforeend", glassFilterSvg(id, optics));
  const filter = defs.lastElementChild!;
  return () => filter.remove();
}
