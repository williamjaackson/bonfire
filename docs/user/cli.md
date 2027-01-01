# CLI reference (`bonfire`)

The `bonfire` command runs and manages Bonfire servers, background services, remote access, threads, workflows, and diagnostics. Run `bonfire --help` or `bonfire <command> --help` for full flags.

See [Install Bonfire](./install.md#command-line) to build it from source.

## Running and connecting

| Command                            | Description                                                                                                                           |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `bonfire [path]` / `bonfire start` | Start a foreground server and open the web app (optionally in a project directory).                                                   |
| `bonfire serve`                    | Start the server without opening a browser (`--lan`, `--tailscale-serve`, `--host`, `--port`, `--base-dir`).                          |
| `bonfire app [path]`               | Open a directory as a project/thread in the running desktop app.                                                                      |
| `bonfire up`                       | Interactive setup for remote access (Bonfire Connect and/or LAN) plus background service (`--connect`, `--lan`, `--no-lan`, `--yes`). |
| `bonfire connect`                  | Manage Bonfire Connect (`bonfire connect`, `--for <email>`, `request`, `status`, `login`, `logout`, `link`, `unlink`).                |
| `bonfire status`                   | Show how other devices can reach this host (`--json`).                                                                                |
| `bonfire pair`                     | Generate a one-time pairing URL / QR code (`--tailscale`, `--scope <scope>`).                                                         |

## Background service and updates

| Command                    | Description                                                                                                                                         |
| -------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bonfire service`          | Manage the background service (`install`, `status`, `restart`, `uninstall`, `protect [--undo]`). See [Background service](./background-service.md). |
| `bonfire update [version]` | Update `bonfire` and the service (`--channel nightly`, `--allow-downgrade`, `--yes`).                                                               |
| `bonfire install`          | Install this version as the `bonfire` command. To install the background service, run `bonfire service install`.                                    |
| `bonfire uninstall`        | Remove the launcher, background service, and downloaded versions (keeps `~/.bonfire/userdata` and `service.env`).                                   |

## Threads, projects, and workflows

| Command            | Description                                                                                                                                                                                                                                                      |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bonfire thread`   | Script threads on the host (`start`, `send`, `show`, `configure`, `settle`, `unsettle`, `list`; supports `--wait`, `--json`, `--worktree`, `--local`, `--provider`, `--model`, `--option`). See [Host scripts](./outside-agents.md#host-scripts-bonfire-thread). |
| `bonfire project`  | Manage projects on the host (e.g. `bonfire project add <path> --track <folder>`).                                                                                                                                                                                |
| `bonfire workflow` | Start and steer durable workflows (`start`, `list`, `show`, `resume`, `cancel`, `questions`, `signal`, `withdraw`, `hooks`, `store`). See [Workflows](./workflows.md).                                                                                           |

## Environments, auth, themes, and policy

| Command               | Description                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `bonfire environment` | Name this environment on every device (`bonfire environment name "Big Box"`, `--reset`), or link peer environments (`link <addr> --pairing-code <code> --access <mode>`, `--from <file>`). |
| `bonfire auth`        | Manage pairing codes, sessions, and Bonfire Connect device approvals (`pairing create`, `session list/revoke/issue`, `connect-device list/approve/revoke`).                                |
| `bonfire theme`       | Manage server-published themes (`set <id>`, `clear`, `show`). See [Appearance](./appearance.md#environment-themes).                                                                        |
| `bonfire policy`      | Validate, inspect, sign, and generate MDM/GPO templates for [managed policies](./managed-policy.md) (`check`, `show`, `settings`, `templates`, `sign`).                                    |

## Diagnostics and maintenance

| Command                 | Description                                                                                                |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| `bonfire doctor`        | Inspect database size and reclaim disk space (`--dry-run`, `--fix`); names a settings file it cannot read. |
| `bonfire browser setup` | One-time Linux host setup (AppArmor sandbox profile, libraries, fonts) for the headless preview browser.   |
| `bonfire browser open`  | Open a URL in the thread's built-in browser or the default browser; Linux terminals use it as `BROWSER`.   |
| `bonfire trace summary` | Summarize local server trace latency and errors (`--since 30m`, `--limit 50`).                             |
| `bonfire triage`        | Launch Claude Code, Codex, or Antigravity in your terminal with the Bonfire triage playbook.               |
| `bonfire feedback`      | Send or inspect agent feedback reports (`list [--json]`, `--kind`, `--subject`, `--expected`, `--actual`). |
