import { manualFocusInput } from "@/modules/focus/schema";
import { addManualFocus } from "@/modules/focus/service";
import { route } from "@/shared/http/route";

export const POST = route({ write: true, input: manualFocusInput, run: ({ tx, input }) => addManualFocus(tx, input) });
