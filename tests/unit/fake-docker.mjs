// Nạp bằng `node --import` trước scripts/db.mjs: thay spawnSync bằng bản giả và in mọi lệnh ra stdout.
import childProcess from "node:child_process";
import { syncBuiltinESMExports } from "node:module";

const world = { running: [], network: "ok", probe: "ok", stack: "ok", stop: "ok", ...JSON.parse(process.env.FAKE_WORLD) };
const result = (status, stdout = "") => ({ status, stdout, stderr: "" });

function docker([command, ...args]) {
  if (world.network === "no-docker") return result(1);
  if (command === "network") {
    if (world.network === "missing") return result(1);
    return result(0, world.network === "open" ? "0.0.0.0" : "127.0.0.1");
  }
  if (command === "run") return result(0, "probe-id");
  if (command === "ps") return result(0, world.running.join("\n"));
  // "exposed": inspect thất bại, nên script không thể chắc cổng an toàn. "ok" trỏ tới cổng thật ở dưới.
  if (command === "inspect") {
    const state = args.includes("probe-id") ? world.probe : world.stack;
    return state === "ok" ? result(0, String(port)) : result(1);
  }
  return result(0);
}

childProcess.spawnSync = (command, args, options) => {
  if (command === "docker") {
    console.log("docker", args.join(" "));
    return docker(args);
  }
  if (command === "netstat") return result(0, `TCP 127.0.0.1:${port} 0.0.0.0:0 LISTENING 1`);
  // Lệnh supabase được gọi dạng (chuỗi, tùy chọn), nên tùy chọn nằm ở tham số thứ hai.
  const { cwd, env } = options ?? args;
  console.log(command, "@", cwd, env?.SUPABASE_WORKDIR, env?.SUPABASE_PROJECT_ID);
  if (command.startsWith("supabase stop")) {
    if (world.stop === "fails") return result(1);
    world.running = world.stop === "partial" ? world.running.slice(0, 1) : [];
  }
  return result(0);
};
syncBuiltinESMExports();

// Cổng thật chỉ mở ở 127.0.0.1, để phần kiểm tra kết nối của loopback.mjs chạy thật.
const { createServer } = await import("node:net");
const server = createServer();
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
server.unref();
const { port } = server.address();
