import { choiceScript, keepChoice } from "./deviceChoice";

/** How the spheres of the backdrop move. off: not at all. calm: they float slowly. rich: they also follow the mouse a little. */
export type Motion = "off" | "calm" | "rich";

/** Applies the choice to <html data-motion> and remembers it; "off", the default, clears both. */
export const setMotion = (m: Motion) => keepChoice("motion", m === "off" ? null : m);

export const motionScript = choiceScript("motion", ["calm", "rich"]);
