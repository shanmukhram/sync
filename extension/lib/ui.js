// Injected UI on the aha page — toast prompts (Phase 7) and the chat
// panel (Phase 8). Uses an isolated shadow root so aha's CSS can't
// leak in or out.

(() => {
  const TAG = "[sync:ui]";

  let host = null;
  let shadow = null;

  function ensureHost() {
    if (host && document.body.contains(host)) return shadow;
    host = document.createElement("div");
    host.id = "sync-ui-host";
    host.style.cssText = "all: initial; position: fixed; inset: 0; pointer-events: none; z-index: 2147483646;";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `
      <style>${BASE_CSS}</style>
      <div id="toast-stack" class="stack"></div>
    `;
    document.body.appendChild(host);
    return shadow;
  }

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
  `;

  function dismissToast(el) {
    if (!el || el.classList.contains("leaving")) return;
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 200);
  }

  function showInviteToast({ url, from }) {
    const sh = ensureHost();
    const stack = sh.querySelector("#toast-stack");

    // De-dupe: if a toast for the same url already exists, skip.
    if (stack.querySelector(`.toast[data-url="${cssEscape(url)}"]`)) return;

    const el = document.createElement("div");
    el.className = "toast";
    el.dataset.url = url;
    el.innerHTML = `
      <div class="title">${from || "partner"} shared a movie</div>
      <div class="body">Open this on your screen?</div>
      <div class="url"></div>
      <div class="actions">
        <button class="dismiss">Dismiss</button>
        <button class="primary join">Join</button>
      </div>
    `;
    el.querySelector(".url").textContent = url;
    el.querySelector(".dismiss").addEventListener("click", () => dismissToast(el));
    el.querySelector(".join").addEventListener("click", () => {
      try { window.location.href = url; }
      catch (e) { console.warn(TAG, "navigation failed", e); }
    });
    stack.appendChild(el);

    // Auto-dismiss after 60s.
    setTimeout(() => dismissToast(el), 60000);
  }

  function cssEscape(s) {
    return String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
  }

  self.SyncUI = { showInviteToast };
})();
