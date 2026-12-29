"use client";

import { Pencil } from "lucide-react";
import type { HubDTO } from "@/modules/hubs/domain";
import { useMembers } from "@/modules/hubs/queries";
import { QueryState } from "@/modules/hubs/ui/QueryState";
import { IconButton } from "@/shared/ui/IconButton";
import { LinkedText } from "@/shared/ui/LinkedText";
import { HUB_SPACE, sizeText } from "../files";
import { useDocs } from "../queries";
import { Files } from "./Files";
import { Part } from "./Part";
import { PartSection } from "./PartSection";
import { Links } from "./Links";

/** What the hub is about, and the links and files that everybody in it needs. */
export function HubDocs({ hub, onEdit }: { hub: HubDTO; onEdit: () => void }) {
  const docs = useDocs(hub.id), members = useMembers(hub.id).data;
  return (
    <Part guide="hub-docs" title="Tài liệu">
      <div className="grid gap-5">
        <PartSection title="Giới thiệu" action={<IconButton label="Sửa giới thiệu nhóm" onClick={onEdit}><Pencil aria-hidden /></IconButton>}>
          {hub.description ? <LinkedText className="text-sm">{hub.description}</LinkedText>
            : <p className="text-sm text-(--text-2)">Viết nhóm làm gì, ai phụ trách phần nào. Dán link vào đây cũng bấm được.</p>}
        </PartSection>
        {docs.data ? (
          <>
            <Links docs={docs} to={`/hubs/${hub.id}/links`} links={docs.data.links} title="Link chung" example="Ví dụ: Repo GitHub" empty="Ghim repo GitHub, thư mục Drive hay bản thiết kế để cả nhóm mở nhanh." />
            <Files title="File của nhóm" docs={docs} to={`/hubs/${hub.id}/files`} files={docs.data.files} people={new Map(members?.map((one) => [one.userId, one]))}
              empty="PDF, Word, PowerPoint, Excel, ảnh hoặc file zip, mỗi file tối đa 25 MB."
              note={docs.data.used ? `Nhóm đã dùng ${sizeText(docs.data.used)} trong 500 MB.${docs.data.used > HUB_SPACE * 0.9 ? " Sắp hết chỗ." : ""}` : undefined} />
          </>
        ) : <QueryState what="link và file" error={docs.error} retry={docs.refetch} />}
      </div>
    </Part>
  );
}
