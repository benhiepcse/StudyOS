import { deleteTemplate } from "@/modules/study-plan/service";
import { route } from "@/shared/http/route";

export const DELETE = route({ versioned: true, run: ({ tx, params, version }) => deleteTemplate(tx, params.id, version!) });
