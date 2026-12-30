// Gate status line and the notifications ON/OFF switch.

const gatesEl = document.getElementById("gates");
const toggle = document.getElementById("alerts");
const note = document.getElementById("alerts-note");

const LABELS = { up: "Open to traffic", down: "Stopped for boats", unknown: "Status unknown" };
let publicKey = null;
let registration = null;

async function refreshStatus() {
  let status = { gates: "unknown", changedAt: null };
  try {
    const res = await fetch("/api/status");
    if (res.ok) status = await res.json();
  } catch { /* offline: show unknown */ }
  publicKey = status.publicKey || publicKey;
  const since = status.changedAt && status.gates !== "unknown"
    ? ` since ${new Date(status.changedAt).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "";
  gatesEl.className = `gates ${status.gates}`;
  gatesEl.textContent = LABELS[status.gates] + since;
}

function show(on, message) {
  toggle.setAttribute("aria-checked", String(on));
  note.textContent = message ?? (on ? "This device gets an alert each time the gates move." : "Off for this device.");
}

const api = (method, body) => fetch("/api/subscribe", {
  method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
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

await refreshStatus();
setUpAlerts().catch((err) => { console.error(err); show(false, "Alerts aren't available right now."); });
setInterval(() => { if (!document.hidden) refreshStatus(); }, 30_000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshStatus(); });
