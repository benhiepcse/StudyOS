# Đưa StudyOS lên mạng (Vercel + Supabase, gói miễn phí)

Không gửi mật khẩu hay khóa bí mật cho ai, kể cả vào khung chat. Ở gói Free và Hobby, vượt giới hạn thì dịch vụ bị hạn chế,
không tự thu tiền; đừng bấm nâng cấp. Tên nút trên hai trang có thể đổi theo thời gian.

## 1. Tạo dự án Supabase
1. Đăng ký tại https://supabase.com, gói **Free**, bấm **New project**, vùng **Singapore**.
2. Mật khẩu cơ sở dữ liệu: **chỉ chữ và số**, từ 20 ký tự. Cất lại.

## 2. Chỉnh bảo mật
| Ở đâu | Đặt |
|---|---|
| Authentication > Sign In / Providers | Tắt "Allow new users to sign up". Giữ đăng nhập bằng email, không bật cách nào khác. Độ dài mật khẩu tối thiểu: 8 |
| Authentication > Sign In / Providers > Email | Bật "Secure email change", tắt "Secure password change" |
| Authentication > Multi-Factor | Tắt hết |
| Authentication > Rate Limits | Bật "Enable IP address forwarding", không nới các giới hạn |
| Project Settings > Data API | Tắt |
| Realtime > Settings | Tắt "Allow public access" |

Còn tùy chọn "đổi mật khẩu phải kèm mật khẩu hiện tại" (`security_update_password_require_current_password`): xem
`auth.md`, mục 6.

App cho đặt mật khẩu từ 4 ký tự: mật khẩu ngắn được trộn với khóa `TOKEN_SECRET` trước khi gửi cho Supabase, nên ô "độ dài tối
thiểu" ở trên vẫn để 8. Mật khẩu ngắn vẫn dễ đoán qua trang đăng nhập (sai 10 lần thì bị chặn 15 phút).

## 3. Điền file `.env.owner`
Tạo file `.env.owner` trong thư mục dự án:

```
NEXT_PUBLIC_SUPABASE_URL=https://....supabase.co
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
SUPABASE_SECRET_KEY=sb_secret_...
DB_URL=postgresql://postgres.<mã dự án>:<mật khẩu>@...pooler.supabase.com:5432/postgres
```

Ba dòng đầu ở **Project Settings > API Keys** (địa chỉ ở nút **Connect**). `DB_URL` là chuỗi **Session pooler** ở nút **Connect**.

## 4. Tạo bảng
```powershell
npm run online:setup
```
Lệnh tạo bảng, đặt mật khẩu cho app và ghi file `.env.vercel`.

## 5. Đưa web lên Vercel
1. Đăng ký tại https://vercel.com bằng GitHub, gói **Hobby** (chỉ dùng cá nhân, không kiếm tiền).
2. **Add New > Project**, chọn kho `StudyOS`.
3. Mở **Environment Variables**, dán toàn bộ nội dung file `.env.vercel`.
4. Bấm **Deploy**. Vùng Singapore đã ghi sẵn trong `vercel.json`.

## 6. Nối hai bên
1. Supabase > Authentication > URL Configuration: **Site URL** là địa chỉ web; thêm Redirect URL `https://<địa chỉ>/auth/callback**`.
2. Thêm dòng `APP_URL=https://<địa chỉ>` vào `.env.owner`, rồi chạy lại để bật việc nhắc mỗi phút:
```powershell
npm run online:setup
```

## 7. Tạo tài khoản
Mỗi người một lệnh; gửi riêng địa chỉ web, tên và mật khẩu tạm cho từng người.
```powershell
npm run user:create:live -- tentaikhoan "Tên hiển thị"
```

## 8. Sao lưu, nên làm mỗi tuần
Mở Docker rồi chạy:
```powershell
npm run online:backup
```

## Khi dự án bị tạm dừng
Cả tuần không có hoạt động thì Supabase có thể tạm dừng dự án và gửi email. Vào trang Supabase, bấm khôi phục.
