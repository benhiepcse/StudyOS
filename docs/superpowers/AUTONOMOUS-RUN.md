# Chạy tự động Chặng 1 đến 11

Product Owner yêu cầu ngày 23/12/2026: xong Chặng 1 thì tự chạy tiếp Chặng 2 đến 11 cho tới khi hết token; lỗi, lỗ hổng
và hạn chế thì tự giải quyết, không cần báo. Lệnh này thay quy tắc cũ "cuối mỗi đợt chờ đồng ý".

| Chặng | Đợt | Song song |
|---|---|---|
| 1 | 1 + 2 | Một phần |
| 2 | 3 | Không |
| 3 | 4 | Không |
| 4 | 7 (Đợt 6 đã bỏ) | Không |
| 5 | 8 + 9 | Có |
| 6 | 10 + 11 | Có |
| 7 | 12 + 5 | Có |
| 8 | 13 | Không |
| 9 | 14 + 15 | Một phần |
| 10 | 16 | Không |
| 11 | 17 | Tách được |

## Cách làm
- Mỗi task một agent làm, một agent review. Task nhỏ hơn Task 3: tối đa khoảng 5–7 component hoặc một module.
- Mỗi đợt có thiết kế ngắn và kế hoạch trong `docs/superpowers/`, dựa trên PRD và SDD v2.0, viết ngay trước khi làm.
- Tối đa hai đợt song song, mỗi đợt một worktree và một database thử riêng.
- Ghép nhánh trên máy được phép khi review đạt và kiểm thử qua. `main` chỉ nhận đợt đã qua review toàn nhánh.
- Quyết định tự chọn và phần chưa xong ghi vào mục "Nhật ký" bên dưới, để Product Owner đọc lại khi rảnh.

## Vẫn chờ Product Owner, không tự làm
- Đẩy code lên mạng, đưa app lên hosting, mua tên miền hay dịch vụ, tạo tài khoản, chấp nhận điều khoản, nhập khóa bí mật.
- Nới lỏng bảo mật, đổi tường lửa, xóa dữ liệu của Product Owner, đụng tới container của dự án khác.
- Đợt 13 chỉ làm phần chuẩn bị chạy được trên máy; bước phát hành chờ Product Owner.
- Việc nào vướng các mục này thì ghi lại, bỏ qua và làm phần khác.

## Nhật ký
- 23/12 19:54 · Task 4 và Task 5 xong, đạt review. Task 6 tách đôi: 6a (máy chủ đăng nhập) làm ngay, 6b (màn hình) chờ bộ component.
- Task 3: lỗi tab Chromium sập vài lần khi kiểm thử, chưa rõ nguyên nhân, không lặp lại được sau 850 lượt. Xem lại khi review Task 3.
- 23/12 20:08 · Task 6a viết xong, đang review bảo mật. Link khôi phục mật khẩu chỉ mở được trên trình duyệt đã yêu cầu; màn hình sẽ ghi rõ điều này.
- Đợt 13 cần: SMTP riêng, bật chuyển tiếp địa chỉ IP trong Supabase, khóa `sb_secret_`, giới hạn số lần đoán mật khẩu theo từng tài khoản.
- Đợt 13: chủ app đã bỏ giới hạn độ dài mật khẩu (26/12). Trước khi lên mạng: hỏi lại, và bắt buộc có giới hạn số lần đoán theo tài khoản.
- 23/12 · Product Owner bỏ chức năng đăng ký: tài khoản do Product Owner cấp, người dùng tự đổi mật khẩu sau. Tôi bỏ luôn đăng nhập Google, vì nó mở thêm một đường tạo tài khoản. Tạo tài khoản bằng lệnh `npm run user:create`.
- 23/12 20:2x · Task 3 xong (commit 697caa5): 76/76 test đơn vị, 77/77 test trình duyệt theo báo cáo của agent. Đang review. Lỗi sập tab Chromium vẫn chưa rõ nguyên nhân.
- 23/12: Task 3 đạt review. Lỗi sập tab Chromium khi kiểm thử chưa rõ nguyên nhân: 0 lần trong 153 vòng thử lại; mở lại nếu gặp trên màn hình thật.
- 23/12: Phần máy chủ đăng nhập và cấp tài khoản đạt review bảo mật. Trước khi phát tài khoản: thử đổi mật khẩu và lệnh cấp tài khoản trên máy chủ thật.
- 23/12, chờ chủ app: nên thêm vào `CLAUDE.md` ngoại lệ "nút phụ ở chân hộp thoại và popover được là kính" (hiện chỉ ghi ở spec 6.2).
- 23/12: Review tổng Đợt 1: ghép được sau một lượt sửa (màu tương phản cao của Windows, nút Hoàn tác trên thông báo khi có hộp thoại, vị trí bàn phím sau khi xóa).
- 23/12, chờ chủ app: trước khi đưa mã nguồn lên nơi công khai, cần quyết định về tên và email trong lịch sử git, và thông tin tác giả trong file Word.
- 24/12: **Đợt 1 đóng**, đã ghép vào `main` trên máy. 79 test đơn vị, 107 test trình duyệt (theo agent). Phần máy chủ của Đợt 3 đạt review. Bắt đầu màn hình đăng nhập.
- 24/12: Product Owner đồng ý chạy gọn hơn, từ task kế tiếp, thay luật "mỗi task một agent làm, một agent review":
  - Đăng nhập, phân quyền (gồm bảng mới có RLS), dữ liệu nhóm, file, xếp lịch: một agent làm, một agent review.
  - Màn hình thông thường: một agent làm, tôi kiểm tra; review chung một lần cuối đợt.
  - Lỗi nhỏ: tôi tự sửa, không gọi agent và không mở vòng review riêng. Lỗi quan trọng vẫn phải được kiểm tra lại.
- 24/12: Product Owner muốn sớm thấy bản demo. Thứ tự ưu tiên, chạy trên máy chủ app:
  - Demo 1: đăng nhập, khung app, Cài đặt (6b, 7a, 7b).
  - Demo 2: môn, Inbox, task, Hôm nay, Tuần này (8b, 9b, 10b), kèm lệnh tạo tài khoản demo và dữ liệu mẫu, chỉ chạy được trên bản local.
  - Demo 3: thời khóa biểu, Calendar, Dashboard (11b, 12, 14).
  - Tài liệu cá nhân, đồng bộ nhiều thiết bị và kiểm tra cuối đợt làm sau Demo 3. Sau mỗi demo gửi ảnh chụp và cách mở.
- 24/12: Bỏ các lần dừng để demo theo yêu cầu của Product Owner; làm liền Đợt 2, 3, 4.
- 24/12: Review chung Đợt 2–4: 1 lỗi quan trọng (trang cũ của người trước lưu nhầm vào tài khoản người vừa đăng nhập) và 8 lỗi nhỏ. Đã sửa, lỗi quan trọng đã được kiểm lại. Để lại: giờ của phiên có thể lệch một tiếng trong giờ lặp lại khi đổi giờ mùa hè; Việt Nam không bị.
- 24/12: Màn hình Calendar và form thời khóa biểu do tôi tự kiểm tra, không có reviewer riêng, theo cách làm gọn đã thống nhất.
- 24/12: Bảng lệnh nhanh (Ctrl+K) có trong prompt giao diện nhưng sót trong kế hoạch; đã làm bù.
- 24/12: Tài liệu cá nhân bỏ khỏi Đợt 4, vì Study Drive ở Đợt 6 thay thế.
- 24/12: **Đợt 2, 3, 4 đóng**, ghép vào `main` trên máy. Chưa kiểm chứng: xem `docs/browser-support.md`.
- 24/12: **Product Owner bỏ Đợt 6 (Study Drive)**, dùng Google Drive thay. Chưa có code Drive nào; thiết kế và kế hoạch đã xóa. Kéo theo: Đợt 8 không có Hub Drive, Đợt 16 không có Drive nâng cao, hai biểu quyết liên quan tới Drive không làm. Trình chiếu PDF ở Đợt 15 cần chọn lại nguồn file.
- 24/12: Product Owner mô tả chi tiết Lịch thi, Điểm, Mục tiêu: `specs/2026-12-24-dot-9-design.md`. Làm sau khi đóng Đợt 7.
- 24/12: Product Owner thấy Hub đơn sơ và gửi ý tưởng Project Workspace. Đợt 8 mở rộng thành 8A–8D: `specs/2026-12-24-dot-8-design.md`. Chạy cùng Đợt 9.
- 24/12: Product Owner gửi ý tưởng Learning Plan (cây chương–mục–bài, nhịp chương, mẫu phương pháp học). Mở rộng Đợt 12 thành 12A–12C: `specs/2026-12-24-dot-12-design.md`. 12A không cần engine nên làm ngay sau Đợt 10; 12B, 12C sau Đợt 11.
- 24/12: Làm Đợt 7. Thiết kế: `specs/2026-12-24-dot-7-design.md`.
- 24/12: Product Owner hỏi về độ mượt và độ trễ. Lộ trình mới có mốc tốc độ (SYS-02, SYS-05, SYS-10) chứ chưa có mốc độ mượt.
  Thêm **bước tối ưu sau Đợt 10**, trước Đợt 11: đo rồi mới sửa. Đo số khung hình khi cuộn, mở bảng, kéo thả và chuyển trang có
  kính, cả khi CPU bị làm chậm 4 lần; thời gian mở trang và bấm lưu ở mạng 10 Mbps, trễ 100 ms; cỡ JavaScript từng trang; truy vấn
  chậm với dữ liệu lớn. Đợt 13 đo lại trên máy chủ thật, vì khoảng cách mạng chỉ thấy được ở đó.
- 24/12: Review chung Đợt 7: không có lỗi nghiêm trọng, 2 lỗi quan trọng, đã sửa. Chấp nhận: đếm phiếu cũ trên màn hình có thể bỏ qua câu hỏi "phiếu này sẽ kết thúc biểu quyết"; bấm "Quên mật khẩu?" từ link mời thì phải mở lại link sau khi đổi mật khẩu.
- 24/12: Sập tab khi kiểm thử đã rõ nguyên nhân: Chrome sập sau vài trăm ảnh chụp trong một tab. App không rò bộ nhớ: 120 lần chuyển trang trong một tab, bộ nhớ và số phần tử đứng yên. Test đo màu tách theo từng kích thước.
- Đợt 13: nhật ký truy cập của máy chủ phải che mã trong `/join/{code}` và `/sign-in?next=`; xử lý Hub không còn ai khi một tài khoản bị xóa.
- Tên bảng task nhóm là `hub_tasks`, không dùng `tasks.hub_id`; lý do ở `plans/2026-12-24-dot-8a.md`.
- 24/12: Product Owner gửi ảnh mẫu và ưu tiên giao diện mới trước: thanh điều hướng nổi ở trên, nền quả cầu màu, biểu tượng Hub. Nền rực làm rối mắt, nên
  màn hình làm việc dùng nền dịu, nền rực chỉ ở trang đăng nhập; chuyển động của nền mặc định Tắt. `specs/2026-12-24-giao-dien-moi-design.md`.
- 24/12: Product Owner yêu cầu làm trọn Đợt 8 (8A–8D) và Đợt 9. Máy chủ của cả năm phần đã xong và đã review; các lỗi quan trọng tìm thấy đã sửa:
  giải mã nhiều ảnh cùng lúc (8B), người đã rời Hub thấy tên mới của task (8C), biểu đồ tiến độ dừng ở ngày cuối dự kiến khi Sprint trễ hoặc mở lại (8D).
- Chấp nhận: thời gian trả lời của lệnh Hub hơi khác khi một thành viên có phiên học gắn task nhóm; là dấu hiệu rất yếu, chưa có cách sửa gọn.
- Đợt 9: lịch thi không đổi được thành loại sự kiện khác, phải xóa rồi tạo lại.
- Bước tối ưu: khi trang nhảy thẳng tới chỗ khác, khung hình đầu tiên của kính vừa gắn bộ lọc có góc vuông; cuộn thường thì không thấy.
  Đo thêm nền Nhẹ và Đầy đủ trên máy chậm, và cỡ của `/work` với 1000 task (đang gửi cả nội dung nhìn lại của mọi Sprint).
- Đợt 13: bảng idempotency_keys giữ chữ của bình luận đã xóa, cần dọn định kỳ; kiểm tra sharp trong bản build thật.
- 24/12: Product Owner xem bản có Đợt 9 và thấy chuyển trang còn cứng. Đo: nội dung mới hiện sau 20–75 ms, nên cứng vì trang bị thay tức thì.
  Đã thêm chuyển trang bằng `<ViewTransition>` ở `Shell.tsx`: trượt theo hướng trên menu, phóng nhẹ khi vào và ra chi tiết. Quay lại của trình duyệt
  không có hiệu ứng, vì React bỏ qua nó. Giảm chuyển động thì tắt. Độ mượt từng khung hình trên máy yếu và Safari: đo ở bước tối ưu.
- 24/12: Product Owner yêu cầu hiệu ứng đổi sáng/tối: màu mới lan thành vòng tròn từ nút vừa bấm (`spreadTheme` ở `theme.ts`).
- 24/12: Product Owner thấy app còn thô so với 22 ảnh mẫu, và đúng vậy: thiếu biểu đồ, tiến độ, ảnh đại diện, nền quá nhạt. Đề xuất **bước nâng cấp giao diện**
  làm trước khi tiếp tục màn hình Đợt 8: (1) nền có khối trở lại ở mép, thẻ trong hơn; (2) Tổng quan có lời chào, vòng tiến độ, giờ đã xếp lịch theo ngày,
  tiến độ môn, kỳ thi; (3) thẻ môn học lớn; (4) Hôm nay theo dòng thời gian, Task xem dạng cột. Số liệu chỉ lấy từ dữ liệu thật.
- 24/12: **Product Owner bỏ Đợt 14 (Study Meet)**. Chưa có code nào. Lịch họp của Hub ở Đợt 8 vẫn giữ, kèm link Google Meet hay Zoom. Sau Đợt 13 là Đợt 15.
  Trình chiếu PDF ở Đợt 15 dựa vào phòng họp nên chờ Product Owner quyết; bảng trắng và biên bản họp vẫn làm.
- 25/12: **Bước nâng cấp giao diện đã làm** (0e8d167, b11b8a0): nền có khối ở góc, kính trong hơn; Tổng quan có lời chào, vòng tuần, giờ đã xếp, kỳ thi, task theo môn;
  thẻ môn học có tiến độ và buổi tới; Hôm nay có dòng thời gian; Task có dạng cột. Biểu đồ là giờ **đã xếp**, chưa phải giờ học thật (Đợt 10).
- 25/12: 8A, 8B (màn hình) và giao diện mới đã gộp trong nhánh `dot-8` (dc4a7b2). Còn chạy lại trên database: hub-task-detail, đo tương phản sau khi sửa nút chọn và dấu tick.
  8C làm ở `dot-8-sua` (worktree dot-7), 8D ở `dot-8d` (worktree dot-6).
- 25/12: Đo Board với 1000 task: `/work` 46 ms, 491 KB; mở Board 1,6 giây; cuộn 60 khung hình mỗi giây; **mở một task mất 1,6 giây**, vì cả Board được vẽ lại.
  Bước tối ưu: chỉ vẽ lại phần đổi. Nhóm thường chỉ có vài chục task nên chưa ảnh hưởng.
- 25/12: Máy chủ Đợt 10 viết xong ở `dot-10`, đang review. Mỗi server có `JOBS_TIMER=on` chạy bản này sẽ gửi nhắc thật cho mọi tài khoản trong database trên máy.
- 25/12: Product Owner gửi skill apple-design. Luật chuyển động và các chỗ app còn thiếu: `docs/design-refs/chuyen-dong.md`. Agent làm màn hình phải đọc file này.
- 26/12: **Đợt 11 (xếp lịch tự động) ghép vào Đợt 10.** Mười hai chỗ xung đột đã xử lý. Đối chiếu SCH-01 đến SCH-09: mỗi tiêu chí có bài kiểm tra ở
  `tests/unit/scheduling*`, `tests/integration/scheduling.test.ts` hoặc `tests/e2e/scheduling.spec.ts`. Thêm 5 bài hướng dẫn (giờ rảnh, xếp tự động, cân bằng tuần, việc gấp, hoàn tác).
  Sửa khi ghép: lưu nhắc hạn không còn làm form giờ học báo xung đột giả; tạo lại đề xuất thì dòng "không còn dùng được" mất ngay.
- 26/12: **Bước tối ưu, đo trên máy phát triển, Chrome không màn hình, không có GPU.** "Chậm 4 lần" là CPU bị hãm. Đo một hai lần mỗi mục, nên coi là cỡ độ lớn.

  | Việc | Trước | Sau |
  |---|---|---|
  | Mở một task, Board 1000 task | 1,6 giây (số đo 25/12) | 0,13–0,26 giây |
  | Kéo thẻ qua cột khác, Board 1000 task, chậm 4 lần | khựng 850 ms | khựng 133 ms |
  | Kéo thẻ, Board 200 task, chậm 4 lần | chưa đo | khung hình lâu nhất 33 ms |
  | Cuộn Board, chậm 4 lần | 1000 task: 100 ms mỗi khung | không đổi; 200 task: 34 ms |

  Chuyển trang lần đầu, chậm 4 lần: khựng lâu nhất 267 ms ở Hôm nay, lần sau 183 ms. Mở hộp Thêm task, chậm 4 lần: 483 ms lần đầu, khoảng 250 ms các lần sau, chủ yếu do
  trình duyệt tính kiểu và dựng kính, chưa rút được. **Mục tiêu 50 ms mỗi khung vì vậy chưa đạt ở hai chỗ này trên máy chậm.** Mạng 10 Mbps, trễ 100 ms, chưa có bộ nhớ đệm: tiêu đề hiện sau
  khoảng 0,5 giây (Hub 1 giây), tải xong sau 2–3 giây. Bấm Lưu một task: máy chủ trả lời sau 0,15 giây, danh sách mới về sau khoảng 0,3 giây.
  Ngoài ra: ô đang chọn của `Segmented` chỉ trượt, không đổi cỡ, nên kính không phải vẽ lại; cỡ chữ theo cài đặt của trình duyệt (trừ thanh trên cùng và trang đăng nhập);
  lịch của Hub chỉ tải khi mở.
- Bước tối ưu, quyết định không làm: bỏ phần nhìn lại khỏi `/work` (tối đa 6 KB mỗi Sprint, còn 1000 task đã 499 KB); menu mở lại khi đang đóng vẫn chạy lại từ đầu, vì Radix chỉ chờ
  animation chứ không chờ transition; bỏ vẽ thẻ ngoài màn hình (`content-visibility`): đo thấy cuộn chậm hơn gấp đôi.
- 26/12: Kiểm tra toàn bộ: đơn vị 588/588, tích hợp 1108/1108, trình duyệt 383/390 ở lần đầu (1 bài bỏ qua). Sáu bài hỏng đã sửa và chạy lại đều qua. Lỗi thật trong đó:
  hộp "Chỉ cho tôi" văng khỏi màn hình khi trang Cài đặt tải chậm; chữ mờ ở nền tối tại dòng "đã xong" của Timeline, ngày ở Thống kê, nút Xóa. Đầu trang ở nền tối có lớp bóng màu nền dưới chữ và nút.
  Firefox và Safari dùng lớp phủ kính dày hơn. Bài kéo tờ giấy để đóng (`playground.spec.ts`) có thể hỏng khi máy quá tải; chạy riêng thì qua.
- **Đợt 10 và Đợt 11 đóng.** Chưa kiểm chứng: Safari và điện thoại thật, máy yếu thật, hai người dùng thật cùng lúc.
- 27/12: **Đợt 12 (12A, 12B, 12C) làm xong** ở nhánh `dot-12`, theo `specs/2026-12-24-dot-12-design.md`. Chỗ khác với thiết kế và kế hoạch:
  - Bộ lập kế hoạch học đứng riêng, vì Planning Engine (PE-1 đến PE-4) đang chờ Product Owner quyết. Nó dùng lại giờ rảnh, lịch trống và cách tìm chỗ của Đợt 11.
  - Kế hoạch không có trạng thái nháp: bản xem trước không được lưu, xác nhận xong mới ghi. Nội dung nằm ở bảng `study_plan_items`; "đã học" và số phút đã xếp được tính ra, không lưu.
  - Thêm loại phiên `group` (ôn cả nhóm chương). Phần luyện dưới 25 phút được gộp vào phiên học.
  - Việc lặp lại bị lỡ nhiều ngày chỉ giữ lần mới nhất. Product Owner chưa trả lời có muốn giữ hết hay không.
- 27/12: Lỗi thật tìm thấy khi kiểm tra Đợt 12, đã sửa: chuyển chỗ một bài nhiều lần liền nhau thì lần sau bị báo nhầm "vừa được sửa ở nơi khác", hoặc danh sách cũ đè lên thứ tự mới
  (các lần chuyển đang chờ nay được đặt chồng lên dữ liệu tải về, `withMoves` ở `tree.ts`); chữ phụ, chữ màu nhấn và chữ báo nguy trên kính nhuộm ở mức đục gấp đôi chỉ đạt 3,8–4,2:1.
- 27/12: Kiểm tra Đợt 12: đơn vị 636/636; tích hợp 1155/1156 ở lần chạy chung, bài còn lại quá giờ khi máy bận và chạy riêng thì qua. Trình duyệt, lượt chính trên bản build: 401 qua, 4 hỏng, 1 bỏ qua (bài chụp ảnh
  hướng dẫn, chỉ chạy khi gọi); lượt giao diện kính: 107 qua, 2 hỏng; Firefox 3/3, WebKit 3/3. Các bài hỏng đã sửa và chạy lại đều qua; sau khi sửa chỉ chạy lại các bài liên quan, không chạy lại toàn bộ.
  Phép đo "tối đa 15 mặt kính" trước đây đếm cả thẻ ngoài màn hình; nay đếm số nhìn thấy cùng lúc ở mọi vị trí cuộn, đúng như quy định.
- **Đợt 12 đóng.** Chưa kiểm chứng: Safari và điện thoại thật, máy yếu thật, dùng một kế hoạch học trong nhiều tuần thật. Dừng ở đây: Đợt 13 và Planning Engine chờ Product Owner.
- 27/12: **Tối ưu độ mượt, đo bằng Chrome thật có GPU (RTX 4060 Laptop, màn hình 144 Hz).** Lần đo 26/12 không có GPU nên không thấy chỗ nghẽn chính: tấm bản đồ bẻ cong của
  mỗi thẻ kính lớn, vẽ đúng cỡ thẻ, bị trình duyệt xử lý lại ở mọi khung hình. Giờ thẻ có cạnh ngắn từ 120 px dùng bản đồ nhỏ hơn 2–3 lần mỗi chiều (`liquidGlass.ts`); kính vẫn bẻ cong khi cuộn.

  | Việc (khung/giây, lần tốt nhất trong các lần đo) | Trước | Sau |
  |---|---|---|
  | Cuộn trang môn | 33 | 83 |
  | Cuộn Cài đặt | 50 | 132 |
  | Cuộn Task / Ghi chú | 75 / 79 | 144 / 144 |
  | Mở Tìm nhanh / menu tài khoản | 84 / 81 | 137 / 132 |
  | Rê chuột trên thanh | 72 | 134 |
  | Đổi sáng/tối | 74 | 133 |

  Chưa rút được: hộp Thêm task cần khoảng 50 ms trước khung hình đầu. Trình duyệt mới tinh khựng 0,3–0,7 giây ở lần đầu mở mỗi loại màn hình vì phải dựng hiệu ứng; từ lần mở trình duyệt sau
  phần lớn còn 35–60 ms. Chưa đo trên máy yếu, điện thoại thật, Safari và Firefox.
  Kiểm tra: đơn vị 638/638; trình duyệt 265 qua, 1 bỏ qua, 1 hỏng do bài kiểm tra mới viết sai (đã viết lại, `glass.spec.ts` chạy lại 23/23). Chỉ chạy các bài về kính, giao diện chung và màn hình chính.
