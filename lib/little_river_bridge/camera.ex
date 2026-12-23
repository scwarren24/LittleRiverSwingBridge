defmodule LittleRiverBridge.Camera do
  @moduledoc """
  Looks up SCDOT's Little River Bridge camera in 511SC's public camera list.

  The camera list says which video server currently hosts each camera, so the
  stream URL is read from it rather than hard-coded. The result is cached for a
  few minutes, and if 511SC can't be reached the last known URLs are used.
  """

  require Logger

  @camera_list_url "https://sc.cdn.iteris-atis.com/geojson/icons/metadata/icons.cameras.geojson"

  # "Sea Mountain Hwy @ Little River Bridge"
  @camera_name "50042"

  @fallback %{
    name: @camera_name,
    description: "Sea Mountain Hwy @ Little River Bridge",
    stream_url: "https://s18.us-east-1.skyvdn.com/rtplive/50042/playlist.m3u8",
    still_url: "https://scdotsnap.us-east-1.skyvdn.com/thumbs/50042.flv.png",
    active: true,
    problem_stream: false
  }

  @cache_key {__MODULE__, :camera}
  @cache_ttl_ms :timer.minutes(10)

  @type t :: %{
          name: String.t(),
          description: String.t(),
          stream_url: String.t(),
          still_url: String.t(),
          active: boolean(),
          problem_stream: boolean()
        }

  @doc "Returns the camera's current details, from cache when fresh."
  @spec get() :: t()
  def get do
    now = System.monotonic_time(:millisecond)

    case :persistent_term.get(@cache_key, nil) do
      {fetched_at, camera} when now - fetched_at < @cache_ttl_ms ->
        camera

      cached ->
        case fetch() do
          {:ok, camera} ->
            :persistent_term.put(@cache_key, {now, camera})
            camera

          {:error, reason} ->
            Logger.warning("Could not load 511SC camera list: #{inspect(reason)}")

            case cached do
              {_, camera} -> camera
              nil -> @fallback
            end
        end
    end
  end

  @doc "Downloads the 511SC camera list and picks out the bridge camera."
  @spec fetch() :: {:ok, t()} | {:error, term()}
  def fetch do
    with {:ok, %Req.Response{status: 200, body: body}} <-
           Req.get(@camera_list_url, req_options()),
         {:ok, body} <- decode(body),
         %{} = feature <- find_feature(body) do
      {:ok, from_feature(feature)}
    else
      nil -> {:error, :camera_not_listed}
      {:ok, %Req.Response{status: status}} -> {:error, {:http_status, status}}
      {:error, reason} -> {:error, reason}
    end
  end

  @doc "Clears the cached camera details (used by tests)."
  def clear_cache, do: :persistent_term.erase(@cache_key)

  defp req_options do
    [receive_timeout: 10_000, retry: false]
    |> Keyword.merge(Application.get_env(:little_river_bridge, :camera_req_options, []))
  end

  # The CDN may serve the file as application/json (decoded by Req) or as text.
  defp decode(body) when is_map(body), do: {:ok, body}
  defp decode(body) when is_binary(body), do: Jason.decode(body)

  defp find_feature(%{"features" => features}) when is_list(features) do
    Enum.find(features, &(get_in(&1, ["properties", "name"]) == @camera_name))
  end

  defp find_feature(_), do: nil

  defp from_feature(%{"properties" => props}) do
    %{
      name: @camera_name,
      description: props["description"] || @fallback.description,
      stream_url: props["https_url"] || @fallback.stream_url,
      still_url: props["image_url"] || @fallback.still_url,
      active: props["active"] != false,
      problem_stream: props["problem_stream"] == true
    }
  end
end
