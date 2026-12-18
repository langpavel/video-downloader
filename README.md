# HLS video downloader

Save videos delivered over HTTP Live Streaming (HLS) for offline viewing, right from your terminal. Drop in an M3U8 playlist URL, pick a video quality, and watch the download progress in an interactive interface. The downloader also creates an MP4 with FFmpeg without re-encoding the video.

## Getting started

You'll need [Node.js](https://nodejs.org/) 26.10 or later (with FFI support), [FFmpeg](https://ffmpeg.org/) on your PATH, and a terminal at least 80 columns wide and 24 rows tall.

Run the downloader directly with npx.

```sh
npx @langpavel/video-downloader
```

You can also pass a playlist URL on the command line.

```sh
npx @langpavel/video-downloader 'https://example.org/video/master.m3u8'
```

If you use the downloader regularly, install it globally.

```sh
npm install -g @langpavel/video-downloader
video-downloader
```

## Download a video

1. Paste the complete URL of a master or media M3U8 playlist. Signed or temporary links work too. Use the interactive prompt to keep them out of your shell history. Literal `\u0026` separators are accepted.
2. Press Enter to accept the suggested filename, or enter your own name without an extension.
3. If several video qualities are available, choose one with the arrow keys and press Enter.
4. Sit back and watch up to six chunks download in parallel.

| Key                                    | Action                     |
| -------------------------------------- | -------------------------- |
| ↑ / ↓, Page Up / Page Down, Home / End | Scroll through the chunks  |
| F                                      | Toggle automatic scrolling |
| Ctrl+C                                 | Quit                       |

If a download is interrupted, launch the downloader again, choose the same name and quality, and select **Resume** when offered. Completed chunks are reused. If your link expires, an HTTP 403 response lets you enter a fresh playlist URL. Other failures offer Retry, Provide new URL or Exit. Use replacement links for the same recording, since matching ignores URL query parameters.

## Your downloaded files

After a successful download, you'll find everything in `downloads/<name>/`.

- An MP4 ready to play in your usual video player.
- An offline M3U8 playlist and its media chunks. Keep these together for offline HLS playback.

Allow enough disk space for both copies. If FFmpeg cannot assemble the MP4, you can still use the offline playlist.

The downloader supports finite HLS playlists, including separate audio tracks, byte ranges, initialization segments and standard AES-128 encryption with accessible keys. Encrypted segments are decrypted locally. Live streams and DRM-protected media are unsupported. MP4 creation uses stream copy, so the video and audio codecs must be compatible with MP4.

## Contributing

Want to build the downloader from source, run tests, or create a standalone executable? See the [development guide](https://github.com/langpavel/video-downloader/blob/main/DEVELOPMENT.md).

## Thanks

This project owes a lot to the wonderful people behind [OpenTUI](https://github.com/anomalyco/opentui) and [Svelte](https://svelte.dev/). Thank you for making it so enjoyable to build terminal interfaces with components!

A special thank-you to [Paolo Ricciuti](https://github.com/paoloricciuti) for creating [opentui-svelte](https://github.com/paoloricciuti/opentui-svelte) and bringing Svelte to the terminal. This project wouldn't be the same without it.

Thanks also to the authors and contributors of FFmpeg, m3u8-parser, and the other open-source projects that make this tool possible.

## License and third-party licenses

This project is released under the [MIT license](https://github.com/langpavel/video-downloader/blob/main/LICENSE).

The distributed CLI bundles Svelte, opentui-svelte, esm-env, @babel/runtime, @videojs/vhs-utils and global under MIT, and m3u8-parser under Apache-2.0. OpenTUI is installed as a runtime dependency under MIT.

See [THIRD-PARTY-LICENSES.md](https://github.com/langpavel/video-downloader/blob/main/THIRD-PARTY-LICENSES.md) for the corresponding notices and license texts, also shipped with the npm package.
