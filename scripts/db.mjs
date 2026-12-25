// Chạy Supabase local chỉ trên 127.0.0.1. Mặc định CLI mở cổng cho cả mạng LAN với mật khẩu ai cũng biết.
// Cách làm theo https://supabase.com/docs/guides/local-development (mục Caution).
// Dùng: npm run db:start | db:stop | db:reset
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { loopbackProblems } from "./loopback.mjs";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
// Trùng project_id trong supabase/config.toml.
const PROJECT = "studyos";
const NETWORK = "studyos-loopback";
const BINDING = "com.docker.network.bridge.host_binding_ipv4";
// Ảnh nhỏ mà Supabase local cũng dùng (hộp thư thử).
const PROBE_IMAGE = "public.ecr.aws/supabase/mailpit:v1.31.3";
const COMMANDS = { start: ["start"], stop: ["stop"], reset: ["db", "reset"] };

const [name, ...extra] = process.argv.slice(2);
const command = COMMANDS[name];
if (!command) fail("Dùng: node scripts/db.mjs start|stop|reset");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function docker(...args) {
  const result = spawnSync("docker", args, { encoding: "utf8" });
  if (result.error) fail("Không chạy được lệnh docker. Kiểm tra Docker Desktop.");
  return { ok: result.status === 0, out: result.stdout.trim(), err: result.stderr.trim() };
}

function supabase(args) {
  // npm run đã thêm node_modules/.bin vào PATH; shell cần cho file .cmd trên Windows.
  // CLI chọn dự án theo hai biến môi trường này rồi mới tới thư mục hiện tại. Cố định cả ba,
  // để không khởi động hay dừng nhầm stack của dự án khác.
  const env = { ...process.env, SUPABASE_WORKDIR: ROOT, SUPABASE_PROJECT_ID: PROJECT };
  const options = { stdio: "inherit", shell: true, cwd: ROOT, env };
  return spawnSync(["supabase", ...args, "--network-id", NETWORK].join(" "), options).status ?? 1;
}

async function ensureNetwork() {
  const inspect = () => docker("network", "inspect", NETWORK, "--format", `{{index .Options "${BINDING}"}}`);
  let found = inspect();
  if (!found.ok) {
    const running = docker("info", "--format", "{{.ServerVersion}}");
    if (!running.ok) await refuse("Docker chưa chạy. Mở Docker Desktop rồi thử lại.");
    const created = docker("network", "create", "-o", `${BINDING}=127.0.0.1`, NETWORK);
    if (!created.ok) await refuse(`Không tạo được mạng ${NETWORK}: ${created.err}`);
    found = inspect();
  }
  if (found.out !== "127.0.0.1") {
    await refuse(`Mạng ${NETWORK} không giới hạn ở 127.0.0.1. Chạy "docker network rm ${NETWORK}" rồi thử lại.`);
  }
}

/** Tên các container Supabase đang chạy của riêng dự án này. */
function runningContainers() {
  const found = docker("ps", "--filter", `label=com.supabase.cli.project=${PROJECT}`, "--format", "{{.Names}}");
  if (!found.ok) fail(`Không đọc được danh sách container nên chưa biết Supabase có đang chạy không: ${found.err}`);
  return found.out.split(/\s+/).filter(Boolean);
}

/** Lý do các cổng của những container này không an toàn; rỗng là chỉ mở ở máy này. */
async function exposure(ids) {
  const format = "{{range .NetworkSettings.Ports}}{{range .}}{{.HostPort}} {{end}}{{end}}";
  const found = docker("inspect", ...ids, "--format", format);
  const ports = [...new Set(found.out.split(/\s+/).filter(Boolean))].map(Number);
  if (!found.ok || !ports.length) return [`không đọc được cổng của container ${found.err}`];
  return (await Promise.all(ports.map(loopbackProblems))).flat();
}

/** Dừng stack nếu không chắc cổng của nó chỉ mở ở máy này. Trả về câu báo; rỗng là an toàn, không phải dừng. */
async function stopIfExposed(names) {
  const problems = names.length ? await exposure(names) : ["không tìm thấy container"];
  if (!problems.length) return "";
  const status = supabase(["stop"]);
  const left = runningContainers();
  const why = `vì không chắc cổng chỉ mở ở máy này:\n  ${problems.join("\n  ")}`;
  if (status === 0 && !left.length) return `Đã dừng Supabase ${why}`;
  return (
    `KHÔNG dừng được Supabase. Cần dừng ${why}\n` +
    `Container còn chạy: ${left.join(", ") || "không thấy container nào"}. Thử lại bằng: npm run db:stop`
  );
}

/** Thử bằng một container rỗng trước, để database không bị lộ dù chỉ vài giây. */
async function assertLoopback() {
  const probe = docker("run", "-d", "--rm", "--network", NETWORK, "-p", "8025", PROBE_IMAGE);
  if (!probe.ok) await refuse(`Không thử được cổng: ${probe.err}`);
  const problems = await exposure([probe.out]);
  docker("stop", probe.out);
  if (problems.length) {
    await refuse(
      `Không khởi động Supabase vì không chắc cổng chỉ mở ở máy này:\n  ${problems.join("\n  ")}\n` +
        "Với Docker Desktop: Settings > Resources > Network > Port binding behavior, chọn " +
        '"Localhost by default", áp dụng rồi chạy lại.',
    );
  }
}

/** Báo lý do không khởi động rồi thoát. Stack có thể đang chạy sẵn với cùng cấu hình Docker đó, nên kiểm tra cả nó. */
async function refuse(message) {
  console.error(message);
  const names = runningContainers();
  if (!names.length) process.exit(1);
  fail((await stopIfExposed(names)) || `Supabase đang chạy sẵn, chỉ mở ở máy này nên được giữ nguyên: ${names.join(", ")}`);
}

/**
 * Mật khẩu local của app_runtime và app_worker. Không phải bí mật: database local chỉ có dữ liệu thử.
 * Đặt qua `docker exec` vào đúng container ở máy này, nên không thể chạm tới database thật.
 */
function setRolePasswords() {
  // db:start không áp migration mới lên database có sẵn, nên app_worker (migration 0007) có thể chưa có.
  const sql = `alter role app_runtime with password 'app_runtime_local';
    do $$ begin
      if exists (select 1 from pg_roles where rolname = 'app_worker') then
        alter role app_worker with password 'app_worker_local';
      end if;
    end $$`;
  const result = docker("exec", "supabase_db_studyos", "psql", "-X", "-q", "-v", "ON_ERROR_STOP=1", "-U", "postgres", "-c", sql);
  if (!result.ok) fail(`Không đặt được mật khẩu cho app_runtime và app_worker: ${result.err}`);
}

if (name !== "stop") {
  await ensureNetwork();
  await assertLoopback();
}
const status = supabase([...command, ...extra]);
if (name !== "stop") {
  // Kiểm tra cả container thật: stack có thể đã chạy sẵn từ một lệnh `supabase start` không qua script này,
  // và một lần khởi động lỗi vẫn có thể để lại container đang chạy.
  const names = runningContainers();
  if (names.length || status === 0) {
    const report = await stopIfExposed(names);
    if (report) fail(report);
  }
  if (status === 0) setRolePasswords();
} else {
  // CLI có thể báo thành công khi vẫn còn container chạy.
  const left = runningContainers();
  if (left.length) fail(`Chưa dừng hết Supabase. Container còn chạy: ${left.join(", ")}`);
}
process.exit(status);
