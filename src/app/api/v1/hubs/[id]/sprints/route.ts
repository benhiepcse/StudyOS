import { newSprintInput } from "@/modules/hub-tasks/schema";
import { createSprint } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newSprintInput, run: ({ tx, params, input }) => createSprint(tx, params.id, input) });
