import { topicPatch } from "@/modules/academic/schema";
import { deleteTopic, getTopic, updateTopic } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx, params }) => getTopic(tx, params.id) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: topicPatch,
  run: ({ tx, params, input, version }) => updateTopic(tx, params.id, version!, input),
});

export const DELETE = route({
  write: true,
  versioned: true,
  run: ({ tx, params, version }) => deleteTopic(tx, params.id, version!),
});
