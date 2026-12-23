defmodule LittleRiverBridgeWeb.BridgeLive do
  @moduledoc """
  The home page. Nothing is fetched from the camera until the visitor presses
  the button; the stream stops when they press Stop or hide the tab.
  """
  use LittleRiverBridgeWeb, :live_view

  alias LittleRiverBridge.Camera

  # :idle -> :connecting -> :live, or :still when the live stream can't play.
  @impl true
  def mount(_params, _session, socket) do
    {:ok,
     socket
     |> assign(:page_title, "Little River Swing Bridge Cam")
     |> assign(:state, :idle)
     |> assign(:still_url, nil)
     |> assign(:message, nil)}
  end

  @impl true
  def handle_event("watch", _params, socket) do
    {:noreply,
     socket
     |> assign(state: :connecting, still_url: nil, message: "Connecting to camera…")
     |> start_async(:camera, fn -> Camera.get() end)}
  end

  def handle_event("playing", _params, socket) do
    {:noreply,
     assign(socket,
       state: :live,
       message: "Live. Look for the bridge span swung open and the gate arms down."
     )}
  end

  def handle_event("stream_failed", _params, socket) do
    {:noreply, show_still(socket, "The live stream isn't available right now.")}
  end

  def handle_event("stop", %{"reason" => "hidden"}, socket) do
    {:noreply,
     socket
     |> reset()
     |> assign(
       :message,
       "Stream paused while the tab was hidden. Press the button to watch again."
     )}
  end

  def handle_event("stop", _params, socket) do
    {:noreply, reset(socket)}
  end

  @impl true
  def handle_async(:camera, {:ok, camera}, socket) do
    if camera.active and not camera.problem_stream do
      {:noreply, push_event(socket, "camera:play", %{url: camera.stream_url})}
    else
      {:noreply, show_still(socket, "SCDOT reports a problem with the live stream.", camera)}
    end
  end

  def handle_async(:camera, {:exit, _reason}, socket) do
    {:noreply, show_still(socket, "Couldn't reach the camera service.", Camera.get())}
  end

  defp show_still(socket, reason, camera \\ Camera.get()) do
    socket
    |> push_event("camera:stop", %{})
    |> assign(
      state: :still,
      still_url: "#{camera.still_url}?t=#{System.system_time(:second)}",
      message: reason <> " Showing the latest still image instead."
    )
  end

  defp reset(socket) do
    socket
    |> push_event("camera:stop", %{})
    |> assign(state: :idle, still_url: nil, message: nil)
  end

  @impl true
  def render(assigns) do
    ~H"""
    <main class="min-h-screen px-4 py-8 sm:py-12">
      <div class="mx-auto max-w-3xl">
        <h1 class="text-2xl font-bold">Little River Swing Bridge</h1>
        <p class="mt-1 mb-6 text-base-content/70">
          SC 90 / Sea Mountain Hwy over the Intracoastal Waterway
        </p>

        <div class="relative aspect-[3/2] w-full overflow-hidden rounded-xl bg-base-200">
          <span
            :if={@state == :live}
            class="absolute left-3 top-3 z-10 rounded bg-error px-2 py-1 text-xs font-bold tracking-wide text-error-content"
          >
            LIVE
          </span>

          <video
            id="camera-video"
            phx-hook="CameraPlayer"
            phx-update="ignore"
            class={[
              "h-full w-full bg-black object-contain",
              @state not in [:connecting, :live] && "hidden"
            ]}
            muted
            playsinline
            autoplay
          >
          </video>

          <img
            :if={@state == :still}
            src={@still_url}
            alt="Latest still image from the Little River Bridge camera"
            class="h-full w-full bg-black object-contain"
          />

          <div
            :if={@state == :idle}
            class="absolute inset-0 flex items-center justify-center p-4 text-center text-base-content/70"
          >
            <p>Press <strong>Watch live camera</strong> to see if the bridge is open.</p>
          </div>
        </div>

        <div class="mt-4 flex flex-wrap gap-3">
          <button
            :if={@state in [:idle, :still]}
            id="watch-button"
            class="btn btn-primary"
            phx-click="watch"
          >
            {if @state == :still, do: "Try live again", else: "Watch live camera"}
          </button>
          <button :if={@state == :connecting} class="btn btn-primary" disabled>
            <span class="loading loading-spinner loading-sm"></span> Connecting…
          </button>
          <button :if={@state != :idle} id="stop-button" class="btn" phx-click="stop">
            Stop
          </button>
        </div>

        <p id="status" class="mt-3 min-h-6 text-base-content/70" role="status" aria-live="polite">
          {@message}
        </p>

        <footer class="mt-10 text-sm leading-relaxed text-base-content/60">
          Camera: SCDOT "Sea Mountain Hwy @ Little River Bridge" (camera 50042), via <a
            href="https://www.511sc.org/"
            target="_blank"
            rel="noopener"
            class="link"
          >511SC</a>.
          The stream loads only after you press the button and stops when you leave the page.
          This site isn't affiliated with SCDOT.
        </footer>
      </div>
    </main>
    """
  end
end
