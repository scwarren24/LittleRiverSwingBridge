# This file is responsible for configuring your application
# and its dependencies with the aid of the Config module.
#
# This configuration file is loaded before any dependency and
# is restricted to this project.

# General application configuration
import Config

config :little_river_bridge,
  generators: [timestamp_type: :utc_datetime]

# Configures the endpoint
config :little_river_bridge, LittleRiverBridgeWeb.Endpoint,
  url: [host: "localhost"],
  adapter: Bandit.PhoenixAdapter,
  render_errors: [
    formats: [html: LittleRiverBridgeWeb.ErrorHTML, json: LittleRiverBridgeWeb.ErrorJSON],
    layout: false
  ],
  pubsub_server: LittleRiverBridge.PubSub,
  live_view: [signing_salt: "y4okxpsm"]

# Configure esbuild (the version is required)
config :esbuild,
  version: "0.25.4",
  little_river_bridge: [
    args:
      ~w(js/app.js --bundle --target=es2022 --outdir=../priv/static/assets/js --external:/fonts/* --external:/images/* --alias:@=.),
    cd: Path.expand("../assets", __DIR__),
    env: %{"NODE_PATH" => [Path.expand("../deps", __DIR__), Mix.Project.build_path()]}
  ]

# Configure tailwind (the version is required)
config :tailwind,
  version: "4.1.7",
  little_river_bridge: [
    args: ~w(
      --input=assets/css/app.css
      --output=priv/static/assets/css/app.css
    ),
    cd: Path.expand("..", __DIR__)
  ]

# Configures Elixir's Logger
config :logger, :default_formatter,
  format: "$time $metadata[$level] $message\n",
  metadata: [:request_id]

# Use Jason for JSON parsing in Phoenix
config :phoenix, :json_library, Jason

# Import environment specific config. This must remain at the bottom
# of this file so it overrides the configuration defined above.
import_config "#{config_env()}.exs"

# This app has no colocated JS that imports from node_modules, so skip the symlink
# (it needs admin rights on Windows).
config :phoenix_live_view, :colocated_js, disable_symlink_warning: true

