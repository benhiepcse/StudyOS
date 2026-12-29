import { Tooltip } from "@/shared/ui/Tooltip";
import { ticksFor } from "../chart";

export interface SplitRow { key: string; name: string; done: number; open: number; /** Under the bar. */ note?: string }

/** Horizontal bars of finished and unfinished tasks on one axis, in the order that is given. The numbers stand beside every bar. */
export function SplitBars({ caption, rowName, openName, rows }: { caption: string; /** What a row is: "Người", "Sprint". */ rowName: string; openName: string; rows: SplitRow[] }) {
  const ticks = ticksFor(Math.max(...rows.map(({ done, open }) => done + open))), top = ticks.at(-1)!;
  const share = (n: number) => `${(n / top) * 100}%`;
  return (
    <>
      <ul className="mb-4 flex flex-wrap gap-x-5 gap-y-1 text-[0.8125rem] text-(--text-2)">
        {[["Đã xong", "var(--chart-1)"], [openName, "var(--chart-2)"]].map(([name, color]) => <li key={name} className="flex items-center gap-2"><span aria-hidden className="size-2.5 rounded-[3px]" style={{ background: color }} />{name}</li>)}
      </ul>
      <ul className="grid gap-3.5">
        {rows.map(({ key, name, done, open, note }) => {
          const text = `${done} đã xong, ${open} ${openName.toLowerCase()}`;
          return (
            <li key={key} className="grid gap-1 text-[0.8125rem]">
              <div className="flex items-baseline justify-between gap-3"><span className="min-w-0 font-medium wrap-anywhere">{name}</span><span className="shrink-0 text-(--text-2) tabular-nums">{done}/{done + open} task</span></div>
              <Tooltip label={text}>
                <div role="img" aria-label={`${name}: ${text}`} tabIndex={0} className="flex h-5 items-center gap-0.5 rounded-sm border-l border-(--control-edge) bg-[linear-gradient(to_right,var(--flat-trough),var(--flat-trough))] bg-size-[100%_2px] bg-center bg-no-repeat">
                  {done > 0 && <span className={open ? "h-4" : "h-4 rounded-r"} style={{ width: share(done), background: "var(--chart-1)" }} />}
                  {open > 0 && <span className="h-4 rounded-r" style={{ width: share(open), background: "var(--chart-2)" }} />}
                </div>
              </Tooltip>
              {note && <p className="text-(--text-2)">{note}</p>}
            </li>
          );
        })}
      </ul>
      <div aria-hidden className="mt-1.5 flex justify-between text-xs text-(--text-2) tabular-nums">{ticks.map((tick) => <span key={tick} className="w-0 whitespace-nowrap first:[&>span]:translate-x-0 last:[&>span]:-translate-x-full"><span className="inline-block -translate-x-1/2">{tick}</span></span>)}</div>
      <p aria-hidden className="mt-1 text-xs text-(--text-2)">Trục ngang là số task.</p>
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead><tr><th scope="col">{rowName}</th><th scope="col">Đã xong</th><th scope="col">{openName}</th><th scope="col">Ghi chú</th></tr></thead>
          <tbody>{rows.map(({ key, name, done, open, note }) => <tr key={key}><th scope="row">{name}</th><td>{done}</td><td>{open}</td><td>{note ?? "Không có"}</td></tr>)}</tbody>
        </table>
      </div>
    </>
  );
}
