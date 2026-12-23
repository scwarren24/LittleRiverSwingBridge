defmodule LittleRiverBridgeWeb.BridgeLiveTest do
  use LittleRiverBridgeWeb.ConnCase, async: false

  import Phoenix.LiveViewTest

  alias LittleRiverBridge.Camera

  defp camera_list(props) do
    feature = %{
      "properties" =>
        Map.merge(
          %{
            "name" => "50042",
            "description" => "Sea Mountain Hwy @ Little River Bridge",
            "https_url" => "https://s18.example.com/rtplive/50042/playlist.m3u8",
            "image_url" => "https://snap.example.com/thumbs/50042.flv.png",
            "active" => true,
            "problem_stream" => false
          },
          props
        )
    }

    %{"features" => [feature]}
  end

  setup do
    Req.Test.set_req_test_to_shared()
    Camera.clear_cache()
    on_exit(&Camera.clear_cache/0)
    :ok
  end

  test "does not touch the camera until the button is pressed", %{conn: conn} do
    Req.Test.stub(Camera, fn _conn ->
      flunk("camera list fetched before the button was pressed")
    end)

    {:ok, view, html} = live(conn, ~p"/")

    assert html =~ "Little River Swing Bridge"
    assert has_element?(view, "#watch-button", "Watch live camera")
    refute has_element?(view, "#stop-button")
  end

  test "pressing the button sends the stream URL to the player", %{conn: conn} do
    Req.Test.stub(Camera, &Req.Test.json(&1, camera_list(%{})))
    {:ok, view, _html} = live(conn, ~p"/")

    view |> element("#watch-button") |> render_click()
    assert render(view) =~ "Connecting"

    render_async(view)

    assert_push_event(view, "camera:play", %{
      url: "https://s18.example.com/rtplive/50042/playlist.m3u8"
    })

    render_hook(view, "playing", %{})
    assert has_element?(view, "span", "LIVE")
    assert has_element?(view, "#stop-button")
  end

  test "shows the still image when SCDOT flags the stream", %{conn: conn} do
    Req.Test.stub(Camera, &Req.Test.json(&1, camera_list(%{"problem_stream" => true})))
    {:ok, view, _html} = live(conn, ~p"/")

    view |> element("#watch-button") |> render_click()
    html = render_async(view)

    assert html =~ "SCDOT reports a problem"
    assert has_element?(view, ~s(img[src^="https://snap.example.com/thumbs/50042.flv.png?t="]))
    assert has_element?(view, "#watch-button", "Try live again")
  end

  test "falls back to the still image when the player fails", %{conn: conn} do
    Req.Test.stub(Camera, &Req.Test.json(&1, camera_list(%{})))
    {:ok, view, _html} = live(conn, ~p"/")

    view |> element("#watch-button") |> render_click()
    render_async(view)
    render_hook(view, "stream_failed", %{})

    assert render(view) =~ "isn&#39;t available right now"
    assert has_element?(view, "img")
  end

  test "stopping returns to the start", %{conn: conn} do
    Req.Test.stub(Camera, &Req.Test.json(&1, camera_list(%{})))
    {:ok, view, _html} = live(conn, ~p"/")

    view |> element("#watch-button") |> render_click()
    render_async(view)
    render_hook(view, "playing", %{})

    view |> element("#stop-button") |> render_click()
    assert_push_event(view, "camera:stop", %{})
    assert has_element?(view, "#watch-button", "Watch live camera")
  end

  test "hiding the tab stops the stream", %{conn: conn} do
    Req.Test.stub(Camera, &Req.Test.json(&1, camera_list(%{})))
    {:ok, view, _html} = live(conn, ~p"/")

    view |> element("#watch-button") |> render_click()
    render_async(view)
    render_hook(view, "stop", %{"reason" => "hidden"})

    assert render(view) =~ "paused while the tab was hidden"
  end
end
