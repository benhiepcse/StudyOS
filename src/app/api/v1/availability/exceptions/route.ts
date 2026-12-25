import { addException } from "@/modules/scheduling/availability";
import { newExceptionInput } from "@/modules/scheduling/schema";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: newExceptionInput, run: ({ tx, input }) => addException(tx, input) });
