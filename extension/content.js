// Content script — runs on every aha.video page. Hooks the <video> element,
// broadcasts local playback events, applies remote ones with echo suppression.

(() => {
  const TAG = "[sync]";
  // Events we observe locally for logging + broadcasting decisions.
  const EVENTS = ["play", "pause", "seeking", "seeked", "playing", "waiting", "ended", "timeupdate"];
  // Subset that triggers a broadcast to the partner.
  const BROADCAST_EVENTS = new Set(["play", "pause", "seeked"]);

  let hookedVideo = null;
  let detach = null;
  let lastTimeupdateLogTs = 0;

  function log(...args) {
    console.log(TAG, ...args);
  }

  function hookVideo(video) {
    if (hookedVideo === video) return;
    if (hookedVideo) unhookVideo();

    const handler = (event) => {
      // timeupdate fires up to ~60Hz — throttle to 1Hz so the console is readable.
      if (event.type === "timeupdate") {
        const now = Date.now();
        if (now - lastTimeupdateLogTs < 1000) return;
        lastTimeupdateLogTs = now;
      }
      log(event.type, { t: video.currentTime.toFixed(2), paused: video.paused });

      // Don't re-broadcast events that we caused by applying a remote event.
      if (self.Sync?.isApplyingRemote) return;

      if (BROADCAST_EVENTS.has(event.type)) {
        const type = event.type === "seeked" ? "seek" : event.type;
        self.Sync?.broadcast({
          type,
          currentTime: video.currentTime,
          paused: video.paused,
        });
      }
    };

    EVENTS.forEach((e) => video.addEventListener(e, handler));
    detach = () => EVENTS.forEach((e) => video.removeEventListener(e, handler));
    hookedVideo = video;
    log("hooked <video>", { src: video.currentSrc || "(no src yet)" });
  }

  function unhookVideo() {
    if (detach) detach();
    detach = null;
    hookedVideo = null;
    lastTimeupdateLogTs = 0;
    log("unhooked <video>");
  }

  // Walks a node's subtree to find a <video>. Returns the first one found, or null.
  function findVideoIn(node) {
    if (!(node instanceof Element)) return null;
    if (node.tagName === "VIDEO") return node;
    return node.querySelector?.("video") ?? null;
  }

  // Initial pass — the player may already be in the DOM by the time we run.
  function tryInitialHook() {
    const v = document.querySelector("video");
    if (v) hookVideo(v);
  }

  const observer = new MutationObserver((mutations) => {
    // 1) If our hooked <video> got removed from the DOM, drop the hook.
    if (hookedVideo && !document.contains(hookedVideo)) {
      unhookVideo();
    }

    // 2) Look for newly inserted <video> elements (or subtrees containing one).
    if (!hookedVideo) {
      for (const m of mutations) {
        for (const added of m.addedNodes) {
          const v = findVideoIn(added);
          if (v) {
            hookVideo(v);
            return;
          }
        }
      }
      // Fallback: a <video> may have been added by a mutation we missed
      // (e.g. attributes changed making one appear via querySelector).
      const v = document.querySelector("video");
      if (v) hookVideo(v);
    }
  });

  function start() {
    tryInitialHook();
    observer.observe(document.body, { childList: true, subtree: true });
    log("observer started");
  }

  if (document.body) {
    start();
  } else {
    document.addEventListener("DOMContentLoaded", start, { once: true });
  }

  const C = self.SYNC_CONFIG;

  function sendHeartbeat(force = false) {
    const video = hookedVideo;
    if (!video) return;
    self.Sync?.broadcast({
      type: "heartbeat",
      currentTime: video.currentTime,
      paused: video.paused,
      ...(force ? { force: true } : {}),
    });
  }

  function applyHeartbeat(msg) {
    const video = hookedVideo;
    if (!video) return;
    if (typeof msg.currentTime !== "number") return;

    const drift = Math.abs(video.currentTime - msg.currentTime);
    const pauseMismatch = msg.paused !== video.paused;
    const forced = !!msg.force;
    const driftCorrect = drift > C.DRIFT_THRESHOLD_S;

    if (!forced && !pauseMismatch && !driftCorrect) {
      // Within tolerance — nothing to do.
      return;
    }

    self.Sync.withRemoteApply(() => {
      if (driftCorrect || forced) {
        video.currentTime = msg.currentTime;
      }
      if (pauseMismatch) {
        if (msg.paused) video.pause();
        else video.play().catch((e) => log("heartbeat play() rejected", e?.message || e));
      }
    });

    log("heartbeat correction", {
      drift: drift.toFixed(2),
      pauseMismatch,
      forced,
      from: msg.sender,
    });

    if (driftCorrect && !forced) self.Sync.flashDrift();
  }

  // Apply incoming sync events to the local <video>.
  function applyRemote(msg) {
    const video = hookedVideo;
    if (!video) {
      log("ignoring remote", msg.type, "— no <video> hooked yet");
      return;
    }

    if (msg.type === "heartbeat") {
      applyHeartbeat(msg);
      return;
    }

    if (msg.type === "request-state") {
      // Partner clicked "Re-sync to partner" — send them a forced snapshot.
      sendHeartbeat(true);
      return;
    }

    if (msg.type === "share-url") {
      if (msg.url && msg.url !== location.href) {
        self.SyncUI?.showInviteToast({ url: msg.url, from: msg.sender });
      }
      return;
    }

    if (msg.type === "chat") {
      if (typeof msg.text === "string" && msg.text.length) {
        self.SyncUI?.appendChatMessage({
          text: msg.text,
          sender: msg.sender,
          ts: msg.ts,
          isLocal: false,
        });
      }
      return;
    }

    self.Sync.withRemoteApply(() => {
      switch (msg.type) {
        case "play":
          if (typeof msg.currentTime === "number" && Math.abs(video.currentTime - msg.currentTime) > 0.5) {
            video.currentTime = msg.currentTime;
          }
          video.play().catch((e) => log("remote play() rejected", e?.message || e));
          break;
        case "pause":
          if (typeof msg.currentTime === "number" && Math.abs(video.currentTime - msg.currentTime) > 0.5) {
            video.currentTime = msg.currentTime;
          }
          video.pause();
          break;
        case "seek":
          if (typeof msg.currentTime === "number") {
            video.currentTime = msg.currentTime;
          }
          break;
        default:
          return;
      }
      log("applied remote", msg.type, { t: msg.currentTime?.toFixed?.(2), from: msg.sender });
    });
  }

  // Periodic heartbeat — only sends while a <video> is hooked. Server discards
  // it when no peer is in the room, so it's safe to send unconditionally.
  setInterval(() => sendHeartbeat(false), C.HEARTBEAT_INTERVAL_MS);

  // Popup → background → here: UI-triggered actions on the live page.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.type === "sync:resync-request") {
      log("user requested re-sync");
      self.Sync?.broadcast({ type: "request-state" });
    } else if (msg?.type === "sync:share-url") {
      log("user shared current URL with partner");
      self.Sync?.broadcast({ type: "share-url", url: location.href });
    }
  });

  // Local chat submit → broadcast + optimistic render.
  self.SyncUI?.onChatSubmit((text) => {
    self.Sync?.broadcast({ type: "chat", text });
    self.SyncUI?.appendChatMessage({ text, isLocal: true, ts: Date.now() });
  });

  // Open the WebSocket to the relay. Reconnects on its own.
  if (self.Sync) {
    self.Sync.onMessage(applyRemote);
    self.Sync.connect();
  } else {
    console.warn(TAG, "Sync namespace missing — check manifest script order");
  }
})();
