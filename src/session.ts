import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  unlinkSync,
  statSync,
} from 'node:fs';
import { spawn, type ChildProcess } from 'node:child_process';
import {
  Chunk,
  Failure,
  basename,
  valid,
  url,
  playlist,
  variants,
  track,
  fingerprint,
  download,
} from './hls';

export type Ask = (prompt: string, choices?: string[], hint?: string) => Promise<string>;
export class Session {
  jobs: Chunk[] = [];
  title = 'Video downloader';
  status = '';
  started = 0;
  finished = 0;
  received = 0;
  child?: ChildProcess;
  async run(ask: Ask) {
    let src = process.argv[2] || '',
      name = '',
      quality = '',
      active = '';
    const exit = () => {
      process.exitCode = 1;
      this.status = 'Stopped • Enter to exit';
    };
    for (;;) {
      try {
        if (!src) src = await ask('Playlist URL');
        src = url(src);
        this.status = 'Loading playlist…';
        const root = await playlist(src);
        const fallback = basename(src);
        async function filename(message: string) {
          for (;;) {
            const value =
              (await ask(message, [], valid(fallback) ? fallback : 'video')).trim() ||
              (valid(fallback) ? fallback : 'video');
            if (valid(value)) return value;
            message = 'Invalid filename • enter a filename without extension';
          }
        }
        name ||= await filename('Output filename without extension');
        const options = variants(root.m);
        let video = root,
          audio: string | undefined;
        if (options.length) {
          if (!options.some((o) => o.label === quality))
            quality = await ask(
              'Select stream',
              options.map((o) => o.label),
            );
          const selected = options.find((o) => o.label === quality)!;
          video = await playlist(url(selected.uri, root.base));
          if (selected.audio) audio = url(selected.audio, root.base);
        } else quality = 'Media playlist';
        const jobs: Chunk[] = [];
        const lists = [track(video, '', jobs)];
        if (audio) lists.push(track(await playlist(audio), 'audio-', jobs));
        const id = fingerprint(jobs, lists);
        let dir = '',
          marker = '';
        for (;;) {
          dir = 'downloads/' + name;
          marker = dir + '/.progress';
          if (!existsSync(dir)) break;
          if (existsSync(marker) && readFileSync(marker, 'utf8') === id) {
            if (
              active === marker ||
              (await ask('Resume ' + name + '?', ['Resume', 'Choose another filename'])) ===
                'Resume'
            )
              break;
          }
          name = await filename('Choose a different filename • existing files preserved');
        }
        mkdirSync(dir + '/chunks', { recursive: true });
        writeFileSync(marker, id);
        active = marker;
        for (const j of jobs) {
          const file = dir + '/chunks/' + j.file;
          if (existsSync(file) && statSync(file).size) {
            j.bytes = j.total = statSync(file).size;
            j.state = 'Completed';
          }
        }
        this.title = name + '.mp4  •  ' + quality;
        this.jobs = jobs;
        this.started = Date.now();
        this.received = 0;
        this.finished = 0;
        const local = name + '.m3u8';
        for (;;) {
          this.status = 'Downloading';
          try {
            await download(jobs, dir, (n) => (this.received += n));
            break;
          } catch (e) {
            if (e instanceof Failure && e.status === 403) throw e;
            const choice = await ask((e as Error).message, ['Retry', 'Provide new URL', 'Exit']);
            if (choice === 'Exit') return exit();
            if (choice === 'Provide new URL') {
              src = '';
              break;
            }
            for (const j of jobs) if (j.state === 'Failed') j.state = 'Retrying';
          }
        }
        if (!src) continue;
        this.finished = Date.now();
        this.status = 'Creating offline playlist and MP4…';
        if (audio) {
          writeFileSync(dir + '/video-track.m3u8', lists[0]);
          writeFileSync(dir + '/audio-track.m3u8', lists[1]);
          writeFileSync(
            dir + '/' + local,
            '#EXTM3U\n#EXT-X-MEDIA:TYPE=AUDIO,GROUP-ID="sound",NAME="Audio",DEFAULT=YES,AUTOSELECT=YES,URI="audio-track.m3u8"\n#EXT-X-STREAM-INF:BANDWIDTH=' +
              (options.find((o) => o.label === quality)?.rate || 1000000) +
              ',AUDIO="sound"\nvideo-track.m3u8\n',
          );
        } else writeFileSync(dir + '/' + local, lists[0]);
        const input = (file: string) => ['-protocol_whitelist', 'file', '-i', './' + file];
        this.child = spawn(
          'ffmpeg',
          [
            '-nostdin',
            '-v',
            'error',
            '-y',
            ...input(audio ? 'video-track.m3u8' : local),
            ...(audio ? input('audio-track.m3u8') : []),
            '-map',
            '0:v:0?',
            '-map',
            audio ? '1:a:0' : '0:a:0?',
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            '.output.mp4',
          ],
          { cwd: dir, stdio: 'ignore' },
        );
        const child = this.child;
        const code = await new Promise<number | null>((resolve, reject) => {
          child.once('error', reject);
          child.once('close', resolve);
        }).catch(() => null);
        this.child = undefined;
        if (code !== 0) throw new Failure('FFmpeg failed • offline playlist saved');
        renameSync(dir + '/.output.mp4', dir + '/' + name + '.mp4');
        unlinkSync(marker);
        this.status =
          '✓ ' + dir + '/' + name + '.mp4\n✓ ' + dir + '/' + local + '  •  Enter to exit';
        return;
      } catch (e) {
        const err = e instanceof Failure ? e : new Failure('Network, playlist or local file error');
        if (err.status === 403) {
          src = await ask('HTTP 403 • Enter a fresh playlist URL');
          continue;
        }
        const choice = await ask(err.message, ['Retry', 'Provide new URL', 'Exit']);
        if (choice === 'Exit') return exit();
        if (choice === 'Provide new URL' || err.message.startsWith('Invalid HTTP')) src = '';
      }
    }
  }
}
