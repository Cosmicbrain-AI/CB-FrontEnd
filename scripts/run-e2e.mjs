import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function nowIso() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function runAndCapture(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, ...(opts.env ?? {}) },
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d.toString("utf8")));
    child.stderr.on("data", (d) => (stderr += d.toString("utf8")));
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

function createTailCollector(maxLines) {
  const lines = [];
  let carry = "";
  return {
    pushChunk(chunk) {
      const text = carry + chunk;
      const parts = text.split(/\r?\n/);
      carry = parts.pop() ?? "";
      for (const l of parts) {
        lines.push(l);
        if (lines.length > maxLines) lines.shift();
      }
    },
    toString() {
      const out = lines.slice();
      if (carry) out.push(carry);
      return out.join("\n");
    },
  };
}

const logsDir = path.join(process.cwd(), ".logs");
fs.mkdirSync(logsDir, { recursive: true });
const logPath = path.join(logsDir, `e2e-${nowIso()}.log`);

const logStream = fs.createWriteStream(logPath, { flags: "a" });
function writeLog(section, content) {
  logStream.write(`\n===== ${section} =====\n`);
  logStream.write(content);
  if (!content.endsWith("\n")) logStream.write("\n");
}

async function runStepAndStreamLog({ name, cmd, args, env }) {
  logStream.write(`\n===== ${name} =====\n`);

  const tail = createTailCollector(40);

  return await new Promise((resolve) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });

    const onData = (prefix) => (d) => {
      const text = d.toString("utf8");
      logStream.write(text);
      // Keep a small tail for printing on failure.
      tail.pushChunk(prefix + text);
    };

    child.stdout.on("data", onData(""));
    child.stderr.on("data", onData(""));
    child.on("close", (code) => {
      if (code === 0) return resolve({ ok: true, code: 0, tail: "" });
      return resolve({ ok: false, code: code ?? 1, tail: tail.toString() });
    });
    child.on("error", (err) => {
      logStream.write(String(err) + "\n");
      resolve({ ok: false, code: 1, tail: String(err) });
    });
  });
}

async function main() {
  const blobBackend = (process.env.E2E_BLOB_BACKEND ?? "local").toLowerCase();
  const e2eTestStep = blobBackend === "s3" ? "e2e:test:s3" : "e2e:test";

  const commonEnv = {
    DOCKER_CONFIG: "./.docker/e2e",
    COMPOSE_PROJECT_NAME: "cb_e2e",
    // Reduce ANSI/noisy output (helps avoid terminal capture/termination issues)
    CI: "1",
    NO_COLOR: "1",
    FORCE_COLOR: "0",
    TERM: "dumb",
  };

  // If earlier runs were killed mid-flight, docker may still have stray containers.
  // Remove the known conflicting ones defensively.
  await runAndCapture("docker", ["rm", "-f", "cb_postgres_e2e", "cb_supertokens_e2e"], { env: commonEnv }).catch(
    () => {},
  );

  // Always attempt cleanup first
  await runAndCapture("npm", ["run", "-s", "e2e:down"], { env: commonEnv }).catch(() => {});

  writeLog(
    "config",
    JSON.stringify(
      {
        blobBackend,
        e2eTestStep,
      },
      null,
      2,
    ),
  );

  const steps = ["e2e:up", "e2e:wait", "e2e:db:push", e2eTestStep];

  let failed = null;
  for (const stepName of steps) {
    // eslint-disable-next-line no-await-in-loop
    const res = await runStepAndStreamLog({
      name: stepName,
      cmd: "npm",
      args: ["run", "-s", stepName],
      env: { ...process.env, ...commonEnv },
    });
    if (!res.ok) {
      failed = { step: stepName, code: res.code, tail: res.tail };
      break;
    }
  }

  // Always attempt teardown.
  await runStepAndStreamLog({
    name: "e2e:down",
    cmd: "npm",
    args: ["run", "-s", "e2e:down"],
    env: { ...process.env, ...commonEnv },
  });

  logStream.end();

  if (failed) {
    console.error(`E2E failed at step ${failed.step} (exit ${failed.code}). Log: ${logPath}`);
    if (failed.tail) {
      console.error("--- step tail ---\n" + failed.tail);
    }
    process.exit(failed.code);
  }

  console.log(`E2E passed. Log: ${logPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
