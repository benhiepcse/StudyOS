import { moveTopicInput } from "@/modules/academic/schema";
import { moveTopic } from "@/modules/academic/topic-service";
import { route } from "@/shared/http/route";

export const POST = route({
  write: true,
  versioned: true,
  input: moveTopicInput,
  run: ({ tx, params, input, version }) => moveTopic(tx, params.id, version!, input),
});
