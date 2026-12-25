// Kiểm tra một cổng TCP có thật sự chỉ mở ở 127.0.0.1 không.
// Không tin `docker ps`: Docker Desktop có thể ghi [::] hay 0.0.0.0 khác với cổng Windows thật sự mở.
import { spawnSync } from "node:child_process";
import { connect } from "node:net";
import { networkInterfaces } from "node:os";
import { setTimeout as sleep } from "node:timers/promises";

// Các lỗi chắc chắn là không có ai nghe ở địa chỉ đó. Lỗi khác (như hết giờ) coi là chưa rõ.
const CLOSED = ["ECONNREFUSED", "EADDRNOTAVAIL", "ENETUNREACH", "EHOSTUNREACH"];

/** "open", "closed", hoặc mã lỗi khi không kết luận được. */
function tryConnect(host, port) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.setTimeout(5000, () => done("ETIMEDOUT"));
    socket.once("connect", () => done("open"));
    socket.once("error", (error) => done(CLOSED.includes(error.code) ? "closed" : error.code));
  });
}

function externalAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((a) => !a.internal)
    .map((a) => (a.scopeid ? `${a.address}%${a.scopeid}` : a.address));
}

/** Địa chỉ đang nghe ở `port` theo Windows. Không dựa vào cột trạng thái vì có thể bị dịch. */
function windowsListeners(port) {
  const result = spawnSync("netstat", ["-ano"], { encoding: "utf8" });
  if (result.status !== 0) return null;
  return result.stdout
    .split("\n")
    .map((line) => line.trim().split(/\s+/))
    .filter(([proto, local, remote]) => proto === "TCP" && local.endsWith(`:${port}`) && /^(0\.0\.0\.0|\[::\]):0$/.test(remote))
    .map(([, local]) => local.slice(0, local.lastIndexOf(":")));
}

/** Danh sách lý do không an toàn; rỗng nghĩa là chắc chắn chỉ mở ở 127.0.0.1. */
export async function loopbackProblems(port) {
  // Cổng chưa mở thì mọi kiểm tra bên dưới đều "đạt", nên phải thấy nó mở trước đã.
  let local = await tryConnect("127.0.0.1", port);
  for (let i = 0; local !== "open" && i < 20; i++) {
    await sleep(500);
    local = await tryConnect("127.0.0.1", port);
  }
  if (local !== "open") return [`127.0.0.1:${port} không trả lời`];

  const problems = [];
  const addresses = externalAddresses();
  const results = await Promise.all(addresses.map((host) => tryConnect(host, port)));
  results.forEach((result, i) => {
    if (result !== "closed") problems.push(`${addresses[i]} cổng ${port}: ${result === "open" ? "vào được" : result}`);
  });

  if (process.platform === "win32") {
    const listeners = windowsListeners(port);
    if (!listeners?.length) problems.push(`không đọc được danh sách cổng ${port} từ netstat`);
    else {
      const open = listeners.filter((host) => host !== "127.0.0.1" && host !== "[::1]");
      problems.push(...open.map((host) => `Windows đang nghe ở ${host}:${port}`));
    }
  } else if (!addresses.length) {
    problems.push("máy không có địa chỉ mạng nào để thử");
  }
  return problems;
}
