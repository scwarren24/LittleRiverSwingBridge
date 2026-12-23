import Config

# We don't run a server during test. If one is required,
# you can enable the server option below.
config :little_river_bridge, LittleRiverBridgeWeb.Endpoint,
  http: [ip: {127, 0, 0, 1}, port: 4002],
  secret_key_base: "XfROa3AVOeffK/9nzO2zXxuVoWDL+GALF9G2eqAsk83rHvwA+g3icLy+2tyuPNxO",
  server: false

# Print only warnings and errors during test
config :logger, level: :warning

# Initialize plugs at runtime for faster test compilation
config :phoenix, :plug_init_mode, :runtime

# Enable helpful, but potentially expensive runtime checks
config :phoenix_live_view,
  enable_expensive_runtime_checks: true

# Stub the 511SC camera list in tests (see LittleRiverBridge.Camera).
config :little_river_bridge, :camera_req_options, plug: {Req.Test, LittleRiverBridge.Camera}
