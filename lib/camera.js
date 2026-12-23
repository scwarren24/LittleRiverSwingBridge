// Looks up SCDOT's Little River Bridge camera in 511SC's public camera list.
//
// The list says which video server currently hosts each camera, so the stream
// URL is read from it rather than hard-coded. Browsers can't read the list
// directly (511SC sends no CORS headers), which is why this runs on the server.

export const CAMERA_LIST_URL =
  "https://sc.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson";

// "Sea Mountain Hwy @ Little River Bridge"
export const CAMERA_NAME = "50042";

export const FALLBACK = Object.freeze({
  name: CAMERA_NAME,
  description: "Sea Mountain Hwy @ Little River Bridge",
  streamUrl: "https://s18.us-east-1.skyvdn.com/rtplive/50042/playlist.m3u8",
  stillUrl: "https://scdotsnap.us-east-1.skyvdn.com/thumbs/50042.flv.png",
  active: true,
  problemStream: false,
});

const CACHE_TTL_MS = 10 * 60 * 1000;
const TIMEOUT_MS = 10_000;

let cache = null; // { fetchedAt, camera }

/** Downloads the camera list and picks out the bridge camera. Throws on failure. */
export async function fetchCamera({ fetchImpl = fetch } = {}) {
  const res = await fetchImpl(CAMERA_LIST_URL, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`camera list returned HTTP ${res.status}`);

  const body = await res.json();
  const features = Array.isArray(body?.features) ? body.features : [];
  const feature = features.find((f) => f?.properties?.name === CAMERA_NAME);
  if (!feature) throw new Error("camera is not in the 511SC list");

  const p = feature.properties;
  return {
    name: CAMERA_NAME,
    description: p.description || FALLBACK.description,
    streamUrl: p.https_url || FALLBACK.streamUrl,
    stillUrl: p.image_url || FALLBACK.stillUrl,
    active: p.active !== false,
    problemStream: p.problem_stream === true,
  };
}

/**
 * Returns the camera's details, cached for 10 minutes. If 511SC can't be
 * reached, returns the last good result, or the known URLs if there is none.
 */
export async function getCamera({ fetchImpl = fetch, now = Date.now } = {}) {
  if (cache && now() - cache.fetchedAt < CACHE_TTL_MS) return cache.camera;

  try {
    const camera = await fetchCamera({ fetchImpl });
    cache = { fetchedAt: now(), camera };
    return camera;
  } catch (err) {
    console.warn(`Could not load 511SC camera list: ${err.message}`);
    return cache ? cache.camera : { ...FALLBACK };
  }
}

/** Clears the cached camera details (used by tests). */
export function clearCache() {
  cache = null;
}
