# picks — 데일리 픽 · 생활·IT 추천 노트

쿠팡 파트너스 활동 및 심사용 **공개** 추천 페이지입니다.
배포 주소: <https://iamhere4-eng.github.io/al-office-web/picks/>

* `index.html`은 파일 하나로 동작합니다. CSS·JS가 모두 안에 들어 있어서 대시보드(`../index.html`, `../css/`, `../js/`)와 섞이지 않습니다.
* `guides/` 아래에 선택 기준 가이드 **글 페이지 2편**이 있습니다(공용 스타일 `guides/guide.css`).
  * `guides/usb-hub-powerbank/` — 멀티허브·보조배터리 기준
  * `guides/new-year-routine-kitchen/` — 2027 다이어리·새해 루틴·주방 정리 기준
  * 글을 추가하면 `index.html`의 `전체 글로 읽기` 카드와 `../sitemap.xml`에 함께 넣습니다.
* 회원가입·로그인·개인정보 수집이 없어 심사자가 링크만 열면 바로 내용이 보입니다.

> 2026-12-14 기준 6개 카드 모두 실제 파트너스 링크(`https://link.coupang.com/a/...`)로 연결되어 있습니다. 아래는 상품을 바꿀 때 쓰는 방법입니다.

## 파트너스 링크 넣는 방법

1. 쿠팡 파트너스에서 상품별 **짧은 링크**(`https://link.coupang.com/a/XXXXXXX`)를 만듭니다.
2. `index.html`에서 해당 카드의 버튼을 찾습니다.

   ```html
   <a class="btn" href="#pending-link" rel="nofollow sponsored noopener">쿠팡에서 보기 <span class="soon">링크 준비 중</span></a>
   ```

3. `href`를 실제 링크로 바꾸고, `target="_blank"`를 붙이고, `<span class="soon">…</span>`은 지웁니다.

   ```html
   <a class="btn" href="https://link.coupang.com/a/XXXXXXX" rel="nofollow sponsored noopener" target="_blank">쿠팡에서 보기</a>
   ```

4. 커밋·푸시하면 1~2분 뒤 배포 주소에 반영됩니다.

지금은 연결된 상품명을 각 카드 버튼 위 `연결 상품:` 줄에 적어 두었습니다. 상품을 바꾸면 그 이름도 함께 고쳐 주세요.

## 지켜야 하는 문구

공정위 대가성 문구는 **상단과 하단 두 곳**에 들어 있습니다. 문구를 지우거나 줄이지 마세요.

> 이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.

## 상품을 바꿀 때

* 가격·할인율은 적지 않습니다(시점에 따라 달라져 심사·소비자 분쟁 소지가 있음). 대신 선택 기준과 체크포인트를 적습니다.
* 카테고리는 카드의 `data-cat` 값(`digital` / `living` / `book`)으로 필터에 연결됩니다.
* 카드를 늘리거나 줄이면 상단 `추천 N가지` 표기와 필터 옆 개수는 스크립트가 자동 계산합니다.
