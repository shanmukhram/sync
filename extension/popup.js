// Popup — fetches current status from background, listens for live updates.

const STATUS_LABEL = {
  disconnected: "Disconnected",
  waiting: "Waiting for partner…",
  synced: "Synced",
  drift: "Drift detected",
};

const root = document.getElementById("status");
const label = root.querySelector(".label");
const button = document.getElementById("resync");

function render(status) {
  const known = STATUS_LABEL[status] ? status : "disconnected";
  root.className = `status status--${known}`;
  label.textContent = STATUS_LABEL[known];
  button.disabled = known !== "synced";
}

async function init() {
  render("disconnected");
  try {
    const res = await chrome.runtime.sendMessage({ type: "sync:get-status" });
    if (res?.status) render(res.status);
  } catch (_) {
    // Service worker hadn't started — render stays as the default.
  }
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "sync:status:update") render(msg.status);
});

button.addEventListener("click", () => {
  // Phase 5 wires this to request partner state. No-op until then.
  console.log("[sync:popup] re-sync clicked (Phase 5 will wire this)");
});

init();
