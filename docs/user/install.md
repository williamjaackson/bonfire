# Install Bonfire

Bonfire runs coding agents on your computer (or server) and lets you control them from the desktop app, web app, or mobile app. Install Bonfire on the machine where your agents will run first.

Bonfire has no installers, package-manager packages, or app store listings yet. Build it from source from the [repository](https://github.com/williamjaackson/bonfire).

## Requirements

You need at least one installed, authenticated coding agent (provider) before starting a thread. You can launch Bonfire first and set up providers from the [Welcome page](./welcome-page.md) or **Settings → Providers**.

## Command line

Build the server from source with `vp` ([development runbook](https://github.com/williamjaackson/bonfire/blob/main/docs/operations/00_development.md#first-checkout)):

```bash
git clone https://github.com/williamjaackson/bonfire
cd bonfire && vp i && vp run build:desktop
node apps/server/dist/bin.mjs
```

| Task                          | Command                                                                      |
| ----------------------------- | ---------------------------------------------------------------------------- |
| Start server and open web app | `bonfire` (or `bonfire ./my-project`)                                        |
| Start server without browser  | `bonfire serve`                                                              |
| Set up remote access          | `bonfire up` ([Remote access](./remote-access.md))                           |
| Run in the background         | `bonfire service install` ([Background service](./background-service.md))    |
| Update                        | `bonfire update`                                                             |
| Reclaim database space        | `bonfire doctor` ([Details](./background-service.md#reclaim-database-space)) |
| Uninstall                     | `bonfire uninstall`                                                          |

If `bonfire` reports a server is already running, connect with `bonfire pair` or pass a separate `--base-dir`. Run `bonfire --help` for all commands.

## Desktop app

Build the desktop app from source; unsigned builds are written to `release/` ([Desktop artifacts](../operations/00_development.md#desktop-artifacts)).

- **Linux AppImage**: Make the file executable and run it directly (`chmod +x ./Bonfire-*.AppImage && ./Bonfire-*.AppImage`, x86_64 and ARM64). Extracted copies cannot update themselves. If you already extracted the app, point your shortcut to the original AppImage.

### The `bonfire` command

The desktop app bundles `bonfire` and sets it up on first launch (manage anytime under **Settings → About → bonfire command**). Use **Add to PATH** if needed, then open a new terminal.

- **Open a folder in the running desktop app**: Run `bonfire app` (or `bonfire app ../my-project`) from a terminal, or drag folders from your file manager onto the desktop sidebar.

### Windows Subsystem for Linux

Select a WSL distro in **Settings → Sharing & access** to run agents and projects inside WSL (install provider CLIs inside that distro). Bonfire manages its own server runtime inside WSL automatically. With **WSL only** on, the `bonfire` command installs inside that distro, where it uses the same server and data as the app.

## Mobile app

Build the iOS or Android app from source ([apps/mobile/README.md](../../apps/mobile/README.md)). The mobile app connects to a server on another machine via [remote access](./remote-access.md).

- If the mobile app crashes on launch, open **Settings → Diagnostics** on the next launch to copy recent startup crash reports.

## Providers

Open **Settings → Providers** (web or desktop), select the environment, and enable the providers you use. Installation and sign-in always happen on the **environment's machine**.

| Provider         | Install and authenticate                                                                                                                | Guide                                     |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**        | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**       | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**   | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**  | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**     | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**         | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**           | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**    | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**           | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **ACP Registry** | Add GitHub Copilot and other agents in **Settings → Providers → Add provider → Show more**.                                             | [ACP](./providers-acp.md)                 |

- **Binary path**: If a CLI isn't on the server's `PATH` (common with version managers), set **Binary path** in the provider's settings.
- **Updates**: Click **Update now** on outdated provider cards (supports Homebrew, mise `latest`, npm/pnpm/Yarn/Bun/Volta/Vite+, or the CLI's own updater; update Nix, Chocolatey, or pinned mise installs manually).
- **Multiple instances**: Add extra provider instances for separate accounts, API keys, or custom endpoints (mark secret env vars as sensitive).

### Provider check timeouts

If a working CLI times out during Bonfire's readiness check, increase its probe deadline (in milliseconds) in the server's environment (or systemd override / `service.env`) and restart:

```bash
T3CODE_CODEX_PROBE_TIMEOUT_MS=60000 T3CODE_CLAUDE_PROBE_TIMEOUT_MS=60000 bonfire serve
```

| Provider     | Environment variable                   |
| ------------ | -------------------------------------- |
| Codex        | `T3CODE_CODEX_PROBE_TIMEOUT_MS`        |
| Claude       | `T3CODE_CLAUDE_PROBE_TIMEOUT_MS`       |
| Grok Build   | `T3CODE_CURSOR_PROBE_TIMEOUT_MS`       |
| Antigravity  | `T3CODE_ANTIGRAVITY_PROBE_TIMEOUT_MS`  |
| Kiro         | `T3CODE_KIRO_PROBE_TIMEOUT_MS`         |
| fx           | `T3CODE_FX_PROBE_TIMEOUT_MS`           |
| Pi           | `T3CODE_PI_PROBE_TIMEOUT_MS`           |
| Muse Code    | `T3CODE_MUSE_PROBE_TIMEOUT_MS`         |
| OpenCode     | `T3CODE_OPENCODE_PROBE_TIMEOUT_MS`     |
| ACP Registry | `T3CODE_ACP_REGISTRY_PROBE_TIMEOUT_MS` |

## Next steps

- [User guide index](./README.md): overview of how Bonfire works.
- [Working with threads](./thread-sidebar.md): start tasks and organize parallel work.
- [Permission modes](./permission-modes.md): control when agents ask before acting.
- [Remote access](./remote-access.md): connect from another device.
- [Updating Bonfire](./updating.md): keep apps, servers, and providers up to date.
