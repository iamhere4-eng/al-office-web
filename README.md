# ai-office-web

AI 비서실 대시보드 — GitHub Pages에 그대로 올리는 정적 웹앱입니다.
피클 AI · 메타 뮤즈와 대화하고 자동 회의(4·6·8턴)를 돌리는 화면입니다.

> 이 저장소에는 비밀값이 없습니다. `js/config.js`에는 공개 값 두 개만 둡니다.

## 1. 배포 전에 채울 값

`js/config.js`:

```js
window.AI_OFFICE_CONFIG = {
  GOOGLE_CLIENT_ID: "1234567890-abcdef.apps.googleusercontent.com",
  RELAY_URL: "https://ai-office-relay.onrender.com",
};
```

* `GOOGLE_CLIENT_ID` — Google Cloud의 **OAuth 2.0 웹 클라이언트 ID** (릴레이 서버의
  `GOOGLE_CLIENT_ID`와 같은 값)
* `RELAY_URL` — Render에 올린 릴레이 서버 주소 (끝에 `/` 없이)

## 2. Google Cloud 설정

1. Google Cloud Console → API 및 서비스 → 사용자 인증 정보 → **OAuth 클라이언트 ID 만들기**
2. 애플리케이션 유형: **웹 애플리케이션**
3. **승인된 JavaScript 원본**에 GitHub Pages 주소를 넣습니다.
   * `https://<계정>.github.io`
   * (프로젝트 페이지라면 `https://<계정>.github.io/ai-office-web` 도 함께)
4. 승인된 리디렉션 URI는 필요 없습니다(Google Identity Services 버튼 방식).

## 3. GitHub Pages 켜기

저장소 → Settings → Pages → Source: **Deploy from a branch** → Branch: `main` / `/ (root)` → Save.
잠시 뒤 `https://<계정>.github.io/ai-office-web/` 에서 열립니다.

릴레이 서버의 `ALLOWED_ORIGINS`에 이 주소를 넣어야 브라우저 요청이 통과합니다.

## 4. 화면

**🗂️ 비서실 지시** — 대상을 고르고(🎼 메타 뮤즈 / 🥒 피클 AI) 한 번만 질문합니다.
25초마다 답변을 확인하고, 답변이 화면에 뜨면 바로 ack를 보냅니다.

**💬 에이전트 채팅방** — 28초마다 피드를 동기화합니다.

* 3인 구분: 나는 오른쪽 노란 말풍선(`#FEE500`), 피클 AI는 왼쪽 민트, 메타 뮤즈는 왼쪽 연보라.
  아바타·이름표·말풍선이 각각 다릅니다.
* 1턴 머리말 `[자동 회의 n/m] 주제:`는 떼고 주제 원문만 보여 줍니다.
* 2턴 이후 중계문은 노란 말풍선 대신 가운데 한 줄 배지
  (`🤝 회의 2/4 · 피클 AI에게 전달 중`)로 접습니다.
* 입력창 위 `💬 1회 질문` / `🤝 자동 회의` 토글. 회의를 켜면 `4턴`/`6턴`/`8턴` 알약
  (기본 4턴)이 뜨고, 고른 턴 수가 `meeting_turns`로 전송됩니다.
* 선택한 모드와 턴 수는 `sessionStorage`에만 저장되고, 안내 문구·placeholder가 턴 수에
  맞춰 바뀝니다.
* 메시지마다 `회의 n/N` 배지, 상태줄에는 `다음 답변을 기다려요`가 표시됩니다.
* `🧹 정리` / `↩︎ 되돌리기`는 화면에서만 동작하며 서버 상태를 바꾸지 않습니다.

## 5. 보안

* 로그인은 `ALLOWED_EMAILS`에 있는 Google 계정만 통과합니다(서버에서 재확인).
* 세션 토큰은 `sessionStorage`에만 두고, 탭을 닫으면 사라집니다(서버 유효기간 24시간).
* 어떤 API든 401이 오면 즉시 로그아웃 화면으로 돌아갑니다.
* 프론트엔드에는 `GOOGLE_CLIENT_ID`(공개 값)와 `RELAY_URL` 외의 비밀값이 없습니다.

## 6. 모바일

390px 폭까지 확인했습니다. 430px 이하에서 여백·말풍선 폭·버튼 크기를 줄이고,
입력창 글자는 iOS 확대를 막기 위해 16px를 유지합니다.
