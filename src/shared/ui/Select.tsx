"use client";

import * as S from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import { useId } from "react";
import { Glass } from "../glass/Glass";
import { InertPage } from "./InertPage";
import { FieldFrame, Trough, type FieldTexts } from "./Trough";
import { cn } from "./utils";
import "./overlay.css";

export interface SelectOption { value: string; label: string; disabled?: boolean }
export interface SelectProps extends FieldTexts {
  /** Plain options, or groups of options under a heading. */
  options: (SelectOption | { group: string; options: SelectOption[] })[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  className?: string;
}

export function Select({ label, hint, error, options, placeholder = "Chọn", className, ...root }: SelectProps) {
  const id = useId();
  return (
    <FieldFrame {...{ id, label, hint, error, className }}>
      <S.Root {...root}>
        <S.Trigger asChild>
          <Trough as="button" type="button" id={id} aria-labelledby={`${id}-label ${id}-value`} data-invalid={error ? "" : undefined}
            aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-help` : undefined}
            className="px-4 text-left text-sm disabled:cursor-not-allowed pointer-coarse:text-base">
            <span className={cn("flex min-w-0 flex-1 items-center gap-2", root.disabled && "opacity-40")}>
              <span id={`${id}-value`} className="min-w-0 flex-1 truncate"><S.Value placeholder={placeholder} /></span>
              <ChevronDown aria-hidden className="size-4 shrink-0" />
            </span>
          </Trough>
        </S.Trigger>
        <S.Portal>
          <S.Content asChild position="popper" sideOffset={6} collisionPadding={8}>
            <Glass material="elevated" radius={16}
              className="overlay z-(--z-overlay) max-h-(--radix-select-content-available-height) w-(--radix-select-trigger-width) min-w-44 origin-(--radix-select-content-transform-origin)">
              <InertPage />
              <S.Viewport className="p-1.5">
                {options.map((o) => "group" in o
                  ? (
                    <S.Group key={o.group}>
                      <S.Label className="px-2.5 pt-2 pb-1 text-xs font-semibold text-(--text-2)">{o.group}</S.Label>
                      {o.options.map((option) => <Row key={option.value} {...option} />)}
                    </S.Group>
                  )
                  : <Row key={o.value} {...o} />)}
              </S.Viewport>
            </Glass>
          </S.Content>
        </S.Portal>
      </S.Root>
    </FieldFrame>
  );
}

function Row({ value, label, disabled }: SelectOption) {
  return (
    <S.Item value={value} disabled={disabled}
      className="flex min-h-8 cursor-pointer items-center gap-2 rounded-[10px] px-2.5 text-sm -outline-offset-2 select-none data-disabled:cursor-not-allowed data-disabled:opacity-40 data-highlighted:bg-(--primary-tint) data-[state=checked]:font-semibold not-data-highlighted:data-[state=checked]:bg-(--flat-chip) pointer-coarse:min-h-11">
      <span className="min-w-0 flex-1"><S.ItemText>{label}</S.ItemText></span>
      <S.ItemIndicator><Check aria-hidden className="size-4" /></S.ItemIndicator>
    </S.Item>
  );
}
