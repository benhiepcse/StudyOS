import { getWarnings } from "@/modules/scheduling/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => getWarnings(tx) });
