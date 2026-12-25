import { seriesDelete, seriesEdit } from "@/modules/calendar/schema";
import { deleteSeries, editSeries, getSeries } from "@/modules/calendar/series-service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getSeries(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: seriesEdit,
  run: ({ tx, params, input, version }) => editSeries(tx, params.id, { ...input, version: version! }),
});

/** Phạm vi nằm trong thân yêu cầu: `{ scope, occurrenceDate }`. */
export const DELETE = route({
  write: true,
  versioned: true,
  input: seriesDelete,
  run: ({ tx, params, input, version }) => deleteSeries(tx, params.id, { ...input, version: version! }),
});
