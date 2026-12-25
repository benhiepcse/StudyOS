import type { Tx } from "@/shared/db/client";
import { beginWrite, staleOrMissing, type WriteTx } from "@/shared/db/write";
import { ApiError, invalid } from "@/shared/http/errors";
import {
  type Band, type BandsDTO, byMinDesc, DEFAULT_BANDS, type GradePart, type GradeSummaryDTO, gradeOf, predict, type SubjectGradesDTO,
} from "./domain";
import type { BandsInput, GradesInput } from "./schema";

// Mọi hàm nhận `tx` từ withActor: RLS chỉ cho thấy dữ liệu của người đang đăng nhập. Điểm không đổi lịch nên dùng
// `plan: false`. Postgres trả numeric dạng chữ; ::float8 đổi sang số, và số hai chữ số lẻ thì không mất gì.

/** Cả môn đã lưu trữ, vì môn học xong thường được lưu trữ. Gọi với `snapshot`. */
export async function listGrades(tx: Tx): Promise<GradeSummaryDTO[]> {
  const { bands } = await getBands(tx);
  type Row = Omit<GradeSummaryDTO, "archivedAt" | "mode" | "result"> & { archivedAt: Date | null; finalScore: number | null; parts: GradePart[] };
  const rows = await tx<Row[]>`
    select s.id as "subjectId", s.semester_id as "semesterId", s.name, s.color, s.archived_at as "archivedAt", s.version,
      s.final_score::float8 as "finalScore", coalesce((
        select json_agg(json_build_object('weight', p.weight, 'score', p.score))
        from app.grade_parts p where p.subject_id = s.id and p.deleted_at is null
      ), '[]') as parts
    from app.subjects s where s.deleted_at is null order by s.created_at, s.id`;
  return rows.map(({ finalScore, parts, archivedAt, ...subject }) => ({
    ...subject,
    archivedAt: archivedAt?.toISOString() ?? null,
    mode: finalScore !== null ? "final" : parts.length ? "parts" : null,
    result: finalScore !== null ? gradeOf(finalScore, bands) : parts.length ? predict(parts, bands) : null,
  }));
}

export async function getGrades(tx: Tx, subjectId: string): Promise<SubjectGradesDTO> {
  const [row] = await tx<SubjectGradesDTO[]>`
    select s.id as "subjectId", s.final_score::float8 as "finalScore", coalesce((
        select json_agg(json_build_object('id', p.id, 'name', p.name, 'weight', p.weight, 'score', p.score) order by p.position)
        from app.grade_parts p where p.subject_id = s.id and p.deleted_at is null
      ), '[]') as parts, s.version
    from app.subjects s where s.id = ${subjectId} and s.deleted_at is null`;
  if (!row) throw new ApiError("NOT_FOUND", 404);
  return row;
}

/** Thay cả bảng điểm của môn. Tăng phiên bản của môn, nên hai máy cùng sửa thì bản cũ bị từ chối. */
export async function saveGrades(tx: Tx, subjectId: string, version: number, input: GradesInput): Promise<SubjectGradesDTO> {
  const locked = await beginWrite(tx, { plan: false });
  const before = await getGrades(locked, subjectId);
  if (before.version !== version) throw new ApiError("VERSION_CONFLICT", 409);

  const parts = input.mode === "parts" ? input.parts : [];
  const lost = input.mode === "parts" ? before.finalScore !== null && "final" : before.parts.length > 0 && "parts";
  if (lost && input.drop !== lost) throw new ApiError("GRADES_REPLACED", 409, { drop: lost });
  const known = new Set(before.parts.map(({ id }) => id));
  const stranger = parts.findIndex(({ id }) => id !== undefined && !known.has(id));
  if (stranger >= 0) throw invalid({ [`parts.${stranger}.id`]: ["Không tìm thấy phần điểm này. Hãy tải lại trang."] });

  const { count } = await tx`
    update app.subjects set final_score = ${input.mode === "final" ? input.finalScore : null}, version = version + 1, updated_at = now()
    where id = ${subjectId} and version = ${version} and deleted_at is null`;
  if (!count) throw await staleOrMissing(tx, "subjects", subjectId);
  const kept = parts.flatMap(({ id }) => id ?? []);
  await tx`
    update app.grade_parts set deleted_at = now(), updated_at = now()
    where subject_id = ${subjectId} and deleted_at is null and id <> all(${kept}::uuid[])`;
  for (const [position, { id, name, weight, score }] of parts.entries()) {
    if (id) {
      await tx`
        update app.grade_parts set name = ${name}, weight = ${weight}, score = ${score}, position = ${position}, updated_at = now()
        where id = ${id}`;
    } else {
      await tx`
        insert into app.grade_parts (user_id, subject_id, name, weight, score, position)
        values (app.actor_id(), ${subjectId}, ${name}, ${weight}, ${score}, ${position})`;
    }
  }
  return getGrades(tx, subjectId);
}

/** Môn bị xóa: các phần điểm là một phần của môn nên bị xóa mềm theo. Gọi trong transaction xóa môn. */
export async function deleteSubjectGrades(tx: WriteTx, subjectId: string): Promise<void> {
  await tx`
    update app.grade_parts set deleted_at = now(), updated_at = now()
    where subject_id = ${subjectId} and deleted_at is null`;
}

// Mức chữ -----------------------------------------------------------------------

/** Người chưa sửa gì dùng bộ mặc định, là phiên bản 1. */
export async function getBands(tx: Tx): Promise<BandsDTO> {
  const [row] = await tx<{ bands: Band[]; version: number }[]>`select bands, version from app.grade_bands`;
  return row ?? { bands: DEFAULT_BANDS, version: 1 };
}

export async function saveBands(tx: Tx, version: number, input: BandsInput): Promise<BandsDTO> {
  const locked = await beginWrite(tx, { plan: false });
  if ((await getBands(locked)).version !== version) throw new ApiError("VERSION_CONFLICT", 409);
  const [saved] = await tx<BandsDTO[]>`
    insert into app.grade_bands as g (user_id, bands) values (app.actor_id(), ${tx.json(byMinDesc(input.bands))})
    on conflict (user_id) do update set bands = excluded.bands, version = g.version + 1, updated_at = now()
    returning bands, version`;
  return saved;
}
