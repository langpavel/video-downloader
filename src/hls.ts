import { Parser, type Segment, type Manifest } from 'm3u8-parser';
import { createDecipheriv, createHash } from 'node:crypto';
import { renameSync } from 'node:fs';
import { open } from 'node:fs/promises';

const fileExtensionPattern = /\.[^.]+$/;
const reservedFilenamePattern = /^(audio-track|video-track|\.output)$/i;
const invalidFilenamePattern = /^[.]+$|[\\/:*?"<>|\p{Cc}]/u;
const unsupportedEncryptionPattern =
  /#EXT-X-(?:SESSION-)?KEY:.*(?:METHOD=SAMPLE|KEYFORMAT="(?!identity"))/;
const mediaExtensionPattern = /\.(aac|mp3|m4s|mp4|ts)$/i;

export class Failure extends Error {
  constructor(
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}
export function url(raw: string, base?: string) {
  try {
    const u = new URL(raw.trim().replaceAll('\\u0026', '&'), base);
    if (u.protocol === 'http:' || u.protocol === 'https:') return u.href;
  } catch {
    // Invalid URLs and unsupported protocols share the same failure message.
  }
  throw new Failure('Invalid HTTP(S) URL');
}
export function basename(src: string) {
  try {
    return (
      decodeURIComponent(new URL(src).pathname.split('/').pop()!).replace(
        fileExtensionPattern,
        '',
      ) || 'video'
    );
  } catch {
    return 'video';
  }
}
export function valid(name: string) {
  return (
    !!name &&
    !reservedFilenamePattern.test(name) &&
    !invalidFilenamePattern.test(name) &&
    Buffer.byteLength(name) < 210
  );
}
async function request(src: string, range?: Segment['byterange']) {
  const r = await fetch(src, {
    signal: AbortSignal.timeout(60000),
    headers: range
      ? {
          Range: 'bytes=' + range.offset + '-' + (range.offset + range.length - 1),
        }
      : {},
  });
  if (!r.ok || (range && r.status !== 206)) {
    await r.body?.cancel();
    throw new Failure('HTTP ' + r.status + (r.ok ? ' • Expected byte range' : ''), r.status);
  }
  return r;
}
export function parse(text: string) {
  if (!text.trimStart().startsWith('#EXTM3U')) throw new Failure('Invalid HLS playlist');
  if (unsupportedEncryptionPattern.test(text)) throw new Failure('Unsupported encryption');
  const p = new Parser();
  p.push(text);
  p.end();
  if (!p.manifest.segments.length && !p.manifest.playlists?.length)
    throw new Failure('Empty playlist');
  return p.manifest;
}
export async function playlist(src: string) {
  const r = await request(src);
  return { base: r.url || src, m: parse(await r.text()) };
}
export function variants(m: Manifest) {
  return (m.playlists ?? [])
    .map(({ attributes: a, uri }) => {
      const res = a.RESOLUTION,
        rate = a.BANDWIDTH ?? 0;
      const tracks = Object.values(m.mediaGroups?.AUDIO?.[a.AUDIO ?? ''] ?? {});
      return {
        uri,
        audio: (tracks.find((t) => t.default) ?? tracks[0])?.uri,
        height: res?.height ?? 0,
        rate,
        label: [
          res ? res.width + '×' + res.height : 'Stream',
          Math.round(rate / 1000) + ' kbps',
          a.CODECS,
        ]
          .filter(Boolean)
          .join('  '),
      };
    })
    .sort((a, b) => b.height - a.height || b.rate - a.rate);
}
export class Chunk {
  state = 'Pending';
  bytes = 0;
  total = 0;
  error = '';
  constructor(
    public file: string,
    public src: string,
    public range: Segment['byterange'],
    public key: Segment['key'],
    public sequence: number,
  ) {}
}
export function track({ base, m }: { base: string; m: Manifest }, prefix: string, jobs: Chunk[]) {
  if (!m.endList || !m.segments.length) throw new Failure('Expected a finite media playlist');
  const lines = [
    '#EXTM3U',
    '#EXT-X-VERSION:7',
    '#EXT-X-TARGETDURATION:' +
      Math.ceil(m.targetDuration || Math.max(...m.segments.map((s) => s.duration))),
  ];
  let last = '';
  for (const [i, s] of m.segments.entries()) {
    const sequence = (m.mediaSequence ?? 0) + i;
    const key = s.key ? { ...s.key, uri: url(s.key.uri, base) } : undefined;
    if (key && key.method !== 'AES-128') throw new Failure('Unsupported encryption');
    if (s.discontinuity) lines.push('#EXT-X-DISCONTINUITY');
    const id = prefix + String(i + 1).padStart(6, '0');
    if (s.map && JSON.stringify(s.map) !== last) {
      last = JSON.stringify(s.map);
      if (key && !key.iv) throw new Failure('Encrypted initialization requires IV');
      jobs.push(new Chunk(id + '-init.mp4', url(s.map.uri, base), s.map.byterange, key, sequence));
      lines.push('#EXT-X-MAP:URI="chunks/' + id + '-init.mp4"');
    }
    const ext = s.map ? '.m4s' : (s.uri.split('?')[0].match(mediaExtensionPattern)?.[0] ?? '.ts');
    jobs.push(new Chunk(id + ext, url(s.uri, base), s.byterange, key, sequence));
    lines.push('#EXTINF:' + s.duration + ',', 'chunks/' + id + ext);
  }
  return [...lines, '#EXT-X-ENDLIST', ''].join('\n');
}
export function fingerprint(jobs: Chunk[], lists: string[]) {
  const path = (s: string) => new URL(s).origin + new URL(s).pathname;
  return createHash('sha256')
    .update(
      JSON.stringify([
        lists,
        jobs.map((j) => [path(j.src), j.range, j.sequence, j.key && path(j.key.uri), j.key?.iv]),
      ]),
    )
    .digest('hex');
}
export async function download(jobs: Chunk[], dir: string, progress: (n: number) => void) {
  const keys = new Map<string, Promise<ArrayBuffer>>();
  const queue = jobs.filter((j) => j.state !== 'Completed');
  let next = 0,
    failure: Failure | undefined;
  async function worker() {
    while (!failure && next < queue.length) {
      const j = queue[next++];
      j.state = 'Downloading';
      j.error = '';
      j.bytes = j.total = 0;
      try {
        let decipher;
        if (j.key) {
          const { uri, iv } = j.key;
          if (!keys.has(uri))
            keys.set(
              uri,
              request(uri).then((r) => r.arrayBuffer()),
            );
          const vector = Buffer.alloc(16);
          if (iv) iv.forEach((v, i) => vector.writeUInt32BE(v, i * 4));
          else vector.writeBigUInt64BE(BigInt(j.sequence), 8);
          decipher = createDecipheriv('aes-128-cbc', Buffer.from(await keys.get(uri)!), vector);
        }
        const r = await request(j.src, j.range);
        j.total = j.range?.length || Number(r.headers.get('content-length')) || 0;
        const dest = dir + '/chunks/' + j.file;
        const writer = await open(dest + '.part', 'w');
        try {
          for await (const data of r.body!) {
            j.bytes += data.length;
            progress(data.length);
            await writer.writeFile(decipher ? decipher.update(data) : data);
          }
          if (!j.bytes || (j.total && j.total !== j.bytes))
            throw new Failure('Incomplete response');
          if (decipher) await writer.writeFile(decipher.final());
        } finally {
          await writer.close();
        }
        renameSync(dest + '.part', dest);
        j.state = 'Completed';
      } catch (e) {
        const err = e instanceof Failure ? e : new Failure('Transfer, decryption or write failed');
        j.state = 'Failed';
        j.error = err.message;
        if (!failure || err.status === 403) failure = err;
      }
    }
  }
  await Promise.all(Array.from({ length: 6 }, worker));
  if (failure) throw failure;
}
