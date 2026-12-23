defmodule LittleRiverBridge.Application do
  # See https://hexdocs.pm/elixir/Application.html
  # for more information on OTP Applications
  @moduledoc false

  use Application

  @impl true
  def start(_type, _args) do
    children = [
      LittleRiverBridgeWeb.Telemetry,
      {DNSCluster,
       query: Application.get_env(:little_river_bridge, :dns_cluster_query) || :ignore},
      {Phoenix.PubSub, name: LittleRiverBridge.PubSub},
      # Start a worker by calling: LittleRiverBridge.Worker.start_link(arg)
      # {LittleRiverBridge.Worker, arg},
      # Start to serve requests, typically the last entry
      LittleRiverBridgeWeb.Endpoint
    ]

    # See https://hexdocs.pm/elixir/Supervisor.html
    # for other strategies and supported options
    opts = [strategy: :one_for_one, name: LittleRiverBridge.Supervisor]
    Supervisor.start_link(children, opts)
  end

  # Tell Phoenix to update the endpoint configuration
  # whenever the application is updated.
  @impl true
  def config_change(changed, _new, removed) do
    LittleRiverBridgeWeb.Endpoint.config_change(changed, removed)
    :ok
  end
end
