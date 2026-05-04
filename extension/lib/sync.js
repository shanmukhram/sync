// Sync — owns the WebSocket connection to the relay, tracks presence,
// reports connection status, and broadcasts/receives sync events.

(() => {
  const C = self.SYNC_CONFIG;
  const TAG = "[sync:ws]";

  const STATUS = Object.freeze({
    DISCONNECTED: "disconnected",
    WAITING: "waiting",
    SYNCED: "synced",
    DRIFT: "drift",
  });

  let ws = null;
  let status = STATUS.DISCONNECTED;
  let baseStatus = STATUS.DISCONNECTED; // last non-drift status, restored after a drift flash
  let driftClearTimer = null;
  let reconnectMs = C.RECONNECT_MIN_MS;
  let reconnectTimer = null;
  let connectedSince = 0;
  let senderId = null;
  let isApplyingRemote = false;
  const messageHandlers = new Set();
  const statusHandlers = new Set();

  // Load (or generate) a stable per-install sender id.
  chrome.storage.local.get("syncSenderId", (result) => {
    if (result?.syncSenderId) {
      senderId = result.syncSenderId;
    } else {
      senderId = "user-" + crypto.randomUUID().slice(0, 4);
      chrome.storage.local.set({ syncSenderId: senderId });
    }
    console.log(TAG, "sender", senderId);
  });

  function setStatus(next) {
    if (status === next) return;
    status = next;
    if (next !== STATUS.DRIFT) baseStatus = next;
    console.log(TAG, "status →", next);
    statusHandlers.forEach((h) => {
      try { h(next); } catch (e) { console.warn(TAG, "status handler threw", e); }
    });
    // Push to background so popup has fresh state.
    try {
      chrome.runtime.sendMessage({ type: "sync:status", status: next });
    } catch (_) {
      // Service worker may be asleep — popup will pull fresh on open anyway.
    }
  }

  function flashDrift() {
    setStatus(STATUS.DRIFT);
    if (driftClearTimer) clearTimeout(driftClearTimer);
    driftClearTimer = setTimeout(() => {
      driftClearTimer = null;
      setStatus(baseStatus);
    }, 2000);
  }

  function send(obj) {
    if (!ws || ws.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify(obj));
    return true;
  }

  function handleMessage(raw) {
    let msg;
    try { msg = JSON.parse(raw); }
    catch { console.warn(TAG, "bad json from server"); return; }

    if (msg.type === "presence") {
      setStatus(msg.count >= 2 ? STATUS.SYNCED : STATUS.WAITING);
      return;
    }

    // Defensive: ignore our own messages (the relay shouldn't echo, but check).
    if (msg.sender && senderId && msg.sender === senderId) return;

    // Drop stale events (PRD §9 ping-pong defense) — only for the playback
    // events where ordering actually matters. Chat / share-url / heartbeat /
    // request-state are useful even if a bit late.
    const STALE_CHECK = new Set(["play", "pause", "seek"]);
    if (msg.ts && STALE_CHECK.has(msg.type)) {
      const age = Date.now() - msg.ts;
      if (age > C.STALE_EVENT_MS) {
        console.log(TAG, `drop stale ${msg.type} (age=${age}ms)`);
        return;
      }
    }

    messageHandlers.forEach((h) => {
      try { h(msg); } catch (e) { console.warn(TAG, "message handler threw", e); }
    });
  }

  function scheduleReconnect() {
    if (reconnectTimer) return;
    const delay = reconnectMs;
    reconnectMs = Math.min(reconnectMs * 2, C.RECONNECT_MAX_MS);
    console.log(TAG, `reconnect in ${delay}ms`);
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delay);
  }

  function connect() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    console.log(TAG, "connecting", C.WS_URL);
    try {
      ws = new WebSocket(C.WS_URL);
    } catch (e) {
      console.warn(TAG, "ctor failed", e);
      setStatus(STATUS.DISCONNECTED);
      scheduleReconnect();
      return;
    }

    ws.addEventListener("open", () => {
      console.log(TAG, "open");
      connectedSince = Date.now();
      // Treat new connection as Waiting until presence tells us otherwise.
      setStatus(STATUS.WAITING);
    });

    ws.addEventListener("message", (e) => handleMessage(e.data));

    ws.addEventListener("close", () => {
      console.log(TAG, "close");
      ws = null;
      setStatus(STATUS.DISCONNECTED);
      // Reset backoff if the connection lasted long enough to be considered healthy.
      if (Date.now() - connectedSince > 5000) reconnectMs = C.RECONNECT_MIN_MS;
      scheduleReconnect();
    });

    ws.addEventListener("error", () => {
      // 'close' will follow — handle reconnect there.
    });
  }

  function getStatus() {
    return status;
  }

  function onMessage(handler) {
    messageHandlers.add(handler);
    return () => messageHandlers.delete(handler);
  }

  function onStatus(handler) {
    statusHandlers.add(handler);
    return () => statusHandlers.delete(handler);
  }

  // Wraps a sync action so that any video events it triggers don't get re-broadcast.
  // The flag is held for `windowMs` to cover async events (seeked, playing) that
  // fire after the synchronous action returns. 500ms is generous enough to cover
  // a buffer-stalled `seeked` from a drift-correction seek.
  function withRemoteApply(fn, windowMs = 500) {
    isApplyingRemote = true;
    try { fn(); }
    finally {
      setTimeout(() => { isApplyingRemote = false; }, windowMs);
    }
  }

  function broadcast(payload) {
    if (!senderId) {
      console.warn(TAG, "broadcast before sender loaded — dropping", payload?.type);
      return false;
    }
    return send({ ...payload, sender: senderId, ts: Date.now() });
  }

  self.Sync = {
    connect, send, broadcast,
    onMessage, onStatus, getStatus,
    withRemoteApply, flashDrift,
    get isApplyingRemote() { return isApplyingRemote; },
    get senderId() { return senderId; },
    STATUS,
  };
})();
