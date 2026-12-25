# Task kế tiếp, từ cuối Đợt 1 đến hết Đợt 3

Bổ sung cho `2026-12-23-studyos-dot-1.md`. Nội dung và bài test của Task 6–10 ở kế hoạch đó vẫn giữ; file này chỉ chia nhỏ
và thêm điều đã đổi. Mỗi task: một agent làm, một agent review. Yêu cầu giao diện: `docs/design-refs/README.md`.

## Thứ tự

| Task | Nội dung | Chờ | Nhánh |
|---|---|---|---|
| 3b | Hiệu ứng kính còn thiếu | Task 3 đạt review | dot-1 |
| Đ1 | Review toàn Đợt 1, ghép vào `main` | 3b | dot-1 |
| M | Ghép Đợt 1 vào dot-2, sửa xung đột, chạy lại mọi kiểm thử | Đ1, 6a đạt review | dot-2 |
| 6b | Màn hình đăng nhập, quên và đặt lại mật khẩu | M | dot-2 |
| 7a | Khung app: sidebar, thanh tab, header | 6b | dot-2 |
| 7b | Hỏi đăng nhập lại khi hết phiên; Cài đặt tối thiểu | 7a | dot-2 |
| Đ2 | Review toàn Đợt 2, ghép vào `main` | 7b | dot-2 |
| 8a, 8b | Học kỳ, môn, chủ đề: máy chủ, rồi giao diện | Đ2 | dot-3 |
| 9a, 9b | Task, Inbox, checklist: máy chủ, rồi giao diện | 8a; 9b chờ 8b | dot-3 |
| 10a, 10b | Phiên làm việc và hàm thời gian; Hôm nay, Tuần này | 9a; 10b chờ 9b | dot-3 |

Phần máy chủ của task sau được làm cùng lúc với giao diện của task trước nếu không đụng chung file.

## Task 3b: hiệu ứng kính
- Tán sắc nhẹ: chỉ trong bezel, tắt ở bản kính mờ, chữ và icon không bao giờ bị ảnh hưởng.
- Ánh sáng phản ứng: vệt sáng ở viền dịch nhẹ theo con trỏ trên kính bấm được; không chạy khi giảm chuyển động hoặc trên cảm ứng.
- Nhấn: độ lệch tăng 15% theo đặc tả button. Nếu phải dựng lại bộ lọc làm khựng khung hình thì đo, ghi số và giữ cách hiện tại.
- Token gom một chỗ: độ dày, độ lệch, tán sắc, hướng sáng, thời lượng, lò xo. Thêm thanh chỉnh tán sắc vào playground.
- Server chạy thử chỉ nghe ở `127.0.0.1` (script `dev` và cấu hình Playwright).
- Test: có và không có tán sắc khác nhau ở bezel, giống nhau ở giữa; độ tương phản và giới hạn 15 mặt kính vẫn đạt; đo thời gian khung hình trước và sau.

## Task 6b: màn hình đăng nhập
- Bảng giao tiếp: `task-6a-report.md`. Không có trang đăng ký, không có nút Google.
- Trang quên mật khẩu ghi rõ: mở liên kết trên chính trình duyệt này; email không có hộp thư thật thì nhờ người cấp tài khoản.
- Tải lại cả trang sau khi đăng nhập, đăng xuất, đặt lại mật khẩu.
- Form đổi mật khẩu là component dùng lại, đặt trong Cài đặt ở 7b.

## Task 7a và 7b: khung app
- 7a: `Sidebar`, `TabBar`, `Header`, `PageHeader`, `NAV`; `<Toaster />` gắn trực tiếp dưới `body`, đúng một lần. Mục chưa có màn hình thì không hiện trong `NAV`.
- 7a: đo chi phí đổi cỡ kính khi sidebar mở; đếm mặt kính trên màn hình thật, cả khi có hộp thoại mở.
- 7b: `QueryProvider`, `ReauthDialog`, trang Cài đặt có tên, múi giờ, sáng/tối, đổi mật khẩu, đăng xuất.
- Mỗi lần lưu giữ một `idempotencyKey` và truyền cho `api()`.

## Đợt 3
- Mỗi service so `version` ngay trong câu `UPDATE`, và gọi `app.bump_revision(true)` trước lệnh ghi đổi lịch.
- Component làm cùng màn hình đầu tiên cần: Textarea, ô tìm kiếm, chọn ngày và giờ (hiện dd/MM/yyyy). Thêm vào playground.
- Bỏ câu "CHECK buộc `hub_id IS NULL` đến đợt 2": theo lộ trình mới, giữ ràng buộc này tới Đợt 7.
- Mọi chữ báo lỗi người dùng thấy viết riêng bằng tiếng Việt, không dùng câu mặc định của zod.
