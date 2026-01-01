import net from "node:net";

/**
 * Wait for a TCP port to accept connections.
 *
 * Usage:
 *   node scripts/wait-for-port.mjs --host localhost --port 5433 --timeout-ms 30000 --name postgres
 */
function getArg(name, fallback = null) {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return fallback;
  return process.argv[idx + 1] ?? fallback;
}

const host = getArg("--host", "127.0.0.1");
const portRaw = getArg("--port");
const timeoutMsRaw = getArg("--timeout-ms", "30000");
const name = getArg("--name", `${host}:${portRaw}`);

if (!portRaw) {
  console.error("Missing required --port");
  process.exit(2);
}

const port = Number(portRaw);
if (!Number.isFinite(port) || port <= 0) {
  console.error(`Invalid --port: ${portRaw}`);
  process.exit(2);
}

const timeoutMs = Number(timeoutMsRaw);
if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
  console.error(`Invalid --timeout-ms: ${timeoutMsRaw}`);
  process.exit(2);
}

const deadline = Date.now() + timeoutMs;

async function tryConnectOnce() {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    socket.setTimeout(1000);
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
    socket.once("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.connect(port, host, () => {
      socket.end();
      resolve(true);
    });
  });
}

while (Date.now() < deadline) {
  // eslint-disable-next-line no-await-in-loop
  const ok = await tryConnectOnce();
  if (ok) {
    process.stdout.write(`${name}_ready\n`);
    process.exit(0);
  }
  // eslint-disable-next-line no-await-in-loop
  await new Promise((r) => setTimeout(r, 500));
}

console.error(`Timed out waiting for ${name} on ${host}:${port}`);
process.exit(1);

