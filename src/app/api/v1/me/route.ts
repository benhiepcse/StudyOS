import { profilePatch } from "@/modules/identity/schema";
import { getProfile, updateProfile } from "@/modules/identity/service";
import { route } from "@/shared/http/route";

export const GET = route({ run: ({ tx }) => getProfile(tx) });

export const PATCH = route({
  write: true,
  versioned: true,
  input: profilePatch,
  run: ({ tx, input, version }) => updateProfile(tx, version!, input),
});
