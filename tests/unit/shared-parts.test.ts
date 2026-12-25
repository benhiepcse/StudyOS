import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { ButtonLink } from "@/shared/ui/Button";
import { Field } from "@/shared/ui/Field";
import { Switch } from "@/shared/ui/Switch";

const describedBy = (html: string) => /aria-describedby="([^"]*)"/.exec(html)?.[1];

describe("a caller's aria-describedby", () => {
  test("joins the help and the error of a field", () => {
    const field = (props: object) => describedBy(renderToStaticMarkup(h(Field, { id: "f", label: "Tên", ...props })));
    expect(field({ "aria-describedby": "note", hint: "Gợi ý" })).toBe("note f-help");
    expect(field({ "aria-describedby": "note", error: "Sai" })).toBe("note f-help");
    expect(field({ "aria-describedby": "note" })).toBe("note");
    expect(field({ hint: "Gợi ý" })).toBe("f-help");
    expect(field({})).toBeUndefined();
  });

  test("joins the hint of a switch", () => {
    const one = (props: object) => describedBy(renderToStaticMarkup(h(Switch, { id: "s", label: "Nhắc", ...props })));
    expect(one({ "aria-describedby": "note", hint: "Gợi ý" })).toBe("note s-hint");
    expect(one({ "aria-describedby": "note" })).toBe("note");
    expect(one({})).toBeUndefined();
  });
});

test("a field marks itself invalid for its caller too, and holds a control at its end", () => {
  const html = renderToStaticMarkup(h(Field, { label: "Tên", "aria-invalid": true, trailing: h("button", null, "Xem") }));
  expect(html).toContain('aria-invalid="true"');
  expect(html).toContain("data-invalid");
  expect(html).toMatch(/<input[^>]*\/><button>Xem<\/button>/);
});

test("a button link is a real link", () => {
  for (const variant of ["primary", "glass"] as const)
    expect(renderToStaticMarkup(h(ButtonLink, { href: "/today", variant }, "Mở"))).toMatch(/^<a [^>]*href="\/today"/);
});
