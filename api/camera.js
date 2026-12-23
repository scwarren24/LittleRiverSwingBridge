// GET /api/camera: the bridge camera's current stream and still-image URLs.
// The page calls this only after the visitor presses the button.

import { getCamera } from "../lib/camera.js";

export async function GET() {
  const camera = await getCamera();

  return Response.json(camera, {
    headers: {
      // Let Vercel's CDN answer repeat requests for 10 minutes, so 511SC's
      // camera list is downloaded rarely.
      "Cache-Control": "public, max-age=60, s-maxage=600, stale-while-revalidate=3600",
    },
  });
}
