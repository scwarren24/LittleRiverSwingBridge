// Works out whether the road gates are up or down from one camera still.
//
// The camera is fixed, so the near gate arm is always in one of two places:
// upright beside the road, or lying across it. We look for its red stripes in
// both. If neither place clearly has the arm, e.g. because it is still moving,
// the answer is "unknown" and the caller waits for the next check. The arm leans
// and sags a little, so we take the best match over a range of nearby positions.

import pngjs from "pngjs";

const WIDTH = 720;
const HEIGHT = 480;

// Stripes cover a bit under half the arm, so this much red is a full match.
const FULL_MATCH = 0.45;
// Red coverage needed to say the arm is there. In 30 test images the arm scored
// 0.14 or more where it was, and 0.06 or less where it wasn't.
const MIN_COVERAGE = 0.1;

// Judged relative to the other colors, because glare at night washes the red out.
function isRed(r, g, b) {
  const other = Math.max(g, b);
  return r >= 70 && r - other >= 25 && r >= 1.35 * other;
}

function redMask({ data }) {
  const mask = new Uint8Array(WIDTH * HEIGHT);
  for (let i = 0; i < mask.length; i++) {
    if (isRed(data[i * 4], data[i * 4 + 1], data[i * 4 + 2])) mask[i] = 1;
  }
  return mask;
}

/** Share of positions along a line that have red within 2 pixels of it. */
function redAlong(mask, x0, y0, x1, y1) {
  const vertical = Math.abs(y1 - y0) > Math.abs(x1 - x0);
  const steps = Math.max(Math.abs(y1 - y0), Math.abs(x1 - x0));
  let hits = 0;
  for (let s = 0; s <= steps; s++) {
    const cx = Math.round(x0 + ((x1 - x0) * s) / steps);
    const cy = Math.round(y0 + ((y1 - y0) * s) / steps);
    for (let d = -2; d <= 2; d++) {
      const x = vertical ? cx + d : cx;
      const y = vertical ? cy : cy + d;
      if (x >= 0 && y >= 0 && x < WIDTH && y < HEIGHT && mask[y * WIDTH + x]) {
        hits++;
        break;
      }
    }
  }
  return hits / (steps + 1);
}

/** Red coverage of the raised arm and the two halves of the lowered arm, 0 to 1. */
export function measure(png) {
  const mask = redMask(png);
  let raised = 0;
  let far = 0;
  let near = 0;
  for (let top = 444; top <= 486; top += 3) {
    for (let base = 434; base <= 450; base += 4) {
      raised = Math.max(raised, redAlong(mask, top, 60, base, 390));
    }
  }
  // The lowered arm's outer half often hangs at a different height.
  for (let y = 345; y <= 440; y += 3) {
    for (let drop = -3; drop <= 18; drop += 3) far = Math.max(far, redAlong(mask, 4, y, 100, y + drop));
  }
  for (let y = 365; y <= 445; y += 3) {
    for (let drop = 12; drop <= 45; drop += 4) near = Math.max(near, redAlong(mask, 112, y, 300, y + drop));
  }
  return { raised, far, near };
}

/** Decides the position from coverage, plus two match scores from 0 to 1. */
export function classify({ raised, far, near }) {
  // Both halves must show, so a red car in one lane doesn't look like the arm.
  const lowered = Math.min(far, near);
  let gates = "unknown";
  if (raised >= MIN_COVERAGE && lowered < MIN_COVERAGE) gates = "up";
  if (lowered >= MIN_COVERAGE && raised < MIN_COVERAGE) gates = "down";
  return { gates, open: Math.min(1, raised / FULL_MATCH), closed: Math.min(1, lowered / FULL_MATCH) };
}

/** Reads a PNG buffer. Returns { gates: "up" | "down" | "unknown", open, closed }. */
export function readGates(buffer) {
  const png = pngjs.PNG.sync.read(buffer);
  if (png.width !== WIDTH || png.height !== HEIGHT) return { gates: "unknown", open: 0, closed: 0 };
  return classify(measure(png));
}

export const detectGates = (buffer) => readGates(buffer).gates;
