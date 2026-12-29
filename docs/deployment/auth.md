# Tài khoản và đăng nhập

## Dành cho chủ app: cấp tài khoản

App không có trang đăng ký. Bạn tạo từng tài khoản bằng lệnh, trên máy của bạn, trong thư mục dự án.

### Chuẩn bị, làm một lần

Tạo file tên `.env.owner` trong thư mục dự án, có hai dòng lấy từ trang quản lý Supabase của app thật:

```
NEXT_PUBLIC_SUPABASE_URL=https://...
SUPABASE_SECRET_KEY=sb_secret_...
```

Khóa này có toàn quyền trên dữ liệu: không gửi cho ai, không chép vào chỗ khác. Git tự bỏ qua file này.

### Tạo tài khoản cho một người

1. Chọn **tên tài khoản**: chữ thường không dấu, số, dấu chấm, gạch ngang hoặc gạch dưới, ví dụ `nguyenvanan`. Hoặc dùng **địa chỉ email thật** của người đó, để họ tự lấy lại được mật khẩu qua thư.
2. Mở cửa sổ dòng lệnh trong thư mục dự án rồi gõ, thay tên tài khoản và tên hiển thị. Tên hiển thị đặt trong ngoặc kép:

   ```
   npm run user:create:live -- nguyenvanan "Nguyễn Văn An"
   ```

3. Đọc dòng **Nơi tác động**. Dòng này phải ghi `APP THẬT` và đúng địa chỉ của bạn.
4. Màn hình hiện một **mật khẩu tạm**. Chép lại ngay: nó chỉ hiện một lần và không được lưu ở đâu.

Nếu tên hoặc email đó đã có tài khoản, lệnh báo như vậy và không thay đổi gì.

Tài khoản chỉ có tên thì không nhận được thư. Quên mật khẩu thì phải nhờ bạn đặt lại.

**Không đặt ra một địa chỉ email.** Ai có hộp thư đó, hoặc sau này đăng ký được nó, đều có thể bấm quên mật khẩu rồi vào tài khoản. Nếu người dùng không có email, hãy tạo tài khoản bằng tên. Gõ sai địa chỉ cũng nguy hiểm như vậy, nên kiểm tra kỹ trước khi nhấn Enter.

### Giao tài khoản

- Gửi địa chỉ app, tên tài khoản (hoặc email) và mật khẩu tạm bằng tin nhắn riêng, không gửi vào nhóm chung.
- Người nhận đăng nhập được ngay. Họ có thể tự đổi mật khẩu sau, nhưng app không bắt buộc. Nên nhắc họ đổi, vì bạn đã nhìn thấy mật khẩu tạm.

### Khi có người quên mật khẩu

- Tài khoản có email: họ tự bấm quên mật khẩu ở trang đăng nhập rồi mở liên kết trong thư, trên đúng trình duyệt đã bấm.
- Nếu họ không nhận được thư, hoặc địa chỉ không có hộp thư, bạn đặt lại giúp:

  ```
  npm run user:reset-password:live -- an@example.com
  ```

  Lệnh hiện một mật khẩu tạm mới và đăng xuất người đó khỏi mọi máy. Cũng dùng lệnh này khi nghi tài khoản bị lộ.

### Khi lệnh báo "Không chắc lệnh đã có tác dụng"

Mạng bị ngắt giữa chừng nên không biết Supabase đã làm hay chưa. Chạy `npm run user:reset-password:live` cho email đó để có một mật khẩu chắc chắn đúng. Nếu nó báo chưa có tài khoản thì chạy lại lệnh tạo.

### Thử trên máy của bạn

Muốn thử trước, dùng `npm run user:create` và `npm run user:reset-password`, không có `:live`. Hai lệnh này chỉ làm trên bản thử trên máy bạn, theo file `.env.local`. Tài khoản tạo ở đó không dùng được trên app thật.

## Dành cho người triển khai: danh sách kiểm tra

1. **Đăng ký luôn tắt** trong Supabase: tắt "Allow new users to sign up". `supabase/config.toml` chỉ áp dụng cho bản trên máy. Vẫn để bật đăng nhập bằng email, nếu không thì không ai đăng nhập được. Không bật Google hay cách đăng nhập nào khác.
2. **Địa chỉ người dùng.** Đặt `CLIENT_IP_HEADER` là header mà proxy của nơi triển khai tự ghi đè, ví dụ `x-real-ip`. Đặt `SUPABASE_SECRET_KEY` dạng `sb_secret_…`. Trong Supabase, bật Authentication > Rate Limits > **Enable IP address forwarding**. Thiếu một trong ba, mọi người dùng chung một giới hạn, và một kẻ tấn công có thể khóa tất cả.
3. **`X-Forwarded-Host`** phải do proxy ghi đè, vì phần kiểm tra `Origin` dựa vào nó.
4. **Địa chỉ được phép quay về.** Site URL là địa chỉ của app. Danh sách redirect chỉ có `https://<tên miền>/auth/callback**`; dấu `**` cần cho phần sau dấu `?`. Không thêm tên miền khác: danh sách này chặn thư khôi phục giả.
5. **Máy chủ gửi thư riêng (SMTP)** để thư khôi phục đến được. Bộ gửi thư có sẵn của Supabase chỉ gửi 2 thư mỗi giờ.
6. **Đổi mật khẩu phải kèm mật khẩu hiện tại.** Trong Supabase, bật tùy chọn yêu cầu mật khẩu hiện tại khi đổi mật khẩu (Management API: `security_update_password_require_current_password`). Khi tắt, ai lấy được một phiên đăng nhập có thể gọi thẳng Auth để đổi mật khẩu và chiếm hẳn tài khoản. Khôi phục bằng thư không bị ảnh hưởng.
7. **Tắt "Secure password change"** (`security_update_password_require_reauthentication`). Tùy chọn này đòi mã gửi qua thư khi phiên đã quá 24 giờ. App không có bước đó, nên việc đổi mật khẩu sẽ báo lỗi.
8. **Bật "Secure email change"**, để đổi email phải được xác nhận từ cả hộp thư cũ. Nếu tắt, ai lấy được một phiên đăng nhập có thể chuyển tài khoản sang hộp thư của họ.
9. **Tắt đăng ký xác thực nhiều lớp** (Authentication > Multi-Factor: tắt hết). App không có bước nhập mã. Người lấy được một phiên đăng nhập có thể tự gắn thiết bị của họ; từ đó Auth từ chối mọi lần đổi hoặc đặt lại mật khẩu không có mã, nên chủ tài khoản không tự lấy lại được.
10. **HTTPS**, vì cookie phiên có `Secure`. **Mật khẩu ngắn:** theo yêu cầu của chủ app, bản trên máy nhận mật khẩu dài bao nhiêu cũng được (tối đa 72 byte, giới hạn của Auth). Trước khi đưa lên mạng phải hỏi lại chủ app, và giới hạn số lần đoán mật khẩu theo từng tài khoản: mật khẩu bốn chữ số chỉ có 10.000 khả năng.
11. **`NEXT_PUBLIC_*`** được ghi cứng lúc build: đổi giá trị thì phải build lại.
12. **Việc chạy sau câu trả lời.** Khi máy chủ thư chậm, app trả lời trước rồi gửi tiếp bằng `after()` của Next. Nơi triển khai phải cho phép việc này.
13. **Thời gian chạy của API.** Nơi triển khai phải cho một yêu cầu API chạy ít nhất **20 giây**. Khi Auth chậm, đặt lại mật khẩu có thể mất khoảng 17 giây và đổi mật khẩu khoảng 15 giây. Bị cắt giữa chừng thì người dùng thấy lỗi dù mật khẩu có thể đã đổi.

14. **Tắt Data API** (Project Settings > Data API). App không dùng nó. `supabase/config.toml` chỉ tắt nó ở bản trên máy.
15. **Realtime chỉ nhận kênh riêng tư** (Realtime > Settings: tắt "Allow public access"). Nếu để mở, ai có khóa công khai cũng dùng được máy chủ của bạn để chuyển tin.

Trang web giữ token đăng nhập ngắn hạn trong bộ nhớ để nghe tín hiệu đồng bộ. Mã độc chạy được trong trang có thể lấy token đó và gọi thẳng Auth cho tới khi nó hết hạn, khoảng một giờ. Mục 6, 8 và 9 là thứ ngăn việc đó thành mất tài khoản, nên không được bỏ mục nào.

### Cổng Auth là công khai

Ai cũng gọi thẳng được địa chỉ Auth của Supabase, không qua app. Các kiểm tra trong app (`Origin`, thời gian trả lời đều nhau) không áp dụng cho lời gọi đó. Ví dụ, lệnh `/otp` của Auth trả lời khác nhau cho email có và không có tài khoản, nên người ngoài dò được ai đang dùng app. Lớp bảo vệ hiện có là **giới hạn số lần thử của chính Supabase** (Authentication > Rate Limits): giữ nó bật và đừng nới rộng.

**Chưa bật CAPTCHA trong Supabase.** App chưa gửi mã CAPTCHA, nên bật lên sẽ làm hỏng cả bốn việc: đăng nhập, quên mật khẩu, đặt lại mật khẩu và đổi mật khẩu. Chỉ bật sau khi app hỗ trợ CAPTCHA ở cả bốn chỗ.

Một phiên mở bằng liên kết khôi phục mà không đặt mật khẩu mới được Auth cho đổi mật khẩu không cần mật khẩu cũ, không có thời hạn. App kết thúc phiên đó khi có người đăng nhập lại trên cùng trình duyệt, hoặc ở lần mở trang đầu tiên sau một giờ. Còn hai khoảng hở nhỏ, khi đó phiên vẫn sống ở Auth:

- Người dùng không quay lại app.
- Auth lỗi hoặc quá chậm đúng lúc app kết thúc phiên, khi đăng nhập hoặc ngay sau khi đặt mật khẩu mới. Trình duyệt đã nhận phiên mới nên app không thử lại được. Log máy chủ ghi `[auth] không hủy được phiên khôi phục`. (Ở lần mở trang sau một giờ thì khác: app báo lỗi và thử lại ở lần mở sau.)

Thấy dòng log đó, hoặc nghi bị lộ thì chủ app chạy `npm run user:reset-password:live`, lệnh này hủy mọi phiên.

### Cần quyết định trước khi mở cho người dùng

- **Làm chậm theo từng tài khoản.** Giới hạn hiện chỉ tính theo địa chỉ IP. Chưa có gì làm chậm việc đoán mật khẩu của một tài khoản từ nhiều địa chỉ khác nhau.
