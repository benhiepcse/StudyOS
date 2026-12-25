import { z } from "zod";
import { getDashboard } from "@/modules/dashboard/service";
import { route } from "@/shared/http/route";

export const GET = route({ input: z.strictObject({}), snapshot: true, run: ({ tx }) => getDashboard(tx) });
