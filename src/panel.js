// SPDX-License-Identifier: MPL-2.0
import { tr } from './strings.js';
import { retryable } from './batch.js';
import { searchURL } from './cnki.js';

const flex = 'display:flex;align-items:center;gap:8px;';
const spread = flex + 'justify-content:space-between;';
const muted = 'opacity:.76;font-size:.94em;';
const line = '1px solid var(--fill-quaternary,GrayText)';
const accent = 'var(--accent-blue,#2866b4)';
const important = 'background:' + accent + ';color:white;border-color:transparent;';
const failed = (r) => !r.change && !['saved', 'skipped', 'valid'].includes(r.status);

export function createPanel(win, mode, actions) {
  const doc = win.document;
  function el(tag, style = '', label = '') {
    const e = doc.createElementNS('http://www.w3.org/1999/xhtml', tag);
    e.style.cssText = style;
    if (label) e.textContent = label;
    return e;
  }
  function button(key, click, primary = false) {
    const b = el(
      'button',
      'font:inherit;cursor:pointer;margin:0;padding:5px 10px;border-radius:6px;' +
        (primary ? important : ''),
      tr(key)
    );
    b.dataset.action = key;
    b.type = 'button';
    b.onclick = click;
    return b;
  }
  const panel = el(
    'section',
    'position:fixed;right:18px;bottom:18px;z-index:2147483640;box-sizing:border-box;display:flex;flex-direction:column;gap:11px;max-width:calc(100vw - 36px);max-height:calc(100vh - 55px);padding:16px;overflow:auto;font:menu;line-height:1.45;font-variant-numeric:tabular-nums;border:' +
      line +
      ';border-radius:13px;background:var(--material-background,Canvas);color:var(--fill-primary,CanvasText);box-shadow:0 8px 32px #0003;'
  );
  panel.id = 'doi-plus-panel';
  panel.setAttribute('role', 'region');
  panel.setAttribute('aria-label', tr('title'));
  (doc.body || doc.documentElement).appendChild(panel);
  let stage = '';
  const heading = el('div', spread);
  const label = el('strong', 'font-size:1.08em;');
  const value = el('span', muted);
  const track = el('progress', 'width:100%;accent-color:' + accent);
  const numbers = el('div', spread);
  const counts = el('span');
  counts.setAttribute('aria-live', 'polite');
  heading.append(label, value);
  numbers.append(counts, button('stop', actions.stop));
  function progress(key, done, total, count) {
    if (key !== stage) {
      stage = key;
      panel.dataset.stage = stage;
      panel.style.width = '410px';
      label.textContent = key === 'scanning' ? tr(mode) : tr(key);
      panel.replaceChildren(heading, track, numbers);
    }
    track.max = total || 1;
    track.value = done;
    value.textContent = Math.floor((100 * done) / (total || 1)) + '%';
    counts.textContent =
      done + ' / ' + total + '　·　' + tr(key === 'scanning' ? 'change' : 'saved') + ' ' + count;
  }

  function review(rows, stopped) {
    stage = 'review';
    panel.dataset.stage = stage;
    panel.style.width = '680px';
    const changes = rows.filter((r) => r.change);
    const pending = rows.filter((r) => retryable.has(r.status));
    const issues = rows.filter(failed);
    const saved = rows.filter((r) => r.status === 'saved').length;
    const head = el('div', spread);
    head.append(
      el('strong', 'font-size:1.12em;', tr(stopped ? 'stopped' : 'review') + ' · ' + tr(mode)),
      button('close', actions.close)
    );
    const toolbar = el('div', flex + 'flex-wrap:wrap;');
    const list = el('div', 'overflow:auto;min-height:88px;max-height:44vh;border-block:' + line + ';');
    const nav = el('div', spread);
    const footer = el('div', flex + 'flex-wrap:wrap;justify-content:flex-end;');
    const apply = button('apply', actions.apply, true);
    let selected = changes.filter((r) => r.selected).length;
    const perPage = 20;
    let page = 0,
      active = changes.length ? 'change' : 'all';
    function count() {
      apply.textContent = tr('apply') + ' (' + selected + ')';
      apply.disabled = !selected;
      apply.style.opacity = selected ? 1 : 0.5;
    }
    function draw() {
      toolbar.replaceChildren();
      const filters = { all: rows, change: changes, failed: issues };
      for (const [k, set] of Object.entries(filters)) {
        const btn = button(
          k,
          () => {
            active = k;
            page = 0;
            draw();
          },
          k === active
        );
        btn.textContent += ' ' + set.length;
        btn.setAttribute('aria-pressed', String(k === active));
        toolbar.append(btn);
      }
      if (saved) toolbar.append(el('strong', 'margin-inline-start:auto;', tr('saved') + ' ' + saved));
      const view = filters[active];
      list.replaceChildren();
      list.scrollTop = 0;
      for (const row of view.slice(page * perPage, (page + 1) * perPage)) {
        const lineItem = el(
          'label',
          flex +
            'padding:9px 3px;border-bottom:' +
            line +
            ';cursor:' +
            (row.change ? 'pointer' : 'default')
        );
        const title = row.w?.title || tr('untitled');
        const check = el('input', 'flex:none;width:16px;height:16px;accent-color:' + accent + ';');
        check.type = 'checkbox';
        check.setAttribute('aria-label', title);
        check.checked = !!row.selected;
        check.disabled = !row.change;
        check.onchange = () => {
          row.selected = check.checked;
          selected += check.checked ? 1 : -1;
          count();
        };
        const body = el('div', 'flex:1;min-width:0;overflow-wrap:anywhere;');
        const name = el(
          'div',
          'white-space:nowrap;text-overflow:ellipsis;overflow:hidden;font-weight:550;',
          title
        );
        name.title = title;
        body.append(name);
        const before = row.w?.doi;
        if (before || row.doi) {
          const d = el('div', 'font-family:monospace;font-size:.94em;margin-top:3px;');
          if (before) d.append(el('span', muted, before));
          if (row.doi && row.doi !== before) d.append(el('strong', '', (before ? ' → ' : '') + row.doi));
          body.append(d);
        }
        if (row.tags)
          body.append(
            el(
              'div',
              muted,
              [...row.tags.remove.map((t) => '− ' + t), row.tags.add ? '＋ ' + row.tags.add : '']
                .filter(Boolean)
                .join(' · ')
            )
          );
        const status = el(
          'div',
          'flex:none;max-width:30%;text-align:end;' +
            (failed(row) ? 'color:var(--fill-primary,CanvasText);font-weight:600;' : ''),
          tr(row.status)
        );
        if (row.source) status.append(el('div', muted, row.source));
        lineItem.append(check, body, status);
        list.append(lineItem);
      }
      if (!view.length) list.append(el('div', 'padding:24px;text-align:center;', tr('none')));
      nav.replaceChildren();
      const select = el('div', flex);
      if (changes.length) {
        select.append(
          button(selected === changes.length ? 'clear' : 'select', () => {
            const all = selected !== changes.length;
            for (const r of changes) r.selected = all;
            selected = all ? changes.length : 0;
            draw();
          })
        );
      }
      nav.append(select);
      if (view.length > perPage) {
        const pager = el('div', flex);
        const prev = button('previous', () => {
          page--;
          draw();
        });
        const next = button('next', () => {
          page++;
          draw();
        });
        prev.disabled = page === 0;
        next.disabled = (page + 1) * perPage >= view.length;
        pager.append(prev, el('span', '', page + 1 + ' / ' + Math.ceil(view.length / perPage)), next);
        nav.append(pager);
      }
      count();
    }
    draw();
    const blocked = pending.find((r) => r.status === 'blocked' || r.status === 'page');
    if (blocked)
      footer.append(
        button('access', () => Zotero.openInViewer(blocked.w.link || searchURL(blocked.w.title)))
      );
    if (pending.length) {
      const retry = button('retry', () => actions.retry(pending));
      retry.textContent += ' (' + pending.length + ')';
      footer.append(retry);
    }
    if (changes.length) footer.append(apply);
    panel.replaceChildren(head, toolbar, list, nav);
    if (changes.length) panel.append(el('div', muted, tr('note')));
    if (footer.childElementCount) panel.append(footer);
  }
  return { progress, review, remove: () => panel.remove() };
}
