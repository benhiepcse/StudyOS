import type { ComponentPropsWithRef } from "react";
import { Glass } from "../glass/Glass";
import type { Material, Module } from "../glass/materials";
import { cn } from "./utils";

export interface CardProps extends ComponentPropsWithRef<"section"> {
  /** frosted for forms and lists, tinted for one part that has to stand out, dense for tables and calendars. */
  material?: Material;
  /** Colours a tinted card. */
  module?: Module;
}

/** A glass panel that groups content. Rows, fields and buttons inside it are flat. */
export function Card({ material = "frosted", module, className, ...rest }: CardProps) {
  return <Glass {...rest} as="section" material={material} module={module} radius={24} interactive={false} className={cn("p-5", className)} />;
}
