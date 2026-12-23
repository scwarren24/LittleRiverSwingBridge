defmodule LittleRiverBridgeWeb.Router do
  use LittleRiverBridgeWeb, :router

  pipeline :browser do
    plug :accepts, ["html"]
    plug :fetch_session
    plug :fetch_live_flash
    plug :put_root_layout, html: {LittleRiverBridgeWeb.Layouts, :root}
    plug :protect_from_forgery
    plug :put_secure_browser_headers
  end

  pipeline :api do
    plug :accepts, ["json"]
  end

  scope "/", LittleRiverBridgeWeb do
    pipe_through :browser

    live "/", BridgeLive
  end

  # Other scopes may use custom stacks.
  # scope "/api", LittleRiverBridgeWeb do
  #   pipe_through :api
  # end
end
