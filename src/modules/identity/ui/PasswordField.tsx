"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Field, type FieldProps } from "@/shared/ui/Field";
import { cn, joinIds } from "@/shared/ui/utils";
import "./password-field.css";

/** A password with an eye that shows it and a note while Caps Lock is on, both from the sign-in card #062. */
export function PasswordField({ className, "aria-describedby": describedBy, ...rest }: Omit<FieldProps, "type" | "trailing" | "onKeyUp" | "onBlur">) {
  const capsId = useId();
  const [shown, setShown] = useState(false);
  const [caps, setCaps] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  // Hidden again when the form is sent: a browser may offer to remember what stands in a text field.
  useEffect(() => {
    const form = root.current!.closest("form"), hide = () => setShown(false);
    form?.addEventListener("submit", hide);
    return () => form?.removeEventListener("submit", hide);
  }, []);
  return (
    <div ref={root} className={cn("relative", className)}>
      <Field {...rest} type={shown ? "text" : "password"} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        aria-describedby={joinIds(describedBy, caps && capsId)}
        onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))} onBlur={() => setCaps(false)}
        trailing={
          <button type="button" className="password-eye" aria-pressed={shown} aria-label={`Hiện ${rest.label.toLowerCase()}`} disabled={rest.disabled}
            onClick={() => setShown(!shown)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <g className="password-eye__lid">
                <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
                <circle cx="12" cy="12" r="3" />
              </g>
              <path className="password-eye__slash" d="M4 4l16 16" />
            </svg>
          </button>
        } />
      {/* Always there: a live region that arrives together with its text is not announced. */}
      <span id={capsId} className="password-caps" data-on={caps ? "" : undefined} aria-live="polite">{caps && "Caps Lock đang bật"}</span>
    </div>
  );
}
