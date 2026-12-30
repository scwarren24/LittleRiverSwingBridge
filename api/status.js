// GET /api/status: gate position for the page, plus the key phones need to opt in.

import { publicKey } from "../lib/push.js";
import { getStore } from "../lib/store.js";

// How long to keep showing the last position when newer images are unclear,
// e.g. while the arms are moving.
const STALE_MS = 5 * 60 * 1000;

export async function GET() {
  let s = null;
  let paused = false;
  let ready = Boolean(publicKey);
  try {
    const store = getStore();
    [s, paused] = await Promise.all([store.getState(), store.getPaused()]);
  } catch (err) {
    console.error(err);
    ready = false;
  }
  const fresh = !paused && s && Date.now() - s.clearAt < STALE_MS;
  return Response.json(
    {
      gates: (fresh && s.gates) || "unknown",
      changedAt: s?.changedAt ?? null,
      reading: s?.reading ?? null, // what the latest image showed
      imageAt: s?.imageAt ?? null, // when that image was read
      paused, // automatic checks turned off with the Toggle button
      publicKey: ready ? publicKey : null,
    },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=15" } },
  );
}
