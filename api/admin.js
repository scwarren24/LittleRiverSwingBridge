// POST /api/admin with { password, running } starts or stops the automatic
// checks for everyone. The password only prevents accidental use: it is visible
// to anyone who can read this code.

import { getStore } from "../lib/store.js";

const PASSWORD = "papasuede";

const reply = (status, body) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request) {
  const body = await request.json().catch(() => null);
  if (body?.password !== PASSWORD) return reply(401, { error: "wrong password" });
  if (typeof body.running !== "boolean") return reply(400, { error: "missing running" });
  try {
    const store = getStore();
    // Forget the old position, so starting again can't announce a change that
    // happened while the checks were off.
    if (body.running && (await store.getPaused())) await store.setState(null);
    await store.setPaused(!body.running);
    return reply(200, { paused: !body.running });
  } catch (err) {
    console.error(err);
    return reply(500, { error: "could not save" });
  }
}
