# Giới hạn trình duyệt

## Mặt kính

| Trình duyệt | Hiển thị |
|---|---|
| Chrome, Edge và trình duyệt nhân Chromium khác | Đủ hiệu ứng: nền phía sau cong ở viền kính |
| Safari, Firefox | Kính mờ, không cong. Chức năng như nhau |

Lý do: chỉ Chromium cho phép bẻ cong phần trang nằm sau một khối. Góc bo kiểu squircle cũng cần trình duyệt hỗ trợ
`corner-shape`; nơi khác là góc bo tròn thường.

App theo các cài đặt của hệ thống: giảm chuyển động, giảm độ trong suốt, tăng tương phản và bảng màu tương phản cao.

Đã thử bằng Firefox và WebKit của Playwright, ở 360 và 1440 px, sáng và tối: mọi màn hình mở được, không tràn ngang, chữ
trên các thanh kính đủ tương phản, thêm nhanh lưu được, bỏ phiếu trong nhóm được. Các thao tác khác mới thử trên Chromium.

## Đồng bộ

Thay đổi được báo sang thiết bị khác qua WebSocket. Mạng chặn WebSocket thì app vẫn kiểm tra mỗi phút, khi mạng có lại
và khi quay lại tab.

## Chưa kiểm chứng

- iPhone và iPad thật. WebKit của Playwright trên Windows gần giống Safari nhưng không phải Safari.
- Thao tác chạm trên điện thoại thật, trình đọc màn hình, chế độ tương phản cao thật của Windows.
- Tốc độ và độ trễ đồng bộ khi chạy trên mạng. Số đo hiện có là trên một máy.
- Sao lưu và khôi phục dữ liệu.
- Supabase trên cloud: đổi mật khẩu, gửi thư khôi phục, kênh đồng bộ.
