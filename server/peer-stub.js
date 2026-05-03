// Tiny helper: opens a WS connection to the relay and holds it open.
// Use it to simulate a second peer in the room while testing the extension
// from a single browser. Ctrl+C to disconnect.
//
//   node peer-stub.js                       # connects to local server
//   URL=wss://...railway.app node peer-stub.js   # connects to deployed

const WebSocket = require("ws");
const URL = process.env.URL || "wss://sync-relay-production-d6f7.up.railway.app";

console.log(`[peer-stub] connecting to ${URL}`);
const ws = new WebSocket(URL);

ws.on("open", () => console.log("[peer-stub] connected — Ctrl+C to leave the room"));
ws.on("message", (d) => console.log("[peer-stub] <-", d.toString()));
ws.on("close", () => { console.log("[peer-stub] closed"); process.exit(0); });
ws.on("error", (e) => console.error("[peer-stub] error", e.message));

process.on("SIGINT", () => ws.close());
