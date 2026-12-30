// Saves the bridge state and notification sign-ups in Upstash Redis, using its
// REST API. Without Redis settings, local development keeps them in memory.

const env = process.env;
const SUBS = "bridge:subs";
const STATE = "bridge:state";
const LOCK = "bridge:lock";
const PAUSED = "bridge:paused";

export function redisStore(url, token, fetchImpl = fetch) {
  async function cmd(...args) {
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(5000),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) throw new Error(`Redis ${args[0]} failed: ${body.error || res.status}`);
    return body.result;
  }
  return {
    getState: async () => JSON.parse((await cmd("GET", STATE)) || "null"),
    setState: (state) => cmd("SET", STATE, JSON.stringify(state)),
    getPaused: async () => (await cmd("GET", PAUSED)) === "1",
    setPaused: (paused) => (paused ? cmd("SET", PAUSED, "1") : cmd("DEL", PAUSED)),
    // Expires by itself in case a check is cut off before it unlocks.
    lock: async () => (await cmd("SET", LOCK, "1", "NX", "EX", "50")) === "OK",
    unlock: () => cmd("DEL", LOCK),
    countSubs: () => cmd("HLEN", SUBS),
    hasSub: async (id) => (await cmd("HEXISTS", SUBS, id)) === 1,
    addSub: (id, sub) => cmd("HSET", SUBS, id, JSON.stringify(sub)),
    removeSub: (id) => cmd("HDEL", SUBS, id),
    listSubs: async () => {
      const flat = (await cmd("HGETALL", SUBS)) || [];
      const subs = [];
      for (let i = 0; i < flat.length; i += 2) subs.push({ id: flat[i], sub: JSON.parse(flat[i + 1]) });
      return subs;
    },
  };
}

export function memoryStore() {
  let state = null;
  let locked = false;
  let paused = false;
  const subs = new Map();
  return {
    getState: async () => structuredClone(state),
    setState: async (s) => { state = structuredClone(s); },
    getPaused: async () => paused,
    setPaused: async (p) => { paused = p; },
    lock: async () => (locked ? false : (locked = true)),
    unlock: async () => { locked = false; },
    countSubs: async () => subs.size,
    hasSub: async (id) => subs.has(id),
    addSub: async (id, sub) => { subs.set(id, sub); },
    removeSub: async (id) => { subs.delete(id); },
    listSubs: async () => [...subs].map(([id, sub]) => ({ id, sub })),
  };
}

let store = null;
export function getStore() {
  if (store) return store;
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) store = redisStore(url, token);
  else if (env.VERCEL) throw new Error("Redis is not connected to this project");
  else store = memoryStore();
  return store;
}
