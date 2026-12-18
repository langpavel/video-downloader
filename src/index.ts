import { render } from 'opentui-svelte';
import App from './App.svelte';
if (process.argv.length > 3) {
  console.error('Usage: video-downloader [playlist-url]');
  process.exit(1);
}
await render(App);
