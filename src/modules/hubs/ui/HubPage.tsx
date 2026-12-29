"use client";

import { CalendarCheck2, Check, ChevronsUpDown, CircleAlert, Ellipsis, ImageUp, Link2, LogOut, Pencil, Plus, SearchX, Trash2, Users } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { HubTaskDTO } from "@/modules/hub-tasks/domain";
import { BACKLOG, readFilters, shows } from "@/modules/hub-tasks/plan";
import { calendarFilters } from "@/modules/hub-tasks/calendar-view";
import { clip, useHubWork } from "@/modules/hub-tasks/queries";
import { openTask } from "@/modules/hub-tasks/ui/address";
import { Board } from "@/modules/hub-tasks/ui/Board";
import { BoardTools } from "@/modules/hub-tasks/ui/BoardTools";
import { HubTaskForm } from "@/modules/hub-tasks/ui/HubTaskForm";
import { Insight, SprintPicker } from "@/modules/hub-tasks/ui/Insight";
import { Overview } from "@/modules/hub-tasks/ui/Overview";
import { Plan } from "@/modules/hub-tasks/ui/Plan";
import { SprintSheet } from "@/modules/hub-tasks/ui/SprintSheet";
import { TaskPanel } from "@/modules/hub-tasks/ui/TaskPanel";
import { Timeline } from "@/modules/hub-tasks/ui/Timeline";
import { TrashSheet } from "@/modules/hub-tasks/ui/TrashSheet";
import { usePlanner } from "@/modules/scheduling/ui/Planner";
import { isCode, messageOf } from "@/shared/http/problems";
import { Button, ButtonLink } from "@/shared/ui/Button";
import { Card } from "@/shared/ui/Card";
import { EmptyState } from "@/shared/ui/EmptyState";
import { IconButton } from "@/shared/ui/IconButton";
import { Menu, MenuItem, MenuSeparator } from "@/shared/ui/Menu";
import { ScrollPanel } from "@/shared/ui/ScrollPanel";
import { StripTabs, Tabs } from "@/shared/ui/Segmented";
import { PageHeader } from "@/shared/ui/shell/PageHeader";
import { Skeleton } from "@/shared/ui/Skeleton";
import { toast } from "@/shared/ui/Toast";
import type { DeletedHubDTO, HubDTO } from "../domain";
import { useHub, useHubs, useMembers, useVotes } from "../queries";
import { waitsForMe } from "../votes";
import { Activity } from "./Activity";
import { HubIcon } from "./HubIcon";
import { HubSheet } from "./HubSheet";
import { IconSheet } from "./IconSheet";
import { InviteSheet } from "./InviteSheet";
import { LeaveHub } from "./LeaveHub";
import { Members } from "./Members";
import { OpenVote } from "./OpenVote";
import { RestoreHub } from "./RestoreHub";
import { useClock } from "./useClock";
import { Votes } from "./Votes";

const Back = () => <ButtonLink href="/hubs">Tất cả nhóm</ButtonLink>;

/** /hubs/:id. Also says what has happened when the hub is no longer there for this person, while the page is open too. */
export function HubPage({ id }: { id: string }) {
  const hub = useHub(id), hubs = useHubs();
  const [leaving, setLeaving] = useState(false), [left, setLeft] = useState(false);
  const gone = isCode(hub.error, "NOT_FOUND");
  // While this person leaves, the hub is gone before the answer is here: the question stays, and then the list opens.
  if (hub.data && (!gone || leaving || left)) return <Living hub={hub.data} leaving={leaving} setLeaving={setLeaving} onLeft={() => setLeft(true)} />;

  const trashed = hubs.data?.deleted.find((one) => one.id === id);
  if (trashed) return <Trashed hub={trashed} />;
  return (
    <>
      <PageHeader title="Nhóm" actions={<Back />} />
      <Card>
        {gone && !hubs.isFetching ? (
          <EmptyState icon={<SearchX />} title={hub.data ? `Bạn không còn trong nhóm “${hub.data.name}”` : "Không mở được nhóm này"}
            description={hub.data ? "Bạn đã rời nhóm ở máy khác, nhóm đã biểu quyết đưa bạn ra, hoặc nhóm đã bị xóa." : "Nhóm không còn, hoặc bạn không phải là thành viên. Nếu có mã mời, hãy nhập ở trang Nhóm."}
            action={<Back />} />
        ) : hub.error && !gone ? (
          <EmptyState icon={<CircleAlert />} title="Chưa tải được nhóm" description={messageOf(hub.error)} action={<Button onClick={() => void hub.refetch()}>Thử lại</Button>} />
        ) : <div role="status" aria-busy="true" aria-label="Đang tải nhóm" className="grid gap-3"><Skeleton className="h-6 w-1/2" /><Skeleton className="w-4/5" /><Skeleton className="w-3/5" /></div>}
      </Card>
    </>
  );
}

const GROUP = { members: "Thành viên", votes: "Biểu quyết", activity: "Nhật ký" };
type GroupTab = keyof typeof GROUP;
/** Of the board. A filter in the address without a part of the hub opens it too. */
const FILTERS = ["sprint", "who", "priority", "label", "view", "col"];
const NOBODY: never[] = [];
/** The calendar brings its own library, which the other parts of a hub do not need. */
const HubCalendar = dynamic(() => import("@/modules/hub-tasks/ui/HubCalendar").then((all) => all.HubCalendar), { ssr: false, loading: () => <div role="status" aria-label="Đang mở lịch" className="min-h-96" /> });

/** The overview, the plan, the board, the timeline, the numbers and the group itself. Which one is open, what is filtered and which task is open are in the address. */
function Living({ hub, leaving, setLeaving, onLeft }: { hub: HubDTO; leaving: boolean; setLeaving: (open: boolean) => void; onLeft: () => void }) {
  const router = useRouter(), params = useSearchParams(), asked = params.get("tab") ?? "", task = params.get("task");
  const tab = asked in GROUP ? (asked as GroupTab) : asked === "plan" || asked === "board" || asked === "calendar" || asked === "timeline" || asked === "insight" ? asked : !asked && FILTERS.some((name) => params.has(name)) ? "board" : "overview", inGroup = tab in GROUP;
  const others = useHubs().data?.items ?? [], votes = useVotes(hub.id).data, { me, now, when } = useClock(), schedule = usePlanner();
  const waiting = votes?.items.filter((vote) => waitsForMe(vote, now)).length ?? 0;
  const deletion = votes?.options.find(({ action }) => action === "delete_hub");
  const [deleting, setDeleting] = useState(false), [trash, setTrash] = useState(false);
  const [inviting, setInviting] = useState(false), [editing, setEditing] = useState(false), [picking, setPicking] = useState(false);
  const [adding, setAdding] = useState(false), [planning, setPlanning] = useState(false);
  const work = useHubWork(hub.id, !inGroup || task !== null || adding, useMembers(hub.id).data ?? NOBODY);
  const sprints = work.data?.sprints ?? [], filters = readFilters(params, sprints, work.data?.labels);
  const myWork = work.data?.tasks.some(({ status, assignees }) => status !== "done" && assignees.some(({ userId, done }) => userId === me && !done));
  const sprint = tab === "board" ? sprints.find(({ id, state }) => id === filters.sprint && state !== "completed") : undefined;
  // Not a key on the panel: that would take the pressed tab away from the keyboard.
  const rows = useRef<HTMLDivElement>(null);
  useEffect(() => { rows.current?.scrollTo(0, 0); }, [tab]); // braces: in Chrome it returns a promise, which React would call as a cleanup
  const address = (to: string) => {
    const kept = FILTERS.flatMap((name) => { const value = params.get(name); return value === null || to in GROUP ? [] : [[name, value]]; });
    return `/hubs/${hub.id}?${new URLSearchParams([["tab", to], ...kept])}`;
  };
  /** Says so when the new task is not on the screen. */
  const added = (one: HubTaskDTO) => {
    const away = inGroup || tab === "overview" || tab === "calendar" || tab === "insight", hidden = away || (tab === "board" && !shows(filters)(one));
    if (hidden) toast({ title: `Đã thêm “${clip(one.title)}”`, description: away ? undefined : "Bộ lọc đang ẩn task này.", tone: "success", action: { label: "Mở", onClick: () => openTask(one.id) } });
  };
  const waits = waiting > 0 && <><span aria-hidden className="font-semibold text-(--glass-accent-ink) tabular-nums">{waiting}</span><span className="sr-only">, {waiting} đang chờ phiếu của bạn</span></>;
  return (
    <>
      <PageHeader title={hub.name} 
        icon={<button type="button" aria-label="Đổi biểu tượng của nhóm" title="Đổi biểu tượng" onClick={() => setPicking(true)} className="glass--press shrink-0 rounded-[18px]"><HubIcon hub={hub} className="size-14 rounded-[18px]" /></button>}
        note={<>{hub.memberCount} thành viên<span className="max-md:hidden">, mọi người có quyền ngang nhau</span></>}
        actions={<>
          <Button data-guide-id="hub-invite" onClick={() => setInviting(true)}><Link2 aria-hidden />Mời</Button>
          <Button data-guide-id="hub-task-add" variant="primary" onClick={() => setAdding(true)}><Plus aria-hidden />Thêm task</Button>
          <Menu align="end" trigger={<IconButton label="Chuyển nhóm"><ChevronsUpDown aria-hidden /></IconButton>}>
            {others.map((one) => (
              <MenuItem key={one.id} icon={<HubIcon hub={one} className="size-6 rounded-lg" />} onSelect={() => router.push(`/hubs/${one.id}`)}>
                <span className="flex items-center gap-2"><span className="min-w-0 flex-1 max-w-64 truncate">{one.name}</span>{one.id === hub.id && <><Check aria-hidden /><span className="sr-only">(đang mở)</span></>}</span>
              </MenuItem>
            ))}
            {others.length > 0 && <MenuSeparator />}
            <MenuItem icon={<Users aria-hidden />} onSelect={() => router.push("/hubs")}>Tất cả nhóm</MenuItem>
          </Menu>
          <Menu align="end" trigger={<IconButton label="Tùy chọn khác"><Ellipsis aria-hidden /></IconButton>}>
            <MenuItem icon={<Pencil aria-hidden />} onSelect={() => setEditing(true)}>Sửa thông tin</MenuItem>
            <MenuItem icon={<ImageUp aria-hidden />} onSelect={() => setPicking(true)}>Đổi biểu tượng</MenuItem>
            <MenuItem icon={<Trash2 aria-hidden />} onSelect={() => setTrash(true)}>Thùng rác</MenuItem>
            <MenuSeparator />
            <MenuItem icon={<LogOut aria-hidden />} danger onSelect={() => setLeaving(true)}>Rời nhóm</MenuItem>
            {/* Alone, leaving is what deletes the hub, so there is nothing to vote about. */}
            {deletion && deletion.blocked !== "too_few_members" && (
              <MenuItem icon={<Trash2 aria-hidden />} danger disabled={deletion.blocked === "wait"} onSelect={() => (deletion.blocked ? router.push(address("votes")) : setDeleting(true))}>
                {deletion.blocked === "open" ? "Xem biểu quyết xóa nhóm" : deletion.until ? `Đề nghị xóa nhóm (sau ${when(deletion.until)})` : "Đề nghị xóa nhóm"}
              </MenuItem>
            )}
          </Menu>
        </>} />
      <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-3 md:mb-4">
        <StripTabs label="Mục của Hub" current={address(inGroup ? "members" : tab)} className="max-w-full"
          tabs={[{ href: address("overview"), label: "Tổng quan" }, { href: address("plan"), label: "Kế hoạch" }, { href: address("board"), label: "Board" },
            { href: address("calendar"), label: "Lịch" }, { href: address("timeline"), label: "Timeline" }, { href: address("insight"), label: "Thống kê" }, { href: address("members"), label: <>Nhóm{!inGroup && waits}</> }]} />
        <div className="ml-auto min-w-0 max-md:ml-0 max-md:w-full empty:hidden">
          {tab === "overview" && myWork && <Button data-guide-id="hub-mine" onClick={() => schedule({ trigger: "balance_hub_workload", hubId: hub.id })}><CalendarCheck2 aria-hidden />Xếp phần việc của tôi</Button>}
          {tab === "board" && work.data && work.data.tasks.length + sprints.length > 0 && <BoardTools filters={filters} sprints={sprints} labels={work.data.labels} members={work.members} list={params.get("view") === "list"} />}
          {tab === "calendar" && work.data && <BoardTools filters={calendarFilters(params, sprints, work.data.labels)} sprints={sprints} labels={work.data.labels} members={work.members} list={null} />}
          {tab === "plan" && sprints.length > 0 && <Button data-guide-id="hub-sprint-add" onClick={() => setPlanning(true)}><Plus aria-hidden />Tạo Sprint</Button>}
          {tab === "insight" && <SprintPicker sprints={sprints} asked={params.get("of")} />}
        </div>
      </div>
      {tab === "overview" ? <Overview hub={hub} onInvite={() => setInviting(true)} onIcon={() => setPicking(true)} onEdit={() => setEditing(true)} onAddTask={() => setAdding(true)} />
        : tab === "board" ? <Board work={work} filters={filters} onAdd={() => setAdding(true)} onAdded={added} />
        : tab === "calendar" ? <HubCalendar work={work} filters={calendarFilters(params, sprints, work.data?.labels)} />
        : tab === "plan" ? <Plan work={work} onAdd={() => setAdding(true)} onAddSprint={() => setPlanning(true)} />
        : tab === "timeline" ? <Timeline work={work} onAdd={() => setAdding(true)} />
        : tab === "insight" ? <Insight work={work} asked={params.get("of")} />
        : (
          <ScrollPanel ref={rows} label={GROUP[tab as GroupTab]} className="hub-part h-(--hub-part)"
            top={<Tabs label="Phần của nhóm" current={address(tab)} className="max-w-[460px]" tabs={(Object.keys(GROUP) as GroupTab[]).map((key) => ({ href: address(key), label: key === "votes" && waits
              ? <span className="flex gap-1 max-sm:text-[0.8125rem]">{GROUP.votes}{waits}</span> : GROUP[key] }))} />}>
            {tab === "members" ? <Members hub={hub} />
              : tab === "votes" ? <Votes hubId={hub.id} empty="Đưa ai đó ra, nhận lại người đã bị đưa ra và xóa nhóm đều cần quá nửa số người đồng ý. Mở biểu quyết từ menu cạnh tên một người, hoặc từ Tùy chọn khác ở đầu trang." />
              : <Activity hubId={hub.id} />}
          </ScrollPanel>
        )}
      <TaskPanel id={task} work={work} />
      <HubTaskForm open={adding} onOpenChange={setAdding} work={work} sprint={sprint?.id ?? BACKLOG} onAdded={added} />
      <SprintSheet open={planning} onOpenChange={setPlanning} work={work} sprint={null} />
      <TrashSheet open={trash} onOpenChange={setTrash} hubId={hub.id} />
      <IconSheet open={picking} onOpenChange={setPicking} hub={hub} />
      <InviteSheet open={inviting} onOpenChange={setInviting} hub={hub} />
      <HubSheet open={editing} onOpenChange={setEditing} hub={hub} onSaved={() => toast({ title: "Đã lưu thông tin nhóm", tone: "success" })} />
      <LeaveHub open={leaving} onOpenChange={setLeaving} hub={hub} onLeft={onLeft} votes={votes?.items} />
      <OpenVote open={deleting} onOpenChange={setDeleting} hubId={hub.id} action="delete_hub" voters={hub.memberCount} />
    </>
  );
}

function Trashed({ hub }: { hub: DeletedHubDTO }) {
  const { when } = useClock();
  return (
    <>
      <PageHeader title={hub.name} actions={<Back />} />
      <Card>
        <EmptyState icon={<Trash2 />} title="Nhóm này đang trong thùng rác"
          description={`Nhóm bị xóa lúc ${when(hub.deletedAt)} và sẽ bị xóa hẳn lúc ${when(hub.purgeAfter)}.${hub.reason === "vote" ? " Muốn khôi phục thì cần quá nửa số người là thành viên lúc nhóm bị xóa đồng ý." : ""}`}
          action={hub.reason === "last_member_left" ? <RestoreHub hub={hub} /> : <OpenRestore hubId={hub.id} />} />
        {hub.reason === "vote" && <Votes hubId={hub.id} />}
      </Card>
    </>
  );
}

/** The button that opens the vote to restore, unless one is open or has just failed. */
function OpenRestore({ hubId }: { hubId: string }) {
  const option = useVotes(hubId).data?.options.find(({ action }) => action === "restore_hub"), { when } = useClock();
  const [asking, setAsking] = useState(false);
  if (!option || option.blocked === "open") return null;
  if (option.until) return <p className="text-sm">Có thể đề nghị khôi phục lại sau {when(option.until)}.</p>;
  return (
    <>
      <Button variant="primary" onClick={() => setAsking(true)}>Đề nghị khôi phục</Button>
      <OpenVote open={asking} onOpenChange={setAsking} hubId={hubId} action="restore_hub" />
    </>
  );
}
