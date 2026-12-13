/* AI 비서실 대시보드 — static GitHub Pages app.
 * No secrets here: only the public OAuth client id and the relay URL (config.js).
 */
(function () {
  "use strict";

  const CFG = window.AI_OFFICE_CONFIG || {};
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const KEYS = {
    session: "aio.session",
    email: "aio.email",
    tab: "aio.tab",
    mode: "aio.mode",
    turns: "aio.turns",
  };
  const POLL_DESK_MS = 25000;
  const POLL_ROOM_MS = 28000;
  const FLASH_MS = 8000;
  const HEADER_RE = /^\[자동 회의\s+\d+\/\d+\]\s*주제:\s*/;

  const state = {
    session: sessionStorage.getItem(KEYS.session) || "",
    email: sessionStorage.getItem(KEYS.email) || "",
    tab: sessionStorage.getItem(KEYS.tab) || "desk",
    target: "muse",
    mode: sessionStorage.getItem(KEYS.mode) === "meeting" ? "meeting" : "single",
    turns: normalizeTurns(sessionStorage.getItem(KEYS.turns)),
    items: [],
    hiddenIds: new Set(),
    cleared: false,
    lastSync: null,
    flash: null,
    timer: null,
    acking: false,
    sending: false,
  };

  class ApiError extends Error {
    constructor(status, detail, retryAfter) {
      super(typeof detail === "string" ? detail : "요청을 처리하지 못했어요");
      this.status = status;
      this.retryAfter = retryAfter;
    }
  }

  // ---------------------------------------------------------------- utils
  function normalizeTurns(value) {
    const n = Number(value);
    return n === 6 || n === 8 ? n : 4;
  }

  function isConfigured() {
    const id = String(CFG.GOOGLE_CLIENT_ID || "");
    const url = String(CFG.RELAY_URL || "");
    return !!(id && url && !id.includes("YOUR_") && !url.includes("YOUR_"));
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function timeLabel(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" });
  }

  function clockLabel(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }

  function stripHeader(message) {
    return String(message || "").replace(HEADER_RE, "");
  }

  function topicOf(item) {
    return item.topic ? item.topic : stripHeader(item.message);
  }

  function agentName(source) {
    return source === "pickle" ? "피클 AI" : "메타 뮤즈";
  }

  function agentClass(source) {
    return source === "pickle" ? "pickle" : "muse";
  }

  function agentAvatar(source) {
    return source === "pickle" ? "🥒" : "🎼";
  }

  function isMeeting(item) {
    return !!item.meeting_id && Number(item.max_turns) >= 2;
  }

  // ---------------------------------------------------------------- views
  function setScreen(name) {
    $("#boot-screen").classList.toggle("hidden", name !== "boot");
    $("#login-screen").classList.toggle("hidden", name !== "login");
    $("#app-screen").classList.toggle("hidden", name !== "app");
  }

  function showLogin(message) {
    stopPolling();
    setScreen("login");
    const error = $("#login-error");
    error.textContent = message || "";
    error.classList.toggle("hidden", !message);
  }

  function showConfigNotice() {
    if ($("#config-warn")) return;
    const note = el("div", "config-warn");
    note.id = "config-warn";
    note.append(
      document.createTextNode("아직 설정이 필요해요. "),
      el("code", "", "js/config.js"),
      document.createTextNode("에 GOOGLE_CLIENT_ID와 RELAY_URL을 채운 뒤 다시 열어 주세요.")
    );
    $(".login-card").appendChild(note);
  }

  function saveSession(token, email) {
    state.session = token;
    state.email = email || "";
    sessionStorage.setItem(KEYS.session, token);
    if (email) sessionStorage.setItem(KEYS.email, email);
  }

  function clearSession() {
    state.session = "";
    state.email = "";
    sessionStorage.removeItem(KEYS.session);
    sessionStorage.removeItem(KEYS.email);
  }

  function handleUnauthorized() {
    clearSession();
    showLogin("로그인이 만료됐어요. 다시 로그인해 주세요.");
  }

  function enterApp() {
    setScreen("app");
    $("#user-email").textContent = state.email || "";
    selectTab(state.tab, { silent: true });
    startPolling();
  }

  function selectTab(tab, options) {
    state.tab = tab === "room" ? "room" : "desk";
    sessionStorage.setItem(KEYS.tab, state.tab);
    $$(".tab").forEach((btn) => {
      const active = btn.dataset.tab === state.tab;
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-selected", active ? "true" : "false");
    });
    $("#tab-desk").classList.toggle("hidden", state.tab !== "desk");
    $("#tab-room").classList.toggle("hidden", state.tab !== "room");
    renderActive();
    startPolling();
    if (!options || !options.silent) syncFeed();
  }

  function startPolling() {
    stopPolling();
    const period = state.tab === "desk" ? POLL_DESK_MS : POLL_ROOM_MS;
    state.timer = window.setInterval(() => {
      if (document.visibilityState === "visible") syncFeed();
    }, period);
  }

  function stopPolling() {
    if (state.timer) window.clearInterval(state.timer);
    state.timer = null;
  }

  // ---------------------------------------------------------------- api
  async function api(path, options) {
    const opts = options || {};
    const base = String(CFG.RELAY_URL || "").replace(/\/+$/, "");
    const headers = { Accept: "application/json" };
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    if (opts.auth !== false && state.session) headers.Authorization = `Bearer ${state.session}`;

    let response;
    try {
      response = await fetch(base + path, {
        method: opts.method || "GET",
        headers,
        body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      });
    } catch (err) {
      throw new ApiError(0, "서버에 연결하지 못했어요");
    }
    const retryAfter = Number(response.headers.get("Retry-After")) || 0;
    if (response.status === 401 && opts.auth !== false) {
      handleUnauthorized();
      throw new ApiError(401, "로그인이 만료됐어요");
    }
    let data = null;
    try {
      data = await response.json();
    } catch (err) {
      data = null;
    }
    if (!response.ok) {
      const detail = data && data.detail ? data.detail : "요청을 처리하지 못했어요";
      throw new ApiError(response.status, detail, retryAfter);
    }
    return data || {};
  }

  // ---------------------------------------------------------------- sync
  async function syncFeed() {
    if (!state.session) return;
    try {
      const data = await api("/api/agent-chat/feed?limit=100");
      state.items = Array.isArray(data.items) ? data.items : [];
      state.lastSync = new Date();
      state.flash = null;
      renderActive();
    } catch (err) {
      if (err.status === 401) return;
      if (err.status === 429) {
        setFlash(state.tab, `요청이 너무 많아요 · ${err.retryAfter || 30}초 후 다시 확인할게요`);
      } else {
        setFlash(state.tab, err.message || "연결이 잠시 끊겼어요");
      }
      renderActive();
    }
  }

  function setFlash(tab, text) {
    state.flash = { tab, text, at: Date.now() };
  }

  function flashFor(tab) {
    if (!state.flash || state.flash.tab !== tab) return "";
    if (Date.now() - state.flash.at > FLASH_MS) return "";
    return state.flash.text;
  }

  function renderActive() {
    if (state.tab === "desk") renderDesk();
    else renderRoom();
  }

  // ---------------------------------------------------------------- desk
  function renderDesk() {
    const list = $("#desk-list");
    const singles = state.items.filter((item) => !item.meeting_id);
    const ordered = singles.slice().reverse();
    list.textContent = "";

    if (!ordered.length) {
      list.appendChild(
        el("li", "desk-empty", "아직 보낸 지시가 없어요.\n위에서 대상을 고르고 한 번만 물어보세요.")
      );
    } else {
      ordered.forEach((item) => list.appendChild(deskCard(item)));
    }

    const waiting = singles.filter((item) => item.status === "pending").length;
    const parts = [];
    if (waiting) parts.push(`${waiting}건 답변을 기다려요 · 25초마다 확인`);
    else if (singles.length) parts.push("보낸 지시는 모두 답변받았어요");
    else parts.push("답변은 25초마다 확인해요");
    if (state.lastSync) parts.push(`마지막 확인 ${clockLabel(state.lastSync)}`);
    setStatus("#desk-status", parts.join(" · "), flashFor("desk"));

    ackVisible("desk");
  }

  function deskCard(item) {
    const li = el("li", "desk-card card");
    const top = el("div", "desk-top");
    top.appendChild(el("span", `chip chip-${agentClass(item.source)}`, agentName(item.source)));
    top.appendChild(el("span", "desk-time", timeLabel(item.created_at)));
    top.appendChild(
      el(
        "span",
        `chip ${item.status === "pending" ? "chip-wait" : "chip-done"}`,
        item.status === "pending" ? "답변 대기" : "답변 완료"
      )
    );
    li.appendChild(top);
    li.appendChild(el("p", "desk-msg", stripHeader(item.message)));

    if (item.status === "done" && item.reply) {
      const box = el("div", "desk-reply");
      box.appendChild(el("span", "reply-who", `${agentName(item.source)} 답변`));
      box.appendChild(el("p", "", item.reply));
      li.appendChild(box);
    } else {
      li.appendChild(el("p", "waiting", `${agentName(item.source)}가 확인하고 있어요`));
    }
    return li;
  }

  function setStatus(selector, text, flash) {
    const node = $(selector);
    node.textContent = flash || text;
    node.classList.toggle("warn", !!flash);
  }

  // ---------------------------------------------------------------- room
  function renderRoom() {
    const log = $("#room-log");
    const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
    const visible = state.items.filter((item) => !state.hiddenIds.has(item.id));
    log.textContent = "";

    if (!visible.length) {
      const empty = el(
        "div",
        "room-empty",
        state.cleared
          ? "화면만 정리했어요.\n새 답변이 오면 여기에 다시 쌓여요."
          : "아직 대화가 없어요.\n아래에서 1회 질문을 보내거나 자동 회의를 시작해 보세요."
      );
      log.appendChild(empty);
    } else {
      const answeredMeetings = new Set();
      visible.forEach((item) => {
        if (isMeeting(item)) {
          if (Number(item.turn_index) === 1) {
            log.appendChild(myBubble(topicOf(item), item, `🤝 회의 1/${item.max_turns}`));
          } else {
            const done = item.status === "done";
            log.appendChild(
              el(
                "div",
                "relay-badge",
                `🤝 회의 ${item.turn_index}/${item.max_turns} · ${agentName(item.source)}에게 ${done ? "전달 완료" : "전달 중"}`
              )
            );
          }
        } else {
          log.appendChild(myBubble(stripHeader(item.message), item, null));
        }

        if (item.status === "done" && item.reply) {
          log.appendChild(aiBubble(item));
          if (isMeeting(item) && Number(item.turns_left) === 0 && !answeredMeetings.has(item.meeting_id)) {
            answeredMeetings.add(item.meeting_id);
            log.appendChild(el("div", "meeting-end", `회의 종료 · ${item.max_turns}턴`));
          }
        }
      });
    }

    const pending = state.items.filter((item) => item.status === "pending");
    const parts = [];
    if (pending.length) {
      const names = Array.from(new Set(pending.map((item) => agentName(item.source)))).join(", ");
      parts.push(`다음 답변을 기다려요 · ${names}`);
    } else if (state.items.length) {
      parts.push("모두 확인했어요");
    } else {
      parts.push("28초마다 새 답변을 확인해요");
    }
    if (state.lastSync) parts.push(`마지막 확인 ${clockLabel(state.lastSync)}`);
    setStatus("#room-status", parts.join(" · "), flashFor("room"));

    if (atBottom) log.scrollTop = log.scrollHeight;
    if (state.cleared) $("#clear-view").textContent = "↩︎ 되돌리기";
    else $("#clear-view").textContent = "🧹 정리";

    ackVisible("room");
  }

  function myBubble(text, item, chip) {
    const row = el("div", "row row-me");
    const wrap = el("div", "bubble-wrap");
    const bubble = el("div", "bubble bubble-me");
    if (chip) bubble.appendChild(el("div", "bubble-chip", chip));
    bubble.appendChild(el("p", "", text));
    wrap.appendChild(bubble);
    wrap.appendChild(el("div", "bubble-time", timeLabel(item.created_at)));
    row.appendChild(wrap);
    row.appendChild(el("span", "avatar avatar-me", "나"));
    return row;
  }

  function aiBubble(item) {
    const row = el("div", "row row-ai");
    const who = agentClass(item.source);
    row.appendChild(el("span", `avatar avatar-${who}`, agentAvatar(item.source)));
    const wrap = el("div", "bubble-wrap");
    wrap.appendChild(el("div", "bubble-name", agentName(item.source)));
    const bubble = el("div", `bubble bubble-${who}`);
    if (isMeeting(item)) {
      bubble.appendChild(el("div", "bubble-chip", `회의 ${item.turn_index}/${item.max_turns}`));
    }
    bubble.appendChild(el("p", "", item.reply));
    wrap.appendChild(bubble);
    wrap.appendChild(el("div", "bubble-time", timeLabel(item.replied_at || item.created_at)));
    row.appendChild(wrap);
    return row;
  }

  // ---------------------------------------------------------------- ack
  function ackVisible(tab) {
    const ids = state.items
      .filter((item) => item.status === "done" && item.reply && !item.acked)
      .filter((item) => (tab === "desk" ? !item.meeting_id : true))
      .map((item) => item.id);
    if (!ids.length || state.acking || !state.session) return;
    state.acking = true;
    api("/api/muse-chat/ack", { method: "POST", body: { ids } })
      .then(() => {
        ids.forEach((id) => {
          const target = state.items.find((item) => item.id === id);
          if (target) target.acked = true;
        });
      })
      .catch(() => {})
      .finally(() => {
        state.acking = false;
      });
  }

  // ---------------------------------------------------------------- composer ui
  function applyModeUI() {
    $$(".mode").forEach((btn) => btn.classList.toggle("active", btn.dataset.mode === state.mode));
    $("#turn-pills").classList.toggle("hidden", state.mode !== "meeting");
    $$(".pill").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.turns) === state.turns);
    });
    const hint = $("#room-hint");
    const input = $("#room-input");
    const sub = $("#room-sub");
    if (state.mode === "meeting") {
      hint.textContent = `${state.turns}턴 회의 · 뮤즈 기획 → 피클 실행 검토`;
      input.placeholder = `${state.turns}턴 회의 주제를 적어 주세요`;
      sub.textContent = `자동 회의 ${state.turns}턴 · 28초마다 새 답변 확인`;
    } else {
      hint.textContent = "한 번 묻고 바로 답을 받아요";
      input.placeholder = "메타 뮤즈에게 한 번 물어볼 내용";
      sub.textContent = "28초마다 새 답변을 확인해요";
    }
  }

  function setSending(busy) {
    state.sending = busy;
    $("#desk-send").disabled = busy;
    $("#room-send").disabled = busy;
  }

  async function postSend(payload, inputSelector, tab) {
    if (state.sending) return;
    const input = $(inputSelector);
    const text = String(payload.message || "").trim();
    if (!text) {
      setFlash(tab, "보낼 내용을 먼저 적어 주세요");
      renderActive();
      input.focus();
      return;
    }
    setSending(true);
    try {
      await api("/api/muse-chat/send", {
        method: "POST",
        body: Object.assign({}, payload, { message: text }),
      });
      input.value = "";
      state.flash = null;
      await syncFeed();
      input.focus();
    } catch (err) {
      if (err.status !== 401) {
        const message =
          err.status === 429
            ? `요청이 너무 많아요 · ${err.retryAfter || 30}초 후 다시 보내 주세요`
            : err.message || "보내지 못했어요";
        setFlash(tab, message);
        renderActive();
      }
    } finally {
      setSending(false);
    }
  }

  // ---------------------------------------------------------------- google
  function waitForGoogle(timeoutMs) {
    return new Promise((resolve) => {
      const started = Date.now();
      const tick = () => {
        if (window.google && window.google.accounts && window.google.accounts.id) {
          resolve(true);
          return;
        }
        if (Date.now() - started > (timeoutMs || 15000)) {
          resolve(false);
          return;
        }
        window.setTimeout(tick, 250);
      };
      tick();
    });
  }

  function initGoogle() {
    if (!isConfigured()) {
      showConfigNotice();
      return;
    }
    const slot = $("#gsi-button");
    slot.textContent = "";
    if (!(window.google && window.google.accounts && window.google.accounts.id)) {
      const error = $("#login-error");
      error.textContent = "Google 로그인을 불러오지 못했어요. 새로고침해 주세요.";
      error.classList.remove("hidden");
      return;
    }
    window.google.accounts.id.initialize({
      client_id: CFG.GOOGLE_CLIENT_ID,
      callback: onGoogleCredential,
      auto_select: false,
      cancel_on_tap_outside: true,
    });
    window.google.accounts.id.renderButton(slot, {
      type: "standard",
      theme: "outline",
      size: "large",
      shape: "pill",
      text: "signin_with",
      logo_alignment: "left",
      locale: "ko",
      width: 280,
    });
  }

  async function onGoogleCredential(response) {
    const error = $("#login-error");
    error.classList.add("hidden");
    try {
      const data = await api("/api/auth/google", {
        method: "POST",
        auth: false,
        body: { id_token: response.credential },
      });
      saveSession(data.session_token, data.email);
      await syncFeed();
      enterApp();
    } catch (err) {
      // Cause-first messages: an ApiError carries the HTTP status and the server
      // detail (e.g. invalid_google_token); a fetch failure arrives as status 0.
      const status = err && typeof err.status === "number" ? err.status : 0;
      const detail = err && typeof err.message === "string" ? err.message.trim() : "";
      if (status === 403) {
        error.textContent =
          detail === "email_not_allowed"
            ? "이 계정은 허용 목록(ALLOWED_EMAILS)에 없어요."
            : "이 Google 계정은 확인되지 않았어요.";
      } else if (status === 429) {
        error.textContent = "시도가 너무 잦아요. 잠시 후 다시 로그인해 주세요.";
      } else if (status === 401) {
        error.textContent =
          "Google 로그인 검증에 실패했어요 (401: " +
          (detail || "invalid_google_token") +
          "). 서버의 GOOGLE_CLIENT_ID 설정을 확인해 주세요.";
      } else {
        error.textContent =
          "로그인에 실패했어요 (" +
          (status || "연결 오류") +
          ": " +
          (detail || "unknown") +
          "). 잠시 후 다시 시도해 주세요.";
      }
      error.classList.remove("hidden");
      // Keep the raw cause on the element so it can be read in the browser
      // console during a check, without changing what the screen shows.
      error.dataset.cause =
        "status=" + status + " detail=" + (detail || "(none)") + " relay=" + (CFG.RELAY_URL || "");
    }
  }

  function logout() {
    clearSession();
    if (window.google && window.google.accounts && window.google.accounts.id) {
      try {
        window.google.accounts.id.disableAutoSelect();
      } catch (err) {
        /* ignore */
      }
    }
    showLogin("");
  }

  // ---------------------------------------------------------------- events
  function bindEvents() {
    $$(".tab").forEach((btn) => {
      btn.addEventListener("click", () => selectTab(btn.dataset.tab));
    });

    $$("#desk-targets .target").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.target = btn.dataset.target === "pickle" ? "pickle" : "muse";
        $$("#desk-targets .target").forEach((other) => {
          other.classList.toggle("active", other === btn);
        });
        $("#desk-input").placeholder =
          state.target === "pickle"
            ? "피클 AI에게 한 번만 부탁할 내용을 적어 주세요"
            : "메타 뮤즈에게 한 번만 물어볼 내용을 적어 주세요";
      });
    });

    $("#desk-send").addEventListener("click", () =>
      postSend(
        { message: $("#desk-input").value, source: state.target === "pickle" ? "pickle" : "web", meeting_turns: 1 },
        "#desk-input",
        "desk"
      )
    );

    $$(".mode").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.mode = btn.dataset.mode === "meeting" ? "meeting" : "single";
        sessionStorage.setItem(KEYS.mode, state.mode);
        applyModeUI();
      });
    });

    $$(".pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.turns = normalizeTurns(btn.dataset.turns);
        sessionStorage.setItem(KEYS.turns, String(state.turns));
        applyModeUI();
      });
    });

    $("#room-send").addEventListener("click", () => {
      const text = $("#room-input").value;
      const payload =
        state.mode === "meeting"
          ? { message: text, meeting_turns: state.turns }
          : { message: text, source: "web", meeting_turns: 1 };
      postSend(payload, "#room-input", "room");
    });

    $("#clear-view").addEventListener("click", () => {
      if (!state.cleared) {
        state.hiddenIds = new Set(
          state.items.filter((item) => item.status === "done").map((item) => item.id)
        );
        state.cleared = true;
      } else {
        state.hiddenIds.clear();
        state.cleared = false;
      }
      renderRoom();
    });

    $("#logout").addEventListener("click", logout);

    ["#desk-input", "#room-input"].forEach((selector) => {
      $(selector).addEventListener("keydown", (event) => {
        if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
          event.preventDefault();
          if (selector === "#desk-input") $("#desk-send").click();
          else $("#room-send").click();
        }
      });
    });

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && state.session) syncFeed();
    });
  }

  // ---------------------------------------------------------------- boot
  let booted = false;

  async function init() {
    if (booted) return; // DOMContentLoaded must only bind once
    booted = true;
    bindEvents();
    applyModeUI();

    if (!isConfigured()) {
      setScreen("login");
      showConfigNotice();
      return;
    }

    if (state.session) {
      await syncFeed();
      if (!state.session) return; // 401 already sent us back to the login screen
      enterApp();
    } else {
      showLogin("");
    }

    const ready = await waitForGoogle();
    if (ready) initGoogle();
    else if (isConfigured()) initGoogle();
  }

  document.addEventListener("DOMContentLoaded", init);
})();
