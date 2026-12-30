// GET /api/status: gate position for the page, plus the key phones need to opt in.

import { publicKey } from "../lib/push.js";
import { getStore } from "../lib/store.js";

const STALE_MS = 5 * 60 * 1000;

export async function GET() {
  let s = null;
  let ready = Boolean(publicKey);
  try {
    s = await getStore().getState();
  } catch (err) {
    console.error(err);
    ready = false;
  }
  const fresh = s && Date.now() - s.checkedAt < STALE_MS && s.reading !== "unknown";
  return Response.json(
    { gates: (fresh && s.gates) || "unknown", changedAt: s?.changedAt ?? null, publicKey: ready ? publicKey : null },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=15" } },
  );
}
