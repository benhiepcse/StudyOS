import { listGrades } from "@/modules/grades/service";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => listGrades(tx) });
