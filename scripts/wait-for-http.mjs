import http from "node:http";
import https from "node:https";

/**
 * Wait until an HTTP(S) endpoint returns a 2xx/3xx status.
 *
 * Usage:
 *   node scripts/wait-for-http.mjs --url http://localhost:3568/hello --timeout-ms 60000 --name supertokens
 */
function getArg(name, fallback = null) {
  const idx = process.argv.indexOf(name);
  if (idx === -1) return fallback;
  return process.argv[idx + 1] ?? fallback;
}

const urlRaw = getArg("--url");
const timeoutMsRaw = getArg("--timeout-ms", "30000");
const name = getArg("--name", urlRaw ?? "http");

if (!urlRaw) {
  console.error("Missing required --url");
  process.exit(2);
}

const timeoutMs = Number(timeoutMsRaw);
if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
  console.error(`Invalid --timeout-ms: ${timeoutMsRaw}`);
  process.exit(2);
}

const deadline = Date.now() + timeoutMs;

function requestOnce(urlStr) {
  const lib = urlStr.startsWith("https:") ? https : http;
  return new Promise((resolve) => {
    const req = lib.get(urlStr, (res) => {
      const ok = res.statusCode && res.statusCode >= 200 && res.statusCode < 400;
      res.resume();
      resolve(ok);
    });
    req.on("error", () => resolve(false));
    req.setTimeout(1000, () => {
      req.destroy();
      resolve(false);
    });
  });
}

while (Date.now() < deadline) {
  // eslint-disable-next-line no-await-in-loop
  const ok = await requestOnce(urlRaw);
  if (ok) {
    process.stdout.write(`${name}_ready\n`);
    process.exit(0);
  }
  // eslint-disable-next-line no-await-in-loop
  await new Promise((r) => setTimeout(r, 500));
}

console.error(`Timed out waiting for ${name}: ${urlRaw}`);
process.exit(1);

