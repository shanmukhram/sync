// Sync extension — pinned constants. Tune here, not inline.

const SYNC_CONFIG = {
  // Railway deploy. Use ws://localhost:8080 for local dev.
  WS_URL: "wss://sync-relay-production-d6f7.up.railway.app",

  // Single hardcoded room — both clients join this one.
  ROOM: "bunny-and-her",

  // Heartbeat seek-to-partner kicks in past this many seconds of drift.
  DRIFT_THRESHOLD_S: 1.5,

  // How often each client broadcasts {currentTime, paused}.
  HEARTBEAT_INTERVAL_MS: 5000,

  // Drop incoming events older than this — kills ping-pong loops.
  STALE_EVENT_MS: 500,

  // WS reconnect backoff bounds.
  RECONNECT_MIN_MS: 500,
  RECONNECT_MAX_MS: 15000,
};

if (typeof self !== "undefined") self.SYNC_CONFIG = SYNC_CONFIG;
