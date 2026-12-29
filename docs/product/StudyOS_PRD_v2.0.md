% StudyOS
% Product Requirements Document (PRD)
% Personal Workspace, Team Hub bình đẳng và hai Intelligent Engines

| Thông tin | Chi tiết |
|---|---|
| Phiên bản | 2.0, thay cho PRD v1.0 |
| Ngày | 23/12/2026 |
| Trạng thái | Phạm vi, các điểm vá lỗ hổng và lộ trình 17 đợt đã được Product Owner duyệt ngày 23/12/2026. Bản viết này chờ Product Owner đọc lại |
| Đối tượng | Product Owner, nhóm phát triển, người kiểm thử |
| Nền tảng | Responsive Web App; PWA ở đợt cuối |
| Tài liệu đi kèm | SDD v2.0; thiết kế đợt 1 (giao diện, lịch lặp, thời lượng còn lại) |

> **Thay đổi 24/12/2026:** Product Owner bỏ Đợt 6 (Study Drive, quét virus, chia sẻ bằng link) và dùng Google Drive. Mọi phần nói về Drive và Hub Drive trong tài liệu này không còn hiệu lực.
>
> **Thay đổi 24/12/2026:** Product Owner bỏ Đợt 14 (Study Meet: gọi video, phòng chờ, chat trong phòng họp, ghi hình). Nhóm họp bằng Google Meet hay Zoom; lịch họp trong StudyOS giữ được link phòng. MEET-02, 07, 08 (đặt lịch họp) vẫn còn; các mục MEET khác, VIDEO và SYS-11 không còn hiệu lực. Bảng trắng và biên bản họp không cần phòng họp nên vẫn giữ. Trình chiếu PDF (PRES) dựa vào phòng họp, chờ Product Owner quyết trước Đợt 15.
>
> **Mở rộng 24/12/2026:** Đợt 8 thành không gian làm đồ án (Sprint, Backlog, Board, lịch nhóm, Timeline), Đợt 9 theo mô tả mới về Điểm và Mục tiêu, Đợt 12 thành Learning Plan nhiều cấp. Khi khác các mục dưới đây thì `docs/superpowers/specs/2026-12-24-dot-8-design.md`, `…-dot-9-design.md`, `…-dot-12-design.md` đúng.

# 1. Tổng quan

StudyOS là không gian học tập và làm việc nhóm cho sinh viên và nhóm nhỏ. Người dùng quản lý môn học, nhiệm vụ, lịch, tài liệu, điểm và mục tiêu ở một nơi, cộng tác trong Team Hub bình đẳng, và để hai công cụ xếp lịch đề xuất kế hoạch khả thi.

## 1.1 Thay đổi so với v1.0

| Phần | v1.0 | v2.0 |
|---|---|---|
| Team Hub | Owner, Admin, Member, Viewer | Mọi thành viên ngang quyền; việc hệ trọng phải biểu quyết |
| Đổi deadline nhóm | Member phải gửi yêu cầu | Mọi thành viên đổi được; có thông báo, nhật ký và khôi phục. Bỏ chức năng yêu cầu đổi deadline |
| Tài liệu | Thư viện tài liệu đơn giản | Study Drive: thư mục, xem trước, thùng rác, chia sẻ bằng link |
| Họp và bảng trắng | Ngoài phạm vi | Study Board, Meeting Notes |
| Hướng dẫn | Không có | StudyOS Guide, dẫn từng bước trên giao diện thật |
| AI | Xếp lịch, có thể dùng LLM để giải thích | Hai engine tất định: Dynamic Scheduling và Study Planner. Không chatbot, không LLM |

## 1.2 Giá trị cốt lõi

- **Một nơi duy nhất:** lịch tổng hợp cho việc cá nhân và việc nhóm.
- **Cộng tác bình đẳng:** ai cũng làm được việc chung, mọi thay đổi có dấu vết và khôi phục được.
- **Kế hoạch trung thực:** chỉ đề xuất lịch khả thi, nói rõ khi thiếu giờ, không tự đổi cam kết.
- **Dữ liệu cá nhân là của cá nhân:** bình đẳng trong Hub không mở quyền vào dữ liệu riêng.

## 1.3 Quy ước

- **P0:** bắt buộc cho MVP (Đợt 1 đến 13). **P1:** ngay sau MVP. **P2:** mở rộng.
- "Đợt" là đợt build trong mục 14.
- "Đề xuất" là giá trị mặc định do người viết chọn, Product Owner đổi được.

# 2. Phạm vi và mục tiêu

| Không gian | Phạm vi |
|---|---|
| Personal Workspace | Dashboard, Inbox, môn học, Today/Week, Calendar, thời khóa biểu lặp, lịch thi, điểm, mục tiêu, Focus Timer, thống kê, thông báo |
| Team Hub | Mời, biểu quyết, task nhóm, Kanban, lịch nhóm, Hub Drive, bình luận, nhật ký |
| Study Drive | Kho cá nhân và kho Hub, xem trước, tìm kiếm, thùng rác, chia sẻ theo người hoặc bằng link |
| Họp nhóm | Đặt lịch họp kèm link Google Meet hay Zoom, biên bản |
| Study Board | Bảng trắng nhiều người, mẫu và hình cho sinh viên kỹ thuật |
| StudyOS Guide | Trung tâm hướng dẫn, tìm kiếm, dẫn từng bước |
| Dynamic Scheduling | Xếp lại lịch khi có việc đột xuất, việc trễ hoặc quá tải |
| Study Planner | Lập kế hoạch học môn và ôn thi từ danh sách chủ đề |

## 2.1 Mục tiêu đo lường cho bản thử (đề xuất)

| Chỉ số | Mục tiêu |
|---|---|
| Kích hoạt | ≥ 80% người thử tạo môn, task và lịch đầu tiên trong 24 giờ |
| Dùng kế hoạch | ≥ 50% người thử áp dụng ít nhất một đề xuất lịch hoặc kế hoạch học mỗi tuần |
| Hoàn thành đúng hạn | Đo mức ban đầu rồi theo dõi cải thiện |
| Đồng bộ đúng | 100% kịch bản P0 trong UAT không trùng hoặc mất dữ liệu |

## 2.2 Ngoài phạm vi

- Chatbot, trợ lý hỏi đáp, tạo task bằng câu nói.
- AI đọc hoặc tóm tắt tài liệu, tự tạo quiz và flashcard, chuyển giọng nói thành văn bản, tóm tắt cuộc họp, nhận dạng bảng.
- Huấn luyện hoặc tinh chỉnh mô hình, thu thập dataset, yêu cầu GPU.
- Mạng xã hội, native app riêng, tích hợp điểm trực tiếp với trường, mô phỏng mạch điện.
- Study Music.

Các mục AI ở trên là **tạm loại**. Muốn đưa trở lại phải có quyết định mới của Product Owner.

# 3. Người dùng và quyền hạn

| Vai trò | Quyền |
|---|---|
| Người dùng cá nhân | Toàn quyền trên dữ liệu của mình |
| Thành viên Hub | Ngang quyền với mọi thành viên khác trên tài nguyên chung |
| Hub Creator | Chỉ là thông tin lịch sử "người tạo Hub". Không có thêm quyền |
| Meeting Host, Presenter | Vai trò tạm trong một cuộc họp, hết khi họp xong |
| Người nhận link | Chỉ thấy đúng file hoặc thư mục được chia sẻ, theo quyền của link |

## 3.1 Việc trong Hub

| Hành động | Ai làm được | Bảo vệ |
|---|---|---|
| Mời người, đổi tên và ảnh Hub | Mọi thành viên | Nhật ký |
| Tạo, sửa, giao, xóa task chung | Mọi thành viên | Nhật ký; xóa vào thùng rác 30 ngày |
| Đổi deadline | Mọi thành viên | Lưu giá trị cũ và mới; báo người được giao |
| Cập nhật tiến độ, trạng thái, thời lượng của một assignment | **Chỉ người được giao** | Người khác không sửa hộ được |
| Tạo lịch họp, sự kiện chung, bảng, biên bản | Mọi thành viên | Nhật ký |
| Thêm, sửa, xóa file trong Hub Drive | Mọi thành viên | Thùng rác 30 ngày |
| Xóa vĩnh viễn trước hạn 30 ngày | Không ai | Hệ thống tự dọn khi hết hạn |
| Chia sẻ file Hub ra ngoài | Mọi thành viên, **khi Hub đã bật** | Mặc định tắt; bật hoặc tắt bằng biểu quyết |
| Xóa thành viên khác, xóa Hub, xóa toàn bộ Hub Drive | Không ai tự làm | Biểu quyết |
| Rời Hub | Chính người đó | Không cần ai đồng ý |

## 3.2 Ranh giới riêng tư

| Dữ liệu | Thành viên khác xem được? |
|---|---|
| Task, lịch, Drive, bảng, biên bản của Hub; tiến độ từng assignment | Có |
| Task cá nhân, Personal Drive, điểm, mục tiêu, thống kê học tập | Không |
| Lịch cá nhân, giờ rảnh/bận, time block, kế hoạch học | Không |
| Thời lượng còn lại của assignment | Không, vì từ đó có thể suy ra giờ học riêng |

# 4. User Stories

| ID | Là người dùng, tôi muốn… | FR |
|---|---|---|
| US-01 | xem việc hôm nay và tuần này để chủ động trước hạn | PW-01–04 |
| US-02 | nhập thời khóa biểu cả kỳ một lần | PW-14 |
| US-03 | lưu môn học, lịch thi, điểm và mục tiêu | PW-05, 07, 08, 12 |
| US-04 | đo giờ học và xem thống kê | PW-09, PW-10 |
| US-05 | tạo Hub và mời bạn mà không cần ai làm trưởng nhóm | HB-01–03 |
| US-06 | giao việc và thấy tiến độ từng người | HB-04–08 |
| US-07 | cùng quyết định những việc ảnh hưởng cả nhóm | HB-14 |
| US-08 | gửi một thư mục cho bạn chưa có tài khoản | SHR-01–04 |
| US-09 | làm gấp một việc hôm nay và biết việc nào phải dời | SCH-03, SCH-07 |
| US-10 | có phương án khi bị trễ nhiều việc | SCH-05, SCH-06 |
| US-11 | nhập danh sách chủ đề và nhận kế hoạch học | STP-01–07 |
| US-12 | kế hoạch tự cân lại khi tôi học chậm | STP-09 |
| US-13 | họp, trình chiếu, vẽ bảng ngay trong app | MEET, VIDEO, PRES, BOARD |
| US-14 | biến kết luận cuộc họp thành task | NOTE-04–06 |
| US-15 | được chỉ từng bước khi chưa biết dùng | GUIDE-01–09 |
| US-16 | tiếp tục trên thiết bị khác, không mất dữ liệu | PL-01, SYS-02 |

# 5. Nền tảng và Personal Workspace

| ID | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|
| PL-01 · P0 · Đợt 2 | Đăng nhập, đăng xuất, khôi phục và đổi mật khẩu; tên, múi giờ, cài đặt. Không có đăng ký: Product Owner tạo và cấp tài khoản | Hai thiết bị thấy cùng dữ liệu; không ai tự tạo được tài khoản; người dùng tự đổi mật khẩu lúc nào cũng được, không bị ép; tài khoản khác không truy cập được; lỗi hiển thị rõ |
| PW-01 · P0 · Đợt 4 | Dashboard: việc hôm nay, lịch gần nhất, sắp hạn, quá hạn, giờ học, Hub đang tham gia | 3 task hôm nay, 1 đã xong thì hiện 1/3. Ô chưa có dữ liệu thật thì chưa hiện |
| PW-02 · P0 · Đợt 3 | Task và Inbox: tạo nhanh chỉ cần tên; ưu tiên, hạn, ước lượng, checklist, tiến độ | Tick một lần là xong, có Hoàn tác; bỏ tick trả lại đúng tiến độ cũ |
| PW-03 · P0 · Đợt 3 | Today và Week: xem và dời phiên làm việc | Dời phiên từ thứ Ba sang thứ Tư, deadline không đổi |
| PW-04 · P0 · Đợt 4 | Calendar Ngày, Tuần, Tháng, Agenda; lọc theo môn, Hub | Task Hub hiện đúng ngày hạn, không bị nhân đôi |
| PW-05 · P0 · Đợt 3 | Học kỳ, môn học, chủ đề, màu, ghi chú | Lưu trữ môn không xóa lịch sử học |
| PW-06 | Thay bằng Study Drive (mục 7) | |
| PW-07 · P0 · Đợt 9 | Lịch thi: địa điểm, đếm ngược, khóa mặc định | Engine không dời và không xếp đè lịch thi |
| PW-08 · P0 · Đợt 9 | Điểm thành phần, trọng số, mục tiêu, GPA theo thang người dùng chọn | 8 (40%) và 9 (60%) cho 8,6; điểm chưa có không tính là 0 |
| PW-09 · P0 · Đợt 10 | Focus Timer: đếm ngược, bấm giờ, Pomodoro; gắn task hoặc môn | Học 10 phút, dừng 2, học 5 thì ghi 15 phút; đổi thiết bị không ghi trùng |
| PW-10 · P0 · Đợt 10 | Thống kê ngày và tuần bằng SQL, gồm việc tồn đọng và so sánh với kỳ trước | 2 trên 4 task đúng hạn cho 50%; không có task thì hiện N/A |
| PW-11 · P1 · Đợt 17 | Thói quen, nhật ký, nhìn lại ngày và tuần | Mỗi thói quen check-in một lần mỗi ngày |
| PW-12 · P0 · Đợt 9 | Mục tiêu và cột mốc có trọng số | Xong 1 trên 4 mốc bằng nhau cho 25% |
| PW-13 · P0 · Đợt 7 và 10 | Thông báo trong app. Đợt 7: danh sách, đã đọc. Đợt 10: nhắc hạn, giờ yên lặng | Mỗi sự kiện chỉ báo một lần; giờ yên lặng hoãn nhắc không khẩn |
| PW-14 · P0 · Đợt 4 | Thời khóa biểu lặp hằng tuần hoặc cách tuần; hủy, dời một buổi | Sửa được: chỉ buổi này, từ buổi này trở đi, hoặc tất cả |
| PW-15 · P1 · Đợt 17 | Task lặp lại và mẫu task | Hoàn thành một lần không làm mất các lần sau |

Thông báo có từ Đợt 7 vì biểu quyết và đổi deadline cần báo cho người liên quan ngay khi Hub ra đời.

# 6. Team Hub

| ID | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|
| HB-01 · P0 · Đợt 7 | Tạo nhiều Hub; tên, mô tả, ảnh; danh sách thành viên | Người tạo có quyền đúng bằng thành viên khác |
| HB-02 · P0 · Đợt 7 | Mời bằng mã hoặc link; mỗi lời mời có hạn và thu hồi được | Mã sai, hết hạn hoặc đã thu hồi bị từ chối; gửi lại không tạo thành viên trùng |
| HB-03 · P0 · Đợt 7 | Thành viên ngang quyền; tự rời Hub | Người rời hoặc bị xóa mất quyền ngay |
| HB-04 · P0 · Đợt 8 | Task chung: mô tả, ưu tiên, hạn, ước lượng, nhiều người làm, một người chịu trách nhiệm chính | Mỗi người có phần việc riêng; không giao được cho người ngoài Hub |
| HB-05 · P0 · Đợt 8 | Task Hub hiện trong lịch cá nhân của người được giao | Đổi hạn thì cả hai lịch cùng đổi, vẫn là một task |
| HB-06 · P0 · Đợt 8 | Trạng thái: To Do, In Progress, Blocked, In Review, Completed; quá hạn là cờ tính động | Task trễ có cờ Overdue mà vẫn giữ trạng thái |
| HB-07 · P0 · Đợt 8 | Hub Dashboard, danh sách, Kanban, lọc theo người và trạng thái | Kéo thẻ của người khác bị từ chối, có giải thích |
| HB-08 · P0 · Đợt 8 | Lịch chung và lịch họp | Task riêng tư không xuất hiện trong Hub |
| HB-09 · P1 · Đợt 17 | Bình luận task, nộp kết quả, yêu cầu sửa, duyệt | Người duyệt không phải người làm; trả lại phải có lý do |
| HB-10 · P0 · Đợt 8 | Hub Drive (mục 7) | Người ngoài Hub không tải được kể cả khi có đường dẫn file |
| HB-11 · P1 · Đợt 17 | Cột mốc dự án và thông báo chung | Mốc tính tiến độ từ các task gắn vào |
| HB-12 · P1 · Đợt 17 | Báo cáo tuần, khối lượng việc, Timeline/Gantt | Tính từ assignment, không lộ lịch riêng |
| HB-13 · P0 · Đợt 7 | Nhật ký: ai, làm gì, lúc nào, giá trị cũ và mới | Không ai sửa hoặc xóa được nhật ký |
| HB-14 · P0 · Đợt 7 | Biểu quyết | Theo mục 6.1 |
| HB-15 · P0 · Đợt 8 | Thùng rác Hub cho task và file, khôi phục trong 30 ngày | Mọi thành viên khôi phục được |
| HB-16 · P0 · Đợt 8 | Chính sách chia sẻ ra ngoài, mặc định tắt | Tắt chính sách thì mọi link ngoài của Hub ngừng ngay |

## 6.1 Luật biểu quyết

| Luật | Nội dung |
|---|---|
| Việc cần biểu quyết | Xóa thành viên, nhận lại người đã bị xóa, xóa Hub, khôi phục Hub, xóa toàn bộ Hub Drive, đổi chính sách chia sẻ ra ngoài |
| Người có quyền | Thành viên đang hoạt động lúc mở biểu quyết. Người bị đề nghị xóa không được bỏ phiếu. Người vào sau không tính. Người rời giữa chừng bị trừ khỏi tổng |
| Điều kiện thông qua | **Quá nửa** số người có quyền đồng ý, trong 72 giờ |
| Kết thúc sớm | Ngay khi đã đủ quá nửa, hoặc khi chắc chắn không thể đủ |
| Hết hạn | Không thông qua, giữ nguyên hiện trạng |
| Người mở | Tự động tính một phiếu đồng ý nếu có quyền; được rút trước khi kết thúc, và phải chờ 24 giờ mới tự mở lại việc đó |
| Đổi phiếu | Được, cho đến khi kết thúc |
| Chống trùng | Mỗi việc trên mỗi đối tượng chỉ có một biểu quyết đang mở. Không thông qua thì 24 giờ sau mới mở lại (đề xuất) |

| Trường hợp | Kết quả |
|---|---|
| Hub 5 người, đổi chính sách | Cần 3 phiếu đồng ý |
| Hub 5 người, xóa một người | 4 người có quyền, cần 3 |
| Hub 3 người, xóa một người | 2 người có quyền, cần cả 2 |
| Hub 2 người | Không xóa nhau được, chỉ có thể rời. Xóa Hub cần cả hai |
| Hub 1 người | Rời Hub chính là xóa Hub |

## 6.2 Vòng đời Hub

- Hub bị xóa hoặc không còn ai thì vào thùng rác 30 ngày, sau đó xóa hẳn.
- Trong 30 ngày: Hub bị xóa bằng biểu quyết chỉ khôi phục bằng biểu quyết; Hub do người cuối cùng rời thì người đó khôi phục được.
- Người bị xóa không vào lại được bằng mã mời. Nhóm phải biểu quyết nhận lại.
- Người rời Hub: việc đang làm được đánh dấu "cần giao lại". File họ đã tải lên Hub ở lại Hub.
- Người xóa tài khoản: nội dung họ đóng góp ở lại, hiển thị là "Thành viên đã rời".

# 7. Study Drive

| ID | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|
| DRV-01 · P0 · Đợt 6 | Personal Drive riêng cho mỗi người | Tài khoản khác không thấy tên file |
| DRV-02 · P0 · Đợt 8 | Hub Drive dùng chung | Mọi thành viên thêm, sửa, xóa được |
| DRV-03 · P0 · Đợt 6 | Kéo thả, chọn nhiều file, thanh tiến độ, thử lại; lưu link ngoài | File lỗi không làm hỏng các file khác trong lượt tải |
| DRV-04 · P0 · Đợt 6 | Thư mục: tạo, đổi tên, di chuyển | Không di chuyển được thư mục vào chính nó hoặc thư mục con |
| DRV-05 · P0 · Đợt 6 | Xem trước PDF và ảnh | Định dạng khác hiện thông tin và nút tải |
| DRV-06 · P0 · Đợt 6 | Tìm theo tên, loại, môn, nhãn | Chỉ trả kết quả người dùng có quyền |
| DRV-07 · P0 · Đợt 6 | Thùng rác 30 ngày, khôi phục | Thư mục cha đã mất thì khôi phục về gốc |
| DRV-08 · P0 · Đợt 6 | Hiện dung lượng đã dùng và giới hạn | Hết chỗ thì báo trước khi tải lên |
| DRV-09 · P0 · Đợt 6 | Quét virus | File chưa sạch không chia sẻ được và không vào Hub Drive |
| DRV-10 · P0 · Đợt 6 và 8 | Gắn file vào môn, task, cuộc họp | Gắn file cá nhân vào Hub thì hỏi, rồi tạo **bản sao** trong Hub Drive |
| DRV-11 · P1 · Đợt 16 | Lịch sử phiên bản | Khôi phục bản cũ tạo phiên bản mới, không xóa bản hiện tại |
| DRV-12 · P1 · Đợt 16 | Tô sáng, ghi chú, đánh dấu trang trên PDF | File gốc không đổi |

Mặc định mỗi file tối đa 25 MB: PDF, Word, PowerPoint, ảnh. Kiểm tra định dạng thật của file, không tin phần đuôi tên.

## 7.1 Chia sẻ

| ID | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|
| SHR-01 · P0 · Đợt 6 | Mức truy cập: Riêng tư, Chỉ người được mời, Bất kỳ ai có link, Chỉ thành viên Hub | Mặc định Riêng tư; file trong Hub mặc định Chỉ thành viên Hub |
| SHR-02 · P0 · Đợt 6 | Mời tài khoản cụ thể với quyền Viewer, Contributor hoặc Editor | Thu hồi có hiệu lực ở lần mở tiếp theo; đường tải vừa cấp hết hạn sau tối đa 60 giây |
| SHR-03 · P0 · Đợt 6 | Link công khai, mặc định Viewer, xem không cần tài khoản | Contributor và Editor phải đăng nhập |
| SHR-04 · P0 · Đợt 6 | Trang xem thư mục chia sẻ: lưới, danh sách, tìm, xem trước, tải nếu được phép | Không đi lên thư mục cha hay sang nơi khác được |
| SHR-05 · P0 · Đợt 6 | Bật hoặc tắt tải xuống; thu hồi link; sao chép link; mã QR | Link đã thu hồi báo "không còn hiệu lực", không lộ tên file |
| SHR-06 · P0 · Đợt 6 | Thư mục con kế thừa quyền; mục "Được chia sẻ với tôi" | File mới trong thư mục đã chia sẻ chỉ hiện sau khi quét sạch |
| SHR-07 · P1 · Đợt 16 | Mật khẩu link và ngày hết hạn | Sai nhiều lần bị khóa tạm |
| SHR-08 · P1 · Đợt 16 | Nhiều link với quyền khác nhau; lịch sử truy cập; tải thư mục dạng ZIP | Khách không đăng nhập chỉ ghi thời điểm và hành động |
| SHR-09 · P1 · Đợt 16 | Quyền Commenter và bình luận trên file | Commenter không sửa được file |

| Quyền | Viewer | Commenter | Contributor | Editor | Chủ sở hữu |
|---|---|---|---|---|---|
| Xem; tải nếu được phép | Có | Có | Có | Có | Có |
| Bình luận | | Có | Có | Có | Có |
| Tải file lên | | | Có | Có | Có |
| Sửa tên, di chuyển, xóa | | | | Có | Có |
| Đổi quyền, thu hồi link | | | | | Có |

Với file Hub không có chủ sở hữu riêng: mọi thành viên quản lý được chia sẻ, trong giới hạn chính sách của Hub.

**Giới hạn cần nói rõ với người dùng:** tắt tải xuống không ngăn được chụp màn hình hay sao chép nội dung đã hiện.

# 8. Dynamic Scheduling

Engine tất định viết bằng TypeScript. Cùng dữ liệu vào thì cho cùng kết quả. Người dùng thao tác bằng nút và biểu mẫu, không có khung chat.

| ID | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|
| SCH-01 · P0 · Đợt 11 | Giờ rảnh, giờ bận, giờ nghỉ, giới hạn giờ mỗi ngày, độ dài phiên tối thiểu | Lịch học 08:00–10:00, rảnh 08:00–12:00 thì chỉ xếp trong 10:00–12:00 |
| SCH-02 · P0 · Đợt 11 | **Optimize Today**: xếp lịch hôm nay từ task cá nhân và phần việc ở mọi Hub | Không trùng lịch, không vượt giới hạn giờ |
| SCH-03 · P0 · Đợt 11 | **AI Reschedule** và **Complete Today** cho một task: hôm nay, ngày mai, sớm nhất có thể | Task được ưu tiên tạm thời; mức ưu tiên gốc không đổi |
| SCH-04 · P0 · Đợt 11 | **Optimize Schedule**: cân bằng lịch trong tuần đang xem | Không ngày nào vượt giới hạn |
| SCH-05 · P0 · Đợt 11 | **Balance Overdue Tasks**: xếp lại việc trễ | Phiên sau hạn có nhãn "trễ"; hạn gốc giữ nguyên |
| SCH-06 · P0 · Đợt 11 | Phát hiện xung đột, quá tải, nguy cơ trễ; danh sách chưa xếp được | Mỗi mục nêu lý do và số phút thiếu. Cuối ngày còn việc chưa xong thì app nhắc và dẫn tới SCH-05, không tự xếp lại |
| SCH-07 · P0 · Đợt 11 | Xem trước và sau; áp dụng tất cả, chọn từng nhóm thay đổi, hoặc từ chối | Từ chối thì không đổi gì; lịch đã đổi trong lúc xem thì yêu cầu tạo lại |
| SCH-08 · P0 · Đợt 11 | Lịch sử thay đổi và Hoàn tác | Theo mục 8.3 |
| SCH-09 · P0 · Đợt 11 | **Balance My Workload** trong Hub | Chỉ xếp phần việc của người bấm; không hiện lịch của người khác |
| SCH-10 · P1 · Đợt 17 | Tự dời phiên cá nhân khi người dùng bật | Có giới hạn, nhật ký, hoàn tác; mặc định tắt |

## 8.1 Ràng buộc và ưu tiên

| Loại | Nội dung |
|---|---|
| **Bắt buộc**, không bao giờ vi phạm | Không trùng lịch cố định, lịch học, lịch thi, lịch họp, phiên đã khóa, giờ nghỉ. Không vượt giới hạn giờ mỗi ngày. Không đổi deadline, người được giao, trạng thái. Không xếp việc chưa trễ ra sau hạn của nó. Việc phụ thuộc xếp sau việc cần trước |
| **Mong muốn**, tối ưu khi có thể | Việc có nguy cơ trễ cao trước, rồi ưu tiên cao, rồi hạn gần. Ít xáo trộn lịch cũ. Ít cắt vụn phiên |

## 8.2 Khi không đủ giờ

Engine **không nhồi lịch và không tự dời việc khác**. App hiện các phương án để chọn, kèm hậu quả của từng cái:

1. Dời một việc ưu tiên thấp hơn, chỉ gợi ý việc vẫn kịp hạn sau khi dời.
2. Chia việc thành nhiều phiên, làm được bao nhiêu hôm nay thì làm.
3. Giảm thời lượng dự kiến, nếu người dùng tự xác nhận.
4. Thêm giờ rảnh cho riêng hôm nay.
5. Chấp nhận không kịp, và biết rõ thiếu bao nhiêu phút.

**Ví dụ:** hôm nay có 2 giờ rảnh và đã xếp kín cho Task A, hạn ngày kia. Người dùng bấm Complete Today cho Task B 3 giờ. App báo thiếu 1 giờ kể cả khi dời A, rồi hiện: dời A sang mai và làm B 2 giờ, 1 giờ còn lại sang mai; thêm 1 giờ rảnh hôm nay; hoặc giữ nguyên. Không có gì đổi trước khi người dùng chọn.

Task chưa có ước lượng vào danh sách "chưa xếp" kèm nút chọn nhanh 15, 30, 60, 120 phút. Engine không đoán.

## 8.3 Hoàn tác

- Hoàn tác được lần áp dụng gần nhất, cho đến khi phiên liên quan bắt đầu.
- Chỉ trả lại những phiên **chưa bị sửa** từ lúc áp dụng. Phiên đã sửa giữ nguyên, và app liệt kê rõ phần không hoàn tác được.
- Nếu chỗ cũ nay đã có việc khác, phiên đó cũng được báo thay vì xếp chồng.

# 9. Study Planner

| ID | Yêu cầu | Tiêu chí chấp nhận |
|---|---|---|
| STP-01 · P0 · Đợt 12 | **Create Study Plan**: môn, danh sách chủ đề, ngày bắt đầu, ngày kết thúc, giờ học mỗi ngày, ngày thi, giờ dự phòng | Dán danh sách, mỗi dòng một chủ đề; chủ đề có sẵn của môn được gợi ý |
| STP-02 · P0 · Đợt 12 | Mỗi chủ đề: độ khó, mức quan trọng, thời lượng, chủ đề cần học trước | Chỉ tên là bắt buộc; vòng phụ thuộc bị từ chối và chỉ rõ chỗ sai |
| STP-03 · P0 · Đợt 12 | Chia giờ theo độ khó, theo lịch trống thật | Dễ 1 phần, vừa 1,5, khó 2; sửa tay được từng chủ đề |
| STP-04 · P0 · Đợt 12 | Ôn giãn cách và ôn tổng | Không ôn chủ đề chưa học; ngày 1 không có ôn |
| STP-05 · P0 · Đợt 12 | Phiên luyện tập (trắc nghiệm, bài tập), bật hoặc tắt. App xếp giờ, người dùng tự chuẩn bị bài | Luyện chủ đề đã học trong hoặc trước ngày đó |
| STP-06 · P0 · Đợt 12 | Kiểm tra khả thi | Thiếu giờ thì báo số giờ thiếu và cho chọn: thêm giờ, thêm ngày, bỏ bớt chủ đề |
| STP-07 · P0 · Đợt 12 | Xem trước, chỉnh, xác nhận; tạo task và phiên trên lịch | Mỗi chủ đề là **một** task; ôn tổng là một task |
| STP-08 · P0 · Đợt 12 | Theo dõi tiến độ theo từng chương | Hết giờ phiên không tự tính là đã học xong |
| STP-09 · P0 · Đợt 12 | **Rebalance Plan** khi học chậm | Chỉ xếp lại phần chưa học; phần đã học giữ nguyên |
| STP-10 · P0 · Đợt 12 | **Plan for Exam** từ lịch thi | Mọi phiên kết thúc trước giờ thi |

> **Đã làm 27/12/2026.** Nội dung môn là cây Chương → Mục → Bài. Tạo kế hoạch gồm ba bước: Học gì, Khi nào, Xem trước. Có chín cách học sẵn, và lưu được mẫu của mình. Thiếu giờ thì app nói tuần nào thiếu bao nhiêu phút, kèm cách xử lý. Hôm nay và Tổng quan nhắc xếp lại khi lỡ từ hai phiên; trong trang của kế hoạch thì có nút Xếp lại ngay từ phiên đầu bị lỡ.

## 9.1 Cách chia giờ

1. Tổng quỹ giờ là tổng của từng ngày, mỗi ngày lấy số nhỏ hơn giữa giờ học đã chọn và giờ trống thật, trừ giờ dự phòng.
2. Chia quỹ: học mới 60%, luyện tập 20%, ôn 20% (đề xuất, chỉnh được). Tắt luyện tập hoặc ôn thì phần đó dồn cho học mới.
3. Chia giờ học và luyện cho các chủ đề theo độ khó. Chủ đề người dùng tự nhập thời lượng thì giữ đúng số đó.
4. Thứ tự: chủ đề cần học trước, rồi mức quan trọng, rồi thứ tự trong danh sách.
5. Ôn sau khi học xong 1, 3 và 7 ngày nếu còn chỗ. Thiếu chỗ thì giữ lần ôn đầu tiên trước.
6. Ngày cuối chừa buổi ôn tổng.

**Ví dụ kiểm thử:** 5 chủ đề cùng độ khó, 5 ngày, 2 giờ mỗi ngày, không có giờ dự phòng. Tổng 600 phút: 480 học và luyện (96 mỗi chủ đề), 120 ôn. Số trước khi làm tròn 5 phút:

| Ngày | Học mới và luyện tập | Ôn |
|---|---|---|
| 1 | Graph Representation 96, Connectivity 24 | Không |
| 2 | Connectivity 72, BFS & DFS 28 | 20: Graph Representation |
| 3 | BFS & DFS 68, Prim & Kruskal 32 | 20: Connectivity |
| 4 | Prim & Kruskal 64, Euler & Hamilton 36 | 20: Graph Representation, BFS & DFS |
| 5 | Euler & Hamilton 60 | 60: ôn tổng cả 5 chủ đề |

## 9.2 Theo dõi

- Khi phiên kết thúc, app hỏi: **Đã học xong**, **Còn thiếu** (nhập số phút) hoặc **Chưa học**. Sau 24 giờ không trả lời thì coi là chưa học.
- Phiên ôn mở đầu bằng **tự nhớ lại** (active recall): người dùng viết ra những gì còn nhớ rồi mới mở tài liệu, sau đó tự đánh giá Nhớ, Nhớ một phần hoặc Quên. App không tự soạn câu hỏi.
- Chỉ người dùng đánh dấu một chủ đề là đã nắm. App không tự khẳng định điều đó.
- Tick xong một chủ đề thì các phiên ôn của nó vẫn ở lại trên lịch.
- Bỏ lỡ từ hai phiên trở lên, hoặc phần còn lại không vừa số ngày còn lại, thì app gợi ý Rebalance (đề xuất).

# 10. Vị trí các nút thông minh

| Vị trí | Nút | Yêu cầu |
|---|---|---|
| Dashboard | Optimize Today | SCH-02 |
| Chi tiết task | AI Reschedule, Complete Today | SCH-03 |
| Calendar | Optimize Schedule | SCH-04 |
| Danh sách việc trễ | Balance Overdue Tasks | SCH-05 |
| Chi tiết môn | Create Study Plan | STP-01 |
| Kế hoạch học | Rebalance Plan | STP-09 |
| Lịch thi | Plan for Exam | STP-10 |
| Team Hub | Balance My Workload | SCH-09 |

Mọi nút đều dẫn tới cùng một màn hình xem trước. Không nút nào đổi dữ liệu ngay khi bấm.

# 11. Study Meet, Presentation, Board và Notes

## 11.1 Study Meet (đã bỏ, chỉ còn đặt lịch họp)

| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| MEET-02, 07, 08 | Đặt lịch họp, hiện trên lịch cá nhân người được mời, nhắc trước giờ họp (nhắc có từ Đợt 10) | P0 · Đợt 8 |
| MEET-01, 03, 04 | Họp ngay; vào bằng link hoặc mã; mở từ Hub | P1 · Đợt 14 |
| MEET-05, 06, 10 | Phòng chờ, mời thêm, danh sách người dự | P1 · Đợt 14 |
| MEET-09 | Lịch sử cuộc họp | P1 · Đợt 14 |
| VIDEO-01 đến 08 | Mic, camera, chọn thiết bị, chia sẻ màn hình, cửa sổ hoặc tab, nhận diện người nói, dạng lưới, dạng người nói | P1 · Đợt 14 |
| VIDEO-09 đến 14 | Picture-in-Picture nếu thiết bị hỗ trợ, giơ tay, làm mờ nền, chất lượng mạng, chat, biểu cảm | P1 · Đợt 14 |
| VIDEO-15 | Ghi hình, có thông báo và đồng ý của người dự | P2 · Đợt 17 |

**Tiêu chí chấp nhận:** thành viên Hub vào thẳng cuộc họp của Hub; người khác phải có tài khoản StudyOS do Product Owner cấp và được Host cho vào từ phòng chờ. Người bị xóa khỏi Hub không xin được quyền vào phòng mới. Host rời phòng thì người có mặt lâu nhất thành Host. Từ chối quyền mic hoặc camera vẫn dự họp được. Lịch họp là lịch cố định với engine xếp lịch.

## 11.2 Presentation

| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| PRES-01 | Trình chiếu PDF từ Study Drive hoặc tải lên | P1 · Đợt 15 |
| PRES-02 | Chuyển trang, ảnh thu nhỏ, phóng to, đồng hồ | P1 · Đợt 15 |
| PRES-03 | Người xem theo trang của người trình bày, có thể tự xem rồi quay lại | P1 · Đợt 15 |
| PRES-04 | Màn hình người trình bày với ghi chú riêng nhập trong StudyOS | P1 · Đợt 15 |
| PRES-05 | Con trỏ laser, tô sáng, vẽ lên trang; xuất bản có ghi chú | P1 · Đợt 15 |
| PRES-06 | Chuyển hoặc chia quyền trình chiếu | P1 · Đợt 15 |

Chỉ hỗ trợ PDF. File PowerPoint cần được xuất ra PDF trước; hiệu ứng chuyển động không giữ được. Người dự không có quyền với file gốc vẫn xem được trang đang chiếu, nhưng không tải được file.

## 11.3 Study Board

| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| BOARD-01 | Canvas vô hạn, bút, tẩy, hình, mũi tên, chữ, giấy nhớ, chèn ảnh, hoàn tác | P1 · Đợt 15 |
| BOARD-02 | Nhiều người vẽ cùng lúc, thấy con trỏ, tên và màu từng người | P1 · Đợt 15 |
| BOARD-03 | Tự lưu, mở lại buổi sau; xuất PNG, SVG, PDF | P1 · Đợt 15 |
| BOARD-04 | Công thức LaTeX; mẫu Toán, Kỹ thuật, Lập trình, Kế hoạch | P1 · Đợt 15 |
| BOARD-05 | Khóa bảng trong cuộc họp (Host); cảm ứng và Apple Pencil | P1 · Đợt 15 |
| BOARD-06 | Lịch sử phiên bản; bộ hình nâng cao: đồ thị, cây, FSM, cổng logic, timing diagram, khối code | P2 · Đợt 17 |

**Tiêu chí chấp nhận:** hai người vẽ cùng lúc, một người mất mạng rồi nối lại thì không mất nét vẽ của ai. Lực nhấn Apple Pencil phải thử trên máy thật trước khi công bố hỗ trợ. Bảng ngoài cuộc họp không ai khóa được, vì thành viên ngang quyền.

## 11.4 Meeting Notes

| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| NOTE-01 | Chương trình họp soạn trước | P1 · Đợt 16 |
| NOTE-02 | Cùng ghi chú, tự lưu | P1 · Đợt 16 |
| NOTE-03 | Danh sách quyết định | P1 · Đợt 16 |
| NOTE-04 | Việc cần làm: nội dung, người làm, hạn | P1 · Đợt 16 |
| NOTE-05 | Xác nhận rồi tạo task Hub | P1 · Đợt 16 |
| NOTE-06 | Gắn tài liệu, bảng; lưu trữ sau họp; xuất Markdown hoặc PDF | P1 · Đợt 16 |

**Tiêu chí chấp nhận:** bấm xác nhận hai lần vẫn chỉ tạo một task cho mỗi việc. Việc thiếu người làm hoặc thiếu hạn được đánh dấu trước khi tạo. Biên bản do người ghi, không do AI.

# 12. StudyOS Guide

| ID | Yêu cầu | Ưu tiên |
|---|---|---|
| GUIDE-01, 02, 03 | Nút Hướng dẫn ở mọi màn hình; Guide Center chia theo nhóm chức năng, đưa bài của trang đang mở lên đầu | P0 · Đợt 5 |
| GUIDE-04 | Tìm hướng dẫn theo từ khóa và từ đồng nghĩa, có hoặc không dấu | P0 · Đợt 5 |
| GUIDE-05 đến 08 | Dẫn từng bước trên giao diện thật: làm nổi thành phần, giải thích, tiến độ; có bài làm quen cho lần đầu đăng nhập | P0 · Đợt 5 |
| GUIDE-09 | Tiếp, Quay lại, Bỏ qua, Thoát, Làm lại | P0 · Đợt 5 |
| GUIDE-10 | Khám phá: chức năng nào chưa dùng | P1 · Đợt 17 |
| GUIDE-11 | Chế độ thực hành với dữ liệu mẫu | P1 · Đợt 17 |
| GUIDE-12 | Bỏ. Trợ lý hỏi đáp AI được thay bằng ô tìm kiếm GUIDE-04 | |
| GUIDE-13, 14 | Có gì mới; phím tắt | P1 · Đợt 17 |

**Tiêu chí chấp nhận:**

- Tìm "chia sẻ thư mục cho bạn" hoặc "chia se thu muc" đều ra bài Chia sẻ thư mục.
- Thành phần không có hoặc người dùng không đủ quyền thì bài hướng dẫn giải thích và cho đi tiếp, không bị kẹt.
- Trong lúc hướng dẫn, app không tự tạo task, đổi hạn, tải file hay đổi quyền.
- Tiến độ lưu theo tài khoản, xem lại được, không ép hoàn thành.
- Từ Đợt 5, chức năng mới chưa có bài hướng dẫn thì chưa được coi là xong.

# 13. Business Rules

| ID | Luật |
|---|---|
| BR-01 | Mỗi tài khoản có một Personal Workspace và nhiều Hub. Server kiểm tra quyền ở mọi thao tác |
| BR-02 | Task Hub là một bản ghi duy nhất, không sao chép sang lịch riêng |
| BR-03 | Mỗi assignment có trạng thái riêng. Task Hub xong khi mọi assignment bắt buộc xong và được duyệt, nếu bật duyệt |
| BR-04 | Deadline là cam kết; phiên làm việc là lịch thực hiện. Đổi hạn làm phiên nằm sau hạn mới bị đánh dấu xung đột, không tự dời |
| BR-05 | Quá hạn là sau deadline mà chưa xong. Xong muộn vẫn lưu thời điểm để thống kê đúng |
| BR-06 | Tick xong được từ mọi trạng thái đang mở. Task cá nhân mở lại không cần lý do; task Hub cần lý do và ghi nhật ký |
| BR-07 | Task cá nhân chỉ chủ sửa. Thông tin chung của task Hub mọi thành viên sửa; tiến độ chỉ người được giao sửa |
| BR-08 | Rời hoặc bị xóa khỏi Hub thì mất quyền ngay, phần việc mở cần giao lại |
| BR-09 | Thời gian lưu theo UTC kèm múi giờ; mặc định Asia/Ho_Chi_Minh, tuần bắt đầu thứ Hai |
| BR-10 | Hai người cùng sửa thì bản cũ bị từ chối và người dùng được báo, không ghi đè âm thầm |
| BR-11 | Engine không đổi deadline, lịch cố định, người được giao, quyền, trạng thái; không dời phiên đã khóa |
| BR-12 | Không đủ giờ thì báo thiếu bao nhiêu. Phiên sau hạn có nhãn trễ |
| BR-13 | Việc hoặc chủ đề phụ thuộc xếp sau; vòng phụ thuộc bị từ chối |
| BR-14 | Mỗi người chỉ có một phiên Focus đang chạy; giờ tính theo server |
| BR-15 | Giờ học không tính lúc dừng hoặc nghỉ |
| BR-16 | Tỷ lệ hoàn thành và đúng hạn chia cho số việc đến hạn trong kỳ; mẫu số 0 thì hiện N/A |
| BR-17 | Phiên học qua nửa đêm được chia đúng ngày, không đếm hai lần |
| BR-18 | Điểm thiếu không tính là 0; GPA theo thang người dùng chọn |
| BR-19 | Mỗi sự kiện báo một lần cho mỗi người; tôn trọng giờ yên lặng |
| BR-20 | Hai engine chỉ dùng dữ liệu của chính người đang dùng. Không gửi dữ liệu ra dịch vụ AI nào |
| BR-21 | Người tạo Hub không có quyền cao hơn thành viên khác |
| BR-22 | Việc hệ trọng của Hub chỉ thực hiện qua biểu quyết theo mục 6.1 |
| BR-23 | Tài nguyên chung bị xóa nằm trong thùng rác 30 ngày; không ai xóa vĩnh viễn sớm |
| BR-24 | File phải quét sạch trước khi chia sẻ hoặc vào Hub Drive |
| BR-25 | Kho file luôn riêng tư; chia sẻ là kiểm tra quyền, không phải mở kho công khai |
| BR-26 | Lịch chỉ đổi sau khi người dùng xác nhận; dữ liệu đã đổi thì phải tạo lại đề xuất |
| BR-27 | Hoàn tác không ghi đè thay đổi mới hơn |
| BR-28 | Hết giờ phiên học không có nghĩa là đã nắm bài |
| BR-29 | Vai trò trong cuộc họp không tạo thêm quyền trong Hub |
| BR-30 | Chức năng mới phải có bài hướng dẫn trước khi phát hành |

# 14. Lộ trình 17 đợt

| Đợt | Nội dung | Kết quả dùng được |
|---|---|---|
| **1** | Màu, font, chất liệu kính, thư viện component | Trang xem giao diện |
| **2** | Database, bảo mật, API, đăng nhập, khung app | Đăng nhập bằng tài khoản được cấp |
| **3** | Môn học, Inbox, task, Today, Week | Quản lý việc hằng ngày |
| **4** | Thời khóa biểu lặp, Calendar, Dashboard, đồng bộ | Bản cá nhân đa thiết bị |
| **5** | StudyOS Guide | Hướng dẫn từng bước |
| **6** | Study Drive, quét virus, chia sẻ bằng link | Kho tài liệu cá nhân |
| **7** | Hub bình đẳng, mời, biểu quyết, nhật ký, thông báo cơ bản | Lập nhóm |
| **8** | Task nhóm, Kanban, lịch nhóm, Hub Drive, đặt lịch họp | Làm đồ án nhóm |
| **9** | Lịch thi, điểm, mục tiêu | Theo dõi kết quả học |
| **10** | Focus Timer, thống kê, nhắc hạn | Đo giờ học |
| **11** | Dynamic Scheduling | Xếp lại lịch khi có việc gấp |
| **12** | Study Planner | Kế hoạch học và ôn thi |
| **13** | Đưa lên mạng, bảo mật, sao lưu, UAT | **Ra mắt MVP** |
| ~~14~~ | ~~Study Meet~~ | Đã bỏ 24/12/2026 |
| **15** | Study Board, trình chiếu PDF | Học nhóm trực tuyến |
| **16** | Meeting Notes thành task; Drive nâng cao | Biên bản và phiên bản file |
| **17** | Thói quen, bình luận và duyệt task, cột mốc, Gantt, task lặp, offline, Web Push, bảng kỹ thuật, Guide nâng cao | Bản đầy đủ |

Mỗi đợt kết thúc bằng bản chạy được và kết quả kiểm thử, rồi chờ Product Owner đồng ý mới sang đợt sau.

## 14.1 Việc Product Owner cần quyết định

| Trước | Quyết định |
|---|---|
| Đợt 6 | Cách quét virus; dung lượng cho mỗi người và mỗi Hub |
| Đợt 13 | Tài khoản Supabase và nơi chạy app; tên miền; dịch vụ gửi email khôi phục mật khẩu |
| Đợt 15 | Có làm trình chiếu PDF không khi đã bỏ Study Meet. Bảng trắng: chọn sơ bộ Excalidraw, kiểm tra lại giấy phép trước khi chốt |

Các khoản có thể phát sinh phí: hosting và database (Đợt 13). Không có phí API AI.

# 15. Yêu cầu phi chức năng

| ID | Yêu cầu |
|---|---|
| SYS-01 · P0 | Chrome, Edge, Safari iPad và iPhone, Chrome Android; rộng 360, 768, 1024, 1440 px; dùng được bằng cảm ứng và bàn phím |
| SYS-02 · P0 | 95% thay đổi task hiện ở thiết bị khác trong 3 giây, với 20 người đồng thời; có mạng lại thì tự đồng bộ |
| SYS-03 · P0 | Không báo đã lưu trước khi server xác nhận; sao lưu hằng ngày; mất tối đa 24 giờ dữ liệu, khôi phục trong 8 giờ (đề xuất) |
| SYS-04 · P0 | Kiểm tra quyền ở server và bằng Row Level Security; file riêng tư; giới hạn số lần thử mã mời, link và mật khẩu link |
| SYS-05 · P0 | 95% thao tác thường ≤ 1,5 giây; Dashboard dùng được ≤ 3 giây ở mạng 10 Mbps, trễ 100 ms |
| SYS-06 · P0 | WCAG 2.2 AA; không chỉ dùng màu để báo trạng thái; tôn trọng giảm chuyển động và giảm trong suốt |
| SYS-07 · P0 | Tách module, migration có phiên bản, test tự động; log không chứa token, điểm hay nội dung tài liệu |
| SYS-08 · P1 | PWA, offline ở mức phù hợp (Đợt 17) |
| SYS-09 · P1 | Web Push khi người dùng cho phép (Đợt 17) |
| SYS-10 · P0 | Hai engine chạy trên laptop phổ thông, không cần GPU, LLM hay dịch vụ ngoài. Đề xuất cho 200 task trong 14 ngày có trong ≤ 3 giây (đề xuất) |
| SYS-11 · P1 | Cuộc họp dùng được với 8 người bật camera (đề xuất, đo ở Đợt 14) |

Giao diện theo StudyOS Liquid Glass Design System trong thiết kế đợt 1, mục 6. Safari và Firefox hiện bản kính mờ.

# 16. Kịch bản nghiệm thu (UAT)

| Mã | Kịch bản |
|---|---|
| UAT-01 | Tạo môn, thời khóa biểu, task có hạn và phiên → Today, Week, Calendar cùng đúng; tick xong thì Dashboard đổi |
| UAT-02 | A tạo Hub, B vào bằng mã, B giao task cho A → A thấy trong lịch cá nhân. Mã đã thu hồi không dùng được |
| UAT-03 | B đổi deadline task của A → cả hai lịch đổi, A nhận thông báo, nhật ký có giá trị cũ và mới. B không sửa được tiến độ của A |
| UAT-04 | Hub 5 người biểu quyết xóa C → C không bỏ phiếu được; phiếu đồng ý thứ ba thì C mất quyền ngay và không vào lại được bằng mã |
| UAT-05 | Hub 2 người không mở được biểu quyết xóa nhau. Biểu quyết quá 72 giờ không đủ phiếu thì giữ nguyên |
| UAT-06 | Chia sẻ thư mục bằng link → người không tài khoản xem được, không lên được thư mục cha; thu hồi thì mất quyền. File chưa quét không hiện |
| UAT-07 | Hub tắt chia sẻ ra ngoài → không tạo được link; biểu quyết bật rồi tắt thì link cũ ngừng |
| UAT-08 | Cần 7 giờ, còn 4 giờ → đề xuất tối đa 4 giờ, không đè lịch khóa, báo thiếu 3 giờ |
| UAT-09 | Complete Today khi thiếu giờ → hiện các phương án; chưa chọn thì không việc nào bị dời |
| UAT-10 | Đổi lịch trong lúc xem đề xuất → không áp dụng được, phải tạo lại |
| UAT-11 | Áp dụng, sửa tay một phiên rồi Hoàn tác → phiên đã sửa giữ nguyên, phần còn lại trở về, app báo rõ |
| UAT-12 | 5 chủ đề, 5 ngày, 2 giờ → đúng bảng ở mục 9.1; tạo 6 task (5 chủ đề và ôn tổng), không phải mỗi phiên một task |
| UAT-13 | Bỏ lỡ hai phiên → Rebalance chỉ xếp lại phần chưa học. Thiếu giờ thì báo số giờ và ba lựa chọn |
| UAT-14 | Chạy timer trên máy tính, dừng trên iPad → một phiên, đúng số phút |
| UAT-15 | Lịch thi và điểm: đếm ngược đúng, điểm trọng số đúng, engine không dời lịch thi |
| UAT-16 | Người ngoài gọi API hoặc mở đường dẫn file của Hub → bị từ chối |
| UAT-17 | Tìm hướng dẫn không dấu → mở đúng bài, dẫn tới đúng nút, thoát giữa chừng rồi tiếp tục được |
| UAT-18 · P1 | Họp trong Hub, chiếu PDF, hai người cùng vẽ bảng, ghi việc cần làm → tạo đúng task, không trùng |

# 17. Rủi ro và sign-off

| Rủi ro | Biện pháp |
|---|---|
| Phạm vi rộng | Ra mắt ở Đợt 13; Meet, Board và Notes để sau |
| Thành viên phá dữ liệu chung | Nhật ký, thùng rác 30 ngày, biểu quyết, không ai xóa vĩnh viễn được |
| Nhóm đông lạm dụng biểu quyết xóa người | Cần quá nửa, thời gian chờ mở lại, nhật ký. Không ngăn được hoàn toàn trong mô hình bình đẳng |
| Link phát tán file độc | Quét trước khi chia sẻ, thu hồi tức thì, giới hạn truy cập |
| Lịch đề xuất không hợp thói quen | Luôn xem trước, chọn từng phần, hoàn tác |
| Video tốn chi phí và khó ổn định | Dùng máy chủ media có sẵn, đo ở Đợt 14 trước khi mở rộng |

| Vai trò | Xác nhận |
|---|---|
| Product Owner | Đã duyệt phạm vi và lộ trình ngày 23/12/2026; chờ duyệt bản viết này |
| Technical Lead | Chưa xác nhận |

# Phụ lục A. Đối chiếu mã yêu cầu v1.0

| v1.0 | v2.0 |
|---|---|
| PL-01, PW-01–05, PW-07–13 | Giữ mã |
| PW-06 | DRV-01–12, SHR-01–09 |
| HB-01–13 | Giữ mã, nội dung theo mô hình bình đẳng |
| AI-01 | SCH-01 |
| AI-02 | SCH-02 |
| AI-03 | SCH-03, SCH-05 |
| AI-04 | SCH-05, SCH-06 |
| AI-05 | SCH-06 |
| AI-06 | SCH-07, SCH-08 |
| AI-07 | Lập lịch tuần: SCH-04. Tự dời phiên: SCH-10. Khối lượng việc nhóm: HB-12, SCH-09. Chia nhỏ task tự động và dự đoán thời lượng: bỏ |
| Thiết kế đợt 1, mục 3.4 (yêu cầu đổi deadline) | Bỏ, vì mọi thành viên đổi được hạn |
| P2: Google Calendar/ICS, tìm kiếm toàn cục nâng cao | Chưa xếp đợt |
| Đăng ký tài khoản và đăng nhập Google | Bỏ ngày 23/12/2026: Product Owner tạo và cấp tài khoản, người dùng tự đổi mật khẩu sau |
| P2: nhập bằng ngôn ngữ tự nhiên, trích deadline từ tài liệu, AI chia mục tiêu | Bỏ |

# Phụ lục B. Chi tiết người viết tự chốt

Những điểm này chưa có trong các bản đã duyệt. Product Owner nên đọc trước khi duyệt:

1. Người bị nhóm xóa không vào lại được bằng mã, phải biểu quyết nhận lại (6.2).
2. Người mở biểu quyết tự tính một phiếu đồng ý; không thông qua thì chờ 24 giờ (6.1).
3. Tắt chia sẻ ra ngoài cũng cần biểu quyết, nhưng ai cũng thu hồi được từng link ngay lập tức.
4. Không ai được dọn thùng rác Hub sớm, nếu không quy định biểu quyết xóa Drive sẽ bị lách.
5. Gắn file cá nhân vào Hub sẽ tạo bản sao trong Hub Drive (DRV-10).
6. Tỷ lệ 60/20/20 và thứ tự ưu tiên của Study Planner (9.1).
7. Người ngoài Hub phải có tài khoản mới dự họp được (11.1).
8. Bình luận và duyệt task (HB-09), cột mốc và thông báo chung (HB-11) xếp vào Đợt 17. Nếu nhóm cần bình luận ngay khi làm đồ án, nên kéo HB-09 lên Đợt 8.
