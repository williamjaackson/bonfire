# Install Bonfire

Bonfire has no installers, package-manager packages, or app store listings yet. Build the desktop app or the CLI below from source from the [repository](https://github.com/williamjaackson/bonfire) on the computer with your code. For local use, choose **Skip for now** at Bonfire Connect sign-in. On the Welcome page choose **Set up** for one [provider](#providers), install it if needed and sign in. Choose **Start**, open a folder and select [New thread](./thread-sidebar.md#start-a-thread).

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

If `bonfire` reports a server is already running, connect with `bonfire pair` or pass a separate `--base-dir`. Run `bonfire --help` for all commands or see the [CLI reference](./cli.md).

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

In **Settings → Providers**, select the machine running your agents. Choose **Add provider** for another account. If the service can't find a working CLI, set **Command** to its absolute path on that machine.

| Provider           | Install and authenticate                                                                                                                | Guide                                     |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| **Codex**          | **Set up** on the Welcome page installs [Codex CLI](https://developers.openai.com/codex/cli) and signs in, or run `codex login`.        | [Codex](./providers-codex.md)             |
| **Claude**         | **Set up** on the Welcome page installs [Claude Code](https://claude.com/product/claude-code) and signs in, or run `claude auth login`. | [Claude](./providers-claude.md)           |
| **Grok Build**     | Enable Grok Build and sign in in Settings, or set `CURSOR_API_KEY`.                                                                     | [Grok Build](./providers-grok.md)         |
| **Antigravity**    | **Set up** on the Welcome page installs Google's CLI (or the managed runtime) and signs in with Google.                                 | [Antigravity](./providers-antigravity.md) |
| **OpenCode**       | Install [OpenCode](https://opencode.ai) and run `opencode auth login`.                                                                  | [OpenCode](./providers-opencode.md)       |
| **Kiro**           | Install [Kiro CLI](https://kiro.dev/docs/cli/) and run `kiro-cli login`.                                                                | [Kiro](./providers-kiro.md)               |
| **Pi**             | Install [Pi](./providers-pi.md) (Node.js 22.19+) and run `pi` → `/login`.                                                               | [Pi](./providers-pi.md)                   |
| **Muse Code**      | Install [Muse Code](https://dev.meta.ai/docs/muse-code) and run `muse login`.                                                           | [Muse Code](./providers-muse.md)          |
| **fx**             | Install [fx](https://fx.sh) and run `fx login`.                                                                                         | [fx](./providers-fx.md)                   |
| **GitHub Copilot** | Install the [Copilot CLI](./providers-copilot.md) (`npm install -g @github/copilot`), then sign in from the Welcome page or Settings.   | [GitHub Copilot](./providers-copilot.md)  |
| **ACP Registry**   | Add other agents in **Settings → Providers → Add provider → More agents**.                                                              | [ACP](./providers-acp.md)                 |

### Provider check timeouts

If a working CLI times out, set `T3CODE_CODEX_PROBE_TIMEOUT_MS=60000` on the server or in [`service.env`](./background-service.md#configure-the-service-environment) and restart. Replace `CODEX` with `CLAUDE`, `CURSOR` (Grok Build), `ANTIGRAVITY`, `KIRO`, `FX`, `PI`, `MUSE`, `OPENCODE`, `COPILOT` or `ACP_REGISTRY`.

## Import projects and conversations

Open **Settings → Projects → Import projects and their threads** on the right environment, or **Settings → About → Welcome page → Open**. Choose **Review all** for Claude Code, Codex and Pi sessions active in the last 30 days. Enable Pi under **Add more agents** first. For your home, Downloads or temp directory, add the folder as a project first.

Repeat for more than 100 conversations or 4 GiB per project. Import skips duplicates and inactive sessions older than 30 days. It also skips sessions over 4 GiB, 100,000 records or 32 MiB of retained history. Imported threads keep the first prompt and recent messages (200 total), omitting attachments and tool activity. For an old V1 database, see [V1 recovery](./updating.md#recover-v1-threads).
