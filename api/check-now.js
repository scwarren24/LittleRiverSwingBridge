// GET /api/check-now: reads the gates from the latest camera image, for the
// "Check status now" button. It doesn't save anything or send alerts, so
// pressing the button can't affect what other people are told.

import { readGates } from "../lib/detect.js";
import { fetchStill } from "../lib/watch.js";

export async function GET() {
  try {
    const { gates, open, closed } = readGates(await fetchStill());
    // Shared for 15 seconds, so repeated presses don't hammer SCDOT's server.
    return Response.json({ gates, open, closed, readAt: Date.now() }, { headers: { "Cache-Control": "public, max-age=0, s-maxage=15" } });
  } catch (err) {
    console.error(`Check failed: ${err.message}`);
    return Response.json({ error: "could not read the camera" }, { status: 502, headers: { "Cache-Control": "no-store" } });
  }
}
