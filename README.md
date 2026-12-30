# Little River Swing Bridge Cam

A small site that shows SCDOT's live camera of the Little River Swing Bridge
(SC 90 / Sea Mountain Hwy), so you can see whether the bridge is open. Built for Vercel.

- The live video starts by itself when the page opens.
- It pauses while the page is in the background and resumes when the visitor comes back.
- Shows whether the road gates are up or down, and can send a phone notification each time they
  change. Each person turns this ON or OFF with the switch on the page.
- If the live stream fails, or SCDOT flags it as having problems, the page shows the
  camera's latest still image instead.

## How it works

| File | What it does |
| --- | --- |
| `public/index.html` | The page and its player logic. |
| `public/vendor/hls.min.js` | [hls.js](https://github.com/video-dev/hls.js) 1.5.17, the video player. |
| `api/admin.js` | Starts or stops the automatic checks for everyone. Used by the Toggle button. |
| `api/camera.js` | Vercel function at `/api/camera`. Returns the camera's current stream and still-image URLs. |
| `lib/camera.js` | Looks up camera 50042 in 511SC's camera list, with a 10-minute cache and fallback URLs. |
| `api/check.js` | Called every minute by a scheduler. Checks the gates and sends alerts if they changed. |
| `api/check-now.js` | Reads the gates once for the "Check status now" button. Saves nothing and sends no alerts. |
| `api/status.js` | Gate position for the page. |
| `api/subscribe.js` | Saves or removes a phone when the switch is used. |
| `api/try-alert.js` | Sends a test notification to the device that pressed the test button, after 10 seconds. |
| `lib/detect.js` | Reads the gate position from a camera still. |
| `lib/watch.js` | Decides when a change is real. |
| `lib/push.js`, `lib/store.js` | Sends notifications; saves state and sign-ups in Redis. |
| `public/alerts.js`, `public/sw.js` | The switch, and the code that shows notifications. |
| `dev-server.js` | Local stand-in for Vercel. Not used in production. |

1. Opening the page calls `/api/camera`.
2. That function reads 511SC's public camera list
   (`https://sc.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson`) to find which
   video server hosts the camera now, so the site keeps working if SCDOT moves it. This has to run
   on the server, because 511SC doesn't let browsers on other sites read the list. Vercel's CDN
   caches the answer for 10 minutes, and if 511SC is down the function returns the last known URLs.
3. The page plays the HLS stream with hls.js. The video goes straight from SCDOT's video server
   to the visitor's browser and doesn't pass through Vercel.

## Alerts

The camera is fixed, so the gate arms always appear in the same places. `lib/detect.js` looks for
their red stripes and answers up, down, or unknown when the arm is moving or can't be seen. On unknown,
the last position is kept until the next check. An alert goes out
as soon as a new still clearly shows a change. The camera makes a new still about once a minute, so
alerts should arrive within about 2 minutes of the gates moving. The live video is only for visitors. The gates show whether the road is closed, not the
position of the span itself.

If SCDOT moves the camera, the status turns to unknown and alerts stop until the arm positions at the
top of `lib/detect.js` are updated.

### Set up once

1. In the Vercel project, add an **Upstash Redis** database from the Marketplace. It should set
   `KV_REST_API_URL` and `KV_REST_API_TOKEN` (`UPSTASH_REDIS_REST_URL` / `_TOKEN` also work).
2. Run `npm run keys`, then add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `CRON_SECRET` from
   `.env.local` to the project's environment variables. Redeploy.
3. Call `https://<your-site>/api/check` every minute with the header
   `Authorization: Bearer <CRON_SECRET>`. Vercel's free plan only runs cron jobs once a day, so use a
   free scheduler such as [cron-job.org](https://cron-job.org).

### On each phone

- **iPhone (iOS 16.4 or later):** open the site, tap Share, then Add to Home Screen. Open it from the
  new icon and turn the switch on.
- **Android:** open the site in Chrome and turn the switch on.

## Run locally

Needs Node 22 (the version Vercel runs, pinned in `package.json`).

```sh
npm install
npm run dev     # http://localhost:3000
npm test
```

## Deploy

Import the GitHub repo in Vercel. `vercel.json` sets everything up: no framework, no build step,
static files from `public/`, and functions from `api/`. Every push to `main` redeploys.

This site isn't affiliated with SCDOT or 511SC.
