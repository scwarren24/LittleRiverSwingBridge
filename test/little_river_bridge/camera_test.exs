defmodule LittleRiverBridge.CameraTest do
  use ExUnit.Case, async: false

  alias LittleRiverBridge.Camera

  @feature %{
    "type" => "Feature",
    "properties" => %{
      "name" => "50042",
      "description" => "Sea Mountain Hwy @ Little River Bridge",
      "https_url" => "https://s99.example.com/rtplive/50042/playlist.m3u8",
      "image_url" => "https://snap.example.com/thumbs/50042.flv.png",
      "active" => true,
      "problem_stream" => false
    }
  }

  @other %{"type" => "Feature", "properties" => %{"name" => "50041"}}

  setup do
    Req.Test.set_req_test_to_shared()
    Camera.clear_cache()
    on_exit(&Camera.clear_cache/0)
    :ok
  end

  test "reads the stream and still URLs from the camera list" do
    Req.Test.stub(Camera, &Req.Test.json(&1, %{"features" => [@other, @feature]}))

    assert {:ok, camera} = Camera.fetch()
    assert camera.stream_url == "https://s99.example.com/rtplive/50042/playlist.m3u8"
    assert camera.still_url == "https://snap.example.com/thumbs/50042.flv.png"
    assert camera.active
    refute camera.problem_stream
  end

  test "accepts the list when it is served as plain text" do
    Req.Test.stub(Camera, fn conn ->
      conn
      |> Plug.Conn.put_resp_content_type("text/plain")
      |> Plug.Conn.send_resp(200, Jason.encode!(%{"features" => [@feature]}))
    end)

    assert {:ok, %{name: "50042"}} = Camera.fetch()
  end

  test "reports when the camera is missing from the list" do
    Req.Test.stub(Camera, &Req.Test.json(&1, %{"features" => [@other]}))

    assert Camera.fetch() == {:error, :camera_not_listed}
  end

  test "get/0 falls back to the known URLs when 511SC is down" do
    Req.Test.stub(Camera, &Plug.Conn.send_resp(&1, 503, "unavailable"))

    camera = Camera.get()
    assert camera.stream_url =~ "/rtplive/50042/playlist.m3u8"
  end

  test "get/0 caches the result" do
    Req.Test.stub(Camera, &Req.Test.json(&1, %{"features" => [@feature]}))
    assert Camera.get().stream_url =~ "s99.example.com"

    Req.Test.stub(Camera, &Plug.Conn.send_resp(&1, 500, "should not be called"))
    assert Camera.get().stream_url =~ "s99.example.com"
  end
end
