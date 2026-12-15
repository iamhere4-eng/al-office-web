/*!
 * pick-track.js — 데일리 픽 쿠팡 링크 클릭 계측
 * ------------------------------------------------------------------
 * 목적: 어느 카드·어느 위치·어떤 역할의 링크가 눌렸는지만 세어,
 *      다음 글에서 무엇을 앞에 놓을지 판단하는 데 씁니다.
 *
 * 개인정보 수집 없음
 *  - 쿠키를 만들지 않고, 이용자 ID·기기 정보·IP를 따로 보내지 않습니다.
 *  - 보내는 값은 data-pick-* 속성(상품 식별자·위치·역할), 페이지 경로, 시각뿐입니다.
 *  - 목적지(쿠팡)로 넘어가는 링크는 그대로 두고, 클릭 사실만 기록합니다.
 *
 * GA4 연동 (선택)
 *  - 페이지에 gtag가 있으면 'pick_click' 이벤트로 보냅니다.
 *    <script async src="https://www.googletagmanager.com/gtag/js?id=G-XXXXXXXXXX"></script>
 *    <script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}
 *    gtag('js', new Date()); gtag('config','G-XXXXXXXXXX');</script>
 *  - 측정 ID를 넣기 전에는 아무 것도 외부로 나가지 않고, 아래 로컬 요약만 쌓입니다.
 *  - Do Not Track(navigator.doNotTrack === '1')이면 외부 전송을 건너뜁니다.
 *
 * 로컬/세션 요약 확인
 *  - 콘솔에서 pickTrack.summary() : 상품·위치·역할별 클릭 수
 *  - pickTrack.events()          : 최근 기록(최대 60건)
 *  - pickTrack.clear()           : 기록 비우기
 *  - 저장 위치: localStorage 'pick:clicks:v1' (막히면 sessionStorage, 그다음 메모리)
 * ------------------------------------------------------------------
 */
(function () {
  'use strict';

  var KEY = 'pick:clicks:v1';
  var MAX_EVENTS = 60;
  var memory = null;

  function emptyStore() {
    return { v: 1, total: 0, byPick: {}, byRole: {}, byPos: {}, events: [] };
  }

  function storage(kind) {
    try {
      var s = window[kind];
      var probe = '__pick_probe__';
      s.setItem(probe, '1');
      s.removeItem(probe);
      return s;
    } catch (e) {
      return null;
    }
  }

  var local = storage('localStorage');
  var session = storage('sessionStorage');

  function readStore() {
    var raw = null;
    try {
      if (local) raw = local.getItem(KEY);
      if (!raw && session) raw = session.getItem(KEY);
    } catch (e) { raw = null; }
    if (!raw) return memory || (memory = emptyStore());
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || parsed.v !== 1) return emptyStore();
      parsed.byPick = parsed.byPick || {};
      parsed.byRole = parsed.byRole || {};
      parsed.byPos = parsed.byPos || {};
      parsed.events = parsed.events || [];
      parsed.total = parsed.total || 0;
      return parsed;
    } catch (e) {
      return emptyStore();
    }
  }

  function writeStore(store) {
    var raw = JSON.stringify(store);
    try {
      if (local) { local.setItem(KEY, raw); return; }
      if (session) { session.setItem(KEY, raw); return; }
    } catch (e) { /* 저장 공간이 막히면 메모리에만 남깁니다 */ }
    memory = store;
  }

  function bump(obj, key) {
    if (!key) return;
    obj[key] = (obj[key] || 0) + 1;
  }

  function dnt() {
    var d = navigator.doNotTrack || window.doNotTrack || navigator.msDoNotTrack;
    return d === '1' || d === 'yes';
  }

  function asciiSafe(s) {
    return String(s || '').replace(/[^\w가-힣.\-:/]/g, '').slice(0, 60);
  }

  function record(el) {
    var pickId = asciiSafe(el.getAttribute('data-pick-id'));
    if (!pickId) return;

    var payload = {
      pick_id: pickId,
      pick_position: asciiSafe(el.getAttribute('data-pick-pos')),
      pick_role: asciiSafe(el.getAttribute('data-pick-role')),
      page_path: asciiSafe(location.pathname),
      ts: Date.now()
    };

    var store = readStore();
    store.total += 1;
    bump(store.byPick, payload.pick_id);
    bump(store.byRole, payload.pick_role);
    bump(store.byPos, payload.pick_position);
    store.events.push({
      t: payload.ts,
      id: payload.pick_id,
      pos: payload.pick_position,
      role: payload.pick_role,
      p: payload.page_path
    });
    if (store.events.length > MAX_EVENTS) {
      store.events = store.events.slice(-MAX_EVENTS);
    }
    writeStore(store);

    if (dnt()) return;

    if (typeof window.gtag === 'function') {
      try {
        window.gtag('event', 'pick_click', {
          pick_id: payload.pick_id,
          pick_position: payload.pick_position,
          pick_role: payload.pick_role,
          page_path: payload.page_path
        });
      } catch (e) { /* GA4가 없거나 막혀도 클릭은 그대로 진행됩니다 */ }
    } else if (Array.isArray(window.dataLayer)) {
      try {
        window.dataLayer.push({
          event: 'pick_click',
          pick_id: payload.pick_id,
          pick_position: payload.pick_position,
          pick_role: payload.pick_role,
          page_path: payload.page_path
        });
      } catch (e) { /* 위와 같습니다 */ }
    }
  }

  function onClick(ev) {
    var node = ev.target;
    var el = node && node.closest ? node.closest('a[data-pick-id]') : null;
    if (!el) return;
    record(el);
  }

  document.addEventListener('click', onClick, true);
  document.addEventListener('auxclick', onClick, true);

  window.pickTrack = {
    summary: function () {
      var s = readStore();
      return {
        total: s.total,
        byPick: s.byPick,
        byRole: s.byRole,
        byPos: s.byPos,
        storage: local ? 'localStorage' : (session ? 'sessionStorage' : 'memory')
      };
    },
    events: function () { return readStore().events.slice(); },
    clear: function () {
      var s = emptyStore();
      writeStore(s);
      memory = s;
      try {
        if (local) local.removeItem(KEY);
        if (session) session.removeItem(KEY);
      } catch (e) { /* 무시 */ }
      return 'cleared';
    },
    version: 1
  };
})();
