/** Launch the pinned workerd runtime with explicit local-only module and D1 options. */
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { convertV4MiniflareOptions, Log, LogLevel, Miniflare } from "miniflare";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error("Expected an explicit loopback port.");
const pythonSources = [
  "entry.py", "bassnote/__init__.py", "bassnote/score_core.py",
  "sandbox/__init__.py", "sandbox/b1/__init__.py", "sandbox/b1/service.py", "sandbox/b1/d1_sql.py",
].map(path => ({ type: "PythonModule", path }));
const sdkFiles = readdirSync("python_modules", { recursive: true, withFileTypes: true })
  .filter(file => file.isFile())
  .map(file => file.parentPath + "/" + file.name)
  .filter(path => !path.endsWith(".pyc"))
  .map(path => ({ type: /^python_modules\/workers\/.*\.(?:m?js)$/.test(path) ? "ESModule" : "Data", path }));
const dev = new Miniflare(convertV4MiniflareOptions({
  host: "127.0.0.1",
  log: new Log(LogLevel.WARN),
  port,
  resourcePersistencePath: resolve("state/v3"),
  telemetry: { enabled: false },
  workers: [{
    name: "bassnote-b1-local-only",
    modulesRoot: process.cwd(),
    modules: [...pythonSources, ...sdkFiles],
    compatibilityDate: "2026-12-19",
    compatibilityFlags: ["python_workers"],
    bindings: { BASSNOTE_LOCAL_ONLY: "1" },
    d1Databases: { DB: "00000000-0000-4000-8000-000000000001" },
  }],
}));
let stop;
const closed = new Promise(resolveClose => { stop = resolveClose; });
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, stop);
try {
  await dev.ready;
  await closed;
} finally {
  await dev.dispose();
}
