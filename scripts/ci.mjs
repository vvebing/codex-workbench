import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";

// Keep the local commit gate and GitHub Actions checks in one place.
const npm = process.platform === "win32" ? "npm.cmd" : "npm";
const commands = [
  ["run", "patch:release-tools"],
  ["audit", "--include=dev", "--audit-level=low"],
  ["run", "check"],
  ["run", "build"],
  ["run", "test:package"],
];
const env = { ...process.env, E2E_PRODUCTION: "1" };
if (process.argv.includes("--e2e")) {
  if (!env.E2E_PORT) {
    const server = createServer();
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    env.E2E_PORT = String(server.address().port);
    await new Promise((resolve) => server.close(resolve));
  }
  commands.length = 0;
  commands.push([
    "run",
    "test:e2e",
    "--",
    "--fully-parallel",
    "--workers=1",
    ...process.argv.slice(3),
  ]);
}
for (const args of commands) {
  const result = spawnSync(npm, args, {
    stdio: "inherit",
    env,
  });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exit(result.status ?? 1);
}
