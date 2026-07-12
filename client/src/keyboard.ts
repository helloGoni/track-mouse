// 온스크린 키보드: 키를 누르는 즉시 PC로 전송한다 (입력 필드 없음).
// 문자 키는 onText, 특수키는 onKey로 위임. 영문/숫자/기호 전용 — 한글 IME는 지원하지 않는다.

import { attachRepeatPress } from "./input.js";

export interface KeyboardHandlers {
  onText(s: string): void;
  onKey(k: string): void;
}

type KeyDef =
  | { type: "char"; base: string; shift: string }
  | { type: "key"; k: string; label: string; cls?: string; repeat?: boolean }
  | { type: "shift" }
  | { type: "space" };

const ch = (base: string, shift?: string): KeyDef => ({
  type: "char",
  base,
  shift: shift ?? base.toUpperCase(),
});

const ROWS: KeyDef[][] = [
  [ch("1", "!"), ch("2", "@"), ch("3", "#"), ch("4", "$"), ch("5", "%"), ch("6", "^"), ch("7", "&"), ch("8", "*"), ch("9", "("), ch("0", ")")],
  [ch("q"), ch("w"), ch("e"), ch("r"), ch("t"), ch("y"), ch("u"), ch("i"), ch("o"), ch("p")],
  [ch("a"), ch("s"), ch("d"), ch("f"), ch("g"), ch("h"), ch("j"), ch("k"), ch("l"), ch("-", "_")],
  [{ type: "shift" }, ch("z"), ch("x"), ch("c"), ch("v"), ch("b"), ch("n"), ch("m"), ch(".", ","), { type: "key", k: "backspace", label: "⌫", cls: "wide", repeat: true }],
  [
    { type: "key", k: "escape", label: "esc", cls: "wide" },
    { type: "key", k: "tab", label: "tab", cls: "wide" },
    { type: "key", k: "left", label: "←", repeat: true },
    { type: "key", k: "up", label: "↑", repeat: true },
    { type: "key", k: "down", label: "↓", repeat: true },
    { type: "key", k: "right", label: "→", repeat: true },
    { type: "key", k: "enter", label: "⏎", cls: "wide" },
  ],
  [{ type: "space" }],
];

export function buildKeyboard(root: HTMLElement, handlers: KeyboardHandlers): void {
  let shiftOn = false;
  const charButtons: { btn: HTMLButtonElement; def: Extract<KeyDef, { type: "char" }> }[] = [];
  let shiftBtn: HTMLButtonElement | null = null;

  const renderLabels = (): void => {
    for (const { btn, def } of charButtons) btn.textContent = shiftOn ? def.shift : def.base;
    shiftBtn?.classList.toggle("on", shiftOn);
  };

  const setShift = (on: boolean): void => {
    shiftOn = on;
    renderLabels();
  };

  for (const row of ROWS) {
    const rowEl = document.createElement("div");
    rowEl.className = "kbd-row";
    for (const def of row) {
      const btn = document.createElement("button");
      switch (def.type) {
        case "char":
          charButtons.push({ btn, def });
          btn.addEventListener("touchstart", (e) => {
            e.preventDefault();
            handlers.onText(shiftOn ? def.shift : def.base);
            if (shiftOn) setShift(false); // 시프트는 한 글자 뒤 자동 해제
          }, { passive: false });
          break;
        case "shift":
          shiftBtn = btn;
          btn.textContent = "⇧";
          btn.className = "wide";
          btn.addEventListener("touchstart", (e) => {
            e.preventDefault();
            setShift(!shiftOn);
          }, { passive: false });
          break;
        case "space":
          btn.textContent = "space";
          btn.className = "space";
          btn.addEventListener("touchstart", (e) => {
            e.preventDefault();
            handlers.onText(" ");
          }, { passive: false });
          break;
        case "key":
          btn.textContent = def.label;
          if (def.cls) btn.className = def.cls;
          if (def.repeat) {
            attachRepeatPress(btn, () => handlers.onKey(def.k));
          } else {
            btn.addEventListener("touchstart", (e) => {
              e.preventDefault();
              handlers.onKey(def.k);
            }, { passive: false });
          }
          break;
      }
      rowEl.appendChild(btn);
    }
    root.appendChild(rowEl);
  }
  renderLabels();
}
