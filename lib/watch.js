// One check of the bridge: read the latest still, and alert if the gates changed.

import { createHash } from "node:crypto";
import { getCamera } from "./camera.js";
import { detectGates } from "./detect.js";
import { messageFor, sendToAll } from "./push.js";

// Different stills that must agree before a change counts. The camera makes a
// new still about once a minute, so 2 adds about a minute but avoids false alarms.
const CONFIRM = 2;
// The still has a clock on it, so an unchanged image means the camera is stuck.
const STUCK_MS = 10 * 60 * 1000;

async function fetchStill() {
  const { stillUrl } = await getCamera();
  const res = await fetch(`${stillUrl}?t=${Date.now()}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`still image returned HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Pure state step. `gates` is the last confirmed position ("up" or "down") and
 * survives unclear images; `reading` is what the latest image showed.
 */
export function nextState(prev, { reading, hash, now }) {
  const s = { gates: null, changedAt: null, candidate: null, count: 0, ...prev };
  if (hash && hash === s.hash) {
    if (now - s.imageAt > STUCK_MS) Object.assign(s, { reading: "unknown", candidate: null, count: 0 });
    return { state: { ...s, checkedAt: now }, changed: false };
  }
  if (hash) Object.assign(s, { hash, imageAt: now });
  Object.assign(s, { reading, checkedAt: now });

  if (reading === "unknown" || reading === s.gates) {
    return { state: { ...s, candidate: null, count: 0 }, changed: false };
  }
  s.count = reading === s.candidate ? s.count + 1 : 1;
  s.candidate = reading;
  if (s.count < CONFIRM) return { state: s, changed: false };

  const first = s.gates === null; // just learning the position, not a change
  return {
    state: { ...s, gates: reading, changedAt: first ? null : now, candidate: null, count: 0 },
    changed: !first,
  };
}

export async function checkBridge({ store, getStill = fetchStill, send, now = Date.now } = {}) {
  if (!(await store.lock())) return { skipped: "another check is running" };
  try {
    let reading = "unknown";
    let hash = null;
    try {
      const still = await getStill();
      hash = createHash("sha256").update(still).digest("hex");
      reading = detectGates(still);
    } catch (err) {
      console.warn(`Could not read the camera: ${err.message}`);
    }
    const { state, changed } = nextState(await store.getState(), { reading, hash, now: now() });
    await store.setState(state); // saved first, so a retry can't alert twice
    const push = changed ? await sendToAll(store, messageFor(state.gates), send) : null;
    return { reading: state.reading, gates: state.gates, changed, push };
  } finally {
    await store.unlock();
  }
}
