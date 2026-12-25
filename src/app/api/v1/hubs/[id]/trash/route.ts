import { listTrash } from "@/modules/hub-tasks/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => listTrash(tx, params.id) });
