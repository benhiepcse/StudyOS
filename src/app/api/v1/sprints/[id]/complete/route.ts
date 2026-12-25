import { completeInput } from "@/modules/hub-tasks/schema";
import { completeSprint } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: completeInput, run: ({ tx, params, input }) => completeSprint(tx, params.id, input.moveTo) });
