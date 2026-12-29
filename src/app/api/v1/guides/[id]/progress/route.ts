import { z } from "zod";
import { progressInput } from "@/modules/guide/schema";
import { saveProgress } from "@/modules/guide/service";
import { route } from "@/shared/http/route";

export const PUT = route({
  write: true,
  params: z.object({ id: z.string().regex(/^[a-z-]{1,60}$/) }), // tên bài, không phải UUID
  input: progressInput,
  run: ({ tx, params, input }) => saveProgress(tx, params.id, input),
});
