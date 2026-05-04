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

  // Apply incoming sync events to the local <video>.
  function applyRemote(msg) {
    const video = hookedVideo;
    if (!video) {
      log("ignoring remote", msg.type, "— no <video> hooked yet");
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
          // heartbeat etc. — handled in Phase 5
          return;
      }
      log("applied remote", msg.type, { t: msg.currentTime?.toFixed?.(2), from: msg.sender });
    });
  }

  // Open the WebSocket to the relay. Reconnects on its own.
  if (self.Sync) {
    self.Sync.onMessage(applyRemote);
    self.Sync.connect();
  } else {
    console.warn(TAG, "Sync namespace missing — check manifest script order");
  }
})();
