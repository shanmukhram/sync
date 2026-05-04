// Service worker — caches the latest connection status broadcast from the
// content script and serves it back to the popup. MV3 SWs can be evicted
// when idle, so we persist status to chrome.storage.session.

const KEY = "sync:status";
const DEFAULT_STATUS = "disconnected";

async function readStatus() {
  const obj = await chrome.storage.session.get(KEY);
  return obj[KEY] || DEFAULT_STATUS;
}

async function writeStatus(status) {
  await chrome.storage.session.set({ [KEY]: status });
}

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === "sync:status") {
    writeStatus(msg.status).then(() => {
      // Re-broadcast so an open popup can update live.
      chrome.runtime.sendMessage({ type: "sync:status:update", status: msg.status })
        .catch(() => {}); // popup may be closed — fine
    });
    return false;
  }

  if (msg?.type === "sync:get-status") {
    readStatus().then((status) => sendResponse({ status }));
    return true; // keep message channel open for async response
  }

  // Popup → supported tabs: forward UI-triggered actions so a content script
  // can act on the live page (broadcast over WS, read location.href, etc.).
  if (msg?.type === "sync:resync-request" || msg?.type === "sync:share-url") {
    chrome.tabs.query(
      { url: ["https://*.aha.video/*", "https://*.primevideo.com/*"] },
      (tabs) => {
        tabs.forEach((t) => {
          chrome.tabs.sendMessage(t.id, msg).catch(() => {});
        });
      },
    );
    return false;
  }

  return false;
});

// Reset to disconnected when the SW first wakes (no live content script means
// no fresh status; the content script will push one as soon as it connects).
chrome.runtime.onStartup.addListener(() => writeStatus(DEFAULT_STATUS));
chrome.runtime.onInstalled.addListener(() => writeStatus(DEFAULT_STATUS));
