import Hls from "../vendor/hls.light.mjs"

// LiveView hook for the <video> element. The server sends "camera:play" with the
// stream URL after the visitor presses the button, and "camera:stop" to end it.
const CameraPlayer = {
  mounted() {
    this.hls = null
    this.video = this.el

    this.handleEvent("camera:play", ({url}) => this.play(url))
    this.handleEvent("camera:stop", () => this.stop())

    this.video.addEventListener("playing", () => {
      if (this.active) this.pushEvent("playing", {})
    })
    this.video.addEventListener("error", () => {
      if (this.active) this.fail()
    })

    // Don't keep pulling video while nobody is looking.
    this.onVisibility = () => {
      if (document.hidden && this.active) {
        this.stop()
        this.pushEvent("stop", {reason: "hidden"})
      }
    }
    document.addEventListener("visibilitychange", this.onVisibility)
    this.onPageHide = () => this.stop()
    window.addEventListener("pagehide", this.onPageHide)
  },

  destroyed() {
    this.stop()
    document.removeEventListener("visibilitychange", this.onVisibility)
    window.removeEventListener("pagehide", this.onPageHide)
  },

  play(url) {
    this.stop()
    this.active = true

    if (Hls.isSupported()) {
      this.hls = new Hls({liveDurationInfinity: true})
      this.hls.on(Hls.Events.ERROR, (_event, data) => {
        if (data.fatal) this.fail()
      })
      this.hls.loadSource(url)
      this.hls.attachMedia(this.video)
    } else if (this.video.canPlayType("application/vnd.apple.mpegurl")) {
      // iPhones without Media Source Extensions play HLS natively.
      this.video.src = url
    } else {
      this.fail()
      return
    }

    this.video.play().catch(() => {})
  },

  fail() {
    this.stop()
    this.pushEvent("stream_failed", {})
  },

  stop() {
    this.active = false
    if (this.hls) {
      this.hls.destroy()
      this.hls = null
    }
    this.video.pause()
    this.video.removeAttribute("src")
    this.video.load()
  },
}

export default CameraPlayer
