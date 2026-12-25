import { expect, it, vi } from "vitest";
import { EVERY_MINUTE } from "@/jobs";

const { withWorker } = vi.hoisted(() => ({ withWorker: vi.fn() }));
vi.mock("@/shared/db/worker", () => ({ withWorker }));

it.each([
  ["không có gì", [0], 1],
  ["chưa đủ một lượt", [499], 1],
  ["đủ hai lượt rồi còn 3", [500, 500, 3], 3],
  ["không bao giờ hết", Array(50).fill(500), 20],
])("lời nhắc: %s", async (_, sent, rounds) => {
  withWorker.mockReset();
  for (const n of sent) withWorker.mockResolvedValueOnce([{ sent: n }]);
  await EVERY_MINUTE.send_reminders!();
  expect(withWorker).toHaveBeenCalledTimes(rounds); // mỗi lượt một transaction riêng
});
