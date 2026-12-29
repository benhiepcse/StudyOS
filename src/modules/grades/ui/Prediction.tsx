import { CircleCheck, CircleX, TriangleAlert } from "lucide-react";
import type { Band, Need, Prediction as Result } from "../domain";
import { showNumber, totalOf } from "../form";

export interface PredictionProps {
  /** What liveResult says about the fields as they are now. */
  result: Result | null | "wrong";
  bands: Band[];
  /** The parts that have no score yet. */
  open: string[];
}

/** What is needed for each letter, or which one was reached once every part has a score. */
export function Prediction({ result, bands, open }: PredictionProps) {
  const list = <Letters bands={bands} />;
  if (!result) return <><Note>Nhập các phần điểm để xem cần bao nhiêu cho mỗi mức.</Note>{list}</>;
  if (result === "wrong") return <><Note warning>Có ô chưa đúng. Sửa ô đó để xem tiếp.</Note>{list}</>;
  if (result.state === "incomplete") {
    const total = showNumber(totalOf(result.missing));
    return <><Note warning>{result.missing > 0 ? `Các phần mới được ${total}%. Cần đủ 100% mới dự đoán được, còn thiếu ${showNumber(result.missing)}%.` : `Các phần đang là ${total}%, thừa ${showNumber(-result.missing)}%. Giảm về 100% để dự đoán.`}</Note>{list}</>;
  }
  if (result.state === "final") return <Letters bands={bands} reached={result.band} />;
  return (
    <>
      <p className="text-sm text-(--text-2)">
        {open.length === 1 ? <>Phần <span className="font-semibold text-foreground">{open[0]}</span> cần ít nhất:</> : `${open.length} phần chưa có điểm cần trung bình ít nhất:`}
      </p>
      <table className="mt-2 w-full text-left">
        <thead className="sr-only"><tr><th scope="col">Mức</th><th scope="col">Cần đạt</th></tr></thead>
        <tbody>
          {result.needs.map(({ band, need }) => (
            <tr key={band} className="border-b border-(--grid-line) last:border-0">
              <th scope="row" className="py-2.5 pr-3 align-middle font-normal">
                <span className="block text-lg leading-6 font-bold wrap-anywhere">{band}</span>
                <span className="block text-[0.8125rem] text-(--text-2)">từ {showNumber(bands.find(({ label }) => label === band)!.min)}</span>
              </th>
              <td className="py-2.5 text-right align-middle"><NeedOf need={need} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      {result.needs.some(({ need }) => typeof need === "number") && <p className="mt-2 text-[0.8125rem] text-(--text-2)">Đã làm tròn lên 0,1, nên đạt đúng số này là đủ.</p>}
    </>
  );
}

/** The letters and where each begins, with a tick at the one that was reached. */
const Letters = ({ bands, reached }: { bands: Band[]; reached?: string | null }) => (
  <ul className="mt-2">
    {bands.map(({ label, min }) => (
      <li key={label} className="flex min-h-10 items-center justify-between gap-3 border-b border-(--grid-line) text-sm last:border-0">
        <span className="flex min-w-0 items-center gap-1.5 text-base font-bold wrap-anywhere">{label}{label === reached && <><CircleCheck aria-hidden className="size-4 shrink-0 text-(--glass-success-ink)" /><span className="sr-only">, đã đạt</span></>}</span>
        <span className="shrink-0 text-(--text-2) tabular-nums">từ {showNumber(min)}</span>
      </li>
    ))}
  </ul>
);

function NeedOf({ need }: { need: Need }) {
  if (typeof need === "number") return <span className="font-heading text-2xl leading-8 font-bold tabular-nums">{showNumber(need)}</span>;
  const Icon = need === "reached" ? CircleCheck : CircleX;
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium">
      <Icon aria-hidden className={`size-4 shrink-0 ${need === "reached" ? "text-(--glass-success-ink)" : "text-(--glass-danger-ink)"}`} />
      {need === "reached" ? "Đã chắc chắn đạt" : "Không còn đạt được"}
    </span>
  );
}

const Note = ({ warning, children }: { warning?: boolean; children: React.ReactNode }) => (
  <p className="flex gap-2 text-sm">{warning && <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-(--glass-warning-ink)" />}<span>{children}</span></p>
);
