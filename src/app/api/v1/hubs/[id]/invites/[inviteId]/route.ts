import { revokeInvite } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const DELETE = route({ write: true, run: ({ tx, params }) => revokeInvite(tx, params.id, params.inviteId) });
