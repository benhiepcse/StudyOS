import { newBlockInput, rangeQuery } from "@/modules/calendar/schema";
import { createBlock, listBlocks } from "@/modules/calendar/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: rangeQuery, run: ({ tx, input }) => listBlocks(tx, input) });

export const POST = route({
  write: true,
  input: newBlockInput,
  run: ({ tx, input }) => createBlock(tx, input),
});
