import { getDocs } from "@/modules/hub-tasks/detail";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getDocs(tx, params.id) });
