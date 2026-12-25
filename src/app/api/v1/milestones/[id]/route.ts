import { deleteMilestone, updateMilestone } from "@/modules/hub-tasks/milestones";
import { milestonePatch } from "@/modules/hub-tasks/schema";
import { route } from "@/shared/http/route";

export const PATCH = route({
  write: true,
  versioned: true,
  input: milestonePatch,
  run: ({ tx, params, input, version }) => updateMilestone(tx, params.id, version!, input),
});

export const DELETE = route({ write: true, versioned: true, run: ({ tx, params, version }) => deleteMilestone(tx, params.id, version!) });
