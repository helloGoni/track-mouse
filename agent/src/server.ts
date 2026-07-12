import { createServer } from "node:https";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { networkInterfaces, homedir } from "node:os";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import qrcode from "qrcode-terminal";
import QRCode from "qrcode";
import selfsigned from "selfsigned";
import { createToken, verifyToken } from "./pairing.js";
import { moveBy, click, press, release, scroll, isMouseButton } from "./mouse.js";
import { typeText, tapKey, isSpecialKey } from "./keys.js";

const PORT = Number(process.env.PORT ?? 4327);
const ROOT = dirname(dirname(fileURLToPath(import.meta.url))); // 패키지 루트
// npm 패키지에는 클라이언트가 public/으로 번들되고, 개발 시엔 ../client/dist를 쓴다
const CLIENT_DIST = [join(ROOT, "public"), join(ROOT, "..", "client", "dist")]
  .find((p) => existsSync(join(p, "index.html"))) ?? join(ROOT, "public");
const CERT_DIR = join(homedir(), ".track-mouse", "cert");

// ---- LAN address (bind only to the LAN interface, per security note) ----
const VIRTUAL_IF = /vethernet|vmware|virtualbox|wsl|hyper-v|loopback/i;

function isPrivateIp(ip: string): boolean {
  if (ip.startsWith("192.168.") || ip.startsWith("10.")) return true;
  const second = Number(ip.split(".")[1]);
  return ip.startsWith("172.") && second >= 16 && second <= 31;
}

function lanAddress(): string {
  const candidates: string[] = [];
  for (const [name, nets] of Object.entries(networkInterfaces())) {
    if (VIRTUAL_IF.test(name)) continue; // 폰이 도달할 수 없는 가상 어댑터 제외
    for (const net of nets ?? []) {
      if (net.family === "IPv4" && !net.internal) candidates.push(net.address);
    }
  }
  const picked = candidates.find(isPrivateIp) ?? candidates[0];
  if (!picked) throw new Error("LAN IPv4 인터페이스를 찾을 수 없습니다. Wi-Fi/이더넷 연결을 확인하세요.");
  return picked;
}

// ---- self-signed TLS: mobile browsers block DeviceOrientation on http ----
function loadOrCreateCert(host: string): { key: string; cert: string } {
  const keyPath = join(CERT_DIR, "key.pem");
  const certPath = join(CERT_DIR, "cert.pem");
  if (existsSync(keyPath) && existsSync(certPath)) {
    return { key: readFileSync(keyPath, "utf8"), cert: readFileSync(certPath, "utf8") };
  }
  const pems = selfsigned.generate([{ name: "commonName", value: host }], {
    days: 365,
    keySize: 2048,
    extensions: [{ name: "subjectAltName", altNames: [{ type: 7, ip: host }] }],
  });
  mkdirSync(CERT_DIR, { recursive: true });
  writeFileSync(keyPath, pems.private);
  writeFileSync(certPath, pems.cert);
  return { key: pems.private, cert: pems.cert };
}

// ---- static file serving for the built client ----
const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".map": "application/json",
  ".ico": "image/x-icon",
};

function serveStatic(urlPath: string): { status: number; type: string; body: Buffer | string } {
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const path = normalize(join(CLIENT_DIST, rel));
  if (!path.startsWith(CLIENT_DIST)) return { status: 403, type: "text/plain", body: "forbidden" };
  try {
    return { status: 200, type: MIME[extname(path)] ?? "application/octet-stream", body: readFileSync(path) };
  } catch {
    return { status: 404, type: "text/plain", body: "not found" };
  }
}

// ---- QR landing page: 이 PC에서 접속했을 때만 토큰이 담긴 QR을 보여준다 ----
function isLocalRequest(remote: string | undefined, host: string): boolean {
  if (!remote) return false;
  const ip = remote.replace(/^::ffff:/, "");
  return ip === "127.0.0.1" || ip === "::1" || ip === host;
}

async function qrPageHtml(pairUrl: string): Promise<string> {
  const svg = await QRCode.toString(pairUrl, { type: "svg", margin: 2 });
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Track Mouse — 페어링</title>
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    min-height: 100vh; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 24px;
    font-family: system-ui, sans-serif; background: #0f1115; color: #e7eaf0;
  }
  h1 { font-size: 22px; font-weight: 700; }
  h1 span { color: #3b82f6; }
  .qr { width: 300px; height: 300px; padding: 16px; background: #fff; border-radius: 16px; }
  .qr svg { width: 100%; height: 100%; display: block; }
  p { color: #8b93a3; font-size: 14px; line-height: 1.9; text-align: center; }
  code { color: #e7eaf0; background: #181c24; border: 1px solid #2a3140; border-radius: 6px; padding: 3px 8px; font-size: 12px; }
</style>
</head>
<body>
  <h1>Track <span>Mouse</span></h1>
  <div class="qr">${svg}</div>
  <p>
    폰 카메라로 QR을 스캔하면 마우스로 연결됩니다.<br />
    인증서 경고가 뜨면 "고급 &gt; 이동"으로 진행하세요.<br />
    <code>${pairUrl}</code>
  </p>
</body>
</html>`;
}

// ---- move coalescing: never queue behind slow OS calls, merge deltas instead ----
let pendingDx = 0;
let pendingDy = 0;
let moving = false;
function queueMove(dx: number, dy: number): void {
  pendingDx += dx;
  pendingDy += dy;
  if (moving) return;
  moving = true;
  void (async () => {
    while (pendingDx !== 0 || pendingDy !== 0) {
      const [dx2, dy2] = [pendingDx, pendingDy];
      pendingDx = 0;
      pendingDy = 0;
      await moveBy(dx2, dy2).catch((e) => console.error("move 실패:", e));
    }
    moving = false;
  })();
}

type Msg =
  | { t: "m"; dx: number; dy: number }
  | { t: "c"; b: string }
  | { t: "d"; b: string }
  | { t: "u"; b: string }
  | { t: "s"; dy: number }
  | { t: "t"; s: string }
  | { t: "k"; k: string; n?: number };

const SCROLL_SPEED = 3; // 스크롤 배속 (클라이언트 PX_PER_SCROLL_TICK과 함께 조절)
const MAX_TYPE_LEN = 500;

// 키 입력은 순서가 섞이면 안 되므로 직렬 큐로 처리
let kbdQueue: Promise<void> = Promise.resolve();
function enqueueKbd(fn: () => Promise<void>): void {
  kbdQueue = kbdQueue.then(fn).catch((e) => console.error("키 입력 실패:", e));
}

function handleMessage(msg: Msg): void {
  switch (msg.t) {
    case "m":
      if (Number.isFinite(msg.dx) && Number.isFinite(msg.dy)) queueMove(msg.dx, msg.dy);
      return;
    case "c":
      if (isMouseButton(msg.b)) void click(msg.b).catch((e) => console.error("click 실패:", e));
      return;
    case "d":
      if (isMouseButton(msg.b)) void press(msg.b).catch((e) => console.error("press 실패:", e));
      return;
    case "u":
      if (isMouseButton(msg.b)) void release(msg.b).catch((e) => console.error("release 실패:", e));
      return;
    case "s":
      if (Number.isFinite(msg.dy)) void scroll(msg.dy * SCROLL_SPEED).catch((e) => console.error("scroll 실패:", e));
      return;
    case "t":
      if (typeof msg.s === "string" && msg.s.length > 0 && msg.s.length <= MAX_TYPE_LEN) {
        const text = msg.s;
        enqueueKbd(() => typeText(text));
      }
      return;
    case "k":
      if (isSpecialKey(msg.k)) {
        const key = msg.k;
        const times = Math.min(Math.max(Math.trunc(Number(msg.n) || 1), 1), 50);
        enqueueKbd(() => tapKey(key, times));
      }
      return;
  }
}

// ---- boot ----
const host = lanAddress();
const token = createToken();
const { key, cert } = loadOrCreateCert(host);

if (!existsSync(join(CLIENT_DIST, "index.html"))) {
  console.error("클라이언트 번들이 없습니다. 소스에서 실행 중이라면 먼저 빌드하세요:  cd client && npm i && npm run build");
  process.exit(1);
}

const pairUrl = `https://${host}:${PORT}/?token=${token}`;

const server = createServer({ key, cert }, (req, res) => {
  const url = new URL(req.url ?? "/", `https://${host}`);
  // PC(로컬)에서 토큰 없이 열면 페어링 QR 페이지, 그 외에는 클라이언트 앱
  if (url.pathname === "/" && !url.searchParams.has("token") && isLocalRequest(req.socket.remoteAddress, host)) {
    qrPageHtml(pairUrl).then((html) => {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end(html);
    });
    return;
  }
  const { status, type, body } = serveStatic(url.pathname);
  res.writeHead(status, { "content-type": type });
  res.end(body);
});

server.on("error", (err: NodeJS.ErrnoException) => {
  if (err.code === "EADDRINUSE") {
    console.error(
      `\n[오류] ${host}:${PORT} 가 이미 사용 중입니다.\n` +
      `  - 이미 실행 중인 에이전트가 있다면 그쪽을 사용하거나 종료하세요.\n` +
      `  - 다른 포트로 실행: PORT=4328 npm start (PowerShell: $env:PORT=4328; npm start)\n`
    );
    process.exit(1);
  }
  throw err;
});

const wss = new WebSocketServer({ server, path: "/ws" });

wss.on("connection", (ws, req) => {
  const presented = new URL(req.url ?? "/", `https://${host}`).searchParams.get("token");
  if (!verifyToken(token, presented)) {
    ws.close(4001, "invalid pairing token");
    return;
  }
  console.log(`[+] 폰 연결됨: ${req.socket.remoteAddress}`);
  ws.on("message", (data) => {
    try {
      handleMessage(JSON.parse(data.toString()) as Msg);
    } catch {
      // 스키마 밖의 메시지는 무시
    }
  });
  ws.on("close", () => console.log("[-] 폰 연결 해제"));
});

server.listen(PORT, host, () => {
  console.log("\nTrack Mouse 에이전트 실행 중");
  console.log(`PC 브라우저에서 QR 보기: https://${host}:${PORT}/ (이 PC에서만 표시됩니다)`);
  if (!isPrivateIp(host)) {
    console.warn(
      `[경고] ${host} 는 사설 LAN 대역이 아닙니다. 인터넷에서 접근 가능할 수 있으니 ` +
      "사용 후 에이전트를 종료하세요. (페어링 토큰 없는 연결은 거부됩니다)"
    );
  }
  console.log(`폰에서 QR 스캔 또는 접속: ${pairUrl}\n`);
  console.log("(자체 서명 인증서라 브라우저 경고가 뜹니다 → '고급 > 이동'으로 진행)\n");
  qrcode.generate(pairUrl, { small: true });
});
