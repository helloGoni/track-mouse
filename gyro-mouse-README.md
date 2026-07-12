# Gyro Mouse — 스마트폰을 무선 마우스로

폰의 자이로 센서로 PC 커서를 움직이고, 화면 터치로 클릭·스크롤하는 웹 기반 무선 마우스.

> **왜 이 구조인가:** 브라우저는 OS 커서를 직접 움직일 수 없다. 따라서 **모바일 웹 클라이언트(센서/입력 수집)** + **데스크톱 에이전트(OS 커서 제어)** 2파트로 분리한다. 폰에는 앱 설치가 필요 없다.

## 핵심 기능
- 자이로/방향 센서로 커서 이동 (감도 조절, 데드존)
- 터치로 좌/우클릭, 드래그, 두 손가락 스크롤
- QR 페어링으로 폰↔PC 연결 (동일 Wi-Fi)
- `Recenter` 버튼으로 기준 자세 리셋(드리프트 대응)

## 기술 스택
| 파트 | 선택 | 이유 |
|---|---|---|
| 데스크톱 에이전트 | Node.js + `ws` + **nut.js** | OS 커서 제어. nut.js는 robotjs보다 유지보수 활발 |
| 모바일 클라이언트 | Vanilla TS + Vite | 앱 설치 불필요, DeviceOrientation API 사용 |
| 통신 | 로컬 WebSocket | 저지연. 스키마 고정한 경량 JSON |

## 아키텍처
```
[Phone browser] --gyro/touch--> WS --> [Desktop agent] --> OS cursor (nut.js)
       ↑ QR 스캔으로 ws://<PC-IP>:<port> 획득
```

## 프로젝트 구조
```
gyro-mouse/
├─ agent/                  # 데스크톱 (Node)
│  └─ src/
│     ├─ server.ts         # WS 서버 + 클라이언트 정적 serve + QR 출력
│     ├─ mouse.ts          # nut.js 래퍼 (move/click/scroll)
│     └─ pairing.ts        # 토큰 기반 페어링 검증
├─ client/                 # 모바일 웹 (Vite)
│  └─ src/
│     ├─ sensors.ts        # orientation → 커서 delta, low-pass filter
│     ├─ input.ts          # 터치 → 클릭/스크롤 이벤트
│     └─ ws.ts             # 연결·재연결·전송 스로틀
└─ README.md
```

## 핵심 구현 포인트
- **센서 매핑:** 각속도 적분 대신 orientation delta 사용. low-pass filter로 지터 제거, 데드존으로 미세 떨림 무시.
- **iOS 권한:** `DeviceOrientationEvent.requestPermission()`는 사용자 탭 제스처 안에서만 호출 가능 → "연결" 버튼에 묶는다.
- **전송 최적화:** `requestAnimationFrame` 기준 ~60Hz, 값 변화 없으면 skip, 좌표는 절대값이 아닌 delta로.
- **보안:** QR에 담은 페어링 토큰 없는 연결은 거부. 서버는 LAN 인터페이스에만 바인딩.

## 코딩 원칙
센서→입력→전송을 각각 순수 함수로 분리(테스트 용이). 상태는 최소화하고, 주석은 "왜"만 남긴다.

## 실행
```bash
# agent
cd agent && npm i && npm start   # 콘솔에 QR/URL 출력
# 폰: 같은 Wi-Fi에서 QR 스캔 → 센서 권한 허용 → 사용
```
> **주의:** nut.js는 OS별 네이티브 빌드가 필요하다(설치 트러블슈팅을 문서화). macOS는 손쉬움 접근 권한 필요.
