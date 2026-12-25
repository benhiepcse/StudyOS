import { cancelVote } from "@/modules/hubs/vote-service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => cancelVote(tx, params.id) });
