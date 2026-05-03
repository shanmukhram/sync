// Local smoke test — opens two WS clients, asserts presence + relay.
// Run the server first (npm start), then: node smoke-test.js

const WebSocket = require("ws");

const URL = process.env.URL || "ws://localhost:8080";

function once(emitter, event) {
  return new Promise((resolve) => emitter.once(event, resolve));
}
function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
function assert(cond, msg) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exit(1);
  }
  console.log("OK:  ", msg);
}

async function main() {
  console.log(`connecting to ${URL}`);

  const a = new WebSocket(URL);
  const aMsgs = [];
  a.on("message", (d) => aMsgs.push(JSON.parse(d.toString())));
  await once(a, "open");
  await sleep(50);

  const b = new WebSocket(URL);
  const bMsgs = [];
  b.on("message", (d) => bMsgs.push(JSON.parse(d.toString())));
  await once(b, "open");
  await sleep(100);

  // A should have received presence count=1 (its own connect) then count=2 (b's connect)
  const aPresenceCounts = aMsgs.filter((m) => m.type === "presence").map((m) => m.count);
  assert(aPresenceCounts.includes(1), "A saw presence count=1");
  assert(aPresenceCounts.includes(2), "A saw presence count=2");

  // B should have received at least one presence message with count=2
  const bPresenceCounts = bMsgs.filter((m) => m.type === "presence").map((m) => m.count);
  assert(bPresenceCounts.includes(2), "B saw presence count=2");

  // Relay test: A sends play, B should receive it; A should NOT receive its own send back.
  aMsgs.length = 0;
  bMsgs.length = 0;
  const payload = { type: "play", currentTime: 12.5, paused: false, sender: "a", ts: Date.now() };
  a.send(JSON.stringify(payload));
  await sleep(500);

  assert(bMsgs.some((m) => m.type === "play" && m.currentTime === 12.5), "B received A's play");
  assert(!aMsgs.some((m) => m.type === "play"), "A did NOT receive its own play (no echo)");

  // Disconnect A; B should see presence count=1
  bMsgs.length = 0;
  a.close();
  await sleep(1500);
  assert(
    bMsgs.some((m) => m.type === "presence" && m.count === 1),
    "B saw presence count=1 after A disconnected",
  );

  b.close();
  await sleep(50);
  console.log("\nall good ✓");
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
