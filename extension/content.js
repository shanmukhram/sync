// Content script — runs on every aha.video page.
// Phase 2 scope: find the <video> element via MutationObserver, log all
// playback events. Re-hook on player remount (SPA navigation).

(() => {
  const TAG = "[sync]";
  const EVENTS = ["play", "pause", "seeking", "seeked", "playing", "waiting", "ended", "timeupdate"];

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

  // Open the WebSocket to the relay. Reconnects on its own.
  if (self.Sync) {
    self.Sync.connect();
  } else {
    console.warn(TAG, "Sync namespace missing — check manifest script order");
  }
})();
