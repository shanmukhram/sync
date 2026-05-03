// Sync — owns the WebSocket connection to the relay, tracks presence,
// reports connection status. Phase 3 only handles connect/reconnect and
// presence; play/pause/seek broadcast lands in Phase 4.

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
  let reconnectMs = C.RECONNECT_MIN_MS;
  let reconnectTimer = null;
  let connectedSince = 0;
  const messageHandlers = new Set();
  const statusHandlers = new Set();

  function setStatus(next) {
    if (status === next) return;
    status = next;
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

  self.Sync = { connect, send, onMessage, onStatus, getStatus, STATUS };
})();
