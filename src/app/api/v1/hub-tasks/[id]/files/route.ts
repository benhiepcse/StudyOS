import { z } from "zod";
import { startUpload, uploadTicket } from "@/modules/hub-tasks/file-service";
import { route } from "@/shared/http/route";

export const POST = route({
  write: true,
  input: z.object({ name: z.string().max(1000), size: z.number().int().min(0) }),
  run: ({ tx, params, input }) => startUpload(tx, { taskId: params.id }, input),
  finish: uploadTicket,
});
