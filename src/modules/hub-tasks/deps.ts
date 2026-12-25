import { command } from "@/modules/hubs/service";
import type { Tx } from "@/shared/db/client";
import type { HubTaskDTO } from "./domain";
import { oneTask } from "./service";

// Luật nằm trong 0014_hub_insight.sql. Không cần phiên bản: mỗi lệnh chỉ thêm hoặc bỏ đúng một phụ thuộc.

/** `taskId` chờ `waitsFor`. */
export async function addDependency(tx: Tx, taskId: string, waitsFor: string): Promise<HubTaskDTO> {
  await command(tx`select app.add_hub_dep(${taskId}, ${waitsFor})`);
  return oneTask(tx, taskId);
}

export async function removeDependency(tx: Tx, taskId: string, waitsFor: string): Promise<HubTaskDTO> {
  await command(tx`select app.remove_hub_dep(${taskId}, ${waitsFor})`);
  return oneTask(tx, taskId);
}
