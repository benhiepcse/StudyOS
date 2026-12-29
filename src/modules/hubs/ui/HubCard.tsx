import Link from "next/link";
import type { HubDTO } from "../domain";
import { HubIcon } from "./HubIcon";

/** One hub in the list. Flat, because the list is the glass. */
export function HubCard({ hub }: { hub: Pick<HubDTO, "id" | "name" | "color" | "description" | "memberCount"> & Partial<Pick<HubDTO, "icon" | "avatarTag">> }) {
  return (
    <Link href={`/hubs/${hub.id}`} className="flat-button flex h-full min-h-[76px] items-center gap-3 rounded-2xl bg-(--flat-chip) p-3">
      <HubIcon hub={hub} />
      <span className="min-w-0 flex-1">
        <span className="line-clamp-2 text-[0.9375rem] leading-5 font-semibold wrap-anywhere">{hub.name}</span>
        {hub.description && <span className="line-clamp-1 text-[0.8125rem] wrap-anywhere text-(--text-2)">{hub.description}</span>}
        <span className="block text-[0.8125rem] text-(--text-2)">{hub.memberCount} thành viên</span>
      </span>
    </Link>
  );
}
