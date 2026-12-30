// One check of the bridge: read the latest still, and alert if the gates changed.

import { createHash } from "node:crypto";
import { FALLBACK, getCamera } from "./camera.js";
import { detectGates } from "./detect.js";
import { messageFor, sendToAll } from "./push.js";

// The still has a clock on it, so an unchanged image means the camera is stuck.
const STUCK_MS = 10 * 60 * 1000;

async function download(url) {
  const res = await fetch(`${url}?t=${Date.now()}`, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`still image returned HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/**
 * Downloads the camera's latest still image from its usual address. Looking the
 * address up in 511SC's large camera list costs a lot of CPU, so that only
 * happens if the usual one fails or `lookUp` is set.
 */
export async function fetchStill({ lookUp = false } = {}) {
  if (!lookUp) {
    try {
      return await download(FALLBACK.stillUrl);
    } catch (err) {
      console.warn(`Usual still address failed: ${err.message}`);
    }
  }
  return download((await getCamera()).stillUrl);
}

/**
 * Pure state step. `gates` is the last clear position ("up" or "down") and
 * survives unclear images; `reading` is what the latest image showed. A change
 * counts as soon as one new image clearly shows it.
 */
export function nextState(prev, { reading, hash, now }) {
  const s = { gates: null, changedAt: null, ...prev };
  if (hash && hash === s.hash) {
    if (now - s.imageAt > STUCK_MS) s.reading = "unknown";
    return { state: { ...s, checkedAt: now }, changed: false };
  }
  if (hash) Object.assign(s, { hash, imageAt: now });
  Object.assign(s, { reading, checkedAt: now });
  if (reading === "unknown") return { state: s, changed: false };

  s.clearAt = now;
  const changed = s.gates !== null && reading !== s.gates; // the first reading isn't a change
  if (changed) s.changedAt = now;
  s.gates = reading;
  return { state: s, changed };
}

export async function checkBridge({ store, getStill = fetchStill, send, now = Date.now } = {}) {
  if (await store.getPaused()) return { paused: true };
  if (!(await store.lock())) return { skipped: "another check is running" };
  try {
    const prev = await store.getState();
    let reading = "unknown";
    let hash = null;
    try {
      // A stuck image may mean SCDOT moved the camera to a new address.
      const stuck = Boolean(prev?.imageAt) && now() - prev.imageAt > STUCK_MS;
      const still = await getStill({ lookUp: stuck });
      hash = createHash("sha256").update(still).digest("hex");
      // Only a new image is read; otherwise the last reading stands.
      reading = hash === prev?.hash ? prev.reading : detectGates(still);
    } catch (err) {
      console.warn(`Could not read the camera: ${err.message}`);
    }
    const { state, changed } = nextState(prev, { reading, hash, now: now() });
    await store.setState(state); // saved first, so a retry can't alert twice
    const push = changed ? await sendToAll(store, messageFor(state.gates), send) : null;
    const newImage = hash !== null && hash !== prev?.hash;
    return { newImage, reading: state.reading, gates: state.gates, changed, push };
  } finally {
    await store.unlock();
  }
}
