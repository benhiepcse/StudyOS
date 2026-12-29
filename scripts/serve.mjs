// Keeps the built app running: `node scripts/serve.mjs 3300`. Two servers share the port: one uses a single processor core,
// and when one of them ends the other still answers. One that ended is started again, after 1 s and then twice as long
// each time (at most 30 s). What they say goes to .next/server.log.
import cluster from "node:cluster";
import { appendFileSync, existsSync, renameSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const app = dirname(dirname(fileURLToPath(import.meta.url))), port = process.argv[2] ?? "3300", log = join(app, ".next", "server.log");
const SERVERS = 2, QUICK_MS = 10_000, GIVE_UP = 6;

if (!existsSync(join(app, ".next", "BUILD_ID"))) throw new Error("Chưa có bản dựng. Chạy `npm run build` trước.");
if (existsSync(log) && statSync(log).size > 5_000_000) renameSync(log, `${log}.old`);
const write = (text) => appendFileSync(log, text), say = (text) => write(`${new Date().toISOString()} [serve] ${text}\n`);

cluster.schedulingPolicy = cluster.SCHED_RR; // in turn; on Windows the default leaves most of the work to one
cluster.setupPrimary({
  exec: join(app, "node_modules/next/dist/bin/next"), args: ["start", "-H", "127.0.0.1", "-p", port], cwd: app,
  // Without a limit Node keeps what it no longer needs for as long as the computer has memory.
  execArgv: ["--max-old-space-size=640"], silent: true, windowsHide: true,
});

/** `first`: the one that also does the work of every minute (reminders, the queue). It must not be done twice. */
function start(first, quick = 0) {
  const from = Date.now(), one = cluster.fork(first ? {} : { JOBS_TIMER: "off" });
  one.process.stdout.on("data", write);
  one.process.stderr.on("data", write);
  one.on("exit", (code, signal) => {
    const again = Date.now() - from < QUICK_MS ? quick + 1 : 0;
    say(`server ${one.process.pid} ended: ${signal ?? code}`);
    // Ends at once every time, for example because the port is taken: trying for ever would only hide that.
    if (again >= GIVE_UP) { say("gave up"); process.exit(1); }
    setTimeout(start, Math.min(30_000, 1000 * 2 ** again), first, again);
  });
}
for (let i = 0; i < SERVERS; i++) start(i === 0);
