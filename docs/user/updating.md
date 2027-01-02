# Updating Bonfire

> Note: Bonfire has no published releases yet. To update, pull the latest source from the [repository](https://github.com/williamjaackson/bonfire) and rebuild ([Install Bonfire](./install.md)).

On web or desktop hover over **Update** in the sidebar to preview affected apps, servers and providers. Check active threads before confirming. Choose **Later** to postpone desktop restart.

Use **Settings → Environments** for a single server or **Settings → Providers → Update** for one agent. Running chats keep their CLI until the session ends. On mobile use **Update all** in either section; update the mobile app itself by rebuilding it from source ([Mobile app](./install.md#mobile-app)).

## Switch between Stable and Nightly

In the desktop app, change **Settings → About → Update track** to switch connected machines together.

- Moving a background service to an older Stable release requires running `bonfire update --channel stable --allow-downgrade` on that host.
- A switch is blocked if the machine's database has schema changes the target track doesn't support yet. macOS desktop apps must switch on that Mac.

## Continue threads after restarts

**Settings → Maintenance → Continue threads after restarts** is enabled by default. After an update, crash, or reboot (once Bonfire starts again), supported active threads automatically resume—and threads waiting on subagents or monitors are woken and notified that background work stopped.

- Threads waiting for your approval/answer/secret—or archived, snoozed, or settled—are not auto-resumed. A settled captain is, because it keeps working.
- After 3 consecutive crash recoveries of an unfinished turn, the thread waits for your next message.

## Update a connected server manually

| Situation                           | Action                                                                                                          |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Background service / desktop server | Click **Update server** in **Settings → Environments** (desktop hosts relaunch automatically).                  |
| Installed `bonfire` CLI             | Run `bonfire update <version>` on the host (then `bonfire service restart` if you declined the restart prompt). |

Each server checks npm/Homebrew/pnpm using its own local registry and proxy settings.

## Troubleshooting

For a version mismatch, update the side named in the notice. Reload the web app. Check that only one server owns the Bonfire home. If desktop reports incompatible migrations, use the last build that wrote the database or a compatible update.

### Update refused: old service launcher

If the error gives a `bonfire service restart` command, run it on the host including any `--base-dir`, wait for reconnect and retry the app update. Otherwise, for an unverified launcher or database timeout directing you to update manually, follow these steps.

**Manual updates make no automatic database backup.** Work from a terminal outside Bonfire. Stopping the service closes integrated terminals.

1. Identify the home with `bonfire service status`. Check `T3CODE_HOME` in the systemd unit or macOS LaunchAgent, or `--base-dir` in Windows Task Scheduler. Substitute that path throughout.
2. Disconnect all desktop SSH environments for this home until recovery finishes. Stop the service without uninstalling it. Wait for both launcher and server to exit.
   - If you ran `__service-launcher` in the foreground, press `Ctrl-C` in its terminal.
   - Linux: `systemctl --user stop bonfire.service` then check `systemctl --user status bonfire.service` for inactive.
   - macOS: `launchctl bootout gui/$(id -u)/io.github.williamjaackson.bonfire.service` then wait until `launchctl print gui/$(id -u)/io.github.williamjaackson.bonfire.service` reports no service.
   - Windows: disable then end `bonfire-<domain>-<user>` in Task Scheduler. Verify no Bonfire server process for this home remains.
3. Copy the database and any `-wal` and `-shm` files to a **new directory**. Verify all copies before proceeding. Before 0.1.0 use `state.sqlite`. For the default home on Linux or macOS:

   ```sh
   mkdir -m 700 ~/bonfire-backup && cp ~/.bonfire/userdata/statev2.sqlite* ~/bonfire-backup/
   ```

   On Windows use PowerShell:

   ```powershell
   New-Item -ItemType Directory "$HOME\bonfire-backup" -ErrorAction Stop | Out-Null
   Copy-Item "$HOME\.bonfire\userdata\statev2.sqlite*" "$HOME\bonfire-backup\" -ErrorAction Stop
   ```

4. Run the host's update command, typically `bonfire update --yes --base-dir ~/.bonfire`. Use `"$HOME\.bonfire"` in PowerShell. Keep the correct home and add `--channel nightly` for Nightly. Follow database progress in `userdata/logs/boot-service.log`.
5. Check `bonfire service status --base-dir <home>`. If stopped, disabled or missing, run `bonfire service install --base-dir <home>` with the updated CLI. Reconnect SSH once running.

## Recover V1 threads

First launch copies `state.sqlite` to `statev2.sqlite`. Later changes don't sync. Messages carry over, live sessions and checkpoints don't. Repeat key constraints on the next turn.

Bonfire does not have a whole-thread export command. Before a major server update, stop the server and back up your `userdata` directory (`~/.bonfire/userdata` by default, or `<base-dir>/userdata`).

If a migrated transcript is missing, inspect your backup read-only without pointing a server at it:

```sh
sqlite3 -readonly /path/to/recovery-copy/state.sqlite
```

```sql
-- List legacy threads
.headers on
.mode tabs
SELECT thread_id, title, updated_at
FROM projection_threads
ORDER BY updated_at DESC;

-- Print one transcript
SELECT role, text, created_at
FROM projection_thread_messages
WHERE thread_id = '<thread-id>'
  AND role IN ('user', 'assistant')
ORDER BY created_at, message_id;
```
