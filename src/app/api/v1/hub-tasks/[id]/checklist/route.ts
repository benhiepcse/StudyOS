import { addItem } from "@/modules/hub-tasks/detail";
import { newHubChecklistItem } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newHubChecklistItem, run: ({ tx, params, input }) => addItem(tx, params.id, input.title) });
