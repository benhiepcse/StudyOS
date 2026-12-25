"use client";

import { createContext } from "react";

/** Where a control is: on the page (it may be glass), inside a glass body (it is flat, because glass never nests), or in
    the footer of an overlay (its buttons are small lenses of their own). Every Glass sets "inside" for its children. */
export const GlassScope = createContext<"page" | "inside" | "footer">("page");
