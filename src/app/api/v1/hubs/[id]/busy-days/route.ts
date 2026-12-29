import { getBusyDays } from "@/modules/hub-tasks/busy-service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getBusyDays(tx, params.id) });
