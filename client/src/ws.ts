// 연결·재연결·전송 스로틀. move는 rAF(~60Hz)로 합쳐 보내고, 변화 없으면 skip.

export type LinkStatus = "connecting" | "open" | "closed" | "idle";

export interface Link {
  sendMove(dx: number, dy: number): void;
  send(msg: object): void;
  close(): void;
}

const RECONNECT_BASE_MS = 500;
const RECONNECT_MAX_MS = 5000;

export function createLink(url: string, onStatus: (s: LinkStatus) => void): Link {
  let ws: WebSocket | null = null;
  let retries = 0;
  let closedByUser = false;
  let pendingDx = 0;
  let pendingDy = 0;
  let rafId = 0;

  function connect(): void {
    onStatus("connecting");
    ws = new WebSocket(url);
    ws.onopen = () => {
      retries = 0;
      onStatus("open");
    };
    ws.onclose = () => {
      onStatus(closedByUser ? "idle" : "closed");
      if (closedByUser) return;
      const delay = Math.min(RECONNECT_BASE_MS * 2 ** retries, RECONNECT_MAX_MS);
      retries++;
      setTimeout(connect, delay);
    };
    ws.onerror = () => ws?.close();
  }

  function flush(): void {
    rafId = 0;
    if (pendingDx === 0 && pendingDy === 0) return;
    if (ws?.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ t: "m", dx: pendingDx, dy: pendingDy }));
      pendingDx = 0;
      pendingDy = 0;
    }
  }

  connect();

  return {
    sendMove(dx, dy) {
      pendingDx += dx;
      pendingDy += dy;
      if (!rafId) rafId = requestAnimationFrame(flush);
    },
    send(msg) {
      if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
    },
    close() {
      closedByUser = true;
      ws?.close();
    },
  };
}
