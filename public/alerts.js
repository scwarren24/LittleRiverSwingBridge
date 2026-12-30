// Gate status line and the notifications ON/OFF switch.

const gatesEl = document.getElementById("gates");
const toggle = document.getElementById("alerts");
const note = document.getElementById("alerts-note");
const checkBtn = document.getElementById("check-now");
const checkNote = document.getElementById("check-note");
const testBtn = document.getElementById("test-alert");

const LABELS = { up: "Open to traffic", down: "Stopped for boats", unknown: "Status unknown" };
const MANUAL_MS = 5 * 60 * 1000; // how long a manual check stays on screen
let publicKey = null;
let paused = false;
let manualCheckAt = 0;
let shownCheckAt = 0; // time of the check described next to the button
let registration = null;

function showPaused() {
  gatesEl.className = "gates unknown";
  gatesEl.textContent = "Automatic checks are off";
  checkNote.textContent = "No alerts are being sent.";
}

async function refreshStatus() {
  let status = { gates: "unknown", changedAt: null };
  try {
    const res = await fetch("/api/status");
    if (res.ok) status = await res.json();
  } catch { /* offline: show unknown */ }
  publicKey = status.publicKey || publicKey;
  paused = status.paused ?? paused;
  if (paused) {
    showPaused();
    return status.imageAt;
  }
  if (status.imageAt > shownCheckAt) {
    shownCheckAt = status.imageAt;
    const time = new Date(status.imageAt).toLocaleTimeString();
    checkNote.textContent = `Newest photo read at ${time}.` + (status.reading === "unknown" ? " Gate is moving or unclear." : "");
  }
  // Don't wipe out a manual check just because the scheduled one has no answer.
  if (status.gates === "unknown" && Date.now() - manualCheckAt < MANUAL_MS) return status.imageAt;
  const since = status.changedAt && status.gates !== "unknown"
    ? ` since ${new Date(status.changedAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "";
  gatesEl.className = `gates ${status.gates}`;
  gatesEl.textContent = LABELS[status.gates] + since;
  return status.imageAt;
}

function show(on, message) {
  toggle.setAttribute("aria-checked", String(on));
  testBtn.hidden = !on;
  note.textContent = message ?? (on ? "This device gets an alert each time the gates move." : "Off for this device.");
}

const api = (method, body, path = "/api/subscribe") => fetch(path, {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  keepalive: true, // still goes through if the page is closed
}).then((res) => { if (!res.ok) throw new Error(`HTTP ${res.status}`); });

const keyBytes = (key) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

async function turnOn() {
  // Must come first: iPhones only allow this straight after a tap.
  if ((await Notification.requestPermission()) !== "granted") {
    show(false, "Notifications are blocked. Allow them for this site in your phone's settings, then try again.");
    return;
  }
  const sub = await registration.pushManager.subscribe({
    userVisibleOnly: true, applicationServerKey: keyBytes(publicKey),
  });
  try {
    await api("POST", sub);
  } catch (err) {
    await sub.unsubscribe();
    throw err;
  }
  show(true);
}

async function turnOff() {
  const sub = await registration.pushManager.getSubscription();
  if (sub) {
    // This alone stops alerts, so OFF works even if the server can't be reached.
    await sub.unsubscribe();
    await api("DELETE", { endpoint: sub.endpoint }).catch(() => {});
  }
  show(false);
}

toggle.addEventListener("click", async () => {
  const on = toggle.getAttribute("aria-checked") === "true";
  toggle.disabled = true;
  try {
    await (on ? turnOff() : turnOn());
  } catch (err) {
    console.error(err);
    show(on, "That didn't work. Please try again.");
  }
  toggle.disabled = false;
});

checkBtn.addEventListener("click", async () => {
  checkBtn.disabled = true;
  checkNote.textContent = "Reading the camera…";
  try {
    const res = await fetch("/api/check-now");
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const { gates, open, closed, readAt } = await res.json();
    // If the arm is between positions, leave the last status up.
    if (gates !== "unknown") {
      manualCheckAt = Date.now();
      gatesEl.className = `gates ${gates}`;
      gatesEl.textContent = LABELS[gates];
    }
    shownCheckAt = readAt;
    const time = new Date(readAt).toLocaleTimeString();
    const scores = `Open match ${Math.round(open * 100)}%, closed match ${Math.round(closed * 100)}%.`;
    checkNote.textContent = (gates === "unknown" ? "Gate is moving or unclear, so the status wasn't changed. Check again shortly." : `Gates look ${gates}.`) + ` ${scores} Checked at ${time}.`;
  } catch (err) {
    console.error(err);
    checkNote.textContent = "Couldn't read the camera. Please try again.";
  }
  checkBtn.disabled = false;
});

testBtn.addEventListener("click", async () => {
  testBtn.disabled = true;
  note.textContent = "Setting up the test…";
  try {
    const sub = await registration.pushManager.getSubscription();
    await api("POST", sub); // make sure the server knows this device
    const sending = api("POST", sub, "/api/try-alert"); // the server waits 10 seconds
    note.textContent = "Close this page now. The test arrives in about 10 seconds.";
    await sending;
    note.textContent = "Test sent. If it doesn't appear, check this device's notification and Do Not Disturb settings.";
  } catch (err) {
    console.error(err);
    note.textContent = "The test couldn't be sent. Turn the switch off and on, then try again.";
  }
  testBtn.disabled = false;
});

// The Toggle button: starts or stops the automatic checks for everyone.
const admin = document.getElementById("admin");
const adminPassword = document.getElementById("admin-password");
const adminError = document.getElementById("admin-error");
const adminOk = document.getElementById("admin-ok");

document.getElementById("toggle-checks").addEventListener("click", () => {
  document.getElementById("admin-text").textContent = paused
    ? "Automatic checks are OFF. Start them again?"
    : "Automatic checks are ON. Stopping them stops bridge alerts for everyone.";
  adminOk.textContent = paused ? "Start checks" : "Stop checks";
  adminPassword.value = "";
  adminError.textContent = "";
  admin.showModal();
});
document.getElementById("admin-cancel").addEventListener("click", () => admin.close());
document.getElementById("admin-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  adminOk.disabled = true;
  try {
    const res = await fetch("/api/admin", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: adminPassword.value, running: paused }),
    });
    if (res.status === 401) adminError.textContent = "Wrong password.";
    else if (!res.ok) adminError.textContent = "That didn't work. Please try again.";
    else {
      ({ paused } = await res.json());
      if (paused) showPaused();
      else {
        gatesEl.textContent = LABELS.unknown;
        checkNote.textContent = "Automatic checks are on. Waiting for the next photo.";
      }
      admin.close();
    }
  } catch {
    adminError.textContent = "That didn't work. Please try again.";
  }
  adminOk.disabled = false;
});

async function setUpAlerts() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios && !matchMedia("(display-mode: standalone)").matches && !navigator.standalone) {
    show(false, "On iPhone: tap Share, then Add to Home Screen. Open the site from its new icon to turn alerts on.");
    return;
  }
  if (!("serviceWorker" in navigator && "PushManager" in window && "Notification" in window)) {
    show(false, "This browser doesn't support notifications.");
    return;
  }
  if (!publicKey) {
    show(false, "Alerts aren't available right now.");
    return;
  }
  await navigator.serviceWorker.register("/sw.js");
  registration = await navigator.serviceWorker.ready;
  const sub = await registration.pushManager.getSubscription();
  const on = Boolean(sub) && Notification.permission === "granted";
  show(on);
  toggle.disabled = false;
  if (on) api("POST", sub).catch(() => {}); // re-save, in case the server lost it
}

// SCDOT posts a new photo about every 60 seconds, so ask for the status once per
// photo: when the next one should have been read, not on a fixed short timer.
const PHOTO_MS = 60_000;
const READ_TIME_MS = 5_000; // allowance for the server to fetch and read it
const LATE_MS = 15_000; // if it isn't there yet, wait this long before asking again
let refreshTimer = null;

async function keepUpdated() {
  clearTimeout(refreshTimer);
  const imageAt = await refreshStatus();
  clearTimeout(refreshTimer);
  if (document.hidden) return; // starts again when the page is visible
  const untilNext = (imageAt || 0) + PHOTO_MS + READ_TIME_MS - Date.now();
  // Slightly late: ask again soon. Very late (or never read): once a minute.
  const wait = untilNext > 0 ? Math.min(untilNext, PHOTO_MS + READ_TIME_MS) : untilNext > -PHOTO_MS ? LATE_MS : PHOTO_MS;
  refreshTimer = setTimeout(keepUpdated, wait);
}

await keepUpdated();
setUpAlerts().catch((err) => { console.error(err); show(false, "Alerts aren't available right now."); });
document.addEventListener("visibilitychange", () => (document.hidden ? clearTimeout(refreshTimer) : keepUpdated()));
