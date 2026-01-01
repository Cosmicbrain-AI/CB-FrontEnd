import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function nowIso() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

function run(cmd, args, env) {
  const res = spawnSync(cmd, args, {
    env,
    encoding: "utf8",
    maxBuffer: 20 * 1024 * 1024,
  });
  return {
    cmd,
    args,
    status: res.status ?? 1,
    stdout: res.stdout ?? "",
    stderr: res.stderr ?? "",
  };
}

function writeSection(stream, title, content) {
  stream.write(`\n===== ${title} =====\n`);
  stream.write(content);
  if (!content.endsWith("\n")) stream.write("\n");
}

const logsDir = path.join(process.cwd(), ".logs");
fs.mkdirSync(logsDir, { recursive: true });
const outPath = path.join(logsDir, `e2e-diag-${nowIso()}.log`);

const env = {
  ...process.env,
  DOCKER_CONFIG: "./.docker/e2e",
  COMPOSE_PROJECT_NAME: "cb_e2e",
  CI: "1",
  NO_COLOR: "1",
  TERM: "dumb",
};

const out = fs.createWriteStream(outPath, { flags: "a" });

function runLogged(title, cmd, args) {
  const res = run(cmd, args, env);
  writeSection(
    out,
    `${title}\n$ ${cmd} ${args.join(" ")}`,
    (res.stdout || "") + (res.stderr || ""),
  );
  return res;
}

// Recreate stack quietly (capture output to file)
runLogged("compose down", "docker", [
  "compose",
  "-f",
  "docker-compose.e2e.yml",
  "down",
  "-v",
  "--remove-orphans",
]);

runLogged("compose up", "docker", [
  "compose",
  "-f",
  "docker-compose.e2e.yml",
  "up",
  "-d",
  "--quiet-pull",
  "--remove-orphans",
]);

// Give containers a moment
spawnSync("sleep", ["2"], { stdio: "ignore" });

runLogged("compose ps", "docker", ["compose", "-f", "docker-compose.e2e.yml", "ps"]);

const stId = run("docker", ["compose", "-f", "docker-compose.e2e.yml", "ps", "-q", "supertokens"], env).stdout
  .trim()
  .split(/\s+/)[0];
const pgId = run("docker", ["compose", "-f", "docker-compose.e2e.yml", "ps", "-q", "postgres"], env).stdout
  .trim()
  .split(/\s+/)[0];

// If the new services failed to come up due to port conflicts, report potential orphans.
if (!pgId || !stId) {
  runLogged("docker ps (possible leftovers on ports)", "docker", [
    "ps",
    "--format",
    "table {{.Names}}\t{{.Ports}}\t{{.Status}}",
  ]);
}

writeSection(out, "container ids", `supertokens=${stId || ""}\npostgres=${pgId || ""}\n`);

if (pgId) {
  runLogged("postgres pg_isready", "docker", [
    "exec",
    pgId,
    "sh",
    "-lc",
    "pg_isready -U cb -d cb_e2e || true",
  ]);
}

if (stId) {
  runLogged("supertokens env", "docker", [
    "inspect",
    "-f",
    "{{range .Config.Env}}{{println .}}{{end}}",
    stId,
  ]);

  runLogged("supertokens resolve postgres", "docker", ["exec", stId, "sh", "-lc", "getent hosts postgres || true"]);
  runLogged("supertokens tcp probe", "docker", [
    "exec",
    stId,
    "sh",
    "-lc",
    "command -v bash >/dev/null 2>&1 && bash -lc '</dev/tcp/postgres/5432' && echo tcp_ok || echo tcp_failed",
  ]);
  runLogged("supertokens logs tail", "docker", ["logs", "--tail", "220", stId]);
}

runLogged("curl /hello", "curl", ["-i", "--max-time", "2", "http://127.0.0.1:3568/hello"]);

out.end();

// Print minimal output to avoid terminal instability.
console.log(`wrote ${outPath}`);
console.log(`supertokens=${stId || ""}`);
console.log(`postgres=${pgId || ""}`);
