// Works out whether the road gates are up or down from one camera still.
//
// The camera is fixed, so each arm always appears in the same place: upright in
// one strip when raised, or lying along two lines across the road when lowered.
// We count red pixels (stripes and lamps) in those places. Anything that doesn't
// clearly match one state is "unknown", e.g. darkness, a moved camera, or arms
// that are still moving.

import pngjs from "pngjs";

const WIDTH = 720;
const HEIGHT = 480;

// Lines the arms lie along, as [x0, y0, x1, y1] in the 720x480 frame.
const RAISED_ARM = [464, 50, 443, 395];
const LEFT_ARM = [0, 374, 96, 373]; // far lane
const NEAR_ARM = [102, 421, 300, 442]; // near lane

const isRed = (r, g, b) => r > 120 && r - g > 60 && r - b > 60;

/** Share of positions along a line that have red within `reach` pixels of it. */
function redAlong({ data }, [x0, y0, x1, y1], reach) {
  const vertical = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  const steps = vertical ? Math.abs(y1 - y0) : Math.abs(x1 - x0);
  let hits = 0;
  for (let s = 0; s <= steps; s++) {
    const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
    const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (let d = -reach; d <= reach; d++) {
      const x = vertical ? cx + d : cx;
      const y = vertical ? cy : cy + d;
      if (x < 0 || y < 0 || x >= WIDTH || y >= HEIGHT) continue;
      const i = (y * WIDTH + x) * 4;
      if (isRed(data[i], data[i + 1], data[i + 2])) {
        hits++;
        break;
      }
    }
  }
  return hits / (steps + 1);
}

/** Red coverage of each arm position, from 0 to 1. */
export function measure(png) {
  return {
    raised: redAlong(png, RAISED_ARM, 7),
    left: redAlong(png, LEFT_ARM, 7),
    near: redAlong(png, NEAR_ARM, 7),
  };
}

/** Returns "up", "down" or "unknown" for a PNG buffer. Throws if it isn't a PNG. */
export function detectGates(buffer) {
  const png = pngjs.PNG.sync.read(buffer);
  if (png.width !== WIDTH || png.height !== HEIGHT) return "unknown";
  return classify(measure(png));
}

export function classify({ raised, left, near }) {
  if (raised >= 0.14 && left < 0.12 && near < 0.12) return "up";
  // Both arms must show, so one car's tail lights can't look like a lowered gate.
  if (raised < 0.07 && left >= 0.25 && near >= 0.15) return "down";
  return "unknown";
}
