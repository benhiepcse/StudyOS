# Lịch: bỏ hàng Hạn, thay "Chưa xếp lịch" bằng cột "Nhiệm vụ" (26/12/2026)

Theo đề xuất của Product Owner gửi ngày 26/12/2026. Chỉ đổi trang Lịch cá nhân; lịch của Hub giữ nguyên.

## Ngày đang chọn
- Chỉ có một ngày đang chọn: `?day=` trên địa chỉ, không có thì là hôm nay (theo múi giờ hồ sơ). Lịch và cột Nhiệm vụ cùng dùng nó.
- Mũi tên ‹ › trên cột đổi ngày từng ngày; lịch đi theo (sang tuần khác thì lịch sang tuần đó).
- Mũi tên trên lịch đổi ngày theo cách xem (tuần: cùng thứ của tuần sau); cột đi theo. Bấm tiêu đề một ngày: mở chế độ Ngày của ngày đó.
- "Hôm nay" hiện khi ngày đang chọn khác hôm nay. Ở chế độ Tuần, ngày đang chọn được gạch chân nếu không phải hôm nay.

## Ba nhóm (việc cá nhân và phần việc Hub của mình)
- **Quá hạn**: chỉ khi đang xem hôm nay: chưa xong và `dueAt` đã qua (kể cả hạn lúc sáng nay).
- **Hôm nay / ngày đang chọn**: chưa xong, có `dueAt` rơi vào ngày đó hoặc có phiên làm việc (Time Block) trong ngày đó.
- **Đã hoàn thành**: đã xong, và có hạn, có phiên, hoặc được tick (`completedAt`) trong ngày đó. Phần việc Hub không có giờ tick, nên chỉ theo hạn và phiên.
- Task không có hạn và không có phiên trong ngày không hiện ở đây; xem ở trang Task.
- Xếp lịch chỉ tạo Time Block; không đổi `dueAt`, không sao chép task.

## Tiêu chí nghiệm thu
1. Trang Lịch không còn hàng "Hạn" và không còn mục hạn chót ở mọi chế độ xem (Ngày, Tuần, Tháng, Sắp tới); bộ lọc không còn "Hạn chót".
2. Cột "Nhiệm vụ" chia nhóm đúng như trên, không hiện việc của ngày khác không liên quan.
3. Tick: việc sang "Đã hoàn thành", tên gạch ngang, thanh tiến độ và số "x/y nhiệm vụ" đổi theo; bỏ tick thì quay lại.
4. Kéo một việc chưa xong vào lịch tạo đúng một phiên, hạn giữ nguyên. Nút "⋯" có "Xếp lịch" làm được việc đó bằng bàn phím và trên điện thoại.
5. Tên việc không bị cắt; chỉ danh sách cuộn, tiêu đề và thanh tiến độ đứng yên; đọc được ở sáng, tối, 1440 px và 390 px.
