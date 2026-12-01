<p align="center">
  <img src="./assets/prod/logo.svg" width="80" height="80" alt="Bonfire logo" />
</p>

<h1 align="center">Bonfire</h1>

<p align="center">One interface for the coding agents on your machine.</p>

> [!IMPORTANT]
> Bonfire is an unofficial fork based on the T3 Code source code. It is not affiliated with, endorsed by, or maintained by T3 Tools, Inc. The official app is at [t3.codes](https://t3.codes).

Bonfire runs coding agents on your computer and lets you control them from a desktop app, a browser, or your phone. It works with Claude Code, Codex, Cursor, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent that is installed and signed in on that computer.

## How Bonfire differs from upstream

- **Its own identity.** Bonfire installs beside T3 Code and shares nothing with it: the home directory is `~/.bonfire`, the command is `bonfire`, the application ID is `io.github.williamjaackson.bonfire`, and links use `bonfire://`.
- **No hosted services.** Telemetry, Bonfire Connect (the relay and sign-in), the hosted web app and update feeds are off until you point them at services of your own. [`.env.example`](./.env.example) lists the variables.
- **No published builds.** There are no installers, npm package or store listings. You build it from source.

## Run it

Install [Vite+](https://viteplus.dev/guide/), then from the repository root:

```sh
vp i
vp run dev            # server and web app; open the pairing URL it prints
vp run dev:desktop    # desktop app
```

`vp run dist:desktop:dmg` (or `:linux`, `:win`) writes an unsigned desktop build to `release/`. [Development](./docs/operations/00_development.md) covers the rest, and [apps/mobile/README.md](./apps/mobile/README.md) covers the mobile app.

## Staying in sync with upstream

[Forklift](https://github.com/williamjaackson/forklift) merges `pingdotgg/t3code` into `main`. [`forklift.yaml`](./forklift.yaml) holds the rules: which files are Bonfire's own, which of upstream's names are rewritten in new code, and what the merge must pass before it lands.

- `forklift check` reports any upstream name the rules forbid, and `forklift check --fix` rewrites them.
- `node scripts/i18n-rekey.ts` moves translations to their new keys after a rename changes English text.

## Documentation

[User guides](./docs/user/README.md) cover installing, providers, remote access and settings. They are upstream's guides with Bonfire's names, so a few still describe hosted features Bonfire does not run.

## License

The source code is under the [MIT License](./LICENSE). T3 Code, T3 Connect, T3 Tools and their logos are trademarks of T3 Tools, Inc.; see [TRADEMARK.md](./TRADEMARK.md).
