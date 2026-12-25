/** After a button that has done its work and goes away, such as "load more" on the last page: the keyboard goes on in `to`,
    which needs a tabindex, instead of starting again at the top of the page. */
export function keepFocus(to: HTMLElement | null) {
  setTimeout(() => { // the change is on the screen by then
    if (document.activeElement === document.body) to?.focus({ preventScroll: true });
  }, 50);
}
