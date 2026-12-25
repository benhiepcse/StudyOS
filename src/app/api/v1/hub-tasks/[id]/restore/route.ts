import { restoreHubTask } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => restoreHubTask(tx, params.id) });
