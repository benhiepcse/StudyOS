import { previewInput } from "@/modules/study-plan/schema";
import { previewPlan } from "@/modules/study-plan/service";
import { withActor } from "@/shared/db/client";
import { route } from "@/shared/http/route";

/** Chỉ đọc. Dùng POST vì nội dung dài; bản xem trước tính ở `finish` nên không nằm lại trong `idempotency_keys`. */
export const POST = route({
  input: previewInput,
  run: async () => null,
  finish: (_, { userId, input }) => withActor(userId, (tx) => previewPlan(tx, input), { snapshot: true }),
});
