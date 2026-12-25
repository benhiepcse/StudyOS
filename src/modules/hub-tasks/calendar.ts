import type postgres from "postgres";
import { queryRange } from "@/modules/calendar/fixed";
import type { RangeQuery } from "@/modules/calendar/schema";
import { command, visibleHub } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import { ApiError } from "@/shared/http/errors";
import type { TimeRange } from "@/shared/time/range";
import { instantAt, profileZone } from "@/shared/time/zone";
import type { HubCalendarDTO, HubEventDTO } from "./domain";
import { listMilestones } from "./milestones";
import type { HubEventPatch, NewHubEventInput } from "./schema";
import { readSprints, readTasks } from "./service";

// Lịch của nhóm: chỉ đọc bảng của Hub. Không gì ở đây được đọc time_blocks hay lịch riêng của ai, kể cả của người gọi: câu trả
// lời phải giống hệt nhau với mọi thành viên cùng múi giờ. Luật của lịch họp nằm trong 0013_hub_calendar.sql.

/** Mọi thứ chạm vào các ngày `from` đến `to` (tính cả hai) theo múi giờ của người xem. Gọi với `snapshot`. */
export async function getHubCalendar(tx: Tx, hubId: string, query: RangeQuery): Promise<HubCalendarDTO> {
  await visibleHub(tx, hubId);
  const range = await queryRange(tx, query);
  const { from, to } = query; // chữ "2027-01-04" so sánh được theo thứ tự
  return {
    tasks: await readTasks(tx, { hubId, within: range }),
    sprints: (await readSprints(tx, { hubId })).filter(({ startOn, endOn }) => startOn <= to && endOn >= from),
    milestones: (await listMilestones(tx, hubId)).filter(({ dueOn }) => dueOn >= from && dueOn <= to),
    meetings: await readMeetings(tx, { hubId, range }),
  };
}

// Lịch họp ----------------------------------------------------------------------

async function readMeetings(tx: Tx, by: { hubId: string; range: TimeRange } | { id: string }): Promise<HubEventDTO[]> {
  const rows = await tx`
    select id, hub_id as "hubId", title, start_at as "startAt", end_at as "endAt", location, link, created_by as "createdBy", version
    from app.hub_events where deleted_at is null and ${"id" in by ? tx`id = ${by.id}` : tx`hub_id = ${by.hubId}
      and start_at < ${by.range.to.toString()} and end_at > ${by.range.from.toString()}`} order by start_at, id`;
  return rows.map((row) => ({ ...row, startAt: row.startAt.toISOString(), endAt: row.endAt.toISOString() }) as HubEventDTO);
}

export async function getHubEvent(tx: Tx, id: string): Promise<HubEventDTO> {
  const [event] = await readMeetings(tx, { id });
  if (!event) throw new ApiError("NOT_FOUND", 404);
  return event;
}

/** Tên cột cho database. Trường không gửi thì không có khóa: JSON bỏ các khóa undefined. */
async function columns(tx: Tx, { title, start, end, location, link }: HubEventPatch) {
  const zone = await profileZone(tx);
  const at = (moment: typeof start) => moment && instantAt(moment, zone).toISOString();
  return { title, start_at: at(start), end_at: at(end), location, link } as postgres.JSONValue;
}

/** Không trả cảnh báo trùng lịch, kể cả với lịch riêng của người tạo: câu trả lời của Hub không nói gì về lịch riêng. */
export async function createHubEvent(tx: Tx, hubId: string, input: NewHubEventInput): Promise<HubEventDTO> {
  const [{ id }] = await command(tx`select app.create_hub_event(${hubId}, ${tx.json(await columns(tx, input))}) as id`);
  return getHubEvent(tx, id);
}

export async function updateHubEvent(tx: Tx, id: string, version: number, input: HubEventPatch): Promise<HubEventDTO> {
  await command(tx`select app.edit_hub_event(${id}, ${version}, ${tx.json(await columns(tx, input))})`);
  return getHubEvent(tx, id);
}

export async function deleteHubEvent(tx: Tx, id: string, version: number): Promise<void> {
  await command(tx`select app.delete_hub_event(${id}, ${version})`);
}
