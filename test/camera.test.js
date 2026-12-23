import { test, beforeEach, mock } from "node:test";
import assert from "node:assert/strict";
import { fetchCamera, getCamera, clearCache, FALLBACK } from "../lib/camera.js";

const bridge = {
  type: "Feature",
  properties: {
    name: "50042",
    description: "Sea Mountain Hwy @ Little River Bridge",
    https_url: "https://s99.example.com/rtplive/50042/playlist.m3u8",
    image_url: "https://snap.example.com/thumbs/50042.flv.png",
    active: true,
    problem_stream: false,
  },
};
const other = { type: "Feature", properties: { name: "50041" } };

const jsonFetch = (body, status = 200) => async () =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

beforeEach(() => {
  clearCache();
  mock.method(console, "warn", () => {});
});

test("reads the stream and still URLs from the camera list", async () => {
  const camera = await fetchCamera({ fetchImpl: jsonFetch({ features: [other, bridge] }) });

  assert.equal(camera.streamUrl, "https://s99.example.com/rtplive/50042/playlist.m3u8");
  assert.equal(camera.stillUrl, "https://snap.example.com/thumbs/50042.flv.png");
  assert.equal(camera.active, true);
  assert.equal(camera.problemStream, false);
});

test("reports when SCDOT flags the stream", async () => {
  const flagged = { ...bridge, properties: { ...bridge.properties, problem_stream: true } };
  const camera = await fetchCamera({ fetchImpl: jsonFetch({ features: [flagged] }) });

  assert.equal(camera.problemStream, true);
});

test("accepts the list when it is served as plain text", async () => {
  const fetchImpl = async () => new Response(JSON.stringify({ features: [bridge] }), {
    headers: { "Content-Type": "text/plain" },
  });

  assert.equal((await fetchCamera({ fetchImpl })).name, "50042");
});

test("throws when the camera is missing from the list", async () => {
  await assert.rejects(fetchCamera({ fetchImpl: jsonFetch({ features: [other] }) }), /not in the 511SC list/);
});

test("getCamera falls back to the known URLs when 511SC is down", async () => {
  const camera = await getCamera({ fetchImpl: jsonFetch("unavailable", 503) });

  assert.deepEqual(camera, FALLBACK);
});

test("getCamera caches the result for 10 minutes", async () => {
  let t = 0;
  const now = () => t;
  const fetchImpl = mock.fn(jsonFetch({ features: [bridge] }));

  await getCamera({ fetchImpl, now });
  t += 9 * 60 * 1000;
  await getCamera({ fetchImpl, now });
  assert.equal(fetchImpl.mock.callCount(), 1);

  t += 2 * 60 * 1000;
  await getCamera({ fetchImpl, now });
  assert.equal(fetchImpl.mock.callCount(), 2);
});

test("getCamera keeps the last good result when 511SC goes down", async () => {
  let t = 0;
  const now = () => t;
  await getCamera({ fetchImpl: jsonFetch({ features: [bridge] }), now });

  t += 11 * 60 * 1000;
  const camera = await getCamera({ fetchImpl: jsonFetch("down", 500), now });
  assert.equal(camera.streamUrl, "https://s99.example.com/rtplive/50042/playlist.m3u8");
});
