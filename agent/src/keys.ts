import { keyboard, clipboard, Key } from "@nut-tree-fork/nut-js";

keyboard.config.autoDelayMs = 0;

const SPECIAL = {
  enter: Key.Enter,
  backspace: Key.Backspace,
  tab: Key.Tab,
  escape: Key.Escape,
  left: Key.Left,
  right: Key.Right,
  up: Key.Up,
  down: Key.Down,
} as const;

export type SpecialKey = keyof typeof SPECIAL;

export function isSpecialKey(v: unknown): v is SpecialKey {
  return typeof v === "string" && v in SPECIAL;
}

export async function tapKey(k: SpecialKey, times = 1): Promise<void> {
  for (let i = 0; i < times; i++) {
    await keyboard.pressKey(SPECIAL[k]);
    await keyboard.releaseKey(SPECIAL[k]);
  }
}

const ASCII_ONLY = /^[\x20-\x7e]*$/;

export async function typeText(text: string): Promise<void> {
  if (ASCII_ONLY.test(text)) {
    await keyboard.type(text);
    return;
  }
  // 비ASCII(한글 등)는 키 이벤트로 입력할 수 없어 클립보드 경유로 붙여넣는다
  const prev = await clipboard.getContent().catch(() => null);
  await clipboard.setContent(text);
  const mod = process.platform === "darwin" ? Key.LeftSuper : Key.LeftControl;
  await keyboard.pressKey(mod, Key.V);
  await keyboard.releaseKey(mod, Key.V);
  if (prev !== null) {
    // 붙여넣기가 처리될 시간을 준 뒤 사용자 클립보드 복원
    setTimeout(() => {
      void clipboard.setContent(prev).catch(() => {});
    }, 500);
  }
}
