import { z } from "zod";
import { subjectsOverview } from "@/modules/academic/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: z.strictObject({}), snapshot: true, run: ({ tx }) => subjectsOverview(tx) });
