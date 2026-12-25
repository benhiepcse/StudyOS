import { newInviteInput } from "@/modules/hubs/schema";
import { createInvite, listInvites, withCode } from "@/modules/hubs/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => listInvites(tx, params.id) });

export const POST = route({
  write: true,
  input: newInviteInput,
  run: ({ tx, params, input }) => createInvite(tx, params.id, input.days),
  finish: (invite, { userId, params }) => withCode(userId, params.id, invite),
});
