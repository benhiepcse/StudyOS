import { newChecklistItem } from "@/modules/tasks/schema";
import { addChecklistItem } from "@/modules/tasks/service";
import { route } from "@/shared/http/route";

// Không cần If-Match: xem quy tắc phiên bản của checklist trong modules/tasks/service.ts.
export const POST = route({
  write: true,
  input: newChecklistItem,
  run: ({ tx, params, input }) => addChecklistItem(tx, params.id, input.title),
});
