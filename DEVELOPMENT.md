# Development

## Getting started

Install Node.js 26.10 or later with FFI support, FFmpeg on your PATH, pnpm and [Vite+](https://viteplus.dev/).

```sh
pnpm install
pnpm start
# Or pass one quoted URL
pnpm start 'https://example.org/video/master.m3u8'
```

See [AGENTS.md](AGENTS.md) for project tooling and conventions.

## Checks and tests

```sh
pnpm check
pnpm test
```

The test suite includes parser and local HTTP recovery tests. To verify playback manually, use `ffprobe` on both outputs after disconnecting from the network and compare durations and tracks.

## Changesets

For each release-affecting commit, run `pnpm changeset`, choose the appropriate version bump, and stage the new changeset alongside the changes it describes. Development-only documentation and test changes can be committed without a changeset.

| Command                       | Purpose                                           |
| ----------------------------- | ------------------------------------------------- |
| `pnpm changeset`              | Add a release note and choose a version bump      |
| `pnpm changeset:status`       | Review pending changesets and the next version    |
| `pnpm changeset:version`      | Apply pending changesets and update the changelog |
| `pnpm changeset:publish-plan` | Check which versions are ready to publish         |

The Vite+ pre-commit hook checks for a staged changeset when release files change. If hooks are missing from your checkout, run `vp hooks enable`.

## Build and publish

Review the pending changesets, then apply them and commit the resulting version and changelog changes separately from implementation changes.

```sh
pnpm changeset:status
pnpm changeset:version
```

Run the checks, review the registry publish plan, and inspect the npm package before publishing.

```sh
pnpm check
pnpm test
pnpm changeset:publish-plan
pnpm pack
pnpm publish
```

The build produces `dist/index.js` and runs automatically before packing or publishing. Update [THIRD-PARTY-LICENSES.md](THIRD-PARTY-LICENSES.md) when bundled dependencies change.

## Standalone executable

With [Bun](https://bun.sh/) installed on the build machine, build an executable for the current host.

```sh
pnpm build:exe
```

On Linux and macOS, copy `dist-exe/video-downloader` into a directory on your PATH.

```sh
mkdir -p ~/.local/bin
install -m 755 dist-exe/video-downloader ~/.local/bin/video-downloader
```

On Windows, copy `dist-exe/video-downloader.exe` to a directory on your PATH. The executable embeds Bun and OpenTUI and requires FFmpeg on the destination machine.
