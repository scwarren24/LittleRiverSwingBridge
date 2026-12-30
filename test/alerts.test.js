import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createECDH, randomBytes } from "node:crypto";
import pngjs from "pngjs";
import { classify, detectGates } from "../lib/detect.js";
import { parseSubscription, sendToAll } from "../lib/push.js";
import { memoryStore, redisStore } from "../lib/store.js";
import { checkBridge } from "../lib/watch.js";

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

test("blank images and lone red lights are unknown", () => {
  assert.equal(detectGates(blank()), "unknown");
  assert.equal(classify({ raised: 0, left: 0, near: 0.6 }), "unknown");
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

test("ignores a single odd reading, unclear images and camera outages", async () => {
  const { sent, state } = await run([u(), u(), d(), u(), b(), null, u()]);
  assert.deepEqual(sent, []);
  assert.equal(state.gates, "up");
});

test("does not count the same image twice", async () => {
  const same = d();
  assert.deepEqual((await run([u(), u(), same, same])).sent, []);
});

test("reports unknown when the camera image is stuck", async () => {
  const same = u();
  assert.equal((await run([u(), u(), ...Array(12).fill(same)])).state.reading, "unknown");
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
