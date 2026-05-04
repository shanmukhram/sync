// Injected UI on the aha page — toast prompts (Phase 7) and the chat
// panel (Phase 8). Uses an isolated shadow root so aha's CSS can't
// leak in or out.

(() => {
  const TAG = "[sync:ui]";

  let host = null;
  let shadow = null;
  let chatOpen = false;
  let unreadCount = 0;
  const submitHandlers = new Set();

  const BASE_CSS = `
    :host, * { box-sizing: border-box; }
    .stack {
      position: fixed;
      top: 16px;
      right: 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      pointer-events: none;
    }
    .toast {
      pointer-events: auto;
      min-width: 280px;
      max-width: 360px;
      padding: 12px 14px;
      border-radius: 12px;
      background: linear-gradient(180deg, rgba(28,18,51,0.96), rgba(15,10,31,0.96));
      color: #f4f1ff;
      border: 1px solid rgba(192,132,252,0.35);
      box-shadow: 0 10px 30px rgba(0,0,0,0.4), 0 0 0 1px rgba(255,255,255,0.04) inset;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif;
      backdrop-filter: blur(8px);
      animation: in 200ms ease-out;
    }
    @keyframes in { from { opacity: 0; transform: translateY(-8px) scale(0.98); } to { opacity: 1; transform: none; } }
    .toast.leaving { animation: out 180ms ease-in forwards; }
    @keyframes out { to { opacity: 0; transform: translateY(-6px) scale(0.98); } }
    .title { font-weight: 600; font-size: 12px; letter-spacing: 0.04em; text-transform: uppercase; color: #c084fc; margin-bottom: 4px; }
    .body { color: #f4f1ff; word-break: break-word; }
    .url { color: #a496c8; font-size: 12px; margin-top: 4px; word-break: break-all; }
    .actions { margin-top: 10px; display: flex; gap: 8px; justify-content: flex-end; }
    button {
      -webkit-appearance: none;
      appearance: none;
      padding: 6px 12px;
      border-radius: 8px;
      border: 1px solid rgba(192,132,252,0.3);
      background: rgba(192,132,252,0.12);
      color: #f4f1ff;
      font: inherit;
      font-weight: 500;
      cursor: pointer;
      transition: background 120ms ease, border-color 120ms ease;
    }
    button:hover { background: rgba(192,132,252,0.22); border-color: rgba(192,132,252,0.5); }
    button.primary { background: linear-gradient(180deg, #c084fc, #9333ea); border-color: transparent; color: #1e1b4b; font-weight: 600; }
    button.primary:hover { filter: brightness(1.06); }

    /* Chat panel */
    .chat-bubble {
      pointer-events: auto;
      position: fixed;
      right: 18px;
      bottom: 18px;
      width: 52px;
      height: 52px;
      border-radius: 50%;
      background: linear-gradient(135deg, #c084fc, #6366f1);
      color: #1e1b4b;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      box-shadow: 0 8px 24px rgba(99,102,241,0.4), 0 0 0 1px rgba(255,255,255,0.06) inset;
      transition: transform 140ms ease, box-shadow 140ms ease;
      font: 20px/1 -apple-system, sans-serif;
      user-select: none;
    }
    .chat-bubble:hover { transform: translateY(-2px); box-shadow: 0 12px 28px rgba(99,102,241,0.5); }
    .chat-bubble.hidden { display: none; }
    .chat-bubble .badge {
      position: absolute;
      top: -4px;
      right: -4px;
      min-width: 20px;
      height: 20px;
      padding: 0 6px;
      border-radius: 10px;
      background: #ef4444;
      color: #fff;
      font: 600 11px/20px -apple-system, sans-serif;
      text-align: center;
      box-shadow: 0 0 0 2px #1c1233;
      display: none;
    }
    .chat-bubble .badge.show { display: block; }

    .chat-panel {
      pointer-events: auto;
      position: fixed;
      right: 18px;
      bottom: 18px;
      width: 320px;
      height: 440px;
      max-height: calc(100vh - 36px);
      border-radius: 16px;
      background: linear-gradient(180deg, rgba(28,18,51,0.97), rgba(15,10,31,0.97));
      border: 1px solid rgba(192,132,252,0.3);
      box-shadow: 0 20px 50px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.04) inset;
      backdrop-filter: blur(10px);
      color: #f4f1ff;
      font: 13px/1.4 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", "Segoe UI", sans-serif;
      display: none;
      flex-direction: column;
      overflow: hidden;
      animation: panelIn 160ms ease-out;
    }
    .chat-panel.open { display: flex; }
    @keyframes panelIn { from { opacity: 0; transform: translateY(8px) scale(0.98); } to { opacity: 1; transform: none; } }

    .chat-header {
      padding: 12px 14px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      border-bottom: 1px solid rgba(192,132,252,0.18);
      flex-shrink: 0;
    }
    .chat-title { font-weight: 600; letter-spacing: 0.02em; }
    .chat-title small { color: #a496c8; font-weight: 400; margin-left: 6px; }
    .chat-close {
      -webkit-appearance: none;
      appearance: none;
      background: transparent;
      border: none;
      color: #a496c8;
      cursor: pointer;
      padding: 4px 8px;
      border-radius: 6px;
      font-size: 18px;
      line-height: 1;
    }
    .chat-close:hover { background: rgba(255,255,255,0.06); color: #f4f1ff; }

    .chat-messages {
      flex: 1;
      overflow-y: auto;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 8px;
      scrollbar-width: thin;
      scrollbar-color: rgba(192,132,252,0.3) transparent;
    }
    .chat-messages::-webkit-scrollbar { width: 6px; }
    .chat-messages::-webkit-scrollbar-thumb { background: rgba(192,132,252,0.3); border-radius: 3px; }

    .chat-empty {
      color: #a496c8;
      font-size: 12px;
      text-align: center;
      margin: auto 0;
      opacity: 0.7;
    }

    .msg {
      max-width: 85%;
      padding: 8px 11px;
      border-radius: 14px;
      word-wrap: break-word;
      line-height: 1.4;
    }
    .msg.you {
      align-self: flex-end;
      background: linear-gradient(180deg, #c084fc, #9333ea);
      color: #1e1b4b;
      border-bottom-right-radius: 4px;
    }
    .msg.them {
      align-self: flex-start;
      background: rgba(255,255,255,0.06);
      border: 1px solid rgba(192,132,252,0.18);
      border-bottom-left-radius: 4px;
    }
    .msg .who {
      display: block;
      font-size: 10px;
      font-weight: 600;
      letter-spacing: 0.04em;
      text-transform: uppercase;
      opacity: 0.65;
      margin-bottom: 2px;
    }
    .msg.you .who { color: rgba(30,27,75,0.7); }

    .chat-input-row {
      display: flex;
      gap: 8px;
      padding: 10px;
      border-top: 1px solid rgba(192,132,252,0.18);
      flex-shrink: 0;
    }
    .chat-input {
      flex: 1;
      padding: 8px 12px;
      border-radius: 999px;
      background: rgba(255,255,255,0.05);
      border: 1px solid rgba(192,132,252,0.25);
      color: #f4f1ff;
      font: inherit;
      outline: none;
    }
    .chat-input:focus { border-color: rgba(192,132,252,0.55); background: rgba(255,255,255,0.07); }
    .chat-send {
      padding: 0 14px;
      border-radius: 999px;
      background: linear-gradient(180deg, #c084fc, #9333ea);
      border: none;
      color: #1e1b4b;
      font-weight: 600;
      cursor: pointer;
    }
    .chat-send:disabled { opacity: 0.5; cursor: not-allowed; }
  `;

  function ensureHost() {
    if (host && document.body && document.body.contains(host)) return shadow;
    if (!document.body) return null;
    host = document.createElement("div");
    host.id = "sync-ui-host";
    host.style.cssText = "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>${BASE_CSS}</style>
      <div id="toast-stack" class="stack"></div>
      <div id="chat-bubble" class="chat-bubble" title="Chat with partner">
        <span>💬</span>
        <span id="chat-badge" class="badge">0</span>
      </div>
      <div id="chat-panel" class="chat-panel">
        <div class="chat-header">
          <div class="chat-title">Chat <small>· just us two</small></div>
          <button class="chat-close" type="button" aria-label="Close">×</button>
        </div>
        <div id="chat-messages" class="chat-messages">
          <div class="chat-empty">Say hi to your partner.</div>
        </div>
        <form id="chat-form" class="chat-input-row">
          <input id="chat-input" class="chat-input" type="text" placeholder="Type a message…" autocomplete="off" maxlength="400" />
          <button id="chat-send" class="chat-send" type="submit">Send</button>
        </form>
      </div>
    `;
    document.body.appendChild(host);
    wireChat(shadow);
    return shadow;
  }

  function wireChat(sh) {
    const bubble = sh.getElementById("chat-bubble");
    const panel = sh.getElementById("chat-panel");
    const closeBtn = panel.querySelector(".chat-close");
    const form = sh.getElementById("chat-form");
    const input = sh.getElementById("chat-input");

    bubble.addEventListener("click", () => setChatOpen(true));
    closeBtn.addEventListener("click", () => setChatOpen(false));

    // Prevent aha's keyboard shortcuts from firing while typing in chat.
    ["keydown", "keyup", "keypress"].forEach((evt) => {
      input.addEventListener(evt, (e) => e.stopPropagation());
    });

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      submitHandlers.forEach((h) => {
        try { h(text); } catch (err) { console.warn(TAG, "chat submit handler threw", err); }
      });
      input.value = "";
      input.focus();
    });
  }

  function setChatOpen(open) {
    const sh = ensureHost();
    if (!sh) return;
    chatOpen = open;
    sh.getElementById("chat-panel").classList.toggle("open", open);
    sh.getElementById("chat-bubble").classList.toggle("hidden", open);
    if (open) {
      unreadCount = 0;
      updateBadge();
      sh.getElementById("chat-input").focus();
      const list = sh.getElementById("chat-messages");
      list.scrollTop = list.scrollHeight;
    }
  }

  function updateBadge() {
    const sh = ensureHost();
    if (!sh) return;
    const badge = sh.getElementById("chat-badge");
    badge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
    badge.classList.toggle("show", unreadCount > 0);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
    })[c]);
  }

  function appendChatMessage({ text, sender, ts, isLocal }) {
    const sh = ensureHost();
    if (!sh) return;
    const list = sh.getElementById("chat-messages");

    // Drop the empty-state placeholder once we have real content.
    const placeholder = list.querySelector(".chat-empty");
    if (placeholder) placeholder.remove();

    const el = document.createElement("div");
    el.className = "msg " + (isLocal ? "you" : "them");
    el.innerHTML = `
      <span class="who"></span><span class="text"></span>
    `;
    el.querySelector(".who").textContent = isLocal ? "you" : (sender || "partner");
    el.querySelector(".text").textContent = text;
    list.appendChild(el);

    // Cap at 50 to keep memory bounded.
    while (list.children.length > 50) list.firstChild.remove();

    list.scrollTop = list.scrollHeight;

    if (!isLocal && !chatOpen) {
      unreadCount += 1;
      updateBadge();
    }
  }

  function onChatSubmit(handler) {
    submitHandlers.add(handler);
    return () => submitHandlers.delete(handler);
  }

  // ---- Toast (Phase 7) ----

  function dismissToast(el) {
    if (!el || el.classList.contains("leaving")) return;
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 200);
  }

  function showInviteToast({ url, from }) {
    const sh = ensureHost();
    if (!sh) return;
    const stack = sh.querySelector("#toast-stack");

    if (stack.querySelector(`.toast[data-url="${cssEscape(url)}"]`)) return;

    const el = document.createElement("div");
    el.className = "toast";
    el.dataset.url = url;
    el.innerHTML = `
      <div class="title"></div>
      <div class="body">Open this on your screen?</div>
      <div class="url"></div>
      <div class="actions">
        <button class="dismiss">Dismiss</button>
        <button class="primary join">Join</button>
      </div>
    `;
    el.querySelector(".title").textContent = `${from || "partner"} shared a movie`;
    el.querySelector(".url").textContent = url;
    el.querySelector(".dismiss").addEventListener("click", () => dismissToast(el));
    el.querySelector(".join").addEventListener("click", () => {
      try { window.location.href = url; }
      catch (e) { console.warn(TAG, "navigation failed", e); }
    });
    stack.appendChild(el);

    setTimeout(() => dismissToast(el), 60000);
  }

  function cssEscape(s) {
    return String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
  }

  // Mount eagerly so the chat bubble appears as soon as the page is ready.
  if (document.body) ensureHost();
  else document.addEventListener("DOMContentLoaded", ensureHost, { once: true });

  self.SyncUI = {
    showInviteToast,
    appendChatMessage,
    onChatSubmit,
    setChatOpen,
  };
})();
