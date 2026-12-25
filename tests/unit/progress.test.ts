import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Progress } from "@/shared/ui/Progress";

test("the announced value stays between 0 and the maximum", () => {
  const html = (value?: number) => renderToStaticMarkup(createElement(Progress, { label: "Giải tích 2", value, max: 8 }));
  expect(html(3)).toContain('aria-valuenow="3"');
  expect(html(12)).toContain('aria-valuenow="8"');
  expect(html(-1)).toContain('aria-valuenow="0"');
  expect(html()).not.toContain("aria-valuenow"); // not known
});
