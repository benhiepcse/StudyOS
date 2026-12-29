import { splitLinks } from "../links";
import { cn } from "./utils";

/** What somebody typed, with its line breaks. The addresses in it can be pressed, and open in a new tab. */
export function LinkedText({ children, className }: { children: string; className?: string }) {
  return (
    <p className={cn("wrap-anywhere whitespace-pre-line", className)}>
      {splitLinks(children).map(({ text, href }, i) => href
        ? <a key={i} href={href} target="_blank" rel="noopener noreferrer" className="rounded font-medium text-(--glass-accent-ink) underline underline-offset-2">{text}<span className="sr-only"> (mở ở tab mới)</span></a>
        : text)}
    </p>
  );
}
