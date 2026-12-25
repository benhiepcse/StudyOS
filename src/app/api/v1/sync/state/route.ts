import { route } from "@/shared/http/route";
import { syncState } from "@/shared/sync/state";

export const GET = route({ run: ({ tx }) => syncState(tx) });
