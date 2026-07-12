import { attachTouchInput, attachHoldButton, attachRepeatPress } from "./input.js";
import { buildKeyboard } from "./keyboard.js";
import { createLink, type Link, type LinkStatus } from "./ws.js";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const statusEl = $("status");
const connectBtn = $<HTMLButtonElement>("connect");
const disconnectBtn = $<HTMLButtonElement>("disconnect");
const sensLabel = $("sens-label");
const sensitivityEl = $<HTMLInputElement>("sensitivity");
const clickRow = $("clickrow");
const pad = $("pad");
const scrollCol = $("scrollcol");
const keyboardEl = $("keyboard");
const modeBar = $("modebar");
const modeMouseBtn = $<HTMLButtonElement>("mode-mouse");
const modeKbdBtn = $<HTMLButtonElement>("mode-kbd");
const btnLeft = $("btn-left");
const btnRight = $("btn-right");

const token = new URLSearchParams(location.search).get("token") ?? "";
let link: Link | null = null;
let mode: "mouse" | "keyboard" = "mouse";

const TRACKPAD_PX_SCALE = 2.2; // 감도 1.0일 때 패드 1px → 커서 px

const STATUS_TEXT: Record<LinkStatus, string> = {
  idle: "대기 중",
  connecting: "연결 중…",
  open: "연결됨 ✓",
  closed: "연결 끊김 — 재시도 중",
};

function setStatus(s: LinkStatus): void {
  statusEl.textContent = STATUS_TEXT[s];
  statusEl.className = s;
}

function setMode(next: "mouse" | "keyboard"): void {
  mode = next;
  const isMouse = next === "mouse";
  modeMouseBtn.classList.toggle("on", isMouse);
  modeKbdBtn.classList.toggle("on", !isMouse);
  clickRow.hidden = !isMouse;
  pad.hidden = !isMouse;
  scrollCol.hidden = !isMouse;
  keyboardEl.hidden = isMouse;
  sensLabel.hidden = !isMouse || connectBtn.hidden === false;
}

function setConnectedUi(connected: boolean): void {
  connectBtn.hidden = connected;
  disconnectBtn.hidden = !connected;
  modeBar.hidden = !connected;
  sensLabel.hidden = !connected || mode !== "mouse";
  pad.classList.toggle("active", connected);
  if (!connected) setMode("mouse");
}

modeMouseBtn.addEventListener("click", () => setMode("mouse"));
modeKbdBtn.addEventListener("click", () => setMode("keyboard"));

connectBtn.addEventListener("click", () => {
  if (!token) {
    statusEl.textContent = "토큰 없음 — PC의 QR로 접속하세요";
    return;
  }
  link = createLink(`wss://${location.host}/ws?token=${token}`, setStatus);
  setConnectedUi(true);
  // 사용 중 화면 꺼짐 방지 (지원 브라우저 한정, 실패해도 무방)
  (navigator as { wakeLock?: { request(type: string): Promise<unknown> } })
    .wakeLock?.request("screen").catch(() => {});
});

disconnectBtn.addEventListener("click", () => {
  link?.close();
  link = null;
  setConnectedUi(false);
});

attachHoldButton(btnLeft, () => link?.send({ t: "d", b: "left" }), () => link?.send({ t: "u", b: "left" }));
attachHoldButton(btnRight, () => link?.send({ t: "d", b: "right" }), () => link?.send({ t: "u", b: "right" }));

// 위/아래 스크롤 버튼: 꾹 누르면 연속 스크롤 (서버에서 dy>0 = 아래로)
attachRepeatPress($("scroll-up"), () => link?.send({ t: "s", dy: -1 }));
attachRepeatPress($("scroll-down"), () => link?.send({ t: "s", dy: 1 }));

buildKeyboard(keyboardEl, {
  onText: (s) => link?.send({ t: "t", s }),
  onKey: (k) => link?.send({ t: "k", k }),
});

attachTouchInput(pad, {
  onClick: (b) => link?.send({ t: "c", b }),
  onDragStart: () => link?.send({ t: "d", b: "left" }),
  onDragEnd: () => link?.send({ t: "u", b: "left" }),
  onScroll: (ticks) => link?.send({ t: "s", dy: ticks }),
  onMove: (dx, dy) => {
    if (!link) return;
    const scale = TRACKPAD_PX_SCALE * Number(sensitivityEl.value);
    link.sendMove(dx * scale, dy * scale);
  },
});
