import { mkdir } from 'node:fs/promises';
import { platform } from 'node:process';

const outfile = `dist-exe/video-downloader${platform === 'win32' ? '.exe' : ''}`;
await mkdir('dist-exe', { recursive: true });

// OpenTUI ships a different native library for each Linux libc.
const report = process.report.getReport() as { header: { glibcVersionRuntime?: string } };
const libc = report.header.glibcVersionRuntime ? 'glibc' : 'musl';

const result = await Bun.build({
  entrypoints: ['dist/index.js'],
  target: 'bun',
  define: platform === 'linux' ? { 'process.env.OPENTUI_LIBC': JSON.stringify(libc) } : {},
  compile: { outfile, autoloadBunfig: false },
});

if (!result.success) throw new AggregateError(result.logs, 'Executable build failed');
console.log(`Built ${outfile}`);
