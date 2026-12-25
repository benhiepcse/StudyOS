import { createHubEvent } from "@/modules/hub-tasks/calendar";
import { newHubEventInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newHubEventInput, run: ({ tx, params, input }) => createHubEvent(tx, params.id, input) });
