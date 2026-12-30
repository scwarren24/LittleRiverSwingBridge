// Sends Web Push notifications, which phones show like any other app's.

import { createHash } from "node:crypto";

const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = process.env;
const SUBJECT = VAPID_SUBJECT || "https://github.com/scwarren24/LittleRiverSwingBridge";

export const publicKey = VAPID_PUBLIC_KEY || null;

// Only real browser push services, so sign-ups can't point the server elsewhere.
const PUSH_HOSTS = [
  /^web\.push\.apple\.com$/,
  /\.push\.apple\.com$/,
  /^fcm\.googleapis\.com$/,
  /\.push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
];

export const subId = (endpoint) => createHash("sha256").update(endpoint).digest("hex");

/** Returns a clean subscription, or null if it isn't a valid one. */
export function parseSubscription(input) {
  const { endpoint, keys } = input || {};
  if (typeof endpoint !== "string" || endpoint.length > 1000) return null;
  if (!/^[\w-]{80,100}=*$/.test(keys?.p256dh) || !/^[\w-]{20,30}=*$/.test(keys?.auth)) return null;
  let url;
  try { url = new URL(endpoint); } catch { return null; }
  if (url.protocol !== "https:" || url.port || !PUSH_HOSTS.some((h) => h.test(url.hostname))) return null;
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export function messageFor(state) {
  return state === "down"
    ? { title: "Bridge gates are DOWN", body: "Little River Swing Bridge is stopped for boats.", tag: "bridge" }
    : { title: "Bridge gates are UP", body: "Little River Swing Bridge is open to traffic.", tag: "bridge" };
}

export async function send(sub, message) {
  // Loaded only when there is something to send, to save CPU on every check.
  const webpush = await import("web-push");
  return webpush.sendNotification(sub, JSON.stringify(message), {
    vapidDetails: { subject: SUBJECT, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY },
    TTL: 600, // an alert more than 10 minutes late is worse than none
    urgency: "high",
    timeout: 8000,
  });
}

/** Sends to everyone opted in, and forgets phones that have unsubscribed. */
export async function sendToAll(store, message, sendImpl = send) {
  const subs = await store.listSubs();
  let sent = 0;
  await Promise.all(subs.map(async ({ id, sub }) => {
    try {
      await sendImpl(sub, message);
      sent++;
    } catch (err) {
      if (err.statusCode === 404 || err.statusCode === 410) await store.removeSub(id);
      else console.warn(`Push failed: ${err.statusCode || err.message}`);
    }
  }));
  return { sent, total: subs.length };
}
