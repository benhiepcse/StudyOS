import { ballotInput } from "@/modules/hubs/schema";
import { castBallot } from "@/modules/hubs/vote-service";
import { route } from "@/shared/http/route";

export const PUT = route({ write: true, input: ballotInput, run: ({ tx, params, input }) => castBallot(tx, params.id, input.choice) });
