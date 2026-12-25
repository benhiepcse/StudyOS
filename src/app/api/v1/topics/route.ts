import { newTopicInput, topicQuery } from "@/modules/academic/schema";
import { createTopic, listTopics } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: topicQuery, run: ({ tx, input }) => listTopics(tx, input.subjectId) });

export const POST = route({
  write: true,
  input: newTopicInput,
  run: ({ tx, input }) => createTopic(tx, input),
});
