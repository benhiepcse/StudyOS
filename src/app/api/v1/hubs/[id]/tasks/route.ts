import { newHubTaskInput } from "@/modules/hub-tasks/schema";
import { createHubTask } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newHubTaskInput, run: ({ tx, params, input }) => createHubTask(tx, params.id, input) });
