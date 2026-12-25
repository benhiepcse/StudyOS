# StudyOS đợt 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Một sinh viên đăng nhập, nhập thời khóa biểu cả kỳ, quản lý môn, task, tài liệu và lịch, thấy cùng dữ liệu trên mọi thiết bị, trong giao diện liquid glass thống nhất.

**Architecture:** Modular monolith Next.js. Trình duyệt chỉ gọi REST `/api/v1`; route handler gọi service của module; service chạy SQL trong transaction có gắn người dùng, và RLS chặn lần hai. Luật nghiệp vụ (chuyển trạng thái, lịch lặp, thời lượng) là hàm thuần, test không cần database.

**Tech Stack:** Next.js 16, React 19, TypeScript, Tailwind CSS 4, shadcn/ui, Supabase local (Postgres, Auth, Storage, Realtime), `postgres`, `zod`, `@tanstack/react-query`, `temporal-polyfill`, `@fullcalendar/react` 7.2, `lucide-react`, Vitest, Playwright, `@axe-core/playwright`.

**Spec:** `docs/superpowers/specs/2026-12-23-studyos-dot-1-design.md`

## Global Constraints

- Giao diện tiếng Việt; mã, tên bảng và API tiếng Anh.
- Múi giờ mặc định `Asia/Ho_Chi_Minh`, tuần bắt đầu thứ Hai. Database lưu `timestamptz`. "Hôm nay" tính theo múi giờ trong hồ sơ, không theo thiết bị.
- `weekday` và `week_start`: 0 = Chủ nhật … 6 = Thứ bảy.
- Mọi bảng nghiệp vụ ở schema `app`, có `id uuid`, `version bigint default 1`, `created_at`, `updated_at`; xóa mềm bằng `deleted_at`. RLS `ENABLE` và `FORCE` trên mọi bảng.
- Mọi lệnh ghi nhận `Idempotency-Key` (UUID); mọi lệnh sửa nhận `If-Match: "<version>"`. Bản cũ trả 409 `VERSION_CONFLICT`.
- Server lấy người dùng từ phiên đăng nhập, không bao giờ từ dữ liệu client gửi.
- Màu, vật liệu, bo góc, font: đúng mục 6 của spec, chỉ khai báo trong `src/shared/ui/tokens.css`. Component không viết mã màu trực tiếp.
- Kính không lồng trong kính (trừ viên chọn đang di chuyển); tối đa 15 mặt kính trên màn hình cùng lúc; hàng, chữ và số liệu nằm phẳng.
- Chữ đạt 4,5:1, icon 3:1, ở cả sáng, tối và bản kính mờ. Vùng chạm tối thiểu 44 px trên cảm ứng.
- Không đưa khóa bí mật vào git. File `.env.local` chỉ có ở máy.
- Kết thúc mỗi commit bằng `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. **Bấm Lưu hai lần khi mạng chậm:** chỉ có một bản ghi (Task 5).
2. **Phiên đăng nhập hết hạn khi đang gõ:** hỏi đăng nhập lại, chữ đã gõ còn nguyên (Task 7).
3. **Điện thoại đặt múi giờ khác hồ sơ:** Today và Calendar vẫn đúng ngày theo hồ sơ (Task 10).
4. **Tìm tiếng Việt không dấu:** gõ `toan` ra "Toán cao cấp" (Task 9).
5. **Phiên làm việc qua nửa đêm:** hiện ở cả hai ngày, thời lượng không bị đếm đôi (Task 10).

## Cấu trúc file

```
supabase/migrations/            schema, quyền, RLS
src/app/(auth)/  (app)/  api/v1/  ui-playground/
src/modules/{identity,academic,tasks,calendar,documents,dashboard}/
    domain.ts      hàm thuần, kiểu dữ liệu
    service.ts     use case + SQL trong transaction
    schema.ts      kiểm tra đầu vào bằng zod
    ui/            component của module
src/shared/{db,auth,http,time,sync,glass,ui}/
tests/{unit,integration,e2e}/
```

Module chỉ import `service.ts` và `domain.ts` của module khác.

**Ba mốc để bạn xem thử:** sau Task 3 (bộ giao diện), Task 9 (đăng nhập và task dùng được), Task 15 (đủ đợt 1).

---

### Task 1: Nền dự án, công cụ test và token màu

**Files:**
- Create: `vitest.config.ts`, `playwright.config.ts`, `postcss.config.mjs`, `src/app/globals.css`, `src/shared/ui/tokens.css`, `src/shared/ui/theme.ts`
- Modify: `package.json`, `src/app/layout.tsx`, `src/shared/glass/glass.css`, `CLAUDE.md`
- Test: `tests/unit/tokens.test.ts`

**Interfaces:**
- Produces: biến CSS `--bg --surface --text --text-2 --border --primary --on-primary --primary-tint`, `--mod-<tên>` và `--mod-<tên>-ink` cho 12 module, `--st-overdue|warning|completed|progress|low` cùng bản `-ink`; `setTheme(t: "light" | "dark" | "system"): void` ghi `data-theme` lên `<html>`.

- [ ] **Step 1:** `git init`, commit trạng thái hiện tại lên nhánh `main`, tạo nhánh `dot-1`.
- [ ] **Step 2:** Cài các gói ở Tech Stack. Thêm script `test`, `test:int`, `test:e2e`. Chạy `npx shadcn init` với biến CSS.
- [ ] **Step 3: Viết test hỏng.** Đọc `tokens.css`, tính tương phản cho cả hai chế độ:

```ts
test.each(["light", "dark"])("%s: chữ đạt AA", (theme) => {
  const t = readTokens(theme);
  expect(contrast(t["--text"], t["--bg"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--text-2"], t["--bg"])).toBeGreaterThanOrEqual(4.5);
  expect(contrast(t["--on-primary"], t["--primary"])).toBeGreaterThanOrEqual(4.5);
  for (const m of MODULES) expect(contrast(t[`--mod-${m}-ink`], t["--surface"])).toBeGreaterThanOrEqual(4.5);
});
```

- [ ] **Step 4:** `npm test` → FAIL (chưa có `tokens.css`).
- [ ] **Step 5:** Viết `tokens.css` theo bảng 6.3. Chế độ tối áp dụng khi `[data-theme="dark"]`, hoặc theo hệ thống khi không đặt `data-theme`. Đổi `glass.css` sang cùng cách chọn chế độ, và `--glass-accent-ink` sang `--primary`. Nạp hai font bằng `next/font` với subset `vietnamese`.
- [ ] **Step 6:** Trong `CLAUDE.md`, **ngoài** khối `meniscus:rules`, thêm mục "StudyOS": accent `#2B6BFF` của khối trên được thay bằng `--primary`; không viết mã màu trong component; trỏ tới spec.
- [ ] **Step 7:** `npm test` → PASS. `npx next build` → thành công. Commit `chore: project tooling and design tokens`.

### Task 2: Bộ máy vật liệu kính

**Files:**
- Create: `src/shared/glass/materials.ts`, `src/shared/glass/Glass.tsx`, `src/shared/glass/Aurora.tsx`
- Modify: `src/shared/glass/GlassBody.tsx` (rút phần gắn filter thành hook `useGlassFilter`), `src/shared/glass/glass.css`
- Test: `tests/unit/materials.test.ts`, `tests/e2e/glass.spec.ts`

**Interfaces:**
- Consumes: `mountFilter`, `supportsSvgBackdrop`, `squircleCorners` (đã có).
- Produces:
  - `type Material = "clear" | "frosted" | "tinted" | "elevated" | "interactive" | "dense"`
  - `optics(material: Material, radius: number, shape?: "bevel" | "convex"): { bezel: number; displacement: number; blur: number; profile: Profile }`
  - `<Glass material radius module? shape? interactive? as? className>`: tự đo kích thước bằng `ResizeObserver`
  - `<Aurora module>`: nền có chi tiết cho mỗi màn hình

- [ ] **Step 1: Viết test hỏng.**

```ts
expect(optics("elevated", 24)).toEqual({ bezel: 24, displacement: 9.6, blur: 12, profile: "bevel" });
expect(optics("clear", 22, "convex")).toEqual({ bezel: 22, displacement: 11, blur: 1, profile: "convex" });
```

- [ ] **Step 2:** `npm test` → FAIL. Viết `materials.ts` theo bảng 6.2. `npm test` → PASS.
- [ ] **Step 3:** Viết `Glass` và `Aurora`. Kích thước đổi thì vẽ lại filter tối đa một lần mỗi khung hình. Mặt kính ra ngoài màn hình thì gỡ filter bằng `IntersectionObserver`.
- [ ] **Step 4: Test Playwright:** đổi chiều rộng khung chứa từ 300 sang 500 px thì filter có `width="500"`; tháo component thì không còn `<filter>` thừa; với `prefers-reduced-transparency` thì `backdrop-filter` là `none`; app icon vẫn hiển thị như ảnh cũ.
- [ ] **Step 5:** `npm run test:e2e -- glass` → PASS. Commit `feat: glass material engine`.

### Task 3: Thư viện component và `/ui-playground`

**Files:**
- Create: `src/shared/ui/{Button,IconButton,Field,Select,Checkbox,Switch,Segmented,Card,StatCard,Badge,Progress,Menu,Dialog,Sheet,Popover,Tooltip,Toast,Skeleton,EmptyState,Separator}.tsx`, `src/app/ui-playground/page.tsx`
- Delete: `src/app/preview/app-icon/` (chuyển nội dung vào playground)
- Test: `tests/e2e/playground.spec.ts`

**Interfaces:**
- Produces: các component trên, dựng trên primitive của shadcn/ui để giữ hành vi bàn phím. Chữ ký dùng chung: `Button({ variant: "primary" | "glass" | "danger", size?: "md" | "touch", loading? })`, `Field({ label, error?, hint? } & InputProps)`, `Sheet({ open, onOpenChange, title })` (sheet ở điện thoại, dialog từ 768 px), `toast({ title, action? })`.

- [ ] **Step 1:** Dựng component theo kích thước trong các đặc tả Meniscus, lấy từ `docs/design-refs/meniscus-components.md` (tìm `# Task: the <tên> component`). Những giá trị bắt buộc: nút 36 px (cảm ứng 44), dialog bán kính 24 rộng 320–420, menu bán kính 16 cách nút mở 6–8 px, toast rộng 280–360 cách nhau 8 px, badge và progress là phẳng. Trong dialog, ô nhập là rãnh phẳng, không phải kính.
- [ ] **Step 2:** Playground hiện mọi component, đủ trạng thái, sáu vật liệu, và thanh chỉnh khúc xạ, độ trong, blur, hướng sáng, sắc độ. Trong production route này gọi `notFound()`.
- [ ] **Step 3: Test Playwright:**
  - axe không báo lỗi `serious` hoặc `critical`, ở sáng và tối
  - Tab đi qua mọi điều khiển; Esc đóng dialog, menu, sheet và trả focus về nút mở
  - mỗi thanh chỉnh làm đổi đúng thuộc tính của filter hoặc biến CSS
  - 360, 768, 1024, 1440 px không tràn ngang
  - bản production trả 404 cho `/ui-playground`
- [ ] **Step 4:** Chụp ảnh sáng, tối, bản kính mờ, `--glass-amount` 0.5 và 2; soát theo checklist trong `CLAUDE.md`, sửa đến khi đạt. Lưu vào `docs/screenshots/ui/`.
- [ ] **Step 5:** Commit `feat: glass component library and playground`. **Mốc 1.**

### Task 4: Database, vai trò và RLS

**Files:**
- Create: `supabase/config.toml`, `supabase/migrations/0001_foundation.sql`, `supabase/seed.sql`, `src/shared/db/client.ts`, `.env.example`
- Test: `tests/integration/db.test.ts`, `tests/integration/helpers.ts`

**Interfaces:**
- Produces:
  - SQL: `app.actor_id() → uuid`, `app.bump_revision(p_plan boolean) → bigint`, bảng `app.profiles`, `app.user_state`, `app.idempotency_keys`
  - `withActor<T>(userId: string, fn: (tx: Tx) => Promise<T>): Promise<T>`
  - Test: `createUser(): Promise<{ id: string; accessToken: string }>`

**Cần trước:** Docker Desktop đang chạy.

- [ ] **Step 1:** `npx supabase init`, `npx supabase start`. Ghi khóa local vào `.env.local`.
- [ ] **Step 2: Viết test hỏng:**
  - tạo user thì có đúng một `profiles` (múi giờ `Asia/Ho_Chi_Minh`, `week_start` 1) và một `user_state`
  - `withActor(A)` không đọc và không sửa được hồ sơ của B
  - truy vấn không gắn người dùng trả 0 hàng
  - 20 lệnh `withActor` đồng thời của A và B không lẫn người dùng
  - vai trò `app_runtime` có `rolbypassrls = false` và không sở hữu bảng nào
  - mọi bảng trong schema `app` có `relrowsecurity` và `relforcerowsecurity`
- [ ] **Step 3:** Viết migration. `withActor` mở transaction và gọi `set_config('app.actor_id', $1, true)`. Vai trò `app_runtime` tạo **không** mật khẩu trong migration; `seed.sql` chỉ đặt mật khẩu cho máy local. `app.bump_revision` là `SECURITY DEFINER`, cố định `search_path`, chỉ tác động lên `app.actor_id()`: tăng `sync_rev` (và `plan_rev` nếu `p_plan`), rồi gọi `realtime.send` trong khối bắt lỗi để tín hiệu hỏng không làm hỏng lệnh lưu. Schema `app` không mở qua Data API.
- [ ] **Step 4:** `npm run test:int -- db` → PASS. Commit `feat: database foundation with row level security`.

### Task 5: Hợp đồng API

**Files:**
- Create: `src/shared/http/{route,errors,client}.ts`
- Test: `tests/integration/http.test.ts`

**Interfaces:**
- Produces:
  - `route<I, O>(opts: { input?: ZodType<I>; write?: boolean; versioned?: boolean; run: (ctx: { userId: string; tx: Tx; input: I; params: Record<string, string>; version?: number }) => Promise<O> }): RouteHandler`
  - `class ApiError(code: ErrorCode, status: number, details?: unknown)`, với `ErrorCode = "VALIDATION" | "UNAUTHENTICATED" | "NOT_FOUND" | "VERSION_CONFLICT" | "IDEMPOTENCY_MISMATCH" | "INVALID_TRANSITION" | "RATE_LIMITED"`
  - Client: `api<T>(method, path, body?, opts?: { version?: number; idempotencyKey?: string }): Promise<T>`
- Thành công: `{ data, request_id }`. Lỗi: `{ error: { code, message, details? }, request_id }`.

- [ ] **Step 1: Viết test hỏng** qua một route giả trong test:
  - không đăng nhập → 401; sai đầu vào → 422 kèm tên trường; bản ghi của người khác → 404
  - `versioned` mà thiếu `If-Match` → 422; phiên bản cũ → 409 `VERSION_CONFLICT`
  - **hai yêu cầu đồng thời cùng `Idempotency-Key` → một bản ghi, hai phản hồi giống nhau**
  - cùng khóa, khác nội dung → 409 `IDEMPOTENCY_MISMATCH`
  - lệnh ghi có `Origin` lạ → 403
- [ ] **Step 2:** Viết `route`. Khóa idempotency được chèn trong cùng transaction với lệnh ghi. Lỗi ngoài dự kiến trả 500 chung, log có `request_id` và không có nội dung người dùng.
- [ ] **Step 3:** `npm run test:int -- http` → PASS. Commit `feat: api contract`.

### Task 6: Đăng nhập, khôi phục và đổi mật khẩu

> Quyết định 23/12/2026: không có đăng ký và Google. Product Owner tạo tài khoản bằng `npm run user:create`; người dùng tự đổi mật khẩu trong Cài đặt, không bắt buộc.

**Files:**
- Create: `src/shared/auth/session.ts`, `src/proxy.ts`, `src/app/api/v1/auth/{sign-in,sign-out,recover,reset,change-password}/route.ts`, `src/app/auth/callback/route.ts`, `src/app/(auth)/{layout,sign-in/page,recover/page,reset/page}.tsx`, `src/modules/identity/ui/SignInCard.tsx`, `src/modules/identity/ui/sign-in-card.css`
- Test: `tests/e2e/auth.spec.ts`

**Interfaces:**
- Produces: `requireUser(): Promise<{ id: string; email: string }>`; cookie phiên `HttpOnly`, `Secure` (production), `SameSite=Lax`.

- [ ] **Step 1: Viết test hỏng:** tài khoản được cấp đăng nhập vào `/today`; không có đường nào tự tạo tài khoản; đổi mật khẩu thì mật khẩu cũ hết dùng được và thiết bị khác bị đăng xuất; sai mật khẩu thì thẻ lắc, `role="alert"` ghi "Email hoặc mật khẩu không đúng", ô mật khẩu được chọn sẵn; bị giới hạn thì ghi "Thử lại sau ít phút"; email không tồn tại có **cùng** thông báo như sai mật khẩu; đăng xuất rồi bấm Back không thấy dữ liệu; mở `/today` khi chưa đăng nhập thì về `/sign-in` và quay lại đúng trang sau đó; `next=https://evil.example` bị bỏ qua.
- [ ] **Step 2:** Chuyển #062 trong `docs/design-refs/signin.txt` thành React: giữ cấu trúc, đường cong, thời lượng và dòng giấy phép MIT ở đầu file; đổi màu sang token. Bỏ dữ liệu mẫu, mật khẩu mẫu, độ trễ giả và "tries left". Trạng thái `busy` theo yêu cầu thật. Thẻ là `<Glass material="frosted">` trên `<Aurora module="dashboard">`. Màn hình chào hiện tên thật rồi vào app.
- [ ] **Step 3:** Form đổi mật khẩu dùng lại được, đặt trong trang Cài đặt. Email khôi phục ở local đọc từ hộp thư của Supabase local.
- [ ] **Step 4:** Kiểm tra bàn phím, sáng/tối, 360 px, giảm chuyển động. `npm run test:e2e -- auth` → PASS. Commit `feat: authentication`.

### Task 7: Khung ứng dụng

**Files:**
- Create: `src/app/(app)/layout.tsx`, `src/shared/ui/shell/{Sidebar,TabBar,Header,ReauthDialog}.tsx`, `src/shared/ui/shell/sidebar.css`, `src/shared/ui/nav.ts`, `src/shared/http/QueryProvider.tsx`
- Test: `tests/e2e/shell.spec.ts`

**Interfaces:**
- Produces: `NAV: { href: string; label: string; icon: LucideIcon; module: Module }[]` gồm Tổng quan, Inbox, Hôm nay, Tuần này, Lịch, Tất cả task, Môn học, Tài liệu, Cài đặt; `PageHeader({ title, module, actions? })`; `ReauthDialog` mở khi API trả 401.

- [ ] **Step 1: Viết test hỏng:** sidebar mở/thu gọn 248/76 px và nhớ sau khi tải lại, không giật khung lúc tải; mũi tên lên/xuống di chuyển focus; mục đang mở có `aria-current="page"`; dưới 768 px chỉ có thanh tab; `sáng/tối/hệ thống` nhớ sau khi tải lại; **phiên hết hạn khi form đang mở → hiện hộp đăng nhập lại, đăng nhập xong nội dung đang gõ còn nguyên và lưu được**.
- [ ] **Step 2:** Chuyển rail #040 trong `docs/design-refs/dashboard.txt` thành `Sidebar`: giữ chuyển động và giấy phép, dùng liên kết thật thay cho nút, `<Glass material="frosted">`, tên module lấy từ `NAV`. Trạng thái mở lưu bằng cookie để server dựng đúng ngay lần đầu.
- [ ] **Step 3:** `TabBar` theo đặc tả tab-bar: cao 60, cách đáy 16 cộng vùng an toàn, viên chọn bán kính 26, nút Thêm là vòng kính riêng cách 12 px. Header 80 px chưa có chuông thông báo (đợt 3).
- [ ] **Step 4:** `npm run test:e2e -- shell` → PASS. Commit `feat: app shell`.

### Task 8: Học kỳ, môn học, chủ đề

**Files:**
- Create: `supabase/migrations/0002_academic.sql`, `src/modules/academic/{schema,service}.ts`, `src/modules/academic/ui/{SubjectGrid,SubjectForm,SubjectPage}.tsx`, `src/app/api/v1/{semesters,subjects,topics}/route.ts` cùng `[id]/route.ts`, `src/app/(app)/subjects/page.tsx`, `src/app/(app)/subjects/[id]/page.tsx`
- Test: `tests/integration/academic.test.ts`, `tests/e2e/subjects.spec.ts`

**Interfaces:**
- Produces: `SubjectDTO { id; semesterId; name; color; notes: string | null; archivedAt: string | null; version }`; `listSubjects(tx, { includeArchived? })`; ràng buộc `UNIQUE (id, user_id)` trên `subjects` để bảng khác tạo khóa ngoại ghép.

- [ ] **Step 1: Viết test hỏng:** CRUD; môn của A gắn vào học kỳ của B bị database từ chối; lưu trữ môn thì ẩn khỏi danh sách nhưng vẫn mở được và giữ liên kết; hai môn cùng tên được phép; màu ngoài bảng 12 màu bị từ chối.
- [ ] **Step 2:** Viết migration (`semesters`, `subjects`, `topics` theo SDD mục 6, kèm RLS), service, route, UI. Lần đầu chưa có học kỳ thì form môn học tạo luôn học kỳ.
- [ ] **Step 3:** Chạy hai bộ test → PASS. Commit `feat: semesters, subjects and topics`.

### Task 9: Task, Inbox và checklist

**Files:**
- Create: `supabase/migrations/0003_tasks.sql`, `src/modules/tasks/{domain,schema,service}.ts`, `src/modules/tasks/ui/{TaskRow,TaskList,TaskForm,QuickAdd,TaskFilters}.tsx`, `src/app/api/v1/tasks/…` (gồm `[id]/transition`, `[id]/checklist`), `src/app/(app)/{inbox,tasks}/page.tsx`
- Test: `tests/unit/tasks.test.ts`, `tests/integration/tasks.test.ts`, `tests/e2e/tasks.spec.ts`

**Interfaces:**
- Produces:
  - `type TaskStatus = "todo" | "in_progress" | "blocked" | "completed"`
  - `transition(from: TaskStatus, to: TaskStatus): boolean`
  - `reopenStatus(progressPct: number): "todo" | "in_progress"`
  - `remainingAfterEstimate(prev: { estimated: number | null; remaining: number | null }, next: number | null): number | null`
  - `isOverdue(task: { dueAt: string | null; status: TaskStatus }, now: Temporal.Instant): boolean`
  - `TaskDTO { id; title; description; subjectId; priority; status; dueAt; estimatedMin; remainingMin; splitAllowed; progressPct; completedAt; checklist: { id; title; checked }[]; version }`
  - `<QuickAdd>` gắn vào nút Thêm của khung ứng dụng

- [ ] **Step 1: Viết test hỏng cho hàm thuần:**

```ts
expect(transition("todo", "completed")).toBe(true);
expect(transition("blocked", "completed")).toBe(true);
expect(transition("completed", "blocked")).toBe(false);
expect(reopenStatus(0)).toBe("todo");
expect(reopenStatus(40)).toBe("in_progress");
expect(remainingAfterEstimate({ estimated: null, remaining: null }, 60)).toBe(60);
expect(remainingAfterEstimate({ estimated: 60, remaining: 20 }, 90)).toBe(50);
expect(remainingAfterEstimate({ estimated: 90, remaining: 20 }, 30)).toBe(0);
expect(remainingAfterEstimate({ estimated: 60, remaining: 20 }, null)).toBeNull();
```

- [ ] **Step 2:** `npm test` → FAIL. Viết `domain.ts`. → PASS.
- [ ] **Step 3: Viết test hỏng cho database:** hoàn thành giữ nguyên `progress_pct` và `remaining_min`, đặt `completed_at` theo giờ server; mở lại xóa `completed_at` và trả số cũ; `CHECK` từ chối trường hợp chỉ một trong `estimated_min`, `remaining_min` là NULL; môn của người khác bị từ chối; hai bên cùng sửa một phiên bản → một bên 409; sửa tay `remaining_min` thì lấy đúng số đã nhập, kể cả khi lớn hơn ước lượng; tìm `toan` ra "Toán cao cấp" và `dien` ra "Điện tử"; lệnh ghi đổi thời lượng hoặc hạn tăng `plan_rev`, đổi mô tả thì chỉ tăng `sync_rev`.
- [ ] **Step 4:** Viết migration (`tasks`, `task_checklists` theo SDD mục 7), service, route. Tạo sẵn cột `hub_id` và `review_required`, nhưng `CHECK` buộc `hub_id IS NULL` đến đợt 2. Tìm kiếm dùng cột sinh ra từ một hàm `IMMUTABLE` bọc `unaccent`.
- [ ] **Step 5: UI và test Playwright:** Thêm nhanh chỉ cần tên, Enter là lưu vào Inbox; Inbox là task chưa có môn và chưa có hạn; chọn ngày mà không chọn giờ thì hạn là 23:59; tick xong có toast Hoàn tác; quá hạn có cả icon và chữ; 409 hiện "Dữ liệu đã đổi ở nơi khác" kèm hai lựa chọn: tải bản mới, hoặc giữ nội dung của tôi để sửa tiếp.
- [ ] **Step 6:** Chạy ba bộ test → PASS. Commit `feat: tasks and inbox`. **Mốc 2.**

### Task 10: Phiên làm việc, Hôm nay và Tuần này

**Files:**
- Create: `supabase/migrations/0004_time_blocks.sql`, `src/shared/time/{zone,range}.ts`, `src/modules/calendar/{domain,schema,service}.ts`, `src/app/api/v1/time-blocks/…`, `src/app/(app)/{today,week}/page.tsx`, `src/modules/calendar/ui/{DayPlan,WeekPlan,BlockForm}.tsx`
- Test: `tests/unit/time.test.ts`, `tests/integration/time-blocks.test.ts`, `tests/e2e/planner.spec.ts`

**Interfaces:**
- Produces:
  - `dayRange(date: Temporal.PlainDate, tz: string): { from: Temporal.Instant; to: Temporal.Instant }`
  - `weekRange(date: Temporal.PlainDate, tz: string, weekStart: number): { from; to }`
  - `minutesWithin(block: { startAt; endAt }, range: { from; to }): number`
  - `BlockDTO { id; taskId; startAt; endAt; locked; conflict: "DEADLINE_MOVED" | "OVERLAP" | null; version }`

- [ ] **Step 1: Viết test hỏng:** `dayRange` cho `America/New_York` ngày 2026-03-08 dài 23 giờ; **khối 23:00–01:00 cho 60 phút ở mỗi ngày**; tuần bắt đầu thứ Hai và Chủ nhật.
- [ ] **Step 2:** Viết hàm. `npm test` → PASS.
- [ ] **Step 3: Test database:** `end_at > start_at`; hai phiên chồng nhau trả 409; phiên chồng lên sự kiện cố định (có từ Task 11) vẫn lưu được và có `OVERLAP`; phiên nằm sau hạn vẫn lưu được và có `DEADLINE_MOVED`; phiên tương lai của task đã xong không có trong kết quả, mở lại task thì hiện lại; khóa được phiên, và phiên khóa không kéo được.
- [ ] **Step 4: UI và test Playwright:** Hôm nay gồm việc quá hạn, đến hạn hôm nay và phiên trong ngày; Tuần này gồm bảy cột (điện thoại là danh sách theo ngày); kéo phiên từ thứ Ba sang thứ Tư thì hạn không đổi; làm được cùng việc đó bằng bàn phím qua form; **trình duyệt đặt múi giờ `America/Los_Angeles` vẫn hiện "hôm nay" theo hồ sơ `Asia/Ho_Chi_Minh`**.
- [ ] **Step 5:** Chạy ba bộ test → PASS. Commit `feat: time blocks, today and week`.

### Task 11: Sự kiện và lịch học lặp

**Files:**
- Create: `supabase/migrations/0005_events.sql`, `src/modules/calendar/series.ts`, `src/modules/calendar/series-service.ts`, `src/app/api/v1/{events,event-series}/…`, `src/modules/calendar/ui/{EventForm,TimetableForm,SeriesScopeDialog}.tsx`
- Test: `tests/unit/series.test.ts`, `tests/integration/series.test.ts`

**Interfaces:**
- Consumes: `dayRange`, bảng `subjects`.
- Produces:
  - `Series { id; weekday; localStart; localEnd; timezone; startDate; endDate; intervalWeeks; … }`, `SeriesException { occurrenceDate; action: "cancelled" | "moved"; startAt?; endAt?; location? }`
  - `expandSeries(s: Series, ex: SeriesException[], range: { from; to }): Occurrence[]`
  - `Occurrence { key: string; seriesId; originalDate; startAt; endAt; location; moved: boolean }`, với `key = "series:" + id + ":" + originalDate`
  - `editSeries(tx, id, { scope: "one" | "following" | "all"; occurrenceDate; patch; version }): Promise<{ seriesId: string; droppedExceptions: number }>`

- [ ] **Step 1: Viết test hỏng cho `expandSeries`:** buổi đầu là thứ khớp đầu tiên từ `startDate` trở đi; cách tuần đếm từ buổi đầu; tính cả buổi rơi đúng `endDate`; buổi hủy không có; buổi dời giữ khóa gốc; **buổi dời từ ngoài vào trong khoảng thì có, dời ra ngoài thì không**; giờ địa phương giữ nguyên qua đổi giờ mùa ở `Europe/London`; khoảng xem 90 ngày cho 13 buổi.
- [ ] **Step 2:** Viết `expandSeries` bằng `Temporal.ZonedDateTime`. `npm test` → PASS.
- [ ] **Step 3: Test hỏng cho `editSeries`:**
  - `one`: chỉ thêm một ngoại lệ
  - `following`: quy tắc cũ kết thúc trước ngày đó, quy tắc mới bắt đầu đúng ngày đó, nhịp cách tuần không lệch; ngoại lệ về sau chuyển theo
  - `following` tại buổi đầu tiên: xử lý như `all`, không để lại quy tắc rỗng
  - đổi thứ trong tuần: ngoại lệ về sau bị bỏ, và số bị bỏ được trả về để báo người dùng
- [ ] **Step 4:** Viết migration (`calendar_events`, `event_series`, `event_series_exceptions` theo spec 3.1), service, route. `kind` của sự kiện: `class | exam | meeting | other`; `exam` khóa mặc định. Trùng lịch trả `warnings`, không chặn.
- [ ] **Step 5:** `TimetableForm` cho nhập nhiều buổi mỗi môn trong một lần lưu, cùng một transaction. `SeriesScopeDialog` hỏi ba phạm vi khi sửa hoặc xóa.
- [ ] **Step 6:** Chạy test → PASS. Commit `feat: events and recurring timetable`.

### Task 12: Calendar tổng hợp

**Files:**
- Create: `src/modules/calendar/projection.ts`, `src/app/api/v1/calendar/route.ts`, `src/app/(app)/calendar/page.tsx`, `src/modules/calendar/ui/{CalendarView,CalendarFilters}.tsx`, `src/modules/calendar/ui/calendar.css`
- Test: `tests/integration/calendar.test.ts`, `tests/e2e/calendar.spec.ts`

**Interfaces:**
- Produces: `CalendarItem { key; kind: "deadline" | "event" | "class" | "exam" | "block"; title; startAt; endAt: string | null; subjectId; color; locked; sourceId; version }`; `getCalendar(tx, { from; to; subjectIds?; kinds? }): Promise<CalendarItem[]>`

- [ ] **Step 1: Viết test hỏng:** một task có hạn và một phiên cho hai mục, khóa `task:{id}:due` và `block:{id}`, không sinh bản ghi mới; lọc theo môn và loại; khoảng trên 90 ngày trả 422; dữ liệu của B không xuất hiện.
- [ ] **Step 2:** Viết projection đọc bốn nguồn, không ghi gì.
- [ ] **Step 3:** UI bằng `@fullcalendar/react` 7 (đọc tài liệu bản 7 trước, API khác bản 6): Day, Week, Month, Agenda; tiếng Việt; màu theo token, trên nền `<Glass material="dense">`. Kéo được phiên và sự kiện không khóa. Kéo buổi học thì hỏi phạm vi; hạn chót không kéo được. Lưu lỗi thì mục trở về chỗ cũ và có thông báo. Điện thoại mở sẵn Agenda.
- [ ] **Step 4: Test Playwright:** nhập môn có hai buổi mỗi tuần cho cả kỳ trong một form, rồi thấy đúng buổi ở tuần đầu, tuần cuối; hủy một buổi chỉ mất buổi đó; loại mục phân biệt được bằng icon, không chỉ bằng màu.
- [ ] **Step 5:** Chạy test → PASS. Commit `feat: unified calendar`.

### Task 13: Tài liệu cá nhân

**Files:**
- Create: `supabase/migrations/0006_documents.sql`, `src/modules/documents/{domain,schema,service,storage}.ts`, `src/app/api/v1/documents/…` (gồm `init`, `[id]/finalize`, `[id]/download`), `src/app/(app)/documents/page.tsx`, `src/modules/documents/ui/{DocumentList,UploadSheet}.tsx`
- Test: `tests/unit/documents.test.ts`, `tests/integration/documents.test.ts`, `tests/e2e/documents.spec.ts`

**Interfaces:**
- Produces: `MAX_BYTES = 26_214_400`; `detectType(bytes: Uint8Array): Promise<AllowedType | null>` với `AllowedType = "pdf" | "docx" | "pptx" | "png" | "jpg" | "webp"`; `safeLink(url: string): boolean` chỉ nhận `http:` và `https:`.

- [ ] **Step 1: Viết test hỏng:** file `.exe` đổi tên thành `.pdf` bị từ chối và bị xóa khỏi kho; file quá 25 MB bị từ chối ở cả `init` lẫn `finalize`; file chưa `ready` không tải được; B tải file của A nhận 404; đường dẫn trực tiếp vào kho bị từ chối; link `javascript:` bị từ chối; tên file tiếng Việt tải về đúng tên; upload dở dang không hiện trong danh sách.
- [ ] **Step 2:** Bucket `documents` riêng tư, tên file trong kho do server sinh. Tải về bằng URL ký 60 giây, luôn dạng đính kèm. File `.doc` và `.ppt` đời cũ bị từ chối với lời nhắc lưu lại thành `.docx` hoặc `.pptx`.
- [ ] **Step 3:** UI: kéo thả hoặc chọn file, thanh tiến độ, lọc theo môn, gắn với môn hoặc task, tìm không dấu.
- [ ] **Step 4:** Chạy test → PASS. Commit `feat: personal documents`.

### Task 14: Dashboard và cài đặt

**Files:**
- Create: `src/modules/dashboard/service.ts`, `src/app/api/v1/{dashboard,me}/route.ts`, `src/app/(app)/{page,settings/page}.tsx`, `src/modules/dashboard/ui/{KpiRow,TodaySchedule,UpcomingDeadlines}.tsx`, `src/modules/identity/ui/SettingsForm.tsx`
- Test: `tests/integration/dashboard.test.ts`, `tests/e2e/dashboard.spec.ts`

**Interfaces:**
- Produces: `DashboardDTO { today: { done; total }; upcomingDeadlines: TaskDTO[]; overdueCount; week: { done; total; rate: number | null }; schedule: CalendarItem[] }`

- [ ] **Step 1: Viết test hỏng:** ba task hôm nay, một xong → `1/3`; tuần không có task nào đến hạn → `rate` là `null` và giao diện ghi "Chưa có"; hoàn thành một task thì số đổi mà không cần tải lại; đổi múi giờ trong cài đặt làm đổi "hôm nay"; múi giờ không hợp lệ bị từ chối.
- [ ] **Step 2:** Bốn thẻ chỉ số: Hôm nay, Sắp đến hạn, Quá hạn, Hoàn thành tuần. Không có ô "Giờ học" và "Hub" cho đến khi có dữ liệu. Tài khoản mới thấy ba bước bắt đầu: thêm môn, nhập thời khóa biểu, thêm việc đầu tiên.
- [ ] **Step 3:** Chạy test → PASS. Commit `feat: dashboard and settings`.

### Task 15: Đồng bộ nhiều thiết bị

**Files:**
- Create: `supabase/migrations/0007_realtime.sql`, `src/shared/sync/useSync.ts`, `src/app/api/v1/sync/{state,token}/route.ts`
- Modify: `src/app/(app)/layout.tsx`
- Test: `tests/e2e/sync.spec.ts`

**Interfaces:**
- Consumes: `app.bump_revision`.
- Produces: `GET /sync/state → { syncRev: number }`; `GET /sync/token → { accessToken, expiresAt }`, chỉ giữ trong bộ nhớ trang; kênh riêng `user:{id}`.

- [ ] **Step 1: Viết test hỏng với hai trình duyệt cùng tài khoản:** hoàn thành task ở máy 1, máy 2 đổi mà không cần tải lại; chặn WebSocket thì máy 2 vẫn đúng khi mở lại tab; tắt mạng, sửa ở máy kia, bật mạng thì thấy bản mới; đang gõ trong form thì dữ liệu mới không ghi đè chữ đang gõ; B không nghe được kênh của A.
- [ ] **Step 2:** Policy trên `realtime.messages` chỉ cho đọc khi topic đúng bằng `user:` cộng `auth.uid()`. `useSync` tải lại khi có tín hiệu, khi có mạng, khi mở lại tab, và mỗi 60 giây lúc tab đang hiện. Nếu `syncRev` đọc được nhỏ hơn số trong tín hiệu thì đọc lại sau 200 ms, tối đa năm lần.
- [ ] **Step 3:** Đo 100 thay đổi từ lúc lưu đến lúc hiện ở máy kia và in p95. Đạt khi p95 ≤ 3 giây. Ghi rõ đây là số đo ở local, chưa phải trên cloud.
- [ ] **Step 4:** Chạy test → PASS. Commit `feat: realtime sync`. **Mốc 3.**

### Task 16: Kiểm tra cuối đợt

**Files:**
- Create: `tests/integration/isolation.test.ts`, `tests/e2e/uat-01.spec.ts`, `docs/browser-support.md`, `README.md`

- [ ] **Step 1: Cô lập dữ liệu:** test tự liệt kê mọi bảng trong schema `app` và mọi route trong `src/app/api/v1`, rồi thử bằng tài khoản B lên dữ liệu của A. Bảng hoặc route mới chưa khai báo trong test thì test hỏng.
- [ ] **Step 2: UAT-01:** tạo môn, task có hạn và phiên làm việc; Today, Week, Calendar cùng hiện đúng; hoàn thành thì Dashboard đổi.
- [ ] **Step 3:** Mọi màn hình ở 360, 768, 1024, 1440 px, sáng và tối: không tràn ngang, axe không có lỗi `serious` trở lên, không quá 15 mặt kính trong khung nhìn. Chạy thêm bằng Firefox và WebKit của Playwright để xem bản kính mờ.
- [ ] **Step 4:** Ghi giới hạn trình duyệt, cách chạy, và những gì chưa kiểm chứng: Safari trên iPhone và iPad thật, tốc độ trên cloud, sao lưu và khôi phục.
- [ ] **Step 5:** `npm run typecheck`, `npm test`, `npm run test:int`, `npm run test:e2e`, `npx next build` đều qua. Commit `test: release checks for phase 1`.

## Ngoài kế hoạch này

Tạo dự án Supabase trên cloud và tên miền cần tài khoản của bạn. Đợt 1 chạy trọn vẹn trên máy local; đưa lên mạng là bước riêng sau khi bạn dùng thử.
