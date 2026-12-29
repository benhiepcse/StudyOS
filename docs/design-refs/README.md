# Yêu cầu giao diện gốc của Product Owner

Năm file prompt do Product Owner gửi, đối chiếu lại ngày 23/12/2026. Đọc file này trước khi làm bất kỳ màn hình hay
component nào. Quyết định khi các file mâu thuẫn nhau: `docs/superpowers/specs/2026-12-23-studyos-dot-1-design.md`, mục 6. Nền và
thanh điều hướng theo `docs/superpowers/specs/2026-12-24-giao-dien-moi-design.md` (24/12/2026), thay cho phần tương ứng ở đây.

| File gốc | Bản trong dự án | Yêu cầu | Làm ở |
|---|---|---|---|
| `signin.txt` | `signin.txt` (giống hệt) | Thẻ đăng nhập #062: nút co thành vòng xoay rồi dấu tích, sai thì lắc, mắt hiện mật khẩu, báo Caps Lock, màn hình chào; vòng focus phát sáng. Nền cực quang đã thay bằng nền quả cầu rõ (`Spheres vivid`) | Đợt 2, Task 6; nền: giao diện mới |
| `dashboard.txt` | `dashboard.txt` (giống hệt) | Thanh bên #040. Đã bỏ: `TopBar` thay thế, chỉ giữ ý viên chọn trượt | Giao diện mới, `src/shared/ui/shell` |
| `layout.txt` | `layout.txt` (giống hệt) | Header dính trên (nay là thanh nổi 60 px, tiêu đề trang nằm dưới thanh), hàng chỉ số có sparkline, lưới 12 cột, donut, biểu đồ, dòng thời gian | Header: giao diện mới. Dashboard: Đợt 4. Biểu đồ: Đợt 10 |
| `color.txt` | `color.txt` (giống hệt) | Bảng màu StudyOS, 12 màu module, sáng/tối, WCAG 2.2 AA | Đợt 1, `src/shared/ui/tokens.css` |
| `liquid.txt` (25.841 dòng) | `liquid-brief.md` (mục 1–14) và `meniscus-components.md` (đủ 31 loại component; bỏ phần lặp) | Mọi màn hình là liquid glass; sáu vật liệu; `/ui-playground` chỉnh được | Mọi đợt |

## Tên gọi trong `liquid.txt`

| Mục | Dựng từ đặc tả | Làm ở |
|---|---|---|
| 15 Collapsible Glass Sidebar | sidebar | Đã bỏ ngày 24/12/2026, thay bằng mục 16 |
| 16 Glass Top Navigation Bar | navigation-bar | Xong: `TopBar.tsx` |
| 17 Floating Bottom Navigation | tab-bar | Xong: `TabBar.tsx` |
| 18 Animated Tabs | tabs | Xong: `Tabs` trong `Segmented.tsx` |
| 19 Switcher, 20 Workspace Switcher | menu | Xong: nút Chuyển nhóm trong `HubPage.tsx` |
| 21 Global Command Palette | dialog + search-field | Xong: nút Tìm nhanh hoặc Ctrl+K |

## Còn thiếu so với `liquid.txt`

Chưa có trong Task 3. Mỗi component được làm cùng màn hình đầu tiên dùng nó và phải thêm vào `/ui-playground`.

| Thiếu | Làm ở |
|---|---|
| Tán sắc nhẹ ở mép kính, phản sáng theo tương tác, token gom độ dày, tán sắc, hướng sáng, thời lượng và lò xo | Đã làm ở Task 3b (commit 4caff2d); giới hạn ghi ở spec 6.2 |
| Spinner, Alert dạng khối riêng (đang dùng trạng thái chờ của nút và dòng báo lỗi trong form) | Khi có màn hình cần |
| Accordion | Xong ở Đợt 11 dưới dạng hàng ngày trong tuần: `DayHours` trong `src/modules/scheduling/ui/HoursForm.tsx`. Tách thành component chung khi có chỗ thứ hai cần |
| Data table | Khi có màn hình cần |
| Xem trước lịch đề xuất, so sánh trước và sau | Xong ở Đợt 11: `PlanSheet`, `ChangeList`, `Compare` trong `src/modules/scheduling/ui`; hộp thoại rộng là `Sheet wide` |
| File upload, File manager, Context menu, Breadcrumb, Pagination | Không làm: chỉ Study Drive cần, và đợt đó đã bỏ |
| Hub card | Xong ở Đợt 7: `HubCard`, `VoteCard` trong `src/modules/hubs/ui` |
| Kanban | Đã làm (Đợt 8A): `src/modules/hub-tasks/ui/Board.tsx`, `Plan.tsx`, `TaskPanel.tsx`; kéo thả bằng `@dnd-kit/core` trong `DragCards.tsx` |
| Timeline | Đợt 8 |
| Bảng điểm, Goal tracker | Xong ở Đợt 9: `PartRows`, `Prediction` trong `src/modules/grades/ui`; `GoalCard`, `GoalTasks` trong `src/modules/goals/ui` |
| Progress ring (`src/modules/focus/ui/Ring.tsx`), Focus timer (`src/modules/focus/ui/`), biểu đồ cột (`src/modules/insights/ui/HoursChart.tsx`) | Đợt 10, đã có |
| Slider, Heatmap | Chưa màn hình nào cần |

## Chủ ý khác file gốc

- Không làm AI Chat và AI Assistant: Product Owner đã giới hạn AI ở Dynamic Scheduling và Study Planner.
- Đăng nhập không có link đăng ký: Product Owner cấp tài khoản, người dùng tự đổi mật khẩu sau.
- Đăng nhập không hiện "còn N lần thử", vì Supabase không trả con số này.
- Dashboard không có đánh giá sao, doanh thu hay banner quảng cáo.
- Hàng, chữ và số liệu nằm phẳng trên kính, theo luật "không méo chữ và dữ liệu" của chính `liquid.txt`.
- Không dùng skill `Playful-Design/liquid-glass-skill`: Product Owner chọn chỉ dùng đặc tả Meniscus (23/12/2026).

## Nâng cấp giao diện không gian (25/12/2026)

`nang-cap-khong-gian.md` là prompt mới nhất về hình ảnh và thắng các file cũ khi mâu thuẫn. Cách đã làm:

| Yêu cầu | Cách làm |
|---|---|
| Nền 3D | Cảnh kính dò tia, vẽ sẵn thành ảnh bằng `scripts/backdrop/render.mjs` (không thêm thư viện, lúc chạy không tốn card đồ họa). Giữa trang yên tĩnh, vật thể ở rìa |
| Sáu lớp chiều sâu | `--elevation-2` đến `--elevation-5` trong `tokens.css`: bóng tiếp xúc, bóng theo hướng sáng, bóng môi trường |
| Vật liệu | Kính (`Glass`), gel (`.gel`), lõm (`.recess`), ô biểu tượng (`.tile`), thanh dữ liệu (`.bar`), thẻ màu môn (`.tinted-card`) |
| Ánh sáng | Một nguồn chính ở trên bên trái: `--glass-sheen`, `--glass-shade`, viền mảnh dần ở hai cạnh bên |
| Mức đồ họa | Ba mức chuyển động có sẵn trong Cài đặt; mức Tắt là ảnh tĩnh. Không có WebGL nên không cần tự hạ mức |
| Không làm | Nghiêng thẻ 3D, hạt bay, bloom: gây rối mắt, chủ dự án đã phản ánh ngày 24/12 |
