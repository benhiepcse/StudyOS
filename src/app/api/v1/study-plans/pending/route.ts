import { pending } from "@/modules/study-plan/track";
import { route } from "@/shared/http/route";

export const GET = route({ snapshot: true, run: ({ tx }) => pending(tx) });
