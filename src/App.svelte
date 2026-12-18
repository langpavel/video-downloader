<script lang="ts">
  import { onMount } from 'svelte';
  import { getRenderer, onKeyPress, TerminalDimensions } from 'opentui-svelte';
  import { Session, type Ask } from './session';
  const renderer = getRenderer(),
    screen = new TerminalDimensions(),
    session = new Session();
  type Question = {
    prompt: string;
    choices: string[];
    hint: string;
    resolve: (answer: string) => void;
  };
  let question = $state.raw<Question>(),
    selected = $state(0),
    follow = $state(true),
    offset = $state(0),
    done = $state(false);
  let revision = $state(0);
  const ask: Ask = (prompt, choices = [], hint = '') =>
    new Promise((resolve) => {
      selected = 0;
      question = { prompt, choices, hint, resolve };
      revision++;
    });
  function submit(value: string) {
    const q = question;
    if (!q) return;
    question = undefined;
    q.resolve(value);
  }
  function size(n: number) {
    return n < 1024
      ? n + ' B'
      : n < 1048576
        ? (n / 1024).toFixed(1) + ' KB'
        : (n / 1048576).toFixed(1) + ' MB';
  }
  function clock(n: number) {
    return Number.isFinite(n)
      ? Math.floor(n / 60) + ':' + String(Math.floor(n % 60)).padStart(2, '0')
      : '—';
  }
  function bar(p: number, w: number) {
    const n = Math.round(Math.min(1, p) * w);
    return '█'.repeat(n) + '░'.repeat(w - n);
  }
  const colors: Record<string, string> = {
    Completed: '#74db99',
    Downloading: '#55dafa',
    Failed: '#ff7676',
    Pending: '#8995a8',
    Retrying: '#ffc66d',
  };
  const icons: Record<string, string> = {
    Completed: '✓',
    Downloading: '↓',
    Failed: '✗',
    Pending: '·',
    Retrying: '↻',
  };
  let samples: [number, number][] = [];
  let speed = $state(0);
  const menuHeight = $derived(Math.max(1, Math.min(8, screen.height - 10)));
  const menuStart = $derived(Math.max(0, selected - menuHeight + 1));
  const limit = $derived(
    Math.max(
      0,
      screen.height - 11 - (question ? Math.min(menuHeight, question.choices.length || 1) + 4 : 0),
    ),
  );
  const view = $derived.by(() => {
    const jobs = session.jobs;
    let complete = 0,
      active = 0,
      failed = 0,
      bytes = 0,
      first = -1;
    for (const [i, j] of jobs.entries()) {
      bytes += j.bytes;
      if (j.state === 'Completed') complete++;
      else if (j.state === 'Failed') failed++;
      else if (j.state === 'Downloading') {
        active++;
        if (first < 0) first = i;
      }
    }
    const count = jobs.length,
      p = complete / (count || 1);
    const start = Math.min(
      Math.max(0, count - limit),
      follow ? Math.max(0, (first < 0 ? complete : first) - Math.max(0, limit - 7)) : offset,
    );
    const elapsed = ((session.finished || Date.now()) - session.started) / 1000;
    const narrow = screen.width < 68;
    const rows = jobs.slice(start, start + limit).map((j) => {
      const ratio = j.state === 'Completed' ? 1 : j.total ? j.bytes / j.total : 0;
      const progress =
        j.error ||
        (j.state === 'Downloading' && !j.total
          ? '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[revision % 10] + ' ' + size(j.bytes)
          : bar(ratio, narrow ? 5 : 12) +
            ' ' +
            Math.floor(ratio * 100)
              .toString()
              .padStart(3) +
            '% ' +
            size(j.bytes));
      return {
        color: colors[j.state],
        line: (
          icons[j.state] +
          ' ' +
          j.file.padEnd(narrow ? 12 : 22) +
          ' ' +
          (narrow ? '' : j.state.padEnd(12)) +
          progress
        ).slice(0, screen.width - 4),
      };
    });
    return {
      revision,
      title: session.title,
      status: session.status,
      count,
      complete,
      active,
      failed,
      bytes,
      p,
      start,
      rows,
      elapsed,
    };
  });
  onKeyPress((k) => {
    if (question) {
      const choices = question.choices;
      if (!choices.length) return;
      if (k.name === 'up') selected = (selected + choices.length - 1) % choices.length;
      if (k.name === 'down') selected = (selected + 1) % choices.length;
      if (k.name === 'return') submit(choices[selected]);
      return;
    }
    if (done && k.name === 'return') {
      renderer.destroy();
      return;
    }
    if (k.name === 'f') {
      offset = view.start;
      follow = !follow;
      return;
    }
    const shifts: Record<string, number> = {
      up: -1,
      down: 1,
      pageup: -limit,
      pagedown: limit,
      home: -view.count,
      end: view.count,
    };
    if (Object.hasOwn(shifts, k.name)) {
      offset = Math.max(0, Math.min(view.count - limit, view.start + shifts[k.name]));
      follow = false;
    }
  });
  onMount(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      if (samples.length && samples[0][1] > session.received) samples = [];
      samples.push([now, session.received]);
      while (samples.length > 30) samples.shift();
      speed = ((session.received - samples[0][1]) * 1000) / Math.max(1, now - samples[0][0]);
      revision++;
    }, 100);
    session.run(ask).finally(() => {
      done = true;
      revision++;
      clearInterval(timer);
    });
    return () => {
      clearInterval(timer);
      session.child?.kill();
    };
  });
</script>

<box flexDirection="column" paddingX={1}>
  <text fg="#55dafa" height={1}>{view.title}</text>
  {#if view.count}
    <box border borderColor="#475569" flexDirection="column" paddingX={1}>
      <text fg="#74db99">
        {bar(view.p, Math.max(5, Math.min(50, screen.width - 18)))}
        {(view.p * 100).toFixed(1)}%
      </text>
      <text>
        {view.complete}/{view.count} done {view.active} active {view.failed} failed
        {view.count - view.complete - view.active - view.failed} pending
      </text>
      <text>
        {size(view.bytes)}
        {size(done ? session.received / Math.max(0.001, view.elapsed) : speed)}/s Time {clock(
          view.elapsed,
        )} ETA {clock((view.bytes / view.p - view.bytes) / speed)}
      </text>
    </box>
    <text fg="#a6b5ca">
      CHUNKS {view.start + 1}–{view.start + view.rows.length} / {view.count}
    </text>
    {#each view.rows as row, i (i)}
      <text height={1} fg={row.color}>{row.line}</text>
    {/each}
  {/if}
  {#if question}
    {#key question}
      <box border borderColor="#ffc66d" flexDirection="column" paddingX={1}>
        <text fg="#ffc66d">{question.prompt}</text>
        {#if question.choices.length}
          {#each question.choices.slice(menuStart, menuStart + menuHeight) as choice, i (i)}
            <text height={1} fg={selected === i + menuStart ? '#55dafa' : '#bac6d8'}>
              {selected === i + menuStart ? '❯ ' : '  '}{choice}
            </text>
          {/each}
        {:else}
          <input
            focused
            maxLength={65536}
            placeholder={question.hint || 'Paste URL and press Enter'}
            onSubmit={submit}
          />
        {/if}
      </box>
      <text fg="#8995a8">Enter confirm Ctrl+C exit</text>
    {/key}
  {:else}
    <text fg="#ffc66d">{view.status}</text>
    <text fg="#8995a8">
      ↑↓ Scroll PgUp/PgDn F Follow {follow ? 'ON' : 'OFF'} Ctrl+C Exit
    </text>
  {/if}
</box>
