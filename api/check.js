// GET /api/check: looks at the bridge once and sends alerts if it changed.
// A scheduler calls this every minute with "Authorization: Bearer <CRON_SECRET>".

import { getStore } from "../lib/store.js";
import { checkBridge } from "../lib/watch.js";

export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    return Response.json(await checkBridge({ store: getStore() }), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error(err);
    return Response.json({ error: "check failed" }, { status: 500 });
  }
}
