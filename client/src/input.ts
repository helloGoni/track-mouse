// 터치 → 클릭/드래그/스크롤. 제스처 판정만 하고 실제 전송은 콜백으로 위임.

export interface InputHandlers {
  onClick(button: "left" | "right"): void;
  onDragStart(): void;
  onDragEnd(): void;
  onScroll(ticks: number): void;
  /** 한 손가락 드래그 이동량(px) — 트랙패드 모드의 커서 이동 */
  onMove(dx: number, dy: number): void;
}

const REPEAT_DELAY_MS = 320; // 홀드 시 반복 시작까지
const REPEAT_INTERVAL_MS = 90; // 반복 간격

/** 누르면 즉시 1회 실행, 꾹 누르고 있으면 연속 실행 (스크롤 버튼, ⌫, 방향키) */
export function attachRepeatPress(btn: HTMLElement, fire: () => void): void {
  let delayId = 0;
  let intervalId = 0;

  btn.addEventListener("touchstart", (e) => {
    e.preventDefault();
    btn.classList.add("pressed");
    fire();
    delayId = window.setTimeout(() => {
      intervalId = window.setInterval(fire, REPEAT_INTERVAL_MS);
    }, REPEAT_DELAY_MS);
  }, { passive: false });

  const end = (e: Event) => {
    e.preventDefault();
    btn.classList.remove("pressed");
    clearTimeout(delayId);
    clearInterval(intervalId);
  };
  btn.addEventListener("touchend", end, { passive: false });
  btn.addEventListener("touchcancel", end);
}

/** 누르는 동안 down, 떼면 up — 클릭과 (버튼 홀드 + 폰 이동) 드래그를 모두 지원 */
export function attachHoldButton(btn: HTMLElement, onDown: () => void, onUp: () => void): void {
  btn.addEventListener("touchstart", (e) => {
    e.preventDefault();
    btn.classList.add("pressed");
    onDown();
  }, { passive: false });

  const end = (e: Event) => {
    e.preventDefault();
    if (!btn.classList.contains("pressed")) return;
    btn.classList.remove("pressed");
    onUp();
  };
  btn.addEventListener("touchend", end, { passive: false });
  btn.addEventListener("touchcancel", end);
}

const TAP_MS = 250; // 이보다 길면 탭이 아님
const TAP_SLOP_PX = 12; // 이보다 움직이면 탭이 아님
const DOUBLE_TAP_MS = 300; // 탭 후 이 안에 다시 누르면 드래그 시작
const PX_PER_SCROLL_TICK = 12; // 작을수록 스크롤 빠름 (서버의 SCROLL_SPEED와 함께 조절)

export function attachTouchInput(pad: HTMLElement, handlers: InputHandlers): void {
  let startTime = 0;
  let startX = 0;
  let startY = 0;
  let lastX = 0;
  let lastY = 0;
  let moved = false;
  let maxFingers = 0;
  let lastTapEnd = 0;
  let dragging = false;
  let scrollY = 0; // 두 손가락 평균 y
  let scrollRemainder = 0;

  const avgY = (touches: TouchList) => {
    let sum = 0;
    for (let i = 0; i < touches.length; i++) sum += touches[i].clientY;
    return sum / touches.length;
  };

  pad.addEventListener("touchstart", (e) => {
    e.preventDefault();
    maxFingers = Math.max(maxFingers, e.touches.length);
    if (e.touches.length === 1) {
      startTime = performance.now();
      startX = lastX = e.touches[0].clientX;
      startY = lastY = e.touches[0].clientY;
      moved = false;
      // 탭 직후 다시 누르면 드래그(더블탭-홀드)
      if (performance.now() - lastTapEnd < DOUBLE_TAP_MS) {
        dragging = true;
        handlers.onDragStart();
      }
    } else if (e.touches.length === 2) {
      scrollY = avgY(e.touches);
      scrollRemainder = 0;
    }
  }, { passive: false });

  pad.addEventListener("touchmove", (e) => {
    e.preventDefault();
    if (e.touches.length === 1) {
      const x = e.touches[0].clientX;
      const y = e.touches[0].clientY;
      if (Math.hypot(x - startX, y - startY) > TAP_SLOP_PX) moved = true;
      handlers.onMove(x - lastX, y - lastY);
      lastX = x;
      lastY = y;
    } else if (e.touches.length === 2) {
      const y = avgY(e.touches);
      // 손가락을 아래로 끌면 내용이 아래로(스크롤 다운)
      scrollRemainder += (scrollY - y) / PX_PER_SCROLL_TICK;
      scrollY = y;
      const ticks = Math.trunc(scrollRemainder);
      if (ticks !== 0) {
        scrollRemainder -= ticks;
        handlers.onScroll(ticks);
      }
    }
  }, { passive: false });

  pad.addEventListener("touchend", (e) => {
    e.preventDefault();
    if (e.touches.length > 0) {
      // 두 손가락 → 한 손가락 전환 시 커서가 점프하지 않게 기준점 갱신
      lastX = e.touches[0].clientX;
      lastY = e.touches[0].clientY;
      return;
    }
    const elapsed = performance.now() - startTime;

    if (dragging) {
      dragging = false;
      handlers.onDragEnd();
    } else if (elapsed < TAP_MS && !moved) {
      if (maxFingers === 1) {
        handlers.onClick("left");
        lastTapEnd = performance.now();
      } else if (maxFingers === 2) {
        handlers.onClick("right");
      }
    }
    maxFingers = 0;
  }, { passive: false });

  pad.addEventListener("touchcancel", () => {
    if (dragging) {
      dragging = false;
      handlers.onDragEnd();
    }
    maxFingers = 0;
  });
}
