# PRD: Sync (working title) — Two-Person Watch-Together Extension

**Author:** Bunny
**Status:** Draft v1.0
**Date:** May 3, 2026
**Scope:** Personal use (you + girlfriend). Not a product. Optimized for "ship this weekend."

---

## 1. Problem

You and your girlfriend are long-distance and want to watch movies together on aha. Manual "3-2-1 play" works but breaks the moment one of you pauses, seeks back to re-watch a scene, or gets a buffer hiccup. Existing watch-together tools (Teleparty, Scener, Rave) don't support aha or other Indian OTTs.

## 2. Goal

A Chrome extension that keeps two aha video players in sync across two laptops. Both users stream on their own legit aha accounts. The extension only synchronizes playback state (play, pause, seek) — it never touches aha's content.

## 3. Non-Goals

- Not for public release. No auth, no user accounts, no analytics, no Chrome Web Store listing.
- No voice/video chat — that's handled separately (FaceTime/WhatsApp on phone).
- No support for other OTTs in v1. aha only.
- No mobile support. Desktop Chrome only.
- No DRM tampering, stream proxying, or content rebroadcasting.

## 4. Users

Two users: you and her. Hardcoded "room" — both extensions connect to the same WebSocket room on launch. No pairing flow needed in v1.

## 5. User Flow

1. Both of you install the extension (sideloaded, unpacked).
2. Both open `aha.video`, log in, navigate to the same movie.
3. Click the extension icon → popup shows "Connected ✓" or "Waiting for partner…"
4. One of you hits play. The other's player auto-plays at the same timestamp.
5. Either pauses → both pause. Either seeks → both seek.
6. If drift exceeds 1.5 seconds, the lagging player auto-corrects.
7. Close tab → other person sees "Partner left."

## 6. Functional Requirements

### 6.1 Sync events
The extension must broadcast and respond to:
- `play` — partner's player resumes from the sender's `currentTime`
- `pause` — partner's player pauses
- `seek` — partner's player jumps to sender's `currentTime`
- `heartbeat` — every 5 seconds, sends current `{currentTime, paused}` so drift can be detected and corrected

### 6.2 Drift correction
- Each heartbeat compares partner's `currentTime` to local `currentTime`.
- If absolute difference > 1.5s, local player seeks to partner's time.
- Threshold tunable from a constant.

### 6.3 Echo suppression
When the extension applies a remote event (e.g., remote pause → local `video.pause()`), it must not re-broadcast that as a local event. Use a short ignore-flag (`isApplyingRemote = true`) around programmatic state changes.

### 6.4 Connection states (popup UI)
- 🔴 Disconnected — server unreachable
- 🟡 Waiting — connected to server, partner not online
- 🟢 Synced — partner online, sync active
- ⚠️ Drift detected — temporary, auto-clears

### 6.5 Manual override
Popup has one button: "Re-sync to partner" — forces local player to jump to partner's current timestamp. For when things get weird.

## 7. Non-Functional Requirements

- **Latency:** sync events must apply within 300ms p95 over normal home internet.
- **Reliability:** must survive aha player re-renders (when navigating between episodes/movies, the `<video>` element gets recreated — extension must re-hook).
- **Cost:** $0/month. Railway/Fly.io free tier or Render free tier.
- **Privacy:** server stores nothing. Events are relayed in-memory only.

## 8. Architecture

```
┌─────────────────┐       ┌──────────────────┐       ┌─────────────────┐
│  Your Chrome    │       │   WebSocket      │       │  Her Chrome     │
│  + Extension    │ ◄───► │   Relay Server   │ ◄───► │  + Extension    │
│  (aha.video)    │       │  (Railway free)  │       │  (aha.video)    │
└─────────────────┘       └──────────────────┘       └─────────────────┘
```

### 8.1 Components

**Browser extension (Manifest V3)**
- `manifest.json` — permissions: `activeTab`, host permission for `https://*.aha.video/*`
- `content.js` — injected into aha pages. Finds `<video>` element via `MutationObserver` (because aha is a SPA and the player mounts late). Attaches event listeners. Maintains the WebSocket connection.
- `background.js` (service worker) — minimal; mostly for keeping connection state across popup opens.
- `popup.html` + `popup.js` — status indicator, re-sync button.

**Server (Node.js + Socket.io or `ws`)**
- One endpoint: `wss://your-server/sync`
- One hardcoded room: `"bunny-and-her"` (or env var)
- Relays events between the two connected clients. No persistence.
- ~40 lines of code.

### 8.2 Event payload shape

```json
{
  "type": "play" | "pause" | "seek" | "heartbeat",
  "currentTime": 1247.32,
  "paused": false,
  "sender": "bunny" | "her",
  "ts": 1746284829000
}
```

### 8.3 Hooking the aha player

aha uses a standard HTML5 `<video>` element (verify in DevTools — `document.querySelector('video')` should return it). Strategy:

1. On content script load, run a `MutationObserver` watching `document.body` for `<video>` insertions.
2. When found, attach: `play`, `pause`, `seeking`, `timeupdate` listeners.
3. If the element is removed (navigation), tear down listeners and re-observe.

### 8.4 Tech stack

- **Extension:** vanilla JS (no framework — keeps it tiny and avoids bundler setup)
- **Server:** Node.js + `ws` library, deploy to Railway
- **No database, no auth, no nothing else.**

## 9. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| aha updates player and breaks the `<video>` selector | Use `MutationObserver`, don't hardcode DOM paths. Re-hook on player remount. |
| Network jitter causes false drift corrections | 1.5s threshold + only correct on heartbeat, not on every `timeupdate`. |
| Both users press play simultaneously → event ping-pong | Echo suppression flag + ignore events older than 500ms. |
| Ads/intermissions on aha cause desync | v1: accept it, manually re-sync via popup button. v2: detect and pause both. |
| One person buffers, the other doesn't | v1: heartbeat-based drift correction handles it after 5s. v2: detect `waiting` event on `<video>` and broadcast a "buffering, hold up" pause to partner. |
| WebSocket disconnects | Reconnect with exponential backoff. Show disconnected status in popup. |

## 10. Out of Scope (Explicitly)

- Multi-room support (more than 2 people)
- Authentication / pairing codes
- Other OTTs (Netflix, Hotstar, Sun NXT, etc.)
- Mobile / TV
- Reactions, emoji, chat
- Recording, screenshots, timestamp bookmarks
- Recommendations, watch history

## 11. Milestones

**Day 1 (3–4 hrs)**
- [ ] WebSocket relay server, deploy to Railway
- [ ] Manifest V3 skeleton, content script that finds `<video>` on aha
- [ ] Connect content script to WS, log all video events to console

**Day 2 (3–4 hrs)**
- [ ] Wire play/pause/seek event broadcasting + receiving
- [ ] Echo suppression
- [ ] Drift correction via heartbeat
- [ ] Popup UI with status indicator + re-sync button

**Day 3 (1–2 hrs)**
- [ ] Test end-to-end with her, fix what breaks
- [ ] Wrap in 5–10 min of polish (icon, popup styling)

**Total: one weekend.**

## 12. Success Criteria

- You can both watch a 2-hour movie end-to-end without manually re-syncing more than twice.
- Pause/play/seek round-trip feels instant (<300ms perceived).
- It just works when you both open it on a Friday night.

## 13. Future (if you ever want to make it a real thing)

- Pairing codes / multi-room
- Other OTT support — Netflix, Prime, Hotstar, Sun NXT, ZEE5, YouTube (Netflix already has Teleparty so deprioritize)
- Built-in voice chat (LiveKit or Daily) — kills the need for FaceTime side-by-side
- Mobile companion (your Phir We Met "Date Night Mode" angle)
- Reactions, chat overlay, scene timestamps
- Cinema themes / cute couple touches that fit Phir We Met aesthetic

---

