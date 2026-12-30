// POST /api/try-alert: sends a test notification to the phone that asked, and
// no one else. The phone must already have alerts turned on. It waits first, so
// the visitor can close the page and see that alerts still arrive.

import { parseSubscription, publicKey, send, subId } from "../lib/push.js";
import { getStore } from "../lib/store.js";

const DELAY_MS = 10_000; // vercel.json gives this function time to wait

const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const sub = parseSubscription(await request.json().catch(() => null));
  if (!sub) return reply(400, { error: "invalid subscription" });
  if (!publicKey) return reply(503, { error: "notifications are not set up" });
  try {
    if (!(await getStore().hasSub(subId(sub.endpoint)))) return reply(404, { error: "alerts are off for this device" });
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS));
    await send(sub, {
      title: "Test: bridge alerts work",
      body: "This is only a test. The bridge gates have not moved.",
      tag: "bridge-test", // doesn't replace a real alert
    });
    return reply(200, { ok: true });
  } catch (err) {
    console.error(`Test alert failed: ${err.statusCode || err.message}`);
    return reply(502, { error: "could not send" });
  }
}
