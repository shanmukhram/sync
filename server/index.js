// Sync relay — single hardcoded room, broadcasts messages verbatim to peers.
// Stores nothing. Logs only connection lifecycle, never payload contents.

const http = require("http");
const { WebSocketServer } = require("ws");

const ROOM = process.env.ROOM || "bunny-and-her";
const PORT = parseInt(process.env.PORT || "8080", 10);

const httpServer = http.createServer((req, res) => {
  if (req.method === "GET" && (req.url === "/" || req.url === "/healthz")) {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
    return;
  }
  res.writeHead(404);
  res.end();
});

const wss = new WebSocketServer({ server: httpServer });
const rooms = new Map();

function getRoom(name) {
  let set = rooms.get(name);
  if (!set) {
    set = new Set();
    rooms.set(name, set);
  }
  return set;
}

function broadcastPresence(room) {
  const msg = JSON.stringify({ type: "presence", count: room.size });
  for (const ws of room) {
    if (ws.readyState === ws.OPEN) ws.send(msg);
  }
}

wss.on("connection", (ws) => {
  const room = getRoom(ROOM);
  room.add(ws);
  console.log(`[sync-relay] connect — room="${ROOM}" count=${room.size}`);
  broadcastPresence(room);

  ws.on("message", (data, isBinary) => {
    for (const peer of room) {
      if (peer !== ws && peer.readyState === ws.OPEN) {
        peer.send(data, { binary: isBinary });
      }
    }
  });

  ws.on("close", () => {
    room.delete(ws);
    console.log(`[sync-relay] close — room="${ROOM}" count=${room.size}`);
    broadcastPresence(room);
  });

  ws.on("error", () => {});
});

httpServer.listen(PORT, () => {
  console.log(`[sync-relay] listening on :${PORT} room="${ROOM}"`);
});
