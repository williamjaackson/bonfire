# Release Runbook

Bonfire publishes its own builds to this repository's GitHub Releases from `.github/workflows/release.yml`, which calls `release-desktop.yml` once per desktop target. Both files are Bonfire's: `forklift.yaml` lists them under `ours`, so an upstream sync never replaces them. They reuse upstream's release scripts under `scripts/` and `.github/scripts/`, which is why they keep upstream's file names.

A release is GitHub Releases only. There is no npm package, hosted web app, package-manager listing or mobile build, and no tests run before a release: the launch checks on macOS arm64 and Linux x64 are the gate.

## Channels and triggers

- **Nightly** (scheduled daily, or dispatch `channel=nightly` on `main`): a scheduled run publishes only when `main` has commits the last nightly lacks. Publishes a GitHub prerelease that the `nightly` update track follows.
  - Pause or resume scheduled nightlies: `gh variable set PAUSE_NIGHTLY -b true` / `gh variable delete PAUSE_NIGHTLY`.
- **Stable** (dispatch `channel=stable` on `main`): builds the commit of the **latest published nightly**, not `main` HEAD, under the version that nightly previewed unless `version` overrides it. Stable never ships a commit nightly users have not run, so the first stable needs a nightly first.
- **Preview** (dispatch `channel=preview` on any branch, the default): runs the whole pipeline into a **draft** release with no update feed. Use it to test a change to the pipeline. **Never publish a preview draft**: a published preview has a tag, and tags are how versions are counted (below).

## Versions come from tags

Bonfire never commits a version bump. Upstream bumps the same `version` lines on its own releases, so a bump here would conflict on every sync. Instead, `Resolve release version` takes the higher of `apps/desktop/package.json` and the newest stable tag, and a nightly is one patch above that: after `v0.1.14` ships, nightlies are `0.1.15-nightly.<date>.<run>` whatever `package.json` says.

Two things follow:

- **Never push upstream's `v*` tags to this repository.** They would be counted as Bonfire releases.
- A stable tag is the only record of a stable version. Deleting one moves nightly versions backwards, and installs do not update to a lower version.

## Invariants

- **All six targets or none.** The updater reads one manifest per platform that names both architectures, and `scripts/merge-release-update-manifests.ts` refuses a release where one is missing.
- **Every Mac build is signed by the same Apple team.** macOS installs an update only when it satisfies the running app's code signature, so an unsigned or differently signed release strands every Mac on the version before it. The Mac jobs fail a nightly or stable run when the signing secrets are missing; only previews may build unsigned.
- **A release is a draft until every asset is attached.** Desktop apps update connected servers from the release's CLI archives and `SHA256SUMS` as soon as they see it.
- **`engines.node` in the root `package.json` stays exact.** The standalone CLI embeds that Node, and a mismatch fails the build. There is no macOS x64 CLI archive: Node single-executables do not run there.
- **`scripts/fixtures/desktop-launch` is an old database on purpose.** The launch check proves a packaged build migrates it forward. Do not regenerate it on schema changes.
- **Windows builds are unsigned.** SmartScreen warns on first install; updates are not affected.

## Update feed

A nightly install finds the newest nightly through `nightly.json` on the `update-feed` release, which the `update_feed` job rewrites after every nightly and on every scheduled run. **Never delete the `update-feed` release.**

To pull a bad nightly: delete its release and tag, then run `gh release delete-asset update-feed nightly.json`. Installs fall back to GitHub's release list until the next scheduled run rewrites the pointer.

## Windows payload topology and update validation

Windows packages the bundled server and its unpacked native modules in `resources/server.asar` (+ `server.asar.unpacked`) and embeds the matching-architecture Linux CLI archive as `resources/wsl-runtime.tar.gz` + SHA-256 sidecar (passed via `--wsl-runtime`). Avoid whole-package smart unpacking (keeps unpacked file counts and NSIS differential blockmaps bounded). `scripts/build-desktop-artifact.ts` enforces all structural, native-load, and WSL archive checks at build time.

## One-time setup

The repository must be public: installs download release files without credentials, and the packaging job checks the source out without a token.

### Apple signing and notarization (macOS)

Repository secrets:

| Secret                                 | Value                                                              |
| -------------------------------------- | ------------------------------------------------------------------ |
| `CSC_LINK`                             | The Developer ID Application certificate and key, a base64 `.p12`. |
| `CSC_KEY_PASSWORD`                     | The `.p12` export password.                                        |
| `APPLE_API_KEY`                        | An App Store Connect API key, the raw `.p8` text.                  |
| `APPLE_API_KEY_ID`, `APPLE_API_ISSUER` | That key's ID and issuer ID.                                       |

```sh
base64 -i DeveloperID.p12 | gh secret set CSC_LINK
gh secret set CSC_KEY_PASSWORD
gh secret set APPLE_API_KEY < AuthKey_XXXXXXXXXX.p8
gh secret set APPLE_API_KEY_ID
gh secret set APPLE_API_ISSUER
```

Put Apple's Developer ID G2 intermediate certificate in the `.p12` beside the certificate and key. The CLI signing step looks for a valid identity in a fresh keychain, and without the intermediate that depends on what the runner image has installed.

Bonfire signs without a provisioning profile, so in-app browser passkeys stay off. Setting `T3CODE_MACOS_PROVISIONING_PROFILE` for a build turns upstream's passkey signing back on, which also needs `T3CODE_APPLE_TEAM_ID` and a passkey domain ([Connect setup](./02_connect-setup.md#desktop-passkeys)).

## Bonfire Connect relay

Bonfire deploys no relay. These apply to one you run yourself from `infra/relay`.

### Managed tunnel cleanup rollout

`RELAY_TUNNEL_CLEANUP_MODE` and `RELAY_LEGACY_TUNNEL_CLEANUP_MODE` accept `off` (default), `dry-run`, or `enabled` and take effect on the next relay deploy. Monitor `relay.managed_endpoint_reaper.sweep` spans. To stop cleanup during an incident, set the mode to `off` and redeploy the relay.

## Cutting a stable release

1. Run the latest nightly: the desktop app launches, and a connected server updates to it.
2. Dispatch **Release** on `main` with `channel=stable`, leaving `version` blank.
3. Check that `Resolve release commit` names that nightly, then that the release is marked latest and a Stable install offers it.
