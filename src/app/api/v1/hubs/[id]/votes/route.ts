import { newVoteInput } from "@/modules/hubs/schema";
import { listVotes, openVote } from "@/modules/hubs/vote-service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => listVotes(tx, params.id) });

export const POST = route({ write: true, input: newVoteInput, run: ({ tx, params, input }) => openVote(tx, params.id, input) });
