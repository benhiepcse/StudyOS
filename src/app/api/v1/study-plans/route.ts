import { confirmInput, planQuery } from "@/modules/study-plan/schema";
import { confirmPlan } from "@/modules/study-plan/service";
import { listPlans } from "@/modules/study-plan/track";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, input: planQuery, run: ({ tx, input }) => listPlans(tx, input) });

export const POST = route({ write: true, input: confirmInput, run: ({ tx, input }) => confirmPlan(tx, input) });
