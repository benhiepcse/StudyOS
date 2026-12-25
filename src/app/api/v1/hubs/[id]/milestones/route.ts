import { createMilestone } from "@/modules/hub-tasks/milestones";
import { newMilestoneInput } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newMilestoneInput, run: ({ tx, params, input }) => createMilestone(tx, params.id, input) });
