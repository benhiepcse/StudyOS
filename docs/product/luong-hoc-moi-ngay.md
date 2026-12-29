# Nên tự học bao nhiêu mỗi ngày

Cơ sở của `src/modules/scheduling/advice.ts` (mức đề xuất, cảnh báo) và `src/modules/tasks/room.ts` (chia buổi vào ngày). Tra ngày 28/12/2026, qua tóm tắt và
bản tin của các nghiên cứu, chưa đọc toàn văn. **Không có con số nào mà mọi chuyên gia đều đồng ý**; đây là chỗ các nguồn gặp nhau.

| Nguồn | Nói gì | Dùng vào đâu |
|---|---|---|
| [Quy định tín chỉ của Mỹ, 34 CFR 600.2](https://www.naicu.edu/policy-advocacy/regulation/credit-hour-definition) | Mỗi giờ lên lớp đi với ít nhất 2 giờ tự học | 15 tín chỉ: 15 giờ lớp + 30 giờ tự học mỗi tuần |
| [Hướng dẫn ECTS của châu Âu](https://education.ec.europa.eu/sites/default/files/document-library-docs/ects-users-guide_en.pdf) | Một năm học toàn thời gian là 1.500–1.800 giờ, gồm cả lên lớp | Chia khoảng 40 tuần: 38–45 giờ mỗi tuần, khớp với dòng trên |
| Ericsson và cộng sự 1993, [trích lại](https://web-wp.archive.org/web/20160320005137/http:/www.bulletproofmusician.com/how-many-hours-a-day-should-you-practice/) | Luyện tập rất tập trung: quá 2 giờ thì lợi ít dần, quá 4 giờ thì gần như không thêm | Ngày thường 4 giờ. Con số này còn tranh cãi |
| [Fernández-Alonso và cộng sự 2015](https://www.apa.org/news/press/releases/2015/03/math-science-homework) | Học sinh khoảng 14 tuổi: bài tập về nhà tốt nhất khoảng 1 giờ mỗi ngày | Không dùng cho sinh viên; người dùng nhỏ tuổi nên hạ giới hạn |
| [Khảo sát sinh viên y ôn thi](https://pmc.ncbi.nlm.nih.gov/articles/PMC11297510) và các khảo sát tương tự | Quá 8–11 giờ mỗi ngày không thấy điểm tăng thêm; có khảo sát không thấy liên hệ nào | Lý do không khuyên học lấp đầy cả ngày |
| [Pencavel 2015](https://docs.iza.org/dp8129.pdf) | Lao động nhà máy: quá khoảng 48–49 giờ mỗi tuần thì sản lượng tăng chậm lại | Cảnh báo "ít dần" |
| [WHO và ILO 2021](https://www.who.int/news/item/17-05-2021-long-working-hours-increasing-deaths-from-heart-disease-and-stroke-who-ilo) | Làm từ 55 giờ mỗi tuần: nguy cơ đột quỵ cao hơn khoảng 35 % so với 35–40 giờ | Cảnh báo sức khỏe |

## Con số của app
- **Đề xuất: 4 giờ ngày thường, 5 giờ cuối tuần**, tức 30 giờ mỗi tuần. Tỷ lệ 4 : 5 là lựa chọn của app để ra đúng 30 giờ, không nguồn nào nói thẳng.
- Cảnh báo tính thêm 15 giờ lên lớp mỗi tuần, vì app chưa trừ theo thời khóa biểu thật.
- **Giới hạn mặc định: 8 giờ ngày thường, 10 giờ cuối tuần**, do Product Owner chọn ngày 28/12/2026. Đây là trần, không phải mức nên học.
- Người dùng đặt giới hạn khác được. App nhắc, không cấm.

## Thuật toán
1. **Cần bao nhiêu mỗi ngày** (`shareWeek`): cộng giờ mỗi tuần của các việc lặp lại, chia cho các ngày theo 4 : 5; bên nào chạm giới hạn thì bên kia nhận phần còn lại.
2. **Buổi này vào ngày nào** (`roomyDate`): ngày đúng lịch đầu tiên mà `giờ đã có + buổi mới ≤ giới hạn`. Không vừa, dù chỉ 1 phút, thì cả buổi sang ngày kế tiếp.
   Giờ đã có gồm các việc lặp lại của ngày đó, kể cả đã xong, và phiên đã xếp trên lịch.
3. **Xoay vòng**: lần sau chỉ được đặt khi lần này xong, nên 5 môn mỗi môn 2 giờ với giới hạn 8 giờ thì mỗi môn tự học 4 trên 5 ngày.
4. **Hết chỗ thì nói**: quá ngày kết thúc mà không còn ngày nào đủ chỗ thì không tạo, và nói cách sửa.
