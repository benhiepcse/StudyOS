import { blockPatch } from "@/modules/calendar/schema";
import { deleteBlock, getBlock, updateBlock } from "@/modules/calendar/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getBlock(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: blockPatch,
  run: ({ tx, params, input, version }) => updateBlock(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteBlock(tx, params.id, version!),
});
