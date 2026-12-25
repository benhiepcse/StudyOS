import { addLink } from "@/modules/hub-tasks/detail";
import { newLinkInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newLinkInput, run: ({ tx, params, input }) => addLink(tx, params.id, input) });
