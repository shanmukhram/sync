# sync-relay

Tiny WebSocket relay for the Sync extension. Single hardcoded room. Stores nothing.

## Run locally

```sh
npm install
npm start              # listens on :8080
```

Smoke test (in a second terminal while the server is running):

```sh
node smoke-test.js
```

Health check:

```sh
curl http://localhost:8080/
# -> ok
```

## Env vars

| Var    | Default          | Notes |
|--------|------------------|-------|
| `PORT` | `8080`           | Railway/Fly/Render set this automatically. |
| `ROOM` | `bunny-and-her`  | Single room name. Both clients must use the same one. |

## Deploy to Railway

Railway auto-detects Node from `package.json` and runs `npm start`. No Procfile or Dockerfile needed.

1. `npm install -g @railway/cli` (one-time, if you want CLI deploys)
2. From `server/`:
   ```sh
   railway login
   railway init           # create a new project
   railway up             # deploys this directory
   railway domain         # generates a public URL
   ```
3. Or use the web UI:
   - Push the repo to GitHub, then "New Project" → "Deploy from GitHub" → pick `shanmukhram/sync` and set the **root directory** to `server`.
4. Verify: `curl https://<your-app>.up.railway.app/` → `ok`.
5. WebSocket URL is the same host with `wss://` — paste it into [`extension/lib/config.js`](../extension/lib/config.js) as `WS_URL`.

## Deploy to Fly.io (alternative)

```sh
fly launch --no-deploy   # accept defaults, decline Postgres/Redis
fly deploy
fly status               # gives you the hostname
```

WebSocket URL: `wss://<app>.fly.dev`.

## What it does

- One hardcoded room (`ROOM` env var).
- On connect/disconnect: broadcasts `{type:"presence", count}` to everyone in the room.
- On message: forwards the bytes verbatim to every other socket in the room (no parsing, no logging of contents).
- `GET /` and `GET /healthz` return `ok` for platform health checks.
