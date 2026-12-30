import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createECDH, randomBytes } from "node:crypto";
import pngjs from "pngjs";
import { classify, detectGates } from "../lib/detect.js";
import { parseSubscription, sendToAll } from "../lib/push.js";
import { POST as admin } from "../api/admin.js";
import { getStore, memoryStore, redisStore } from "../lib/store.js";
import { checkBridge, fetchStill } from "../lib/watch.js";

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}.png`, import.meta.url));
const UP = fixture("gates-up");
const DOWN = fixture("gates-down");
const MIN = 60_000;

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();
const keys = { p256dh: ecdh.getPublicKey("base64url"), auth: randomBytes(16).toString("base64url") };
const phone = { endpoint: "https://web.push.apple.com/abc", keys };

// A real camera image never repeats, so change one corner pixel in each.
let n = 0;
const fresh = (buffer) => {
  const png = pngjs.PNG.sync.read(buffer);
  png.data[2] = n++;
  return pngjs.PNG.sync.write(png);
};
const blank = () => pngjs.PNG.sync.write(new pngjs.PNG({ width: 720, height: 480 }));

async function run(stills) {
  mock.method(console, "warn", () => {});
  const store = memoryStore();
  await store.addSub("a", phone);
  const sent = [];
  let t = 0;
  for (const still of stills) {
    t += MIN;
    await checkBridge({ store, now: () => t, send: async (_s, m) => sent.push(m.title),
      getStill: async () => { if (!still) throw new Error("offline"); return still; } });
  }
  return { sent, state: await store.getState() };
}
const u = () => fresh(UP), d = () => fresh(DOWN), b = () => fresh(blank());

test("detects the gates in real camera images", () => {
  assert.equal(detectGates(UP), "up");
  assert.equal(detectGates(DOWN), "down");
});

test("a weak but clear match is enough", () => {
  assert.equal(classify({ raised: 0.14, far: 0, near: 0 }).gates, "up"); // seen at night
  assert.equal(classify({ raised: 0.05, far: 0.26, near: 0.29 }).gates, "down");
});

test("a red car in one lane doesn't look like a lowered arm", () => {
  assert.equal(classify({ raised: 0.33, far: 0.4, near: 0 }).gates, "up");
});

test("an arm between positions is unknown", () => {
  assert.equal(classify({ raised: 0, far: 0, near: 0 }).gates, "unknown"); // measured from a real image
  assert.equal(classify({ raised: 0.09, far: 0.05, near: 0.05 }).gates, "unknown");
  assert.equal(classify({ raised: 0.3, far: 0.3, near: 0.3 }).gates, "unknown");
});

test("a blank image is unknown", () => {
  assert.equal(detectGates(blank()), "unknown");
});

test("still reads the gates when glare washes out the colors", () => {
  const faded = (buffer) => {
    const png = pngjs.PNG.sync.read(buffer);
    for (let k = 0; k < png.data.length; k++) if (k % 4 !== 3) png.data[k] = png.data[k] * 0.7 + 60;
    return pngjs.PNG.sync.write(png);
  };
  assert.equal(detectGates(faded(UP)), "up");
  assert.equal(detectGates(faded(DOWN)), "down");
});

test("alerts once for each change", async () => {
  const { sent } = await run([u(), u(), d(), d(), d(), u(), u(), u()]);
  assert.deepEqual(sent, ["Bridge gates are DOWN", "Bridge gates are UP"]);
});

test("does not alert when it first learns the position", async () => {
  const { sent, state } = await run([d(), d()]);
  assert.deepEqual(sent, []);
  assert.equal(state.gates, "down");
});

test("alerts from the first new image that shows the change", async () => {
  const { sent, state } = await run([u(), d()]);
  assert.deepEqual(sent, ["Bridge gates are DOWN"]);
  assert.equal(state.changedAt, 2 * MIN);
});

test("unclear images and camera outages don't alert", async () => {
  const { sent, state } = await run([u(), b(), null, u()]);
  assert.deepEqual(sent, []);
  assert.equal(state.gates, "up");
});

test("waits while the arm is moving, then alerts once it is down", async () => {
  const moving = await run([u(), u(), b()]);
  assert.equal(moving.state.gates, "up");
  assert.equal(moving.state.clearAt, 2 * MIN);
  assert.deepEqual((await run([u(), u(), b(), d(), d()])).sent, ["Bridge gates are DOWN"]);
});

test("the same image doesn't alert twice", async () => {
  const same = d();
  assert.deepEqual((await run([u(), same, same, same])).sent, ["Bridge gates are DOWN"]);
});

test("reports unknown when the camera image is stuck", async () => {
  const same = u();
  assert.equal((await run([u(), u(), ...Array(12).fill(same)])).state.reading, "unknown");
});

test("reports whether the camera image is new", async () => {
  const store = memoryStore();
  const still = u();
  const check = (image) => checkBridge({ store, getStill: async () => image });
  assert.equal((await check(still)).newImage, true);
  assert.equal((await check(still)).newImage, false);
  assert.equal((await check(u())).newImage, true);
});

test("looks the photo address up only when the usual one fails or is stuck", async (t) => {
  mock.method(console, "warn", () => {});
  const urls = [];
  let usualWorks = true;
  t.mock.method(globalThis, "fetch", async (url) => {
    urls.push(String(url));
    if (String(url).includes("geojson")) {
      return Response.json({ features: [{ properties: { name: "50042", image_url: "https://new.example/p.png" } }] });
    }
    return new Response("img", { status: usualWorks || String(url).includes("new.example") ? 200 : 404 });
  });
  await fetchStill();
  assert.equal(urls.length, 1);
  usualWorks = false;
  await fetchStill();
  assert.match(urls.at(-1), /new\.example/);

  const store = memoryStore();
  const asked = [];
  const same = u();
  for (const now of [0, 5 * MIN, 11 * MIN]) {
    await checkBridge({ store, now: () => now + 1, getStill: async (o) => { asked.push(o.lookUp); return same; } });
  }
  assert.deepEqual(asked, [false, false, true]);
});

test("the Toggle button stops and starts the checks", async () => {
  const store = getStore();
  const post = (body) => admin(new Request("http://x/api/admin", { method: "POST", body: JSON.stringify(body) }));
  const sent = [];
  await store.addSub("a", phone);
  const check = (still) => checkBridge({ store, getStill: async () => still, send: async (_s, m) => sent.push(m.title) });

  assert.equal((await post({ password: "nope", running: false })).status, 401);
  assert.equal((await check(u())).gates, "up");
  assert.equal((await post({ password: "papasuede", running: false })).status, 200);
  assert.deepEqual(await check(d()), { paused: true });
  assert.equal((await post({ password: "papasuede", running: true })).status, 200);
  assert.equal((await check(d())).gates, "down");
  assert.deepEqual(sent, []); // moved while off, so nothing to announce
  await check(u());
  assert.deepEqual(sent, ["Bridge gates are UP"]);
});

test("overlapping checks are skipped", async () => {
  const store = memoryStore();
  await store.lock();
  assert.ok((await checkBridge({ store })).skipped);
});

test("removes phones that unsubscribed and still alerts the rest", async () => {
  const store = memoryStore();
  await store.addSub("gone", { endpoint: "gone" });
  await store.addSub("ok", { endpoint: "ok" });
  const send = async (s) => { if (s.endpoint === "gone") throw Object.assign(new Error(), { statusCode: 410 }); };
  assert.deepEqual(await sendToAll(store, {}, send), { sent: 1, total: 2 });
  assert.equal(await store.countSubs(), 1);
});

test("accepts only real push services", () => {
  assert.deepEqual(parseSubscription(phone), phone);
  for (const endpoint of ["https://example.com/x", "http://web.push.apple.com/x", "https://web.push.apple.com.evil.com/x", "nope"]) {
    assert.equal(parseSubscription({ endpoint, keys }), null);
  }
  assert.equal(parseSubscription(null), null);
});

test("redis store sends commands and reads results", async () => {
  const replies = [{ result: "OK" }, { result: null }, { result: ["a", JSON.stringify(phone)] }];
  const calls = [];
  const store = redisStore("https://r.example", "t", async (_u, o) => { calls.push(JSON.parse(o.body)); return Response.json(replies.shift()); });
  assert.equal(await store.lock(), true);
  assert.equal(await store.getState(), null);
  assert.deepEqual(await store.listSubs(), [{ id: "a", sub: phone }]);
  assert.deepEqual(calls[0], ["SET", "bridge:lock", "1", "NX", "EX", "50"]);
});
