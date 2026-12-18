# HLS video downloader

An interactive terminal tool for downloading video delivered over HTTP Live Streaming (HLS). HLS uses M3U8 playlists to describe media segments served over HTTP. A master playlist can offer multiple video qualities and separate audio tracks.

The downloader saves a selected stream for offline HLS playback and uses FFmpeg to assemble an MP4 without re-encoding.

Requires Node.js 26.10 or later (with FFI support) and FFmpeg on PATH. Use a terminal with at least 80 columns and 24 rows.

Once the CLI is published to npm, run it with:

```sh
npx @langpavel/video-downloader
# Or pass one quoted URL
npx @langpavel/video-downloader 'https://example.org/video/master.m3u8'
```

For development, install pnpm and Vite+:

```sh
pnpm install
pnpm start
# Or pass one quoted URL
pnpm start 'https://example.org/video/master.m3u8'
```

Prefer the interactive prompt for signed links to keep them out of shell history. Paste the complete URL of a master or media M3U8 playlist. Literal `\u0026` separators are accepted. Press Enter to accept the playlist basename or enter a name without an extension. When the playlist offers multiple streams, choose a quality with ↑/↓ and Enter.

Up to six parallel downloads update the chunk list. Scroll with ↑/↓, Page Up/Down, Home or End. F toggles following. Ctrl+C quits. An HTTP 403 asks for a fresh playlist URL. Other failures offer Retry, Provide new URL or Exit. After restarting, choose the same name and quality, then select Resume when offered for a matching download. Only completed files are reused. Matching ignores URL query parameters, so use replacement links for the same recording only.

After a successful download, the folder `downloads/<name>/` contains the MP4, offline M3U8 and chunks. Keep the folder together for offline HLS playback. Allow space for both copies. Supported finite media playlists include streams with separate audio tracks, byte ranges, initialization segments and standard AES-128 encryption with accessible keys. Encrypted segments are decrypted locally. Live playlists and DRM are unsupported. MP4 creation uses stream copy and requires compatible codecs. The offline playlist survives remux failures.

Static checks use `pnpm check`. Run `pnpm test` for parser and local HTTP recovery tests. To verify playback manually, use ffprobe on both outputs after disconnecting from the network and compare durations and tracks.

## Build and publish

Build the Node.js CLI with Vite+ and inspect the npm package before publishing:

```sh
pnpm build
pnpm pack
pnpm publish --access public
```

The build produces `dist/index.js` and runs automatically before packing or publishing. Once published, you can also install the CLI globally:

```sh
npm install -g @langpavel/video-downloader
video-downloader 'https://example.org/video/master.m3u8'
```

## Standalone executable

With Bun installed on the build machine, build an executable for the current host:

```sh
pnpm build:exe
```

On Linux and macOS, copy `dist-exe/video-downloader` into a directory on your PATH, for example:

```sh
mkdir -p ~/.local/bin
install -m 755 dist-exe/video-downloader ~/.local/bin/video-downloader
```

On Windows, copy `dist-exe/video-downloader.exe` to a directory on your PATH. The executable embeds Bun and OpenTUI and requires FFmpeg on the destination machine.
