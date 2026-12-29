# Chuyển động: học từ skill apple-design

Nguồn: https://www.ui-skills.com/skills/emilkowalski/apple-design (Product Owner gửi 25/12/2026). Đây là phần áp dụng cho StudyOS, viết lại
ngắn gọn; không cài gói nào. Khi khác nhau thì thứ tự là: spec giao diện mới, luật kính trong `CLAUDE.md`, năm file prompt, rồi tới trang này.

## Luật áp dụng
1. **Phản hồi ngay khi chạm xuống**, không đợi nhả tay. Mọi nút, thẻ, dòng bấm được đều có trạng thái nhấn.
2. **Kéo thì dính tay**, giữ đúng điểm đã nắm. Qua giới hạn thì nặng dần, không dừng cứng.
3. **Ngắt được giữa chừng.** Chuyển động mới bắt đầu từ vị trí đang thấy trên màn hình, không từ vị trí đích. Không khóa thao tác khi đang chạy.
4. **Thả tay thì đi tiếp theo đà.** Đóng hay trở lại tùy điểm mà cú vuốt đang hướng tới, không chỉ tùy khoảng cách đã kéo.
5. **Nảy chỉ khi có đà.** Vuốt, ném, thả thì được nảy nhẹ; menu, hộp thoại tự hiện ra thì không.
6. **Vào đường nào ra đường đó**, và mọc ra từ nút đã mở nó.
7. **Giảm chuyển động không phải là tắt phản hồi**: đổi trượt và phóng thành mờ dần ngắn.
8. Chỉ chuyển động `transform`, `translate`, `scale`, `opacity`. Đo rồi mới thêm `will-change`.
9. Chữ lớn thì khoảng cách chữ hơi âm và dòng sát; chữ nhỏ thì không siết.

Không theo: phông hệ thống (StudyOS có phông riêng), rung và âm thanh (trừ âm báo hết giờ học ở Đợt 10).

## So với app ngày 25/12
| Luật | Hiện tại | Cần làm |
|---|---|---|
| 1 | Đạt: nút kính co lại khi nhấn, thẻ và dòng (`.flat-button`) tối đi và thu nhẹ (`controls.css`) | Giữ |
| 2 | Đạt: tấm trượt dính tay, kéo lên thì nặng dần, bắt lại được khi đang chạy (`sheetDrag.ts`) | Giữ |
| 3, 4 | Đạt: công tắc tính cả cú hất tay; thẻ thả ra trượt về chỗ (`DragCards`); vuốt nhanh là đóng, đi tiếp từ đúng chỗ thả tay với tốc độ của ngón tay; kéo xa rồi hất lên thì không đóng | Giữ |
| 5 | Đạt: menu, tab, nút dùng lò xo không nảy (`--spring-calm`); chỉ tấm trượt bị ném mới nảy | Giữ |
| 6 | Đạt: menu, popover, tấm trượt, chuyển trang | Giữ |
| 7 | Đạt với hộp thoại, menu, tấm trượt, ngăn bên: mờ dần tại chỗ (`overlay.css`). Toast vẫn hiện ngay | Giữ |
| 8 | Phần lớn đạt; vạch chọn của `Segmented` chạy bằng `left`/`right` | Đo ở bước tối ưu |
| 9 | Đạt: 18, 20, 24 px và số lớn đều siết theo cỡ (`globals.css`) | Giữ |
| Vật liệu, trợ năng | Đạt: kính theo tầng, giảm chuyển động, giảm trong suốt, tăng tương phản | Giữ |
| Cỡ chữ của người dùng | Nhiều chữ đặt bằng px (`text-[13px]`), không lớn theo cài đặt cỡ chữ của trình duyệt | Đổi sang rem ở bước tối ưu, sau khi ghép các nhánh |
| 3 | Menu mở lại khi đang đóng thì chạy lại từ đầu, vì Radix đợi `@keyframes` | Xem ở bước tối ưu |
