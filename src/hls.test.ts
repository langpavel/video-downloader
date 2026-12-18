import { test, expect } from 'vite-plus/test';
import { url, valid, basename, parse, variants, track, Chunk, fingerprint, download } from './hls';
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

test('signed URL and filename', () => {
  const src = url('https://example.org/My%20lesson.m3u8?a=1\\u0026b=2');
  expect(src.endsWith('?a=1&b=2')).toBe(true);
  expect(basename(src)).toBe('My lesson');
  expect(valid('Lekce č. 2')).toBe(true);
  for (const name of ['..', '../bad', 'a/b', '']) expect(valid(name)).toBe(false);
});
test('four qualities, exclude trick play', () => {
  const m = parse(
    [
      '#EXTM3U',
      ...[240, 360, 540, 720].map(
        (h) => '#EXT-X-STREAM-INF:BANDWIDTH=100000,RESOLUTION=640x' + h + '\n' + h + '.m3u8',
      ),
      '#EXT-X-I-FRAME-STREAM-INF:BANDWIDTH=1000,URI="frames.m3u8"',
    ].join('\n'),
  );
  expect(variants(m).map((v) => v.height)).toEqual([720, 540, 360, 240]);
});
test('local references and matching refreshed signatures', () => {
  function build(token: string) {
    const jobs: Chunk[] = [];
    const m = parse(
      '#EXTM3U\n#EXT-X-TARGETDURATION:5\n#EXTINF:5,\nchunk.ts?token=' + token + '\n#EXT-X-ENDLIST',
    );
    const list = track({ base: 'https://example.org/path/stream.m3u8', m }, '', jobs);
    expect(list).toContain('chunks/000001.ts');
    expect(list).not.toContain('token');
    return fingerprint(jobs, [list]);
  }
  expect(build('old')).toBe(build('new'));
});
for (const code of [403, 404, 429, 500]) {
  test('HTTP ' + code + ' preserves completed chunks', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'hls-test-'));
    mkdirSync(dir + '/chunks');
    let requests = 0;
    const server = createServer((req, res) => {
      if (req.url === '/ok') requests++;
      res.writeHead(req.url === '/bad' ? code : 200).end('media');
    });
    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
      });
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
      const jobs = ['ok', 'bad'].map(
        (file) => new Chunk(file, new URL(file, base).href, undefined, undefined, 0),
      );
      await download(jobs, dir, () => {}).then(
        () => {
          throw new Error('Expected download to fail');
        },
        (error: unknown) => {
          expect(error).toMatchObject({ status: code });
        },
      );
      expect(jobs[0].state).toBe('Completed');
      jobs[1].src = new URL('fresh', base).href;
      await download(jobs, dir, () => {});
      expect(requests).toBe(1);
      expect(jobs[1].state).toBe('Completed');
      expect(readFileSync(join(dir, 'chunks', 'ok'), 'utf8')).toBe('media');
      expect(readFileSync(join(dir, 'chunks', 'bad'), 'utf8')).toBe('media');
    } finally {
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
      rmSync(dir, { recursive: true });
    }
  });
}
