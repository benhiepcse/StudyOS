import { startSprint } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => startSprint(tx, params.id) });
