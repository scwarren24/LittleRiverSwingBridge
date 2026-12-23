# Little River Swing Bridge Cam

A small site that shows SCDOT's live camera of the Little River Swing Bridge
(SC 90 / Sea Mountain Hwy), so you can see whether the bridge is open. Built for Vercel.

- Nothing is fetched from the camera until the visitor presses **Watch live camera**.
- The stream stops when they press **Stop**, switch tabs, or leave the page.
- If the live stream fails, or SCDOT flags it as having problems, the page shows the
  camera's latest still image instead.

## How it works

| File | What it does |
| --- | --- |
| `public/index.html` | The page and its player logic. |
| `public/vendor/hls.min.js` | [hls.js](https://github.com/video-dev/hls.js) 1.5.17, the video player. Loaded only when the button is pressed. |
| `api/camera.js` | Vercel function at `/api/camera`. Returns the camera's current stream and still-image URLs. |
| `lib/camera.js` | Looks up camera 50042 in 511SC's camera list, with a 10-minute cache and fallback URLs. |
| `dev-server.js` | Local stand-in for Vercel. Not used in production. |

1. Pressing the button calls `/api/camera`.
2. That function reads 511SC's public camera list
   (`https://sc.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson`) to find which
   video server hosts the camera now, so the site keeps working if SCDOT moves it. This has to run
   on the server, because 511SC doesn't let browsers on other sites read the list. Vercel's CDN
   caches the answer for 10 minutes, and if 511SC is down the function returns the last known URLs.
3. The page plays the HLS stream with hls.js. The video goes straight from SCDOT's video server
   to the visitor's browser and doesn't pass through Vercel.

There are no npm dependencies.

## Run locally

Needs Node 22 (the version Vercel runs, pinned in `package.json`).

```sh
npm run dev     # http://localhost:3000
npm test
```

## Deploy

Import the GitHub repo in Vercel. `vercel.json` sets everything up: no framework, no build step,
static files from `public/`, and functions from `api/`. Every push to `main` redeploys.

This site isn't affiliated with SCDOT or 511SC.
