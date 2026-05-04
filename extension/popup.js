// Popup — fetches current status from background, listens for live updates.

const STATUS_LABEL = {
  disconnected: "Disconnected",
  waiting: "Waiting for partner…",
  synced: "Synced",
  drift: "Drift detected",
};

const root = document.getElementById("status");
const label = root.querySelector(".label");
const resyncBtn = document.getElementById("resync");
const shareBtn = document.getElementById("share-url");

function render(status) {
  const known = STATUS_LABEL[status] ? status : "disconnected";
  root.className = `status status--${known}`;
  label.textContent = STATUS_LABEL[known];
  // Both buttons need a live WS to do anything useful.
  const live = known === "synced" || known === "drift";
  resyncBtn.disabled = !live;
  shareBtn.disabled = !live;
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

resyncBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "sync:resync-request" }).catch(() => {});
});

shareBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ type: "sync:share-url" }).catch(() => {});
  // Close the popup so the user gets back to the movie.
  window.close();
});

init();
