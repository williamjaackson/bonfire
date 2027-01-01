# FAQ

## What do I pay for?

Bonfire is free. Use your existing Claude Code subscription or another [provider account](./install.md#providers). [Bonfire Connect](./remote-access.md) is off unless you configure your own relay; LAN and Tailscale work without it.

## Can I add a bunch of accounts for one provider?

Bonfire intentionally does not include an automatic multi-account switcher to avoid risking provider TOS bans.

A separate work account is fine. Setup for two: [Codex](./providers-codex.md#use-multiple-accounts) · [Claude](./providers-claude.md#multiple-accounts-and-presets). For a bigger pool, manage them outside Bonfire with a self-hosted proxy like [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI). Bonfire's author walked through a setup with several Claude and Codex subscriptions in [this video](https://www.youtube.com/watch?v=D8PikZ1KhUo) and [this guide](https://gist.github.com/t3dotgg/59a521d2ee8d70aaf90e280c175072af). Pooling accounts may still break a provider's terms. After you set up a hub, Bonfire can show its pooled limits under Usage. [Connect a hub](./usage.md#connect-a-cliproxyapi-hub)

## Can I use local models or an API key?

See [Claude routers](./providers-claude.md#openrouter-and-local-routers) and [text generation](./text-generation.md) for titles and summaries. Chat requires a configured agent.

## Where does my code go?

Your host runs the agent, which sends context to its provider. [Bonfire Connect](./remote-access.md), when you configure a relay, routes remote sessions through a Cloudflare tunnel when a direct route isn't available. Bonfire sends no product usage events unless you configure your own telemetry endpoint. See [telemetry and mobile diagnostics](./telemetry.md).

## Why is my provider missing?

Check the CLI and sign-in on the host. Set its [Command](./install.md#providers) if the server uses a different `PATH`. For connection failures check [environment diagnostics](./t3-connect-troubleshooting.md).

## Open source licenses

Open **Settings → About → Legal → Open source licenses → View licenses** or **Settings → About Bonfire → Open source licenses** on mobile. The [MIT license](https://github.com/williamjaackson/bonfire/blob/main/LICENSE) covers source code only—not T3 Tools, Inc.'s trademarks, names, wordmarks, logos, or icons. Bonfire is itself an unofficial fork based on the T3 Code source code, not affiliated with or endorsed by T3 Tools, Inc.; any public fork or build must likewise use its own branding and clearly state that it is unofficial. See [TRADEMARK.md](https://github.com/williamjaackson/bonfire/blob/main/TRADEMARK.md).
