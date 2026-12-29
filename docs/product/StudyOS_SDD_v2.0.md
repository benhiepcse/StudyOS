% StudyOS
% System Design Document (SDD)
% Kiến trúc, dữ liệu, phân quyền, API và hai Intelligent Engines

| Thông tin | Chi tiết |
|---|---|
| Phiên bản | 2.0, thay cho SDD v1.0 |
| Ngày | 23/12/2026 |
| Trạng thái | Chờ Product Owner và Technical Lead duyệt |
| Nguồn yêu cầu | PRD v2.0; thiết kế đợt 1 (mục 3.1 đến 3.3, 3.5 và mục 6 vẫn hiệu lực; mục 3.4 bị bỏ) |
| Tình trạng triển khai | Đã có migration nền: `profiles`, `user_state`, `idempotency_keys`. Phần còn lại là đặc tả, chưa phải code đã chạy |

> **Thay đổi 24/12/2026:** Product Owner bỏ Đợt 6 (Study Drive, quét virus, chia sẻ bằng link) và dùng Google Drive. Mọi phần nói về Drive và Hub Drive trong tài liệu này không còn hiệu lực.
>
> **Thay đổi 24/12/2026:** Product Owner bỏ Đợt 14 (Study Meet). Không làm: máy chủ video, `/meetings`, các bảng `meetings`, `meeting_participants`, `meeting_messages` và phần phòng họp ở mục 17. Lịch họp là `calendar_events` có link phòng. `boards.meeting_id` và khóa bảng trong cuộc họp cũng bỏ; `meeting_notes` sẽ gắn với `calendar_events`. `presentations` chờ quyết trước Đợt 15.

# 1. Tóm tắt thiết kế

- Một ứng dụng TypeScript, một PostgreSQL, các module độc lập trong cùng codebase (Modular Monolith).
- Database là nguồn dữ liệu chuẩn. Calendar là cách nhìn tổng hợp từ task, sự kiện và phiên làm việc, không sao chép task Hub.
- Quyền trong Hub dựa trên **thành viên đang hoạt động**, không có cấp bậc.
- Hai engine xếp lịch là hàm TypeScript thuần, tất định, không gọi dịch vụ ngoài.
- Video và đồng bộ bảng trắng dùng hạ tầng có sẵn, tách khỏi phần nghiệp vụ.

## 1.1 Quyết định kỹ thuật thay đổi so với v1.0

| Phần | v1.0 | v2.0 |
|---|---|---|
| Phân quyền Hub | Role trong membership | Active membership; việc hệ trọng qua `hub_votes` |
| LLM adapter | Có, tùy chọn | Bỏ. Không có AI Gateway, pgvector hay khóa API AI |
| Outbox và worker chạy liên tục | Có | Bỏ. Transaction gọi `realtime.send()`; bảng `jobs` chạy bằng Supabase Cron |
| Lập kế hoạch | Tạo bằng job, client hỏi định kỳ | Tính ngay trong request, vì mục tiêu ≤ 3 giây |
| `documents` | Một bảng | Nhóm bảng `drive_*` |
| `deadline_change_requests` | Có trong thiết kế đợt 1 | Bỏ |

# 2. Kiến trúc

![Hình 1. Kiến trúc logic. Khối nét đứt chỉ có từ Đợt 14.](arch.png)

| Lớp | Lựa chọn |
|---|---|
| Web và API | Next.js, React, TypeScript, Tailwind CSS; REST `/api/v1` |
| Dữ liệu | PostgreSQL trên Supabase: Auth, Storage, Realtime |
| Tác vụ nền | Bảng `jobs`; Supabase Cron gọi endpoint nội bộ mỗi phút, có khóa bí mật |
| Engine | `src/modules/scheduling` và `src/modules/study-planner`, TypeScript thuần |
| Bảng trắng (Đợt 15) | Chọn sơ bộ Excalidraw và Yjs; kiểm tra giấy phép trước khi chốt |
| Hiển thị (Đợt 6, 15) | PDF.js cho PDF; KaTeX cho công thức |

Không dùng Redis, Kafka, Kubernetes, microservices, Python hay GPU cho phạm vi này.

# 3. Module

| Module | Trách nhiệm | Phụ thuộc |
|---|---|---|
| Identity | Hồ sơ, cài đặt, phiên đăng nhập, đổi mật khẩu, `user_state` | Supabase Auth |
| Academic | Học kỳ, môn, chủ đề, điểm, lịch thi | Identity, Calendar |
| Task | Task cá nhân và Hub, assignment, checklist, trạng thái | Hub, Academic |
| Calendar | Sự kiện, lịch lặp, giờ rảnh, phiên làm việc | Task, Hub |
| Hub | Thành viên, lời mời, biểu quyết, chính sách, nhật ký | Identity |
| Drive | File, thư mục, quyền, link, phiên bản, quét virus | Hub, Storage |
| Productivity | Focus, mục tiêu, thói quen | Task, Academic |
| Scheduling | Dynamic Scheduling, đề xuất, áp dụng, hoàn tác | Task, Calendar, Productivity |
| Study Planner | Kế hoạch học, phân bổ, ôn giãn cách | Academic, Task, Scheduling |
| Meet | Cuộc họp, trình chiếu, bảng, biên bản | Hub, Calendar, Drive, Task |
| Guide | Bài hướng dẫn, tiến độ | Identity |
| Analytics | Thống kê, chỉ đọc | Task, Productivity, Academic |
| Notifications | Thông báo, nhắc việc, tín hiệu đồng bộ | Mọi module |

```
src/app/                  trang và route
src/modules/<module>/     nghiệp vụ, truy vấn
src/shared/               db, http, auth, ui, time
src/adapters/             storage, scanner, media
supabase/migrations/      schema, quyền, RLS
tests/                    unit, integration, e2e
```

Route chỉ đọc request và gọi service. Service giữ transaction. Module khác chỉ gọi qua hàm công khai, không import phần bên trong.

# 4. Quy ước dữ liệu

- Schema `app`. Bảng có `id UUID`, `version BIGINT`, `created_at`, `updated_at`; bảng xóa mềm có `deleted_at`. Ngoại lệ là bảng khóa ghép và bảng vận hành. Dấu `?` là cột được để trống.
- Thời gian là `timestamptz`. Lịch lặp lưu giờ địa phương kèm múi giờ.
- Khóa ngoại ghép (ví dụ `(task_id, hub_id)`) chặn việc nối dữ liệu giữa hai Hub, kể cả khi biết UUID.
- Bảng "thuộc cá nhân hoặc Hub" có đúng một trong hai cột `owner_id`, `hub_id`.

![Hình 2. Quan hệ chính giữa Hub, task, phiên làm việc và kế hoạch học.](erd.png)

# 5. Schema: nền tảng, môn học, task, lịch

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `profiles` | display_name, avatar_key?, timezone, week_start, quiet_hours, settings | Múi giờ hợp lệ; week_start 0–6 |
| `user_state` | user_id, sync_rev, plan_rev | Một hàng mỗi người; chỉ tăng qua `app.bump_revision` |
| `idempotency_keys` | user_id, op_id, request_hash, status_code, response_ref, expires_at | Giữ 14 ngày |
| `jobs` | job_type, dedup_key, run_at, state, attempts, lease_until?, payload | UQ (job_type, dedup_key). Có từ Đợt 7 |
| `semesters`, `subjects`, `topics` | tên, màu, ghi chú, archived_at? | Chỉ thuộc cá nhân; FK ghép user_id |
| `tasks` | owner_id?, hub_id?, subject_id?, title, priority, status, due_at?, estimated_min?, remaining_min?, split_allowed, progress_pct, completed_at?, review_required, needs_reassignment | Đúng một owner_id/hub_id; subject chỉ cho task cá nhân; estimated và remaining cùng NULL hoặc cùng có |
| `task_checklists` | task_id, title, position, checked | Theo quyền của task |
| `task_dependencies` | task_id, predecessor_id | Cùng phạm vi; không có vòng |
| `assignments` | task_id, hub_id, user_id, is_primary, required, status, estimate_min?, remaining_min?, progress_pct, completed_at?, withdrawn_at? | Tối đa một người chính đang hoạt động mỗi task; người được giao phải là thành viên |
| `event_series`, `event_series_exceptions` | Theo thiết kế đợt 1, mục 3.1 | Khóa ổn định theo ngày gốc |
| `calendar_events` | owner_id?, hub_id?, subject_id?, kind, title, start_at, end_at, locked, location?, notes? | end > start; lịch thi và lịch họp luôn cố định |
| `event_attendees` | event_id, hub_id, user_id | Người dự là thành viên Hub |
| `time_blocks` | user_id, task_id?, assignment_id?, start_at, end_at, locked, origin, session_kind, plan_topic_id?, not_before?, not_after?, outcome?, recall_note?, recall_rating? | Đúng một task_id/assignment_id. session_kind: work, learn, practice, review, final_review. origin: manual, scheduling, study_plan. recall chỉ dùng cho phiên ôn. `placement`: placed chiếm giờ, hidden là phiên của task đã xong, displaced là giờ cũ đã có phiên khác |
| `availability_rules` | user_id, weekday, local_start, local_end, kind | kind: available, break |
| `availability_exceptions` | user_id, start_at, end_at, kind | kind: available, busy, break; busy và break thắng |

`remaining_min` của assignment không có trong DTO gửi cho thành viên khác (PRD 3.2).

# 6. Schema: Hub

> **Bản đã làm (24/12/2026):** migration 0008 và 0009. Chỗ khác bảng dưới: Hub có `color` thay `avatar_key`; chưa có `external_sharing_enabled` vì Study Drive đã bỏ; `hub_log` dùng số tăng dần làm thứ tự. Task nhóm nằm ở bảng riêng `hub_tasks`, không dùng `tasks.hub_id` (Đợt 8, `docs/superpowers/plans/2026-12-24-dot-8a.md`).

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `hubs` | name, description?, avatar_key?, created_by, external_sharing_enabled, deleted_at?, delete_reason?, purge_after? | `created_by` chỉ để hiển thị, không dùng trong bất kỳ kiểm tra quyền nào. external_sharing mặc định false. delete_reason: vote, last_member_left |
| `hub_members` | hub_id, user_id, status, joined_at, invited_by?, left_at? | PK (hub_id, user_id). status: active, left, removed |
| `hub_invites` | hub_id, code_digest, created_by, expires_at?, revoked_at? | Chỉ lưu bản băm. Nhiều lời mời cùng lúc |
| `hub_votes` | hub_id, action, target_user_id?, payload, opened_by, state, closes_at, decided_at? | state: open, passed, rejected, expired, cancelled. Tối đa một biểu quyết mở cho mỗi (hub, action, target) |
| `hub_vote_ballots` | vote_id, user_id, choice?, voided_at?, voted_at? | Một hàng cho mỗi người có quyền, tạo lúc mở biểu quyết |
| `activity_logs` | hub_id, actor_id?, action, resource_type, resource_id, diff, created_at | Chỉ thêm; không chứa dữ liệu riêng tư |

Bảng yêu cầu gốc đặt `join_code` trong `hubs`. Thiết kế này dùng `hub_invites`, để mỗi thành viên tự tạo và thu hồi lời mời mà không làm hỏng lời mời của người khác. Thành viên xem lại được mã còn hạn: mã được tính lại từ id và khóa bí mật của máy chủ, database chỉ có bản băm.

## 6.1 Kiểm phiếu

```
castVote(vote, actor, choice):
  khóa hub, rồi khóa vote
  vote phải đang mở và chưa quá closes_at; actor phải có ballot còn hiệu lực
  ghi choice
  n   = số ballot còn hiệu lực
  yes = số phiếu đồng ý; no = số phiếu không đồng ý
  nếu yes * 2 > n        → passed, thực hiện hành động trong CÙNG transaction
  nếu (n - no) * 2 <= n  → rejected
```

- `remove_member` chỉ mở được khi Hub có từ 3 thành viên. Người bị đề nghị không có ballot.
- Thành viên rời Hub: ballot thành `voided`, rồi kiểm phiếu lại. Nếu lúc đó còn dưới 2 ballot trong một biểu quyết xóa người thì hủy biểu quyết.
- Hết 72 giờ, job chuyển thành `expired`. Lệnh bỏ phiếu cũng tự kiểm giờ, nên job chạy muộn không làm sai kết quả.
- Người bị xóa có `status = removed`. Lệnh vào Hub bằng mã từ chối trạng thái này; chỉ biểu quyết `readmit_member` mở lại.
- Rút biểu quyết: chỉ người mở, khi phiếu của họ còn hiệu lực. Người rút phải chờ 24 giờ mới mở lại đúng việc đó; người khác mở được ngay.
- `delete_hub` chỉ còn một phiếu hiệu lực trong khi Hub có hơn một người thì hủy (`too_few_voters`), để một người không tự xóa được Hub.
- Hub bị xóa thì mọi biểu quyết đang mở bị hủy và ghi nhật ký; mọi lời mời bị thu hồi. Khôi phục bằng biểu quyết không tính giới hạn 50 Hub mỗi người.
- Không ai đề nghị đưa chính mình ra; muốn đi thì rời Hub. Biểu quyết về người đã rời vẫn chạy tiếp.

| action | Khi thông qua |
|---|---|
| `remove_member` | Đổi trạng thái, thu hồi quyền, đánh dấu việc cần giao lại, thu hồi mọi lời mời đang mở |
| `readmit_member` | Đổi trạng thái về active |
| `delete_hub`, `restore_hub` | Đặt hoặc xóa deleted_at và purge_after = +30 ngày |

`clear_hub_drive` và `set_external_sharing` không làm, vì Study Drive đã bỏ.

Trong 30 ngày sau khi Hub bị xóa, thành viên chỉ thấy tên Hub và nút mở biểu quyết khôi phục.

# 7. Schema: Study Drive

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `drive_folders` | owner_id?, hub_id?, parent_id?, name, deleted_at?, deleted_by? | Cha cùng phạm vi; không tạo vòng |
| `drive_files` | owner_id?, hub_id?, folder_id?, subject_id?, name, source_kind, url?, current_version_id?, tags, deleted_at?, deleted_by? | source_kind: upload, link. subject chỉ cho file cá nhân |
| `drive_file_versions` | file_id, version_no, object_key, mime, size_bytes, sha256, scan_state, uploaded_by | object_key do server sinh. scan_state: pending, clean, infected, failed |
| `drive_links` | file_id, task_id? hoặc event_id? | Cùng phạm vi với task hoặc sự kiện |
| `drive_permissions` | file_id? hoặc folder_id?, user_id, role, granted_by | role: viewer, commenter, contributor, editor |
| `drive_share_links` | file_id? hoặc folder_id?, token_digest, role, allow_download, password_hash?, expires_at?, revoked_at?, created_by | UQ token_digest. Mật khẩu và ngày hết hạn dùng từ Đợt 16 |
| `drive_access_logs` | link_id, user_id?, action, created_at | Từ Đợt 16; không lưu IP nguyên bản |
| `drive_comments`, `drive_annotations` | file_id, author_id, page?, content | Từ Đợt 16 |

Khác với bảng đề xuất gốc: `drive_link_settings` gộp vào `drive_share_links` vì quan hệ một-một; `drive_trash` thay bằng cột `deleted_at`, để khôi phục không phải chuyển dữ liệu giữa hai bảng.

## 7.1 Vòng đời file

1. **init:** kiểm tra quyền, dung lượng, loại file; cấp đường tải lên ngắn hạn tới kho riêng tư.
2. **finalize:** kiểm kích thước và định dạng thật; đặt `scan_state = pending`; tạo job quét.
3. **scan:** `FileScanner` trả clean, infected hoặc failed. Lỗi thì thử lại, không coi là sạch.
4. **dùng:** chủ file tải được file `pending` của mình, có cảnh báo. File chưa `clean` không chia sẻ, không vào Hub Drive.
5. **xóa:** thùng rác 30 ngày, rồi job xóa dòng dữ liệu và file trong kho.

Công cụ quét sau `FileScanner` được chốt trước Đợt 6.

## 7.2 Kiểm tra truy cập

`resolveAccess(actor?, token?, item)` trả về quyền cao nhất tìm được, theo thứ tự:

1. Chủ sở hữu, hoặc thành viên đang hoạt động của Hub.
2. `drive_permissions` trên chính mục đó hoặc một thư mục cha.
3. Link còn hiệu lực trên chính mục đó hoặc một thư mục cha. Quyền trên Viewer đòi đăng nhập.

Mọi lần mở còn phải thỏa: mục và mọi thư mục cha chưa bị xóa, file `clean`, và với tài nguyên Hub thì `external_sharing_enabled = true` nếu người mở không phải thành viên. Vì kiểm tra lúc mở, tắt chính sách làm mọi link ngoài ngừng ngay.

- Token ngẫu nhiên 128 bit, chỉ lưu HMAC. Trang chia sẻ đặt `Referrer-Policy: no-referrer` và không cho công cụ tìm kiếm lập chỉ mục.
- Đủ quyền thì cấp signed URL 60 giây (đề xuất). URL đã cấp vẫn dùng được tới khi hết hạn. Vì vậy thu hồi có hiệu lực chậm nhất sau 60 giây với người vừa mở file.
- Xem trước hiển thị PDF và ảnh; không chạy HTML hoặc SVG do người dùng tải lên.
- Link sai, hết hạn hay đã thu hồi trả cùng một trang, không lộ tên file.

# 8. Schema: học tập, Focus, thông báo

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `grades` | subject_id, user_id, label, score?, max_score, weight, target_score? | 0 ≤ score ≤ max_score; thiếu điểm là NULL |
| `goals`, `goal_milestones`, `goal_task_links` | Tiêu đề, hạn, trọng số, trạng thái | Chỉ nối task cá nhân cùng chủ |
| `focus_sessions` | user_id, subject_id?, task_id?, assignment_id?, mode, state, phase, target_sec?, applied_min | Một phiên running hoặc paused mỗi người |
| `focus_segments` | session_id, kind, start_at, end_at? | Không chồng nhau; một đoạn mở mỗi phiên |
| `notifications` | user_id, type, dedup_key, title, payload, deliver_after, read_at? | UQ (user_id, dedup_key) |
| `guide_progress` | user_id, guide_id, guide_version, step, status | PK (user_id, guide_id). status: started, completed, skipped |

Bài hướng dẫn là dữ liệu trong code (`src/modules/guide/definitions/`), không nằm trong database.

# 9. Schema: đề xuất lịch và kế hoạch học

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `schedule_plans` | user_id, trigger, base_plan_rev, window_start, window_end, input_hash, algorithm_ver, state, expires_at | state: generated, applied, rejected, stale, undone. Hết hạn sau 24 giờ |
| `plan_items` | plan_id, group_id, task_id? hoặc assignment_id?, block_id?, action, start_at?, end_at?, reason_code, missing_min | action: add, move, remove, unscheduled |
| `plan_applications` | plan_id, block_id, before, after, after_version | Dữ liệu cho Hoàn tác |
| `study_plans` | user_id, subject_id, exam_event_id?, start_date, end_date, daily_min, buffer_pct, practice_enabled, review_enabled, ratios, state | state: draft, active, completed, archived |
| `study_plan_topics` | plan_id, topic_id?, task_id?, title, difficulty, importance, manual_min?, allocated_min, position, learned_at?, mastered_at? | difficulty: easy, medium, hard |
| `study_plan_prerequisites` | topic_id, predecessor_id | Cùng kế hoạch; không có vòng |

Mỗi `study_plan_topics` ứng với đúng một task cá nhân. Ôn tổng có một task riêng. Phiên học, luyện, ôn là `time_blocks` trỏ về task đó.

# 10. Schema: Meet, Board, Notes (Đợt 14 đến 16)

| Bảng | Cột chính | Ràng buộc |
|---|---|---|
| `meetings` | event_id, hub_id?, created_by, host_id, code_digest, state, started_at?, ended_at? | Đặt lịch ở Đợt 8 chỉ dùng `calendar_events`; bảng này thêm ở Đợt 14 |
| `meeting_participants` | meeting_id, user_id, state, role, joined_at?, left_at? | state: waiting, admitted, denied, left. role: host, presenter, attendee |
| `meeting_messages` | meeting_id, author_id, content, created_at | Chỉ người đã vào phòng đọc được |
| `presentations` | meeting_id, file_version_id, presenter_id, page, annotations | Gắn với đúng phiên bản file |
| `boards` | owner_id?, hub_id?, meeting_id?, title, locked_by?, snapshot_key, snapshot_seq | Khóa chỉ có hiệu lực khi cuộc họp đang diễn ra |
| `board_updates` | board_id, seq, author_id, data | Gộp vào snapshot định kỳ |
| `meeting_notes` | meeting_id, agenda, content, decisions | Xuất Markdown hoặc PDF |
| `meeting_action_items` | notes_id, content, assignee_id?, due_at?, task_id? | UQ task_id; đã có task thì không tạo lại |

# 11. Phân quyền và RLS

Trình duyệt chỉ gọi REST API, không đọc bảng trực tiếp. Server xác minh phiên đăng nhập, mở transaction bằng `withActor(userId, …)`, và database áp RLS theo `app.actor_id()`. Vai trò `app_runtime` không sở hữu bảng, không bỏ qua được RLS.

```
CREATE POLICY hub_task_read ON app.tasks FOR SELECT TO app_runtime
USING (
  owner_id = app.actor_id()
  OR (hub_id IS NOT NULL AND app.is_active_member(hub_id))
);
```

`app.is_active_member(hub_id)` tự đọc người dùng từ ngữ cảnh, không nhận user id làm tham số. Hàm trả false khi Hub đã bị xóa. Hàm thuộc một vai trò NOLOGIN chỉ có quyền đọc `hub_members` và `hubs`.

| Nhóm dữ liệu | Đọc | Ghi |
|---|---|---|
| Môn, điểm, mục tiêu, Focus, giờ rảnh, phiên, đề xuất, kế hoạch học | Chính chủ | Chính chủ |
| Task cá nhân, Personal Drive | Chính chủ; Drive thêm người được chia sẻ | Chính chủ; Drive thêm Editor, Contributor theo quyền |
| `hubs` | Thành viên | Thành viên đổi tên, mô tả, ảnh. Chính sách và xóa chỉ qua biểu quyết |
| `hub_members` | Thành viên | Chỉ qua lệnh vào, rời, và biểu quyết |
| Task Hub, checklist, sự kiện, bảng, biên bản | Thành viên | Thành viên |
| `assignments` | Thành viên, trừ remaining_min | Tạo, thu hồi, chọn người chính: thành viên. Trạng thái, tiến độ, thời lượng: chỉ người được giao |
| Hub Drive | Thành viên; người ngoài qua link nếu chính sách bật | Thành viên |
| `hub_votes`, `hub_vote_ballots` | Thành viên | Chỉ qua lệnh; mỗi người chỉ ghi phiếu của mình |
| `activity_logs` | Thành viên | Chỉ server thêm |
| Họp, chat, trình chiếu | Người đã được vào phòng | Theo vai trò trong cuộc họp |
| `jobs`, `idempotency_keys` | Không mở qua API | Server |

Vai trò database, đều NOLOGIN trừ `app_runtime` và `app_worker`: `app_access` sở hữu hàm chỉ đọc về quyền; `app_hub` sở hữu mọi hàm đổi thành viên, biểu quyết, nhật ký, thông báo; `app_jobs` giữ hàng đợi; `app_worker` chỉ nhận và chạy việc nền.

RLS không giới hạn theo cột. Quyền theo cột của `assignments` và `hubs` được bảo vệ bằng cả GRANT theo cột và lệnh riêng; test phải thử ghi thẳng bằng SQL dưới vai trò `app_runtime`.

Người mở link không có tài khoản đi qua hàm hẹp `app.open_share(token_digest, item_id)`, chỉ trả mục nằm trong phạm vi link. Không có policy đọc chung cho khách.

# 12. API

Chung cho mọi route: `/api/v1`, JSON, cookie phiên HttpOnly. Lệnh ghi kèm `Idempotency-Key` và kiểm `Origin`; lệnh sửa kèm `If-Match` mang version. Thành công trả `{data, request_id}`, lỗi trả `{error: {code, message, details?}, request_id}`.

| Mã | Ý nghĩa |
|---|---|
| 401, 403, 404 | Chưa đăng nhập; bị cấm; không có hoặc không được biết là có |
| 409 | `VERSION_CONFLICT`, `IDEMPOTENCY_MISMATCH`, `STALE_PLAN`, `FOCUS_RUNNING`; lịch: `TIME_BLOCK_OVERLAP`, `TIME_BLOCK_LOCKED`, `EVENT_LOCKED`, `TASK_COMPLETED`, `SEMESTER_NOT_EMPTY`; Hub: `HUB_FULL`, `HUB_LIMIT`, `INVITE_LIMIT`, `VOTE_WAIT`, `VOTE_NOT_ALLOWED`, `VOTE_CLOSED`. Danh sách đủ ở `src/shared/http/errors.ts` |
| 403, 404 của Hub | `HUB_REMOVED` 403: đã bị đưa ra khỏi Hub; `INVITE_INVALID` 404: mã sai, hết hạn hay thu hồi đều trả như nhau. `OTHER_PERSON` 409: trang mở bằng tài khoản khác |
| 422, 429 | Dữ liệu sai; quá giới hạn |

| Nhóm | Endpoint |
|---|---|
| Cá nhân | `/me`, `/semesters`, `/subjects`, `/topics`, `/tasks`, `/tasks/{id}/transition`, `/event-series`, `/events`, `/time-blocks`, `/calendar`, `/dashboard`, `/analytics`, `/availability` |
| Học tập | `/exams`, `/grades`, `/goals`, `/focus/sessions`, `/focus/sessions/{id}/action` |
| Hub | `/hubs`, `/hubs/join`, `/hubs/{id}/invites`, `/hubs/{id}/leave`, `/hubs/{id}/members`, `/hubs/{id}/activity`, `/hubs/{id}/trash` |
| Biểu quyết | `GET/POST /hubs/{id}/votes`, `PUT /votes/{id}/ballot`, `POST /votes/{id}/cancel` |
| Việc nhóm | `/tasks/{id}/assignments`, `PATCH /assignments/{id}` |
| Drive | `/drive/items`, `/drive/folders`, `/drive/files/init`, `/drive/files/{id}/finalize`, `/drive/files/{id}/download`, `/drive/trash`, `/drive/shared-with-me` |
| Chia sẻ | `/drive/{id}/permissions`, `/drive/{id}/links`, `DELETE /drive/links/{id}`; trang khách `/s/{token}` |
| Lịch thông minh | `POST /schedule-plans`, `GET /schedule-plans/{id}`, `POST …/apply`, `…/reject`, `…/undo` |
| Kế hoạch học | `POST /study-plans/preview`, `POST /study-plans`, `POST /study-plans/{id}/rebalance`, `PATCH /time-blocks/{id}/outcome` |
| Khác | `/notifications`, `/guides/progress`, `/sync/snapshot` |
| Từ Đợt 14 | `/meetings`, `/meetings/{id}/token`, `/meetings/{id}/admit`, `/boards`, `/notes`, `/notes/{id}/action-items/confirm` |

`POST /schedule-plans` nhận một `trigger`; mỗi nút trong PRD mục 10 là một giá trị:

| trigger | Nút | Tham số |
|---|---|---|
| `optimize_today` | Optimize Today | |
| `prioritize_task` | Complete Today, AI Reschedule | task hoặc assignment; target: today, tomorrow, asap |
| `optimize_range` | Optimize Schedule | from, to |
| `balance_overdue` | Balance Overdue Tasks | |
| `balance_hub_workload` | Balance My Workload | hub_id |

`POST /study-plans/preview` không ghi gì vào database. Nút Plan for Exam gọi cùng endpoint, kèm `exam_event_id`.

# 13. Đồng bộ và tác vụ nền

- Transaction thay đổi dữ liệu tăng `sync_rev` của những người liên quan, rồi gọi `realtime.send()` gửi số phiên bản vào kênh riêng từng người. Tín hiệu không chứa nội dung.
- Client nhận tín hiệu thì tải lại phần đang xem. Client còn tải lại khi có mạng, khi quay lại tab, và mỗi 60 giây.
- Chỉ thay đổi ảnh hưởng xếp lịch mới tăng `plan_rev`.
- Lỗi gửi tín hiệu không làm hỏng lệnh lưu.

| Job | Từ đợt | Việc |
|---|---|---|
| `scan_file` | 6 | Quét file mới |
| `purge_trash` | 6 | Dọn thùng rác quá 30 ngày |
| `close_vote` | 7 | Đóng biểu quyết hết hạn |
| `purge_hub` | 7 | Xóa hẳn Hub quá 30 ngày |
| `day_end_check` | 11 | Báo việc chưa xong, dẫn tới Balance Overdue Tasks. Không tự tạo đề xuất |

Nhắc hạn, lịch thi, lịch họp và phiên học (Đợt 10) không phải job trong hàng đợi: mỗi phút, trước khi chạy hàng đợi, `app.send_reminders()` tìm việc tới giờ nhắc mà chưa báo.

Job nhận bằng `SKIP LOCKED`, có thời hạn giữ, thử lại tăng dần, và chạy lại không gây trùng.

Thứ tự khóa để tránh deadlock: hub → vote → task → `user_state` theo UUID tăng dần. Không giữ khóa khi gọi kho file, máy quét hay máy chủ video.

# 14. Dynamic Scheduling Engine

## 14.1 Giao diện

```
planSchedule(input: SchedulingInput): SchedulingResult

SchedulingInput  = { now, timezone, window, trigger, items, fixed,
                     blocks, availability, dailyCapMin, minSessionMin }
SchedulingResult = { groups, unscheduled, conflicts, options }
```

Hàm không đọc database, không đọc đồng hồ, không dùng số ngẫu nhiên. `now` là tham số. Nhờ vậy kết quả lặp lại được và kiểm thử được bằng dữ liệu nhỏ.

## 14.2 Thuật toán

```
free  = giờ rảnh − lịch cố định − phiên khóa − giờ nghỉ − quá khứ
work  = việc còn mở có remaining_min, trừ phần đã nằm trong phiên khóa
kiểm tra vòng phụ thuộc

nếu trigger = prioritize_task:
    đặt task đích trước, trong khoảng đã chọn
    các phiên linh hoạt khác giữ chỗ cũ nếu không vướng
lặp trên việc sẵn sàng (việc cần trước đã xếp đủ):
    chọn theo: slack tăng dần → priority → due_at → id
    đặt vào chỗ trống sớm nhất thỏa giới hạn ngày và độ dài tối thiểu
    phần không đặt được → unscheduled, kèm lý do và số phút thiếu
validate(result)     hàm riêng, không dùng lại logic đặt chỗ
```

`slack` là số phút trống trước hạn trừ `remaining_min`. Phiên có `not_before`, `not_after` (phiên của kế hoạch học) chỉ được đặt trong khoảng đó; phiên ôn không được đứng trước phiên học của cùng chủ đề. Tránh xáo trộn: phiên cũ còn hợp lệ được giữ nguyên, trừ khi cản việc có slack nhỏ hơn.

Đây là thuật toán kinh nghiệm: kết quả luôn thỏa ràng buộc, nhưng không cam kết tối ưu toàn cục.

## 14.3 Khi thiếu giờ

Với `prioritize_task`, nếu không đủ chỗ mà **không đụng tới phiên khác**, engine trả `options` thay vì chọn thay người dùng:

| option | Điều kiện để hiện |
|---|---|
| `defer_lower_priority` | Có việc ưu tiên thấp hơn, dời xong vẫn kịp hạn |
| `split` | Task cho phép chia |
| `reduce_estimate` | Luôn hiện; người dùng nhập số mới |
| `extend_availability` | Còn giờ thức hôm nay ngoài giờ rảnh và ngoài lịch cố định |
| `accept_shortfall` | Luôn hiện, kèm số phút thiếu |

Mỗi option mang sẵn nhóm thay đổi để xem trước. Chọn option chỉ tạo đề xuất; vẫn phải bấm Áp dụng.

Mã lý do: `NEEDS_ESTIMATE`, `NO_FREE_TIME`, `DAILY_CAP`, `SESSION_TOO_SHORT`, `BLOCKED_BY_DEPENDENCY`, `AFTER_DEADLINE`, `LATE_RECOVERY`. App dịch mã thành câu tiếng Việt.

## 14.4 Áp dụng và hoàn tác

| Bước | Việc |
|---|---|
| 1 | Gọi `app.bump_revision(true)` đầu transaction để xếp hàng các lệnh lịch của cùng người |
| 2 | `plan_rev` trước khi tăng phải bằng `base_plan_rev`, đề xuất chưa hết hạn; sai thì trả `STALE_PLAN` |
| 3 | Tải lại dữ liệu và chạy `validate` cho phần đã chọn. Chọn theo **nhóm**: các thay đổi phụ thuộc nhau đi cùng nhau |
| 4 | Ghi phiên, ghi `plan_applications`, đổi trạng thái, commit |

Hoàn tác, với từng phiên: `version` hiện tại bằng `after_version`, chưa bắt đầu và chỗ cũ còn trống thì trả về `before`. Không thỏa thì giữ nguyên và đưa vào danh sách báo lại.

# 15. Study Planner Engine

> **Bản đã làm (27/12/2026)** ở `src/modules/study-plan`, migration 0021 và 0022. Chỗ khác với phần thiết kế bên dưới:
> - Bảng `study_plan_items` giữ danh sách task của kế hoạch, thay cho `study_plan_topics` và `study_plan_prerequisites`. Thứ tự, độ khó và điều kiện học trước đọc từ `topics`. `learned_at` và số phút đã chia được tính ra, không lưu.
> - Không có trạng thái nháp: xem trước không ghi gì, bấm Lưu mới tạo. Lịch đổi sau lúc xem trước thì trả `STUDY_PLAN_CHANGED` (409).
> - Loại phiên: `learn`, `practice`, `review`, `group` (ôn sau mỗi vài chương), `final`. Phần luyện tập ngắn hơn 25 phút của một bài thì gộp vào phần học.
> - Xếp lại dùng chung đề xuất, chọn từng phần và hoàn tác của mục 14, với `trigger = rebalance_study`. Hai bộ xếp lịch không bao giờ dời phiên của nhau.
> - Kết quả được kiểm bằng `validate` viết riêng, không dùng lại phần đặt chỗ. 500 đầu vào ngẫu nhiên có hạt giống cố định.
> - API: `POST /study-plans/preview`, `GET|POST /study-plans`, `GET /study-plans/pending`, `GET|PATCH|DELETE /study-plans/{id}`, `PATCH /study-plans/{id}/items/{taskId}`, `POST /time-blocks/{id}/outcome`, `/study-templates`.

```
buildStudyPlan(input: StudyPlanInput): StudyPlanResult
rebalanceStudyPlan(plan, progress, input): StudyPlanResult
```

1. **Quỹ giờ:** mỗi ngày `cap = min(daily_min, giờ trống thật)`, trừ `buffer_pct`. Có lịch thi thì cắt mọi thứ từ giờ thi trở đi.
2. **Tỷ lệ:** học 60, luyện 20, ôn 20. Phần bị tắt dồn cho học. Kế hoạch một ngày không có ôn giãn cách.
3. **Chia chủ đề:** trọng số dễ 1, vừa 1,5, khó 2. Giờ tự nhập giữ nguyên, phần còn lại chia theo trọng số. Tổng giờ tự nhập vượt quỹ thì báo thiếu.
4. **Thứ tự:** sắp xếp topo theo điều kiện học trước, trong đó ưu tiên importance rồi position.
5. **Đặt phiên:** ngày 1 dành toàn bộ cho học và luyện; ngày cuối chừa ôn tổng; các ngày giữa chia phần ôn còn lại. Trong mỗi chủ đề, học trước rồi luyện.
6. **Ôn giãn cách:** mốc 1, 3, 7 ngày sau khi học xong. Mốc trùng ngày không còn chỗ thì dời sang ngày kế tiếp trong kế hoạch. Thiếu chỗ thì bỏ mốc 7, rồi mốc 3.
7. **Làm tròn** 5 phút, dồn phần lẻ vào phiên cuối để tổng không đổi. Phiên học và luyện tối thiểu theo cài đặt; phiên ôn tối thiểu 10 phút.
8. **Kiểm tra** bằng cùng `validate` của mục 14.

Giá trị mặc định: ôn chiếm 20% tổng quỹ, trong đó buổi ôn tổng lấy một nửa. Ví dụ ở PRD 9.1 là test bắt buộc.

**Thiếu giờ.** Người dùng nhập thời lượng tay, hoặc phần chia cho một chủ đề ngắn hơn một phiên tối thiểu, thì kết quả có `shortage_min` và ba phương án: tăng `daily_min` lên mức cần thiết, lùi `end_date` tới ngày cần thiết (không vượt ngày thi), hoặc bỏ các chủ đề ít quan trọng nhất mà không chủ đề nào khác cần.

**Xác nhận.** Một transaction tạo `study_plans`, chủ đề, task và phiên, sau khi kiểm `plan_rev` như mục 14.4. Ước lượng của task bằng tổng phiên học, luyện, ôn của chủ đề đó.

**Tiến độ.** `outcome` của phiên: `done`, `partial` kèm số phút, `missed`. Không trả lời thì sau khi phiên kết thúc 24 giờ được tính là `missed`. `learned_at` đặt khi mọi phần học của chủ đề đã xong; `mastered_at` chỉ do người dùng đặt.

**Task và phiên ôn.** Luật chung là ẩn phiên tương lai khi task đã xong. Với kế hoạch học, tick xong chủ đề chỉ ẩn phiên học và luyện, **giữ phiên ôn**; nếu không, lịch ôn sẽ biến mất đúng lúc cần.

**Rebalance** giữ mọi phiên đã qua, phiên khóa và chủ đề đã học; chạy lại các bước trên cho phần còn lại từ hôm nay.

# 16. StudyOS Guide

```
type GuideStep = {
  route: string
  target: string          // khớp data-guide-id trên component
  title: string
  body: string
  advance: "next" | "click" | "route"
  fallback: string        // khi không tìm thấy hoặc không có quyền
}
```

- Chờ thành phần tối đa 5 giây, rồi hiện `fallback` và cho đi tiếp.
- Test tự động kiểm mọi `target` trong bài hướng dẫn đều tồn tại trên trang tương ứng, để đổi giao diện không làm hỏng bài.
- Tìm kiếm bỏ dấu tiếng Việt, khớp tiêu đề, từ khóa và từ đồng nghĩa. Chạy ở trình duyệt, không gọi server.
- Lớp phủ giữ focus bàn phím, thoát bằng Esc, đọc được bằng screen reader.

# 17. Meet và Board (Đợt 14 và 15)

- Server kiểm quyền rồi cấp token vào phòng, chỉ cho đúng phòng đó, hạn ngắn. Khóa bí mật của máy chủ media không ra trình duyệt.
- Xóa thành viên khỏi Hub cũng gọi máy chủ media để ngắt người đó khỏi phòng đang họp của Hub.
- Chat, trang trình chiếu và biểu cảm đi qua kênh riêng của cuộc họp; chat được lưu qua API.
- Bảng: thay đổi truyền theo Yjs, server kiểm quyền ghi khi nhận, lưu `board_updates` và gộp thành snapshot. Cách truyền (Supabase Realtime hay dịch vụ riêng) đo và chốt ở đầu Đợt 15.
- Ghi hình (Đợt 17) chỉ bắt đầu khi mọi người trong phòng đã đồng ý; người vào sau phải đồng ý trước khi vào.

# 18. Focus Timer, thống kê, offline

- Timer: giờ của server là chuẩn; trình duyệt chỉ hiển thị. Đếm ngược dừng đúng đích dù máy ngủ. Lệnh từ thiết bị cũ nhận 409.
- Dừng phiên gắn task sẽ trừ `remaining_min` trong cùng transaction, và lưu `applied_min` để sửa hoặc xóa thì cộng trả đúng.
- Thống kê tính bằng SQL theo múi giờ người dùng; phiên qua nửa đêm chia đúng ngày.
- Offline (Đợt 17): chỉ task cá nhân, checklist và phiên nháp. Mọi lệnh Hub, biểu quyết, timer, áp dụng đề xuất, tải file đều cần mạng. Không lưu điểm và file riêng trên máy.

# 19. Bảo mật

| Rủi ro | Biện pháp và cách thử |
|---|---|
| Xem dữ liệu người khác | Quyền ở server và RLS; test chéo người dùng và Hub cho mọi route, file, tín hiệu |
| Dùng `created_by` để nâng quyền | Không policy hay service nào đọc cột này để cấp quyền; test người tạo và thành viên có kết quả giống nhau |
| Gian lận biểu quyết | Danh sách ballot chốt lúc mở, khóa khi kiểm phiếu, một phiếu mỗi người; test hai phiếu quyết định đến cùng lúc |
| Tự tạo tài khoản | Đăng ký tắt cả trong app lẫn Supabase Auth. Product Owner tạo tài khoản và đặt lại mật khẩu bằng lệnh trên máy; mật khẩu tạm chỉ in ra một lần |
| Đổi mật khẩu | Phải nhập đúng mật khẩu hiện tại, có giới hạn số lần; đổi xong thì các thiết bị khác bị đăng xuất |
| Dò mã mời hoặc link | 128 bit, lưu HMAC, giới hạn theo tài khoản và IP, câu trả lời giống nhau |
| Mật khẩu link | Băm bằng scrypt có muối; khóa tạm sau nhiều lần sai |
| File độc | Kho riêng tư, kiểm định dạng thật, quét, không chạy nội dung tải lên |
| Thoát khỏi thư mục chia sẻ | Mỗi lần mở kiểm lại quan hệ cha con ở server |
| XSS, CSRF | CSP, làm sạch nội dung người dùng, cookie SameSite, kiểm Origin |
| Hàm database quyền cao | search_path cố định, không SQL động, không nhận user id, vai trò NOLOGIN hẹp |
| Lộ bí mật | Khóa chỉ ở server; log không chứa token, điểm, nội dung |

Lưu trữ (đề xuất): thùng rác và Hub đã xóa 30 ngày; nhật ký Hub theo vòng đời Hub; khóa idempotency 14 ngày. Xóa tài khoản xóa dữ liệu cá nhân; nội dung trong Hub ở lại và bỏ tên tác giả.

# 20. Triển khai

| Môi trường | Thiết lập |
|---|---|
| Máy phát triển | Next.js và Supabase chạy trong Docker, chỉ mở cổng `127.0.0.1`; khởi động bằng `npm run db:start` |
| Staging | Tách riêng Auth, database và kho file; chỉ dùng dữ liệu giả |
| Production | Hosting cho Next.js, Supabase quản lý, HTTPS. Chốt trước Đợt 13 |

- Thứ tự kiểm tra: typecheck → unit → migration từ số không → integration và RLS → e2e → build.
- Đổi cột theo hai bước: thêm mới và chạy song song trước, xóa cột cũ ở bản sau. Sao lưu trước khi migration.
- Thử khôi phục từ bản sao lưu trước khi ra mắt, gồm cả database và file.

# 21. Kiểm thử

| Phạm vi | Phải chứng minh |
|---|---|
| Hub | Mọi thành viên có cùng quyền; không ai sửa tiến độ người khác; mất quyền ngay khi rời |
| Biểu quyết | Hub 1, 2, 3, 5 người; hòa phiếu; hết hạn; người rời giữa chừng; hai phiếu đồng thời; người bị xóa thử vào lại |
| Drive | Thư mục vòng; link tới thư mục con; thu hồi; file chưa quét; tắt chính sách Hub; đường dẫn đoán mò |
| Dynamic Scheduling | Với dữ liệu ngẫu nhiên có hạt giống: không chồng lịch, không vượt giới hạn, không đổi deadline, tổng phút xếp cộng phút thiếu bằng phút cần. Cùng đầu vào cho cùng đầu ra. Đổi giờ mùa |
| Áp dụng, hoàn tác | Đề xuất cũ; áp dụng hai lần; hoàn tác khi một phiên đã sửa hoặc chỗ cũ đã có việc |
| Study Planner | Ví dụ PRD 9.1; không ôn trước khi học; điều kiện học trước; thiếu giờ; một ngày; một chủ đề; Rebalance giữ phần đã học |
| Guide | Mọi target tồn tại; không kẹt khi thiếu quyền; không ghi dữ liệu |
| Meet, Board | Token sai phòng; Host rời; hai người vẽ khi một người mất mạng; xác nhận việc hai lần |
| Hiệu năng | SYS-02, SYS-05, SYS-10 trong PRD |

# 22. Quyết định còn mở

| Trước | Cần chốt |
|---|---|
| Đợt 6 | Công cụ quét virus; dung lượng mỗi người và mỗi Hub |
| Đợt 13 | Nơi chạy web, vùng đặt dữ liệu, gói Supabase, lịch sao lưu |
| Đợt 15 | Giấy phép Excalidraw; cách truyền Yjs |

Tài liệu tham chiếu: PRD v2.0; thiết kế đợt 1; [PostgreSQL Row Security](https://www.postgresql.org/docs/current/ddl-rowsecurity.html); [Supabase RLS](https://supabase.com/docs/guides/database/postgres/row-level-security); [Supabase Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization); [Supabase Storage Access Control](https://supabase.com/docs/guides/storage/security/access-control).
