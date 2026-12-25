# Giao diện mới: nền quả cầu, thanh trên, Hub

Yêu cầu của Product Owner ngày 24/12/2026. Bản mẫu chạy được: `/ui-playground/look` (chỉ khi phát triển), thêm `?xem=hub`,
`?xem=board`, `?xem=bieu-tuong`, `?dam=ro`, `?nen=nhe`. Ảnh: `docs/design-refs/images`.
Tài liệu này thay phần thanh bên và phần nền của spec Đợt 1 (mục 6). Luật kính Meniscus giữ nguyên.

## 1. Nền

- `Spheres` thay `Aurora`, đặt một lần ở layout gốc, đứng yên khi cuộn và khi chuyển trang. Chỉ dùng CSS, không Three.js hay WebGL.
- **Nền dịu** cho mọi màn hình làm việc: ba quả cầu nhạt, mờ, nằm ở góc; giữa màn hình trống. Lý do: Product Owner thấy nền rõ
  gây rối mắt giữa chức năng chính và nền.
- **Nền rõ** (sáu quả cầu, ba lớp xa, giữa, gần) chỉ dùng ở trang đăng nhập.
- Sáng là Soft Sunrise, tối là Aurora Night. Mã màu nằm trong `tokens.css`.
- Màu nhấn vẫn là tím StudyOS. Mỗi module chỉ còn màu ở biểu tượng và nhãn, không nhuộm nền nữa.
- Kính đục hơn bảng Meniscus vì nền sáng hơn: thẻ .56 (sáng) và .72 (tối); bảng, lịch, Board .72 và .80. Mức trong nhất của
  người dùng không xuống dưới 92 % các số này.
- Chuyển động có ba mức trong Cài đặt: Tắt (mặc định), Nhẹ, Đầy đủ (thêm lệch nhẹ theo chuột). Đo trên RTX 4060, 1440 px,
  chế độ tối, nền rõ, bản phát triển: đứng yên 84–89 khung hình/giây, chuyển động 65–77, vì kính phải vẽ lại mỗi khung.
  Máy yếu hơn chưa đo. "Giảm chuyển động" của hệ điều hành luôn thắng.

## 2. Thanh điều hướng

- Máy tính: thanh nổi 60 px. Logo, Tổng quan, Hôm nay, Lịch, Task, Môn học, Hub, Tuần, Thêm. Bên phải: tìm nhanh, tạo nhanh,
  thông báo, sáng/tối, tài khoản. Viên tím trượt tới mục đang mở. Nội dung rộng tới 1480 px thay vì 1200 px.
- Thêm: Inbox, rồi Lịch thi, Điểm, Mục tiêu, Kế hoạch học, Focus, Thống kê khi từng màn hình đã có. Cài đặt nằm trong menu tài khoản.
- Dưới 1180 px, Tuần vào Thêm; dưới 900 px, Môn học và Hub cũng vào Thêm.
- Điện thoại: thanh dưới gồm Hôm nay, Lịch, Task, Hub, Thêm; tìm nhanh, thông báo, tài khoản ở trên.
- Không có mục nào dẫn tới màn hình chưa làm. Không có Drive, vì Study Drive đã bỏ.
- Địa chỉ trang, đăng nhập và dữ liệu không đổi. `Sidebar`, `sidebarState` và cookie của nó bị xóa.

## 3. Hub

- Biểu tượng: ảnh nhóm tải lên, hoặc một trong 16 biểu tượng có sẵn với 8 màu. Mọi thành viên đổi được, có ghi vào nhật ký.
  Ảnh được máy chủ nén lại thành 256 × 256 và xóa thông tin ẩn trước khi lưu; chỉ thành viên xem được.
- Đầu trang Hub: biểu tượng, tên, Mời, Thêm task, rồi các mục của Hub. Chỉ hiện mục đã làm xong.
- Tổng quan: sprint hiện tại và ngày còn lại, số task đang làm, chờ xem lại, quá hạn; phần việc từng người (số task đã xong trên
  số được giao, không đoán giờ rảnh vì sẽ lộ lịch riêng); sắp tới; vừa diễn ra.
- Board: bốn cột Cần làm, Đang làm, Chờ xem lại, Xong. Quá hạn là nhãn trên thẻ, không phải cột.
- Bấm một task mở khung bên phải, không rời Board. Trên điện thoại khung chiếm cả bề ngang.
- Phần còn lại theo `2026-12-24-dot-8-design.md`.

## 4. Thứ tự làm

1. Nền, màu kính và thanh trên cho mọi màn hình hiện có; đo lại độ dễ đọc ở cả bốn cỡ màn hình, sáng và tối.
2. Biểu tượng Hub.
3. Màn hình Đợt 8A (Kế hoạch, Board) và Đợt 9 làm trên giao diện mới.

## 5. Khác với bản đề xuất

- Không dùng `Playful-Design/liquid-glass-skill`: Product Owner đã chọn chỉ dùng Meniscus (23/12/2026).
- Ba mức đồ họa Performance, Balanced, Ultra thành ba mức chuyển động, mặc định Tắt.
