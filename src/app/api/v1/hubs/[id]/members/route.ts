import { listMembers } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => listMembers(tx, params.id) });
