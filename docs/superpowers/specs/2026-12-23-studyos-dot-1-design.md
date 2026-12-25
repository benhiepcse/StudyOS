# StudyOS đợt 1: Thiết kế

Ngày 23/12/2026. Trạng thái: đã duyệt ngày 23/12/2026; mục 5 và 6 cập nhật sau đó, chờ duyệt cùng kế hoạch triển khai.
Nguồn: PRD v1.0, SDD v1.0 và các điểm đã đồng ý trong trao đổi. Chỗ nào tài liệu này khác PRD/SDD thì tài liệu này thắng; phần còn lại giữ nguyên.

## 1. Mục đích

Một web app để sinh viên và nhóm học nhỏ gom việc cá nhân và việc nhóm vào một lịch. Bản đầu phục vụ dùng thật hằng ngày trong nhóm nhỏ, chưa ra mắt đại trà (đây là cách hiểu của tôi, chưa bị phản đối).

**Đợt 1 đạt khi:** một người nhập xong thời khóa biểu cả học kỳ trong vài phút, ghi và hoàn thành việc hằng ngày, và thấy cùng dữ liệu trên máy tính, iPad, điện thoại.

**Hỏng dù chạy đúng kỹ thuật nếu:** phải nhập tay từng buổi học, tick xong một việc nhỏ mất hơn một thao tác, hoặc lịch tự đổi mà người dùng không xác nhận.

## 2. Phạm vi

| Có trong đợt 1 | Để đợt sau |
|---|---|
| Đăng nhập, hồ sơ, múi giờ (PL-01) | Hub, giao việc, yêu cầu đổi deadline: đợt 2 |
| Học kỳ, môn, chủ đề (PW-05) | Focus Timer, điểm, mục tiêu, thông báo: đợt 3 |
| Inbox, task, checklist (PW-02) | AI xếp lịch, giờ rảnh/bận: đợt 4 |
| Today, Week, phiên làm việc (PW-03) | Kiểm thử pilot: đợt 5 |
| Calendar Day/Week/Month/Agenda (PW-04) | Task lặp lại, offline, Web Push: sau MVP |
| **Lịch học lặp hằng tuần (mới)** | |
| Tài liệu cá nhân (PW-06) | |
| Dashboard cơ bản (PW-01) | Ô "giờ học" và "Hub" trên Dashboard hiện khi có đợt 2 và 3 |

## 3. Năm lỗ hổng và cách vá

### 3.1 Lịch học lặp hằng tuần (đợt 1)

Lưu **một quy tắc lặp**, tính ra từng buổi khi đọc. Không sinh sẵn hàng chục bản ghi.

`event_series`: `id, user_id, subject_id?, kind (class/other), title, weekday (0–6), local_start TIME, local_end TIME, timezone, start_date, end_date, interval_weeks (≥1), location?, notes?` cùng các cột chung `version, created_at, updated_at, deleted_at`.
Ràng buộc: `local_end > local_start`, `end_date ≥ start_date`, FK ghép `(subject_id, user_id)`.

`event_series_exceptions`: PK `(series_id, occurrence_date)`, `user_id, action (cancelled/moved), start_at?, end_at?, location?`. `moved` bắt buộc có giờ mới.

Quy tắc:
- Môn học hai buổi mỗi tuần là hai quy tắc. Form nhập cho phép thêm nhiều buổi cùng lúc.
- Giờ lưu theo giờ địa phương kèm múi giờ, nên không lệch khi đổi giờ mùa.
- `interval_weeks = 2` cho lịch cách tuần, tính từ `start_date`.
- Khi sửa, hỏi phạm vi: **chỉ buổi này** (ghi ngoại lệ), **từ buổi này trở đi** (kết thúc quy tắc cũ, tạo quy tắc mới) hoặc **tất cả**.
- Mỗi buổi có khóa ổn định `series:{id}:{ngày gốc}`. Dời buổi không làm đổi khóa.
- Buổi học là lịch cố định: AI ở đợt 4 không được dời hay xếp đè.
- Khi đọc một khoảng ngày, phải lấy cả buổi được dời từ ngoài vào trong khoảng đó.
- Trùng lịch thì cảnh báo, không chặn lưu.
- Đổi thứ trong tuần: mỗi buổi chuyển sang thứ mới trong đúng tuần của nó (tuần theo hồ sơ), để không mất buổi và không lệch nhịp cách tuần. Ngày đầu và ngày cuối của quy tắc dời theo buổi đầu và buổi cuối, nên số buổi giữ nguyên; ngày nào người dùng tự nhập trong lần sửa đó thì là giới hạn. Ngoại lệ của các buổi đó bị bỏ, và app báo số bị bỏ.
- Quy tắc giữ múi giờ lúc tạo, kể cả khi hồ sơ đổi múi giờ. Giới hạn: mỗi buổi 12 giờ, cách nhau 1–4 tuần, kéo dài 366 ngày, 20 buổi mỗi lần lưu.
- Phiên làm việc trùng sự kiện hoặc buổi học mang `conflict: OVERLAP`, tính lúc đọc. Vừa trùng vừa quá hạn thì báo `DEADLINE_MOVED`.

API: `GET/POST /event-series`, `PATCH/DELETE /event-series/{id}` (kèm `scope`, `occurrence_date`). `GET /calendar` trả buổi học chung với các mục khác.

### 3.2 Thời lượng còn lại (cột ở đợt 1, trừ tự động ở đợt 3)

`remaining_min` là số người dùng luôn sửa được. Nó chỉ đổi theo các luật sau:

| Sự kiện | Kết quả |
|---|---|
| Đặt ước lượng lần đầu | còn lại = ước lượng |
| Sửa ước lượng | còn lại = max(0, còn lại + chênh lệch) |
| Kết thúc phiên Focus gắn với task | còn lại = max(0, còn lại − số phút học thật) |
| Sửa hoặc xóa phiên đã ghi | cộng trả đúng số phút đã trừ, rồi trừ số mới |
| Sửa tay | lấy đúng số người dùng nhập |

- Phiên Focus lưu `applied_min`, là số phút đã trừ thật. Việc trừ nằm trong cùng transaction với lệnh Stop, nên gửi lại hoặc bấm từ hai thiết bị không trừ hai lần.
- Còn lại bằng 0 **không** có nghĩa là xong. App hỏi "Xong chưa, hay cần thêm giờ?".
- Tiến độ phần trăm và thời lượng còn lại độc lập, không suy ra lẫn nhau.
- **Chưa có ước lượng:** cả hai cột cùng NULL (ràng buộc ở database). AI không đoán. Task vào danh sách "chưa xếp" với lý do `NEEDS_ESTIMATE` và các nút 15, 30, 60, 120 phút. Những task khác vẫn được xếp bình thường.
- **Riêng tư:** với task Hub, thời lượng còn lại chỉ người được giao nhìn thấy. Nếu không, cả nhóm có thể suy ra giờ học riêng của họ.

### 3.3 Đánh dấu xong ngay (đợt 1)

Thay BR-06:

| Từ | Được sang |
|---|---|
| To Do | In Progress, Blocked, Completed |
| In Progress | To Do, Blocked, Completed |
| Blocked | To Do, In Progress, Completed |
| Completed | mở lại |

- Tick một lần là xong, có nút Hoàn tác. `completed_at` lấy giờ server.
- Hoàn thành không ghi đè tiến độ và thời lượng còn lại, chỉ hiển thị là 100%. Nhờ vậy bỏ tick trả lại đúng số cũ: tiến độ > 0 về In Progress, bằng 0 về To Do.
- Phiên làm việc tương lai của task đã xong được ẩn và không chiếm chỗ. Bỏ tick thì hiện lại.
  Nếu giờ cũ đã có phiên khác thì phiên kia giữ nguyên, còn phiên cũ hiện với `displaced: true`, không chiếm chỗ, cho đến khi người dùng đặt giờ cho nó. Phiên đã bắt đầu là lịch sử, tick hay bỏ tick không đổi gì.
- Xóa task thì mọi phiên của nó bị xóa mềm theo.
- Task cá nhân mở lại không cần lý do. Task Hub vẫn cần quyền, lý do và ghi log.
- Đợt 2: task Hub bật duyệt thì tick chuyển sang In Review thay vì Completed.

### 3.4 Yêu cầu đổi deadline (đợt 2)

> **Đã bỏ** theo PRD v2.0: mọi thành viên Hub đổi được hạn, có thông báo, nhật ký và khôi phục.

`deadline_change_requests`: `id, task_id, hub_id, requested_by, base_due_at, proposed_due_at, reason, state (pending/approved/rejected/withdrawn/superseded), decided_by?, decided_at?, decision_note?, version`.
Mỗi người tối đa một yêu cầu đang chờ cho mỗi task.

| API | Ai được gọi |
|---|---|
| `GET/POST /tasks/{id}/deadline-requests` | Xem: Owner, Admin, người gửi. Gửi: người đang được giao |
| `POST /deadline-requests/{id}/approve` hoặc `/reject` | Owner, Admin |
| `POST /deadline-requests/{id}/withdraw` | Người gửi |

- Duyệt dùng chung lệnh đổi deadline có sẵn, trong một transaction, có ghi log và thông báo.
- Nếu deadline hiện tại khác `base_due_at` thì yêu cầu thành `superseded`, không áp dụng.
- Owner tự đổi deadline, task hoàn thành hoặc người gửi rời Hub cũng làm yêu cầu đang chờ thành `superseded`.

### 3.5 Đồng bộ và tác vụ nền (nền móng ở đợt 1)

Tách hai nhu cầu, không cần server chạy liên tục:

1. **Đồng bộ ≤ 3 giây:** transaction tăng `sync_rev` đồng thời gọi `realtime.send()` của Supabase để gửi `{sync_rev}` vào kênh riêng của người dùng. Tín hiệu không chứa nội dung task. Client nhận xong thì tải lại phần đang xem.
2. **Lưới an toàn:** client tải lại khi có mạng trở lại, khi mở lại tab, và mỗi 60 giây lúc đang mở. Mất tín hiệu thì chậm hơn, không mất dữ liệu.
3. **Việc theo lịch** (nhắc hạn ở đợt 3, lập kế hoạch ở đợt 4): Supabase Cron gọi một endpoint nội bộ có khóa bí mật mỗi phút. Endpoint nhận việc từ bảng `jobs` bằng `SKIP LOCKED`, làm theo lô nhỏ và chạy lại được. Đợt 1 chưa cần bảng này.

`realtime.send()` chỉ được gọi qua một hàm database có quyền hẹp. Lỗi gửi tín hiệu không được làm hỏng lệnh lưu.
Cần thử thật ở đợt 1: tài liệu Supabase không nói rõ tín hiệu có bị giữ đến lúc commit hay không. Nếu đến sớm, client có thể đọc phải bản cũ, nên client so `sync_rev` và đọc lại khi bản nhận được còn cũ hơn tín hiệu.

Chỉ thêm worker riêng khi đo thấy dưới 95% thay đổi đến trong 3 giây.

## 4. Các hướng đã cân nhắc

| Vấn đề | Đã chọn | Đã loại |
|---|---|---|
| Lịch lặp | Quy tắc + ngoại lệ | Sinh sẵn từng buổi: sửa cả kỳ phải cập nhật hàng loạt. Chuẩn RRULE đầy đủ: quá rộng so với thời khóa biểu |
| Thời lượng còn lại | Trừ dần, sửa được | Tính lại từ mọi phiên: xóa mất số người dùng tự sửa |
| Đồng bộ | Database gửi tín hiệu | Worker chạy liên tục: thêm một nơi phải trả tiền và trông coi. Chỉ hỏi định kỳ: 3 giây một lần là quá tốn |
| Cách làm | 5 đợt, xong từng đợt | Làm hết rồi mới dùng: 11–16 tuần mới biết sai |

## 5. Kỹ thuật

- Next.js, TypeScript, Tailwind CSS, shadcn/ui, Supabase (PostgreSQL, Auth, Storage, Realtime). Cấu trúc thư mục theo SDD mục 3.
- Migration nằm trong `supabase/migrations/` để dùng được công cụ của Supabase.
- Trình duyệt chỉ gọi REST `/api/v1`, không đọc bảng trực tiếp. Quyền kiểm tra ở server và bằng RLS trong database, từ migration đầu tiên.
- Mọi lệnh sửa kèm `version`; bản cũ nhận 409 và người dùng thấy cảnh báo, không ghi đè âm thầm.
  **Ngoại lệ:** lệnh checklist không kèm `version`, để tick nhanh nhiều mục không tự gây xung đột. Hai nơi cùng đổi tên một mục thì lần đổi tên đến sau thắng.
- Đăng nhập bằng email và mật khẩu. Không có đăng ký và không có Google: Product Owner tạo và cấp tài khoản, người dùng tự đổi mật khẩu sau (quyết định 23/12/2026).
- Tài liệu: file riêng tư, tối đa 25 MB; PDF, Word, PowerPoint, ảnh hoặc link. Kiểm tra định dạng thật của file. Chưa có quét virus ở đợt 1, vì chỉ chủ file tải được; phải có trước khi mở chia sẻ ở đợt 2.

## 6. Giao diện

Cập nhật ngày 23/12/2026 từ năm file `signin`, `liquid`, `color`, `layout`, `dashboard`. Phần này thay quyết định cũ "kính chỉ dùng cho phần nổi".

### 6.1 Chỗ các file mâu thuẫn và cách chọn

| Vấn đề | Chọn | Lý do |
|---|---|---|
| Màu chính: tím `#6C3CFF`, indigo `#4F46E5`, đỏ `#EF4444`, xanh `#2B6BFF` | **Tím `#6C3CFF`** (sáng), `#A78BFA` (tối) | Cả `color` lẫn phần StudyOS trong `liquid` đều chỉ định. Đỏ dành cho quá hạn |
| Sidebar: navy 280, trắng 256, rail 76–200, kính 240–300 | **Kính mờ, thu gọn 76, mở rộng 248** | Chuyển động lấy từ rail #040, chất liệu lấy từ đặc tả sidebar |
| Font: sáu bộ | **Plus Jakarta Sans** (tiêu đề, số) và **Inter** (nội dung) | Theo `layout`; cả hai phải nạp bộ ký tự tiếng Việt |
| Đăng nhập: thẻ #062, bản glassmorphism aqua/magenta | Cấu trúc và chuyển động #062, thẻ kính trên nền cực quang, đổi sang màu StudyOS | Giữ một nhận diện |
| "Mọi thành phần đều là kính" và "danh sách, badge phải phẳng, không kính trong kính" | **Mọi màn hình và khung chứa là kính; hàng, chữ, số liệu nằm phẳng trên kính** | Chính tài liệu StudyOS cũng cấm làm méo chữ và dữ liệu. Tối đa khoảng 15 mặt kính trên màn hình cùng lúc |
| Nhãn 10–11 px viết hoa | 12 px | Dễ đọc trên điện thoại |

### 6.2 Vật liệu

| Tên | Dùng cho | Profile | Blur |
|---|---|---|---|
| clear | nút phụ, nút icon | bevel hoặc convex | 1 |
| frosted | sidebar, form, danh sách dài | bevel | 14 |
| tinted | thẻ theo module | bevel | 3 |
| elevated | hộp thoại, sheet, menu, toast | bevel | 12 |
| interactive | con trượt, viên chọn đang di chuyển | bevel | 1 |
| dense | lịch, bảng nhiều chữ | bevel | 18 |

Bezel bằng bán kính góc, độ lệch 0,4 × bezel (bevel) hoặc 0,5 × bán kính (convex). Kính luôn nằm trên nền có chi tiết: mỗi màn hình có một nền cực quang nhẹ, nhuộm màu module.

Ngoại lệ của luật không kính trong kính: nút phụ ở chân hộp thoại và popover là kính, theo đặc tả dialog và button của Meniscus. Lớp nổi (elevated) dùng nền đậm hơn frost để giữ độ tương phản, nên thanh chỉnh độ trong gần như không đổi chúng.

Tán sắc chỉ có ở kính nhỏ, cạnh ngắn tối đa 50 px (nút, nút icon, viên chọn, núm gạt); trên thẻ lớn nó làm khung hình chậm đi khoảng 30%. Số quang học nằm ở đầu `materials.ts`; viền, ánh sáng, lò xo và thời lượng nằm ở `tokens.css`.

### 6.3 Màu

- Nền, chữ, viền, trạng thái và 12 màu module: đúng `color.txt`.
- Màu gốc chỉ dùng cho icon, chấm và nền nhạt. Khi làm **chữ**, dùng bản mực đạt 4,5:1:

| Module | Gốc | Mực sáng | Mực tối |
|---|---|---|---|
| Dashboard | `#6C3CFF` | `#6C3CFF` | `#926FFF` |
| Courses | `#3D8BFD` | `#0261EB` | `#3D8BFD` |
| Tasks | `#D97706` | `#A05804` | `#D97706` |
| Calendar | `#0891B2` | `#06738D` | `#0895B7` |
| Focus | `#DB2777` | `#C9226C` | `#E35594` |
| Hub | `#9333EA` | `#9333EA` | `#AE66EF` |
| Analytics | `#059669` | `#047854` | `#059B6C` |
| Documents | `#475569` | `#475569` | `#788AA3` |
| AI | `#4F46E5` | `#4F46E5` | `#827CED` |
| Grades | `#0D9488` | `#0B786E` | `#0D998C` |
| Goals | `#EA580C` | `#B9460A` | `#EA580C` |
| Exams | `#DC2626` | `#CF2121` | `#E45B5B` |
| Quá hạn | `#FF3B4E` | `#D70015` | `#FF3B4E` |
| Cảnh báo | `#FDB821` | `#8E6201` | `#FDB821` |
| Hoàn thành | `#12B886` | `#0C7958` | `#12B886` |

- Nút chính: chữ trắng trên `#6C3CFF`; ở chế độ tối là chữ `#111326` trên `#A78BFA` (chữ trắng chỉ đạt 2,7:1).
- Trạng thái luôn có icon hoặc chữ đi kèm, không chỉ dùng màu.

### 6.4 Bố cục

- **Máy tính (≥ 1024 px):** sidebar kính, header 80 px dính trên cùng (tìm kiếm, sáng/tối, hồ sơ), hàng chỉ số, rồi lưới 12 cột.
- **iPad (768–1023 px):** sidebar thu gọn 76 px, lưới 2 cột.
- **Điện thoại:** thanh tab kính nổi (Hôm nay, Lịch, Task, Khác) và nút Thêm tách riêng; sheet trượt từ dưới.
- Nút **Thêm nhanh** luôn có mặt, lưu vào Inbox chỉ cần tên việc.
- Bo góc thẻ 24, nút dạng viên thuốc. Dashboard chỉ hiện số liệu thật; không có đánh giá sao, doanh thu hay banner quảng cáo như file mẫu.
- Màn hình đăng nhập **không** hiện "còn N lần thử": Supabase không trả con số này, nên app chỉ báo sai mật khẩu hoặc phải chờ.

### 6.5 Ràng buộc

- Safari và Firefox, gồm mọi trình duyệt trên iPhone và iPad, hiện bản kính mờ. Giao diện phải đẹp ở cả hai bản.
- `/ui-playground` hiện mọi thành phần đang có, chỉnh được khúc xạ, độ trong, blur, ánh sáng và sắc độ. Chỉ chạy khi phát triển, không có trong bản production.
- WCAG 2.2 AA; luồng chính dùng được bằng bàn phím và cảm ứng; tôn trọng giảm chuyển động và giảm trong suốt.

## 7. Kiểm thử đợt 1

- Lịch lặp: cách tuần, hủy và dời buổi, dời qua ranh giới khoảng xem, sửa "từ đây trở đi", đổi giờ mùa.
- Task: tick, hoàn tác, mở lại giữ số cũ, mọi chuyển trạng thái, luật thời lượng còn lại.
- Quyền: người A không đọc, sửa hay tải được bất cứ thứ gì của người B, qua API lẫn truy vấn database.
- Đồng bộ: hai thiết bị, mất mạng rồi nối lại, hai bên cùng sửa bản cũ.
- Giao diện ở 360, 768, 1024, 1440 px; UAT-01.

## 8. Để người triển khai quyết

Cách đặt tên component và chi tiết bố cục trong khuôn khổ mục 6.
