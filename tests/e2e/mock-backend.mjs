// 픽스처로 응답하는 모의 백엔드와 모의 Flat API(/flat). 받은 요청을 /__log 로 보여 준다.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const fixture = (name) =>
  readFileSync(new URL(`../fixtures/backend/${name}`, import.meta.url));
const splits = {
  Duet: "split-duet.zip",
  "Small Band": "split-small-band.zip",
  "Full Band": "split-full-band.zip",
};
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

let requests = [];
let failures = {};

function parseForm(body, contentType) {
  const boundary = Buffer.from("--" + contentType.split("boundary=")[1]);
  const fields = {};
  let start = body.indexOf(boundary) + boundary.length;
  for (;;) {
    const end = body.indexOf(boundary, start);
    if (end < 0) return fields;
    const part = body.subarray(start + 2, end - 2);
    const split = part.indexOf("\r\n\r\n");
    const head = part.subarray(0, split).toString();
    const value = part.subarray(split + 4);
    const name = /name="([^"]+)"/.exec(head)[1];
    fields[name] = head.includes("filename=")
      ? createHash("sha1").update(value).digest("hex").slice(0, 10)
      : value.toString();
    start = end + boundary.length;
  }
}

createServer(async (req, res) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  const path = req.url;
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  const json = (status, value) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(value));
  };

  if (path === "/__log") return json(200, requests);
  if (path === "/__reset") {
    requests = [];
    // 예: {"/audio-to-midi": [500]} 이면 다음 한 번을 500으로 답한다
    failures = body.length ? JSON.parse(body) : {};
    return json(200, {});
  }

  const contentType = req.headers["content-type"] ?? "";
  const form = contentType.startsWith("multipart/")
    ? parseForm(body, contentType)
    : {};
  requests.push({ path, method: req.method, form });
  const failure = failures[path]?.shift();
  if (failure) return json(failure, { error: "mock failure" });

  if (path === "/flat/scores") return json(200, { id: "score-1" });
  if (path.startsWith("/flat/scores/")) return json(200, {});
  if (path.startsWith("/flat/collections/app/scores"))
    return json(200, [
      { id: "old", creationDate: "2024-01-01T00:00:00Z" },
      { id: "fresh", creationDate: new Date().toISOString() },
    ]);

  const send = async (type, name) => {
    await sleep(150);
    res.writeHead(200, { "Content-Type": type });
    res.end(fixture(name));
  };
  if (path === "/align-audio") return send("audio/wav", "align-solo.wav");
  if (path === "/split-audio")
    return send("application/zip", splits[form.separation_mode]);
  if (path === "/audio-to-midi")
    return send(
      "audio/midi",
      form.percussion ? "midi-drums.mid" : "midi-guitar.mid",
    );
  return json(404, { error: "not found" });
}).listen(4010, "127.0.0.1");
