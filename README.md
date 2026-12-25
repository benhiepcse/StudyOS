# StudyOS

App quản lý việc học: môn học, thời khóa biểu, việc cần làm, phiên làm việc và lịch, đồng bộ giữa các thiết bị.
Hiện app chạy trên máy của bạn, chưa đưa lên mạng.

## Chạy trên máy

Cần có Node 26 trở lên và Docker Desktop đang mở.

1. Cài thư viện: `npm ci`
2. Bật cơ sở dữ liệu và Auth trên máy: `npm run db:start`
3. Chép `.env.example` thành `.env.local` rồi điền theo hướng dẫn trong file. Lấy giá trị bằng `npx supabase status -o env`.
4. Tạo tài khoản thử có sẵn dữ liệu mẫu: `npm run demo:create`. Mật khẩu hiện ngay trong cửa sổ lệnh.
5. Mở app: `npm run dev`, rồi vào http://127.0.0.1:3000

Tắt cơ sở dữ liệu bằng `npm run db:stop`; dữ liệu vẫn còn. `npm run db:reset` **xóa sạch** dữ liệu trên máy.

App không có trang đăng ký. Cách tạo tài khoản cho người khác nằm trong [docs/deployment/auth.md](docs/deployment/auth.md).

## Lệnh thường dùng

| Lệnh | Việc |
|---|---|
| `npm run demo:reset` | Tạo lại tài khoản thử và dữ liệu mẫu |
| `npm run user:create -- email "Tên"` | Tạo tài khoản trên máy |
| `npm run typecheck` | Kiểm tra kiểu |
| `npm test` | Test hàm thuần, không cần cơ sở dữ liệu |
| `npm run test:int` | Test API và phân quyền, cần cơ sở dữ liệu đang chạy |
| `npm run test:e2e` | Test bằng trình duyệt; lần đầu chạy `npx playwright install` |

Test tạo người dùng riêng và xóa sau khi chạy, không đụng tới tài khoản thử.

## Mã nguồn

- `src/modules/`: mỗi module có hàm thuần (`domain.ts`), nghiệp vụ và SQL (`service.ts`), kiểm tra đầu vào (`schema.ts`) và màn hình (`ui/`)
- `src/shared/`: đăng nhập, cơ sở dữ liệu, đồng bộ, thời gian, kính và bộ giao diện chung
- `supabase/migrations/`: schema và phân quyền theo từng người (RLS)
- `docs/`: thiết kế, kế hoạch, [giới hạn trình duyệt](docs/browser-support.md) và [việc cần làm khi triển khai](docs/deployment/auth.md)
