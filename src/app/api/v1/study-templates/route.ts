import { newTemplate } from "@/modules/study-plan/schema";
import { createTemplate, listTemplates } from "@/modules/study-plan/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => listTemplates(tx) });

export const POST = route({ input: newTemplate, run: ({ tx, input }) => createTemplate(tx, input) });
