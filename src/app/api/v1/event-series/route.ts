import { newSeriesInput } from "@/modules/calendar/schema";
import { createSeries, listSeries } from "@/modules/calendar/series-service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listSeries(tx) });

export const POST = route({
  write: true,
  input: newSeriesInput,
  run: ({ tx, input }) => createSeries(tx, input),
});
