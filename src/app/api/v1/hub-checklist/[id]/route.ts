import { removeItem, updateItem } from "@/modules/hub-tasks/detail";
import { hubChecklistPatch } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

// Không cần If-Match, như checklist của task cá nhân.
export const PATCH = route({ write: true, input: hubChecklistPatch, run: ({ tx, params, input }) => updateItem(tx, params.id, input) });

export const DELETE = route({ write: true, run: ({ tx, params }) => removeItem(tx, params.id) });
