import { z } from "zod";

export const progressInput = z.strictObject({
  version: z.number().int().min(1).max(1000),
  step: z.number().int().min(0).max(50),
  status: z.enum(["started", "completed", "skipped"]),
});
export type ProgressInput = z.output<typeof progressInput>;
