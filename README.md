# Little River Swing Bridge Cam

A Phoenix LiveView site that shows SCDOT's live camera of the Little River Swing Bridge
(SC 90 / Sea Mountain Hwy), so you can see whether the bridge is open.

- Nothing is fetched from the camera until the visitor presses **Watch live camera**.
- The stream stops when they press **Stop**, switch tabs, or leave the page.
- If the live stream fails, or SCDOT flags it as having problems, the page shows the
  camera's latest still image instead.

## How it works

1. Pressing the button sends a `watch` event to `LittleRiverBridgeWeb.BridgeLive`.
2. The server looks up camera 50042 ("Sea Mountain Hwy @ Little River Bridge") in 511SC's
   public camera list (`LittleRiverBridge.Camera`). That list says which video server
   hosts the camera, so the app keeps working if SCDOT moves it. The lookup is cached for
   10 minutes and falls back to the last known URLs if 511SC is down.
3. The server pushes the HLS stream URL to the `CameraPlayer` hook (`assets/js/camera_player.js`),
   which plays it in the browser with [hls.js](https://github.com/video-dev/hls.js)
   (vendored in `assets/vendor/hls.light.mjs`). The video goes straight from SCDOT's video
   server to the visitor's browser and doesn't pass through this app.

Data source: `https://sc.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson`

## Run locally

Needs Elixir 1.15+ and Erlang/OTP 26+.

```sh
mix setup
mix phx.server
```

Then open [localhost:4000](http://localhost:4000).

```sh
mix test
```

## Deploy

Vercel can't run Elixir, so this needs a host that runs Phoenix or Docker containers.
The repo includes a production `Dockerfile` (from `mix phx.gen.release --docker`).

For Fly.io:

```sh
fly launch      # detects the Dockerfile and sets SECRET_KEY_BASE
fly deploy
```

Other hosts that run the Dockerfile (Render, Railway, Gigalixir) need these environment
variables:

- `SECRET_KEY_BASE`: generate one with `mix phx.gen.secret`
- `PHX_HOST`: the site's public hostname, such as `bridge.example.com`
- `PORT`: optional, defaults to 4000

This site isn't affiliated with SCDOT or 511SC.
