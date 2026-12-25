import { partInput } from "@/modules/hub-tasks/schema";
import { setPart } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const PUT = route({ write: true, input: partInput, run: ({ tx, params, input }) => setPart(tx, params.id, input.done) });
