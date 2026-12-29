import { planPatch } from "@/modules/study-plan/schema";
import { stopPlan, updatePlan } from "@/modules/study-plan/service";
import { getPlan } from "@/modules/study-plan/track";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx, params }) => getPlan(tx, params.id) });

export const PATCH = route({ versioned: true, input: planPatch, run: ({ tx, params, version, input }) => updatePlan(tx, params.id, version!, input) });

/** Dừng kế hoạch. */
export const DELETE = route({ versioned: true, run: ({ tx, params, version }) => stopPlan(tx, params.id, version!) });
