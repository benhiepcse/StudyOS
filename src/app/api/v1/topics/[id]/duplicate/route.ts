import { duplicateTopic } from "@/modules/academic/topic-service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, run: ({ tx, params }) => duplicateTopic(tx, params.id) });
