// 백엔드(Docker)와 앱을 함께 켠다. Ctrl+C를 누르면 함께 끈다.
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { connect } from "node:net";
import { resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const root = resolve(import.meta.dirname, "..");
const container = "songscribe-api";
const imageSource = resolve(root, "scripts/backend");
// 이 폴더의 파일을 고치면 이름이 바뀌어 이미지와 컨테이너를 새로 만든다
const imageHash = createHash("sha256");
const imageFiles = readdirSync(imageSource).filter((name) =>
  /^Dockerfile$|\.py$/.test(name),
);
for (const name of imageFiles.sort()) {
  imageHash.update(name).update(readFileSync(resolve(imageSource, name)));
}
const image = `songscribe-api:${imageHash.digest("hex").slice(0, 12)}`;
const backendUrl = "http://127.0.0.1:8010";
// 백엔드의 CORS가 이 주소만 허용한다
const appUrl = "http://localhost:3000";
/** Docker에 이보다 적게 주면 긴 곡을 나누다 메모리가 모자라 멈춘다. */
const enoughMemory = 9 * 1024 ** 3;

let stopping = false;
let backendStarted = false;
let app = null;

for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) {
  process.on(signal, () => void stop(0));
}

try {
  await main();
} catch (error) {
  if (!stopping) {
    console.error(`\n${error.message}`);
    await stop(1);
  }
}

async function main() {
  if (await isListening(3000)) {
    throw new Error(
      "Port 3000 is already in use. Is Songscribe already running?",
    );
  }
  await ensureDocker();

  if (needsInstall()) {
    console.log("Installing packages...");
    await run("npm", ["ci"]);
  }

  await startBackend();
  console.log("Building the app...");
  // 다른 주소로 빌드한 것이 남아 있을 수 있어 매번 새로 빌드한다
  await run("npm", ["run", "build", "--silent"], {
    quiet: true,
    env: { NEXT_PUBLIC_API_BASE_URL: backendUrl },
  });
  console.log("Waiting for the backend...");
  await waitFor(`${backendUrl}/openapi.json`, "The backend");

  app = start(
    process.execPath,
    // localhost로만 열어 같은 네트워크의 다른 기기에는 보이지 않는다
    ["node_modules/next/dist/bin/next", "start", "-H", "localhost"],
    { stdio: ["ignore", "ignore", "inherit"] },
  );
  app.on("exit", () => {
    if (stopping) return;
    console.error("The app stopped unexpectedly.");
    void stop(1);
  });
  await waitFor(appUrl, "The app");

  console.log(`\nSongscribe is running at ${appUrl}`);
  console.log("Press Ctrl+C to stop.");
  if (!process.argv.includes("--no-open")) openBrowser(`${appUrl}/audio`);
  await keepBackendRunning();
}

/** 처음이거나, 다른 버전으로 옮겨 패키지 목록이 바뀌었는지 본다. */
function needsInstall() {
  const changedAt = (path) =>
    statSync(resolve(root, path), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  // npm이 설치를 마치면 두 번째 파일을 쓴다
  return (
    changedAt("package-lock.json") >
    changedAt("node_modules/.package-lock.json")
  );
}

async function ensureDocker() {
  const memory = () => {
    const { status, stdout, error } = spawnSync(
      "docker",
      ["info", "--format", "{{.MemTotal}}"],
      { encoding: "utf8" },
    );
    if (error?.code === "ENOENT") {
      throw new Error("Docker is not installed. Get it from docker.com.");
    }
    return status === 0 ? Number(stdout) : 0;
  };

  let available = memory();
  if (!available && process.platform === "darwin") {
    console.log("Starting Docker...");
    spawnSync("open", ["-g", "-a", "Docker"]);
    for (let i = 0; i < 60 && !available && !stopping; i++) {
      await sleep(2000);
      available = memory();
    }
  }
  if (!available) throw new Error("Docker is not running. Start it first.");
  if (available < enoughMemory) {
    console.warn(
      "Docker has less than 10 GB of memory. Longer songs may fail. " +
        "You can raise it in Docker's resource settings.",
    );
  }
}

async function startBackend() {
  if (inspect("image", image, "{{.Id}}") === null) {
    console.log(
      "Preparing the backend (the first time downloads about 4 GB)...",
    );
    await run("docker", [
      ...["build", "--platform", "linux/amd64", "--tag", image],
      imageSource,
    ]);
  }

  const currentImage = inspect("container", container, "{{.Config.Image}}");
  backendStarted = true;
  if (currentImage === image) {
    // 켜져 있어도 새로 시작해 앞서 쓴 메모리를 비운다
    console.log("Starting the backend...");
    await run("docker", ["restart", container], { quiet: true });
    return;
  }
  if (currentImage !== null) {
    // 컨테이너에는 임시 파일만 있어서 지워도 잃는 작업이 없다
    console.log("Replacing the old backend...");
    await run("docker", ["rm", "--force", container], { quiet: true });
  }
  console.log("Starting the backend...");
  await run("docker", [
    ...["run", "--detach", "--name", container],
    ...["--platform", "linux/amd64"],
    ...["--publish", "127.0.0.1:8010:8000", image],
  ]);
}

/** 이미지나 컨테이너의 값 하나를 읽는다. 없으면 null이다. */
function inspect(type, name, format) {
  const { status, stdout } = spawnSync(
    "docker",
    [type, "inspect", "--format", format, name],
    { encoding: "utf8" },
  );
  return status === 0 ? stdout.trim() : null;
}

/** 백엔드는 메모리가 모자라면 스스로 꺼진다. 앱에서 다시 시도할 수 있게 켜 둔다. */
async function keepBackendRunning() {
  while (!stopping) {
    const startedAt = Date.now();
    await run("docker", ["wait", container], { quiet: true });
    if (stopping) return;
    if (Date.now() - startedAt < 30_000) {
      throw new Error(
        `The backend keeps stopping. See: docker logs ${container}`,
      );
    }
    console.warn("The backend stopped, probably out of memory. Restarting...");
    await run("docker", ["start", container], { quiet: true });
    await waitFor(`${backendUrl}/openapi.json`, "The backend");
    console.log("The backend is back. Try the last step again.");
  }
}

async function stop(code) {
  if (stopping) return;
  stopping = true;
  if (app || backendStarted) console.log("\nStopping...");
  app?.kill();
  if (backendStarted) {
    // 새 프로세스 그룹에서 돌려 Ctrl+C를 또 눌러도 끝까지 끈다
    const child = spawn("docker", ["stop", "--time", "3", container], {
      stdio: "ignore",
      detached: true,
    });
    await new Promise((done) => child.on("close", done).on("error", done));
  }
  process.exit(code);
}

function start(command, args, { env, ...options }) {
  return spawn(command, args, {
    cwd: root,
    env: { ...process.env, ...env },
    // Windows의 npm은 셸로 불러야 한다
    shell: process.platform === "win32" && command === "npm",
    ...options,
  });
}

/** 끝날 때까지 기다린다. `quiet`이면 실패했을 때만 출력을 보여 준다. */
function run(command, args, { quiet = false, env } = {}) {
  return new Promise((done, fail) => {
    const child = start(command, args, {
      env,
      stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    let output = "";
    child.stdout?.on("data", (chunk) => (output += chunk));
    child.stderr?.on("data", (chunk) => (output += chunk));
    child.on("error", fail);
    child.on("close", (code) => {
      if (code === 0) return done();
      fail(new Error(`${output}${command} ${args[0]} failed.`));
    });
  });
}

async function waitFor(url, name) {
  for (let i = 0; i < 180 && !stopping; i++) {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(5000),
    }).catch(() => null);
    if (response?.ok) return;
    await sleep(1000);
  }
  throw new Error(`${name} did not start.`);
}

function isListening(port) {
  return new Promise((done) => {
    const socket = connect(port, "localhost");
    socket.on("connect", () => {
      socket.destroy();
      done(true);
    });
    socket.on("error", () => done(false));
  });
}

function openBrowser(url) {
  const [command, ...args] = {
    darwin: ["open", url],
    win32: ["cmd", "/c", "start", url],
  }[process.platform] ?? ["xdg-open", url];
  spawn(command, args, { stdio: "ignore" }).on("error", () => {});
}
