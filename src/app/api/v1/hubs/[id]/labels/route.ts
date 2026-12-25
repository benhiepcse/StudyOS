import { createLabel } from "@/modules/hub-tasks/labels";
import { newLabelInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newLabelInput, run: ({ tx, params, input }) => createLabel(tx, params.id, input) });
