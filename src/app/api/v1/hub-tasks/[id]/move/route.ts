import { moveInput } from "@/modules/hub-tasks/schema";
import { moveHubTask } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: moveInput, run: ({ tx, params, input }) => moveHubTask(tx, params.id, input) });
