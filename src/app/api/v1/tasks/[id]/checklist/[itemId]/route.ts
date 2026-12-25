import { checklistItemPatch } from "@/modules/tasks/schema";
import { removeChecklistItem, updateChecklistItem } from "@/modules/tasks/service";
import { route } from "@/shared/http/route";

// Không cần If-Match: xem quy tắc phiên bản của checklist trong modules/tasks/service.ts.
export const PATCH = route({
  write: true,
  input: checklistItemPatch,
  run: ({ tx, params, input }) => updateChecklistItem(tx, params.id, params.itemId, input),
});

export const DELETE = route({
  write: true,
  run: ({ tx, params }) => removeChecklistItem(tx, params.id, params.itemId),
});
