import type { ReactNode } from "react";
import { getProfile } from "@/modules/identity/service";
import { AccountMenu } from "@/modules/identity/ui/AccountMenu";
import { ReauthDialog } from "@/modules/identity/ui/ReauthDialog";
import { Bell } from "@/modules/notifications/ui/Bell";
import { Planner } from "@/modules/scheduling/ui/Planner";
import { CommandPalette } from "@/modules/tasks/ui/CommandPalette";
import { QuickAdd } from "@/modules/tasks/ui/QuickAdd";
import { requireUser } from "@/shared/auth/session";
import { withActor } from "@/shared/db/client";
import { Spheres } from "@/shared/glass/Spheres";
import { QueryProvider } from "@/shared/http/QueryProvider";
import { Sync } from "@/shared/sync/Sync";
import { syncState } from "@/shared/sync/state";
import { Shell } from "@/shared/ui/shell/Shell";
import { ThemeButton } from "@/shared/ui/shell/ThemeButton";
import { Toaster } from "@/shared/ui/Toast";

/** Every screen behind the sign-in. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  const { id, email } = await requireUser();
  // The revision comes first, so that a change made while the page is being built is noticed afterwards.
  const [{ syncRev }, { displayName, timezone, weekStart }] = await withActor(id, async (tx) => [await syncState(tx), await getProfile(tx)] as const);
  return (
    <>
      {/* Here and not in the pages, so that it stays where it is while they change. */}
      <Spheres />
      <QueryProvider userId={id}>
        <Sync userId={id} rev={syncRev} />
        <Shell person={{ id, name: displayName, email, timezone, weekStart }}
          tools={<><CommandPalette /><QuickAdd /><Bell /><ThemeButton /><AccountMenu /></>}><Planner>{children}</Planner></Shell>
      </QueryProvider>
      <ReauthDialog email={email} />
      {/* Next to the shell, not in it: an open menu switches off everything else under <body>, but not the messages. */}
      <Toaster />
    </>
  );
}
