import { getEffort, setEffort } from "@/modules/scheduling/availability";
import { effortInput } from "@/modules/scheduling/schema";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getEffort(tx, params.id) });

export const PUT = route({ write: true, input: effortInput, run: ({ tx, params, input }) => setEffort(tx, params.id, input.remainingMin) });
