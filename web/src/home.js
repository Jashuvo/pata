// What shows when no file is open.
import { h, icon, $, ago, ask, toast } from './ui.js';
import { basename, dirname, tidy } from './path.js';
import { recents } from './store.js';
import { run } from './commands.js';

export function home(app) {
  const el = $('#home');
  let lately = null;

  const row = ({ path, title, progress }, when) => h('li', h('button', { type: 'button', title: tidy(path, app.host.home), onclick: e => app.open(path, { newTab: e.metaKey }) },
    h('span.what', h('b', { dir: 'auto' }, title || basename(path)), h('small', tidy(dirname(path), app.host.home) + (title ? ' / ' + basename(path) : ''))),
    progress > 0.02 && progress < 0.98 ? h('span.ring', { style: { '--p': progress }, title: `${Math.round(progress * 100)}% read` }) : null,
    h('time', ago(when))));

  async function draw() {
    if (app.doc) return;
    const list = app.host.kind === 'mac' ? recents().slice(0, 6) : [];
    const found = (lately ?? []).filter(f => !list.some(r => r.path === f.path)).slice(0, 10);
    el.replaceChildren(h('div.home',
      h('h1', list.length ? 'Pick up where you left off' : 'Open something to read'),
      h('div.row.big',
        h('button.primary', { type: 'button', onclick: () => run('open') }, icon('file'), 'Open file'),
        h('button.plain', { type: 'button', onclick: () => run('openFolder') }, icon('folder'), 'Add folder'),
        h('button.plain', { type: 'button', onclick: () => run('welcome') }, icon('eye'), 'See what Pata can do')),
      list.length ? h('ul.reads', list.map(r => row(r, r.opened))) : h('p.lead', app.host.kind === 'mac' ? 'You can also drop a file or a folder anywhere on this window.' : 'You can also drop a file or a folder anywhere on this page. Files stay on this computer.'),
      found.length ? [h('h2', 'Changed lately on this Mac'), h('ul.reads', found.map(f => row(f, f.mtime)))]
        : app.host.recentMarkdown && !lately ? h('button.quiet', { type: 'button', onclick: async e => {
          e.currentTarget.textContent = 'Looking…';
          lately = await app.host.recentMarkdown().catch(() => []);
          if (!lately.length) toast('Spotlight knows of no Markdown files changed in the last three weeks.');
          draw();
        } }, icon('clock', 16), 'Show Markdown files that changed lately on this Mac') : null));
  }
  app.addEventListener('home', draw);
  return { draw };
}

export async function offerDefault(app) {
  if (await app.host.isDefault().catch(() => false)) { toast('Markdown files already open in Pata.'); return; }
  const yes = await ask({
    title: 'Open Markdown files in Pata?',
    body: h('p', 'Double-clicking a .md file in Finder will open it here. This changes a setting on your Mac. To change it back, choose Get Info on any .md file and pick another app under Open with.'),
    buttons: [{ label: 'Not now', value: false }, { label: 'Use Pata', value: true, primary: true }],
  });
  if (!yes) return;
  try { await app.host.makeDefault(); toast('Done. Markdown files now open in Pata.'); } catch { toast('macOS did not make the change. In Finder, use Get Info on a .md file and pick Pata under Open with.', { ms: 9000 }); }
}
