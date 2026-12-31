// SPDX-License-Identifier: MPL-2.0
// DOI Manager, originally by Brenton M. Wiernik. Modernized for Zotero 8+.
import { editable, scan, writeChanges } from './src/batch.js';
import { services, cancellation } from './src/network.js';
import { createPanel } from './src/panel.js';
import { indexExport } from './src/refworks.js';
import { tr } from './src/strings.js';

let active, menuID, observerID, paneID, timer, stopped;
const queue = new Set();
const pref = (key) => Zotero.Prefs.get('extensions.doiplus.' + key, true);

function settings() {
  const tags = Object.fromEntries(
    ['format', 'missing', 'ambiguous'].map((key) => [key, String(pref('tag_' + key) || '').trim()])
  );
  return {
    cnki: pref('cnki'),
    search: pref('search'),
    tags: Object.values(tags).some(Boolean) ? tags : null,
  };
}

function close(job) {
  job.token?.cancel();
  job.panel?.remove();
  if (active === job) active = null;
  if (!stopped && queue.size) schedule();
}

async function execute(job, operation, subset) {
  if (job.busy || active !== job) return;
  job.busy = true;
  const token = (job.token = cancellation());
  const progress = (...args) => {
    if (active === job) job.panel?.progress(...args);
  };
  try {
    if (operation === 'scan') {
      const items = subset ? subset.map((r) => r.item) : job.items;
      progress('scanning', 0, items.length, 0);
      const results = await scan(items, job.mode, services(token), job.options, token, (n, changes) =>
        progress('scanning', n, items.length, changes)
      );
      if (subset) {
        const replace = new Map(subset.map((old, i) => [old, results[i]]));
        job.rows = job.rows.map((r) => replace.get(r) || r);
      } else job.rows = results;
    }
    if (operation === 'apply' || job.auto) {
      const total = job.rows.filter((r) => r.selected).length;
      progress('writing', 0, total, 0);
      await writeChanges(job.rows, token, (n, saved) => progress('writing', n, total, saved));
    }
    if (active === job) job.panel?.review(job.rows, token.cancelled);
  } catch {
    Zotero.debug('DOI Manager Plus: batch interrupted');
    if (!job.auto && active === job) {
      close(job);
      Services.prompt.alert(job.win, tr('title'), tr('error'));
    }
  } finally {
    job.busy = false;
    if (job.auto) close(job);
  }
}

function run(win, items, mode, auto = false) {
  if (active || stopped || !items.length) return;
  const job = { win, items: [...new Set(items)], mode, auto, options: settings() };
  if (mode === 'refworks') {
    try {
      job.options = { match: indexExport(Zotero.Utilities.Internal.getClipboard('text/plain')) };
    } catch {
      Services.prompt.alert(win, tr('title'), tr('exportHelp'));
      return;
    }
  }
  if (!auto)
    job.panel = createPanel(win, mode, {
      stop: () => job.token.cancel(),
      close: () => close(job),
      apply: () => execute(job, 'apply'),
      retry: (rows) => execute(job, 'scan', rows),
    });
  active = job;
  return execute(job, 'scan');
}

function registerMenu(pluginID) {
  const command = (mode) => ({
    menuType: 'menuitem',
    onShowing(_, ctx) {
      ctx.menuElem.setAttribute('label', tr(mode));
      if (mode === 'stop') ctx.setVisible(!!active?.busy);
      ctx.setEnabled(mode === 'stop' ? !!active?.busy : !active);
    },
    onCommand(_, ctx) {
      if (mode === 'stop') return active?.token.cancel();
      const win = ctx.menuElem.ownerDocument?.defaultView || Zotero.getMainWindow();
      void run(win, ctx.items, mode);
    },
  });
  return Zotero.MenuManager.registerMenu({
    menuID: 'doiplus',
    pluginID,
    target: 'main/library/item',
    menus: [
      {
        menuType: 'submenu',
        onShowing(_, ctx) {
          ctx.menuElem.setAttribute('label', tr('title'));
          ctx.setVisible(ctx.items.some(editable));
        },
        menus: [
          command('fill'),
          command('cnki'),
          { menuType: 'separator' },
          command('check'),
          command('long'),
          command('short'),
          { menuType: 'separator' },
          command('refworks'),
          command('stop'),
        ],
      },
    ],
  });
}

// Debounce imports and never start a background batch during manual review.
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (stopped || active) return;
    const mode = pref('autoretrieve');
    const ids = [...queue];
    queue.clear();
    if (!['fill', 'short', 'long', 'check'].includes(mode)) return;
    const items = Zotero.Items.get(ids).filter(
      (item) => item?.libraryID === Zotero.Libraries.userLibraryID && editable(item)
    );
    void run(null, items, mode, true);
  }, 3000);
}

export async function start({ id }) {
  stopped = false;
  menuID = registerMenu(id);
  if (!menuID) throw Error('DOI Manager Plus: could not register menu');
  paneID = await Zotero.PreferencePanes.register({
    pluginID: id,
    src: 'content/options.xhtml',
    image: 'skin/icon.png',
    label: tr('title'),
  });
  observerID = Zotero.Notifier.registerObserver(
    {
      notify(event, type, ids) {
        if (event !== 'add' || pref('autoretrieve') === 'none') return;
        for (const id of ids) queue.add(id);
        schedule();
      },
    },
    ['item']
  );
}
export function detach(win) {
  if (active?.win === win && win) close(active);
}
export function stop() {
  stopped = true;
  if (active) close(active);
  clearTimeout(timer);
  queue.clear();
  if (observerID) Zotero.Notifier.unregisterObserver(observerID);
  if (menuID) Zotero.MenuManager.unregisterMenu(menuID);
  if (paneID) Zotero.PreferencePanes.unregister(paneID);
}
