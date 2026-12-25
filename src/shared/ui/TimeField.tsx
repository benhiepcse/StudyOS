"use client";

import * as P from "@radix-ui/react-popover";
import * as R from "@radix-ui/react-radio-group";
import { Clock } from "lucide-react";
import { useId } from "react";
import { parseTime } from "../time/local";
import { Button } from "./Button";
import { TypedField, type TypedFieldProps } from "./TypedField";
import { cn } from "./utils";

const same = (value: string) => value;
const PROBLEM = "Nhập giờ theo dạng 14:30.";
/** What is wrong with the value of a TimeField, for a form to check before it saves. Empty is fine. */
export const timeProblem = (value: string) => (value && !parseTime(value) ? PROBLEM : undefined);

const two = (n: number) => String(n).padStart(2, "0");
const HOURS = Array.from({ length: 24 }, (_, i) => two(i));
const MINUTES = ["00", "15", "30", "45"];

/** A time of day, on 24 hours in every browser. The value is "14:30", or "" for none. */
export function TimeField(props: TypedFieldProps) {
  const [hour = "", minute = ""] = (parseTime(props.value) ?? "").split(":");
  return (
    <TypedField {...props} parse={parseTime} show={same} placeholder="--:--" problem={PROBLEM} open={`${props.label}: chọn giờ`} icon={<Clock aria-hidden />}
      panel={
        <>
          <Choices title="Giờ" options={HOURS} value={hour} columns="grid-cols-6" onPick={(h) => props.onValueChange(`${h}:${minute || "00"}`)} />
          <Choices title="Phút" options={MINUTES} value={minute} columns="grid-cols-4" onPick={(m) => props.onValueChange(`${hour || "00"}:${m}`)} />
          <div className="flex justify-between">
            <P.Close asChild><Button onClick={() => props.onValueChange("")}>Bỏ giờ</Button></P.Close>
            <P.Close asChild><Button>Xong</Button></P.Close>
          </div>
        </>
      } />
  );
}

function Choices({ title, options, value, columns, onPick }: { title: string; options: string[]; value: string; columns: string; onPick: (value: string) => void }) {
  const id = useId();
  return (
    <div>
      <p id={id} className="mb-1 text-xs font-medium text-(--text-2)">{title}</p>
      <R.Root aria-labelledby={id} value={value} onValueChange={onPick} className={cn("grid gap-0.5", columns)}>
        {options.map((option) => (
          <R.Item key={option} value={option}
            className="h-8 rounded-full text-sm tabular-nums -outline-offset-2 hover:bg-(--flat-chip) data-[state=checked]:bg-primary data-[state=checked]:font-semibold data-[state=checked]:text-primary-foreground pointer-coarse:h-11">
            {option}
          </R.Item>
        ))}
      </R.Root>
    </div>
  );
}
