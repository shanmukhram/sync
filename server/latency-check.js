// Quick round-trip latency probe.
// Two clients connect, A sends N pings to B, we measure round-trip time.
// Useful for verifying region changes (run before/after).

const WebSocket = require("ws");

const URL = process.env.URL || "wss://sync-relay-production-d6f7.up.railway.app";
const N = parseInt(process.env.N || "10", 10);

function once(emitter, event) {
  return new Promise((resolve) => emitter.once(event, resolve));
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  console.log(`probing ${URL} with ${N} pings`);

  const a = new WebSocket(URL);
  await once(a, "open");
  const b = new WebSocket(URL);
  await once(b, "open");
  await sleep(100); // let presence settle

  // B is the responder — when it sees a ping, immediately echoes a pong.
  b.on("message", (raw) => {
    const m = JSON.parse(raw.toString());
    if (m.type === "ping") {
      b.send(JSON.stringify({ type: "pong", id: m.id }));
    }
  });

  const samples = [];

  for (let i = 0; i < N; i++) {
    const id = `p${i}`;
    const start = Date.now();
    const got = new Promise((resolve) => {
      const onMsg = (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === "pong" && m.id === id) {
          a.off("message", onMsg);
          resolve(Date.now() - start);
        }
      };
      a.on("message", onMsg);
    });
    a.send(JSON.stringify({ type: "ping", id }));
    samples.push(await got);
    await sleep(50);
  }

  samples.sort((x, y) => x - y);
  const avg = Math.round(samples.reduce((s, x) => s + x, 0) / samples.length);
  const p50 = samples[Math.floor(samples.length / 2)];
  const p95 = samples[Math.floor(samples.length * 0.95)] || samples[samples.length - 1];
  const min = samples[0];
  const max = samples[samples.length - 1];

  console.log(`samples (ms): ${samples.join(", ")}`);
  console.log(`min=${min}  p50=${p50}  avg=${avg}  p95=${p95}  max=${max}`);

  a.close();
  b.close();
  await sleep(50);
  process.exit(0);
}

main().catch((e) => { console.error(e); process.exit(1); });
