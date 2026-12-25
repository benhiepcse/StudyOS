// How glass answers the pointer, without React. One listener of each kind for the whole page: the light of a pressable
// body leans towards the mouse, and a press bends its backdrop more.

const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const closest = (e: Event, selector: string) => (e.target instanceof Element ? e.target.closest(selector) : null);

let moved: PointerEvent | null = null; // the latest move that no frame has drawn yet
let lit: HTMLElement | null = null; // the rim that knows where the mouse is
function forget() {
  moved = null;
  lit?.style.removeProperty("--pointer-x");
  lit?.style.removeProperty("--pointer-y");
  lit = null;
}
function lean() {
  if (!moved) return; // the mouse left before this frame
  const e = moved, body = closest(e, ".glass--press");
  moved = null;
  const rim = body?.querySelector<HTMLElement>(":scope > .glass__rim");
  if (!rim || still()) return;
  const { left, top, width, height } = body!.getBoundingClientRect();
  const side = (at: number, size: number) => Math.min(Math.max((2 * at) / size - 1, -1), 1).toFixed(2);
  lit = rim;
  rim.style.setProperty("--pointer-x", side(e.clientX - left, width));
  rim.style.setProperty("--pointer-y", side(e.clientY - top, height));
}

let release = () => {};
function press(e: PointerEvent) {
  release();
  // As in glass.css: a press on a control inside the body is that control's, not the body's.
  const body = closest(e, ".glass--press, a, button, input, select, textarea, label, [role], [tabindex]");
  if (e.button !== 0 || still() || !body?.matches(".glass--press:not(:disabled, [aria-disabled=true])")) return;
  const filter = body.querySelector<HTMLElement>(":scope > .glass__optic")?.style.getPropertyValue("--glass-filter").match(/#([\w-]+)/)?.[1];
  // Only the strength changes. The map is the same picture, so nothing is drawn again.
  const undo = [...document.getElementById(filter ?? "")?.querySelectorAll("feDisplacementMap") ?? []].map((node) => {
    const rest = node.getAttribute("scale")!;
    node.setAttribute("scale", node.getAttribute("data-press")!);
    return () => node.setAttribute("scale", rest);
  });
  release = () => { undo.forEach((run) => run()); release = () => {}; };
}

if (typeof document !== "undefined") {
  document.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    if (!moved) requestAnimationFrame(lean);
    moved = e;
  }, { passive: true });
  // A touch makes a body :hover, which would show where the mouse was last.
  document.addEventListener("pointerout", (e) => {
    const body = closest(e, ".glass--press");
    if (body && !body.contains(e.relatedTarget as Node | null)) forget();
  }, { passive: true });
  // Captured, so that a child that stops the event cannot leave the extra bend on.
  const first = { passive: true, capture: true };
  document.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch") forget(); press(e); }, first);
  for (const end of ["pointerup", "pointercancel"]) document.addEventListener(end, () => release(), first);
}
