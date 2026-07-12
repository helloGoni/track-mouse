import { mouse, screen, Button, Point } from "@nut-tree-fork/nut-js";

mouse.config.mouseSpeed = 10000;

const BUTTONS = { left: Button.LEFT, right: Button.RIGHT } as const;
export type MouseButton = keyof typeof BUTTONS;

export function isMouseButton(v: unknown): v is MouseButton {
  return v === "left" || v === "right";
}

export async function moveBy(dx: number, dy: number): Promise<void> {
  const [pos, w, h] = await Promise.all([
    mouse.getPosition(),
    screen.width(),
    screen.height(),
  ]);
  const x = Math.min(Math.max(pos.x + dx, 0), w - 1);
  const y = Math.min(Math.max(pos.y + dy, 0), h - 1);
  await mouse.setPosition(new Point(Math.round(x), Math.round(y)));
}

export async function click(button: MouseButton): Promise<void> {
  await mouse.click(BUTTONS[button]);
}

export async function press(button: MouseButton): Promise<void> {
  await mouse.pressButton(BUTTONS[button]);
}

export async function release(button: MouseButton): Promise<void> {
  await mouse.releaseButton(BUTTONS[button]);
}

export async function scroll(dy: number): Promise<void> {
  if (dy > 0) await mouse.scrollDown(dy);
  else if (dy < 0) await mouse.scrollUp(-dy);
}
