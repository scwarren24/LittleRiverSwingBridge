// POST /api/subscribe turns alerts on for a phone; DELETE turns them off.

import { parseSubscription, publicKey, send, subId } from "../lib/push.js";
import { getStore } from "../lib/store.js";

const MAX_SUBS = 50; // it's a family site; stops strangers filling the list

const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const sub = parseSubscription(await request.json().catch(() => null));
  if (!sub) return reply(400, { error: "invalid subscription" });
  if (!publicKey) return reply(503, { error: "notifications are not set up" });
  try {
    const store = getStore();
    const id = subId(sub.endpoint);
    const known = await store.hasSub(id);
    if (!known && (await store.countSubs()) >= MAX_SUBS) return reply(403, { error: "the alert list is full" });
    await store.addSub(id, sub);
    if (!known) {
      await send(sub, {
        title: "Bridge alerts are on",
        body: "You'll get a notification each time the gates go down or up.",
        tag: "bridge",
      }).catch((err) => console.warn(`Welcome push failed: ${err.statusCode || err.message}`));
    }
    return reply(200, { ok: true });
  } catch (err) {
    console.error(err);
    return reply(500, { error: "could not save" });
  }
}

export async function DELETE(request) {
  const body = await request.json().catch(() => null);
  if (typeof body?.endpoint !== "string") return reply(400, { error: "missing endpoint" });
  try {
    await getStore().removeSub(subId(body.endpoint));
    return reply(200, { ok: true });
  } catch (err) {
    console.error(err);
    return reply(500, { error: "could not save" });
  }
}
