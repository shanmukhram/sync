# Plan: Sync — Two-Person Watch-Together Extension for aha

Breakdown of the PRD into shippable phases. Target: one weekend.

---

## TL;DR

Build a Chrome extension (Manifest V3) + a tiny Node WebSocket relay so two people streaming on aha.video on their own accounts stay in sync (play / pause / seek / drift correction). No auth, no DB, two-user hardcoded room. Vanilla JS everywhere.

---

## Repo layout (target)

```
sync/
├── prd.md
├── plan.md
├── server/
│   ├── package.json
│   ├── index.js              # ws relay, ~40 LOC
│   └── README.md             # deploy notes
└── extension/
    ├── manifest.json
    ├── content.js            # hooks <video>, owns the WS connection
    ├── background.js         # service worker, connection state cache
    ├── popup.html
    ├── popup.js
    ├── popup.css
    ├── icons/                # 16/48/128
    └── lib/
        ├── sync.js           # event broadcast + apply + echo suppression
        └── config.js         # WS URL, room name, drift threshold
```

---

## Phase 0 — Setup (~20 min)

Goal: scaffolding so the next phases just write code.

- [ ] `npm init -y` inside [server/](server/), add `ws` dep
- [ ] Create [extension/](extension/) folder with empty stub files matching the layout above
- [ ] Decide and pin the constants in [extension/lib/config.js](extension/lib/config.js):
  - `WS_URL` (placeholder until Phase 1 deploy)
  - `ROOM = "bunny-and-her"`
  - `DRIFT_THRESHOLD_S = 1.5`
  - `HEARTBEAT_INTERVAL_MS = 5000`
  - `STALE_EVENT_MS = 500`
- [ ] `git init`, first commit

**Done when:** the folder structure is in place and you can `node server/index.js` (even if it does nothing yet).

---

## Phase 1 — Relay server (PRD §8.1, §8.4) (~45 min)

Goal: a WebSocket server that relays JSON between the two clients in one hardcoded room.

- [ ] Implement [server/index.js](server/index.js) with `ws`:
  - One room (`ROOM` env var, default `"bunny-and-her"`)
  - On connect: add socket to room, send `{type:"presence", count}` to everyone
  - On message: broadcast to other socket(s) in room verbatim
  - On disconnect: remove + broadcast `presence`
  - No persistence, no logging of payload contents
- [ ] Local smoke test with two `wscat` clients
- [ ] Deploy to Railway (or Fly/Render free tier)
  - `PORT` from env
  - Health check route `GET /` returns "ok"
- [ ] Update [extension/lib/config.js](extension/lib/config.js) with the deployed `wss://` URL

**Done when:** two `wscat` sessions on the deployed URL can echo JSON between each other and `presence` updates fire on connect/disconnect.

---

## Phase 2 — Extension skeleton + video hook (PRD §8.3) (~60 min)

Goal: extension loads on aha, finds the `<video>` element reliably, logs all native video events.

- [ ] [extension/manifest.json](extension/manifest.json) — MV3, `host_permissions: ["https://*.aha.video/*"]`, `activeTab`, register content script for aha matches, register service worker, register popup
- [ ] [extension/content.js](extension/content.js):
  - `MutationObserver` on `document.body` watching for `<video>` insertions
  - When a `<video>` appears, attach listeners: `play`, `pause`, `seeking`, `seeked`, `timeupdate`, `waiting`
  - When the element is removed, tear down and re-observe (PRD §7 reliability requirement — aha is a SPA, player remounts)
  - Just `console.log` everything for now
- [ ] Sideload unpacked, open aha, navigate to a movie, confirm logs fire on play/pause/seek
- [ ] Confirm re-hook works by navigating to a different movie without reloading

**Done when:** play/pause/seek/timeupdate events log on every aha movie page including after in-app navigation, with no duplicate listeners.

---

## Phase 3 — WebSocket wiring + presence (PRD §6.4) (~30 min)

Goal: extension connects to the relay, popup shows correct connection state.

- [ ] In [extension/content.js](extension/content.js): open the WebSocket on load, reconnect with exponential backoff (PRD §9 risk row)
- [ ] [extension/background.js](extension/background.js): cache last-known status (`disconnected | waiting | synced`) so popup opens are instant
- [ ] Message-pass status from content → background → popup
- [ ] [extension/popup.html](extension/popup.html) + [popup.js](extension/popup.js): four states from PRD §6.4 with the dot indicators (🔴 / 🟡 / 🟢 / ⚠️)
- [ ] "Re-sync to partner" button — wired but no-op until Phase 5

**Done when:** opening one extension shows 🟡 Waiting; opening the second flips both to 🟢 Synced; closing one tab returns the other to 🟡.

---

## Phase 4 — Sync events: play / pause / seek (PRD §6.1, §6.3) (~60 min)

Goal: real two-way sync of the three core events with no echo loop.

- [ ] [extension/lib/sync.js](extension/lib/sync.js):
  - `broadcast(type)` — sends `{type, currentTime, paused, sender, ts}` (payload from PRD §8.2)
  - `applyRemote(msg)` — sets `isApplyingRemote = true`, performs `video.play()` / `pause()` / sets `currentTime`, then clears the flag on the next macrotask
  - Local listeners early-return when `isApplyingRemote` is true (echo suppression, PRD §6.3)
  - Drop incoming events older than `STALE_EVENT_MS` (PRD §9 ping-pong row)
- [ ] Sender id from `chrome.storage.local` — set once per install, default `"user-" + crypto.randomUUID().slice(0,4)`
- [ ] End-to-end test: two laptops (or two Chrome profiles), play/pause/seek round-trips both ways

**Done when:** play/pause/seek on either side mirrors on the other within ~300ms with no event ping-pong, and seeking 10× rapidly doesn't cause a feedback loop.

---

## Phase 5 — Heartbeat + drift correction + manual re-sync (PRD §6.2, §6.5) (~45 min)

Goal: small drifts auto-correct; big drifts have an escape hatch.

- [ ] In [extension/lib/sync.js](extension/lib/sync.js): `setInterval(HEARTBEAT_INTERVAL_MS)` sends a `heartbeat` with current `{currentTime, paused}`
- [ ] On receiving a heartbeat: if `Math.abs(remote.currentTime - local.currentTime) > DRIFT_THRESHOLD_S`, seek local to `remote.currentTime` (using the same `isApplyingRemote` guard)
- [ ] Briefly flash ⚠️ Drift detected in the popup, auto-clear after 2s
- [ ] Wire the "Re-sync to partner" popup button: sends a "request-state" message; partner replies with a heartbeat; local applies it
- [ ] Heartbeat-driven correction only — never on `timeupdate` (PRD §9 jitter row)

**Done when:** if you manually seek away on one player and wait 5s, the other catches up; the popup button forces an instant catch-up.

---

## Phase 6 — Polish + dogfood (PRD §11 Day 3, §12) (~60–90 min)

- [ ] Icons (16/48/128) — anything passable
- [ ] Popup CSS — readable, fits the vibe
- [ ] Sanity-check the four connection states render correctly in popup
- [ ] Verify reconnect-on-disconnect by killing the server and bringing it back
- [ ] Full end-to-end run-through with her on a real ~2hr movie (PRD §12 success criterion)
- [ ] Note any rough edges — fix the worst, defer the rest to "Future"

**Done when:** PRD §12 is satisfied: a full movie with ≤2 manual re-syncs, sub-300ms perceived latency, "just works" on Friday night.

---

## Cross-cutting acceptance checklist (from PRD §6, §7)

- [ ] Latency p95 < 300ms on home internet
- [ ] Survives aha SPA navigation (player remount → re-hook)
- [ ] Server stores nothing
- [ ] Costs $0/month
- [ ] Echo suppression holds under rapid local input
- [ ] Drift correction only triggers from heartbeats, never `timeupdate`
- [ ] Stale events (>500ms old) are dropped

---

## Explicitly deferred (PRD §10, §13)

Not building in v1: pairing codes, multi-room, other OTTs, mobile, voice chat, reactions, chat, ad/buffer auto-detect (manual re-sync handles it for now).

---

## Risk register (from PRD §9 — keep in mind during build)

| Risk | Where it lands in the plan |
|---|---|
| aha breaks `<video>` selector | Phase 2: `MutationObserver`, no hardcoded paths |
| Network jitter → false drift | Phase 5: 1.5s threshold, heartbeat-only correction |
| Event ping-pong | Phase 4: echo flag + stale-event drop |
| Ads cause desync | v1 accepts it — Phase 5 manual re-sync button |
| Buffering desync | v1 accepts it — Phase 5 heartbeat catches up |
| WS disconnects | Phase 3: exp backoff + popup status |

---

## Order of operations rationale

Server first (Phase 1) so the extension has something real to talk to. Hook the player (Phase 2) before wiring sync, because if the `<video>` hook is flaky everything else is theater. Presence (Phase 3) before sync events (Phase 4) so you can see at a glance whether the link is alive while debugging. Drift (Phase 5) last among functional pieces because it depends on play/pause/seek already being correct.
