/** Shows a choice as data-<key> on <html>, where the style sheets read it, and keeps it on this device. null clears both. */
export function keepChoice(key: string, value: string | null): void {
  if (value === null) delete document.documentElement.dataset[key];
  else document.documentElement.dataset[key] = value;
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage can be blocked; the choice still applies until the page is left.
  }
}

/** Runs in <head> before the first paint, so that nothing changes once the page is there. */
export const choiceScript = (key: string, values: string[]) =>
  `try{var v=localStorage.getItem("${key}");if(${values.map((value) => `v==="${value}"`).join("||")})document.documentElement.dataset.${key}=v}catch(e){}`;
