// SPDX-License-Identifier: MPL-2.0
import { clean, isShort, localHints, norm } from './doi.js';
import { detailURL } from './cnki.js';

export const retryable = new Set(['service', 'limited', 'blocked', 'page', 'cancelled', 'save']);
export function editable(item) {
  return !!(
    item?.id &&
    !item.deleted &&
    !item.isFeedItem &&
    item.isRegularItem() &&
    item.isEditable() &&
    Zotero.ItemFields.isValidForType(Zotero.ItemFields.getID('DOI'), item.itemTypeID)
  );
}

export function describe(item) {
  const field = (name) => String(item.getField(name) || '');
  const primary = item.getCreators().find((c) => c.creatorTypeID === 1) || item.getCreators()[0];
  const last = primary?.lastName || '',
    first = primary?.firstName || '';
  const author = /\p{Script=Han}/u.test(last + first) ? last + first : last;
  const url = field('url'),
    extra = field('extra'),
    title = field('title').trim(),
    lang = field('language');
  const link = detailURL(url, extra);
  return {
    id: item.id,
    key: item.key,
    library: item.libraryID,
    doi: field('DOI'),
    title,
    author,
    url,
    extra,
    link,
    year: field('date').match(/(?:1[5-9]|20)\d{2}/)?.[0] || '',
    venue:
      field('publicationTitle') ||
      field('proceedingsTitle') ||
      field('university') ||
      field('bookTitle'),
    chinese:
      !!link ||
      /cnki|中国知网/i.test(field('libraryCatalog')) ||
      /^(zh|chi|中文)/i.test(lang) ||
      (!/^(ja|ko)/i.test(lang) &&
        /\p{Script=Han}/u.test(title) &&
        !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(title)),
  };
}

export async function resolve(w, mode, api, options = {}) {
  const existing = w.doi.trim();
  if (existing && ['fill', 'cnki', 'refworks'].includes(mode)) return { status: 'skipped' };
  if (mode === 'refworks') return options.match(w);
  if (!existing && mode === 'check') return { status: 'skipped' };
  let candidate = clean(existing),
    source = 'DOI.org';
  if (existing && !candidate) return { status: 'format' };
  if (!existing) {
    const hint = localHints(w);
    if (hint) {
      ({ doi: candidate, source } = hint);
      if (mode === 'cnki' && !w.link && !/\.cnki\./i.test(candidate)) return { status: 'skipped' };
    } else {
      if (!norm(w.title) || w.title.length > 500) return { status: 'insufficient' };
      const useCNKI = mode === 'cnki' || (w.chinese && options.cnki !== false);
      if (mode === 'cnki' && !w.link && options.search === false) return { status: 'disabled' };
      if (useCNKI && (w.link || options.search !== false)) {
        source = 'CNKI';
        candidate = await api.cnki(w);
      }
      if (!candidate && mode !== 'cnki' && (!w.link || !useCNKI)) {
        source = 'Crossref';
        candidate = await api.crossref(w);
      }
      if (!candidate) return { status: 'missing', source };
    }
  }
  const long = await api.handle(candidate);
  if (!long) {
    // Unresolved registrations, notably newly published CNKI records, are not
    // proof that an identifier is invalid. Do not tag or replace them.
    return { status: 'unresolved', source };
  }
  let doi = isShort(candidate) ? long : candidate;
  if (mode === 'short') {
    doi = isShort(candidate) ? candidate.toLowerCase() : await api.shorten(doi);
    source = 'shortDOI.org';
  }
  return { status: w.doi === doi ? 'valid' : 'change', doi, source };
}

function planTags(item, status, tags) {
  if (!tags || !['change', 'valid', 'format', 'ambiguous', 'missing'].includes(status)) return;
  const before = item.getTags();
  const managed = Object.values(tags).filter(Boolean);
  const target = tags[status];
  const remove = before
    .filter((t) => t.type === 1 && managed.includes(t.tag) && t.tag !== target)
    .map((t) => t.tag);
  const add = target && !before.some((t) => t.tag === target) ? target : '';
  if (remove.length || add) return { before, remove, add };
}

export async function inspect(item, mode, api, options) {
  let w;
  try {
    if (!editable(item)) return { item, status: 'skipped' };
    w = describe(item);
    let result;
    try {
      result = await resolve(w, mode, api, options);
    } catch (e) {
      const status = e.message;
      result = {
        status: retryable.has(status) || ['ambiguous', 'mismatch'].includes(status) ? status : 'service',
      };
    }
    const tags = planTags(item, result.status, options.tags);
    const change = result.status === 'change' || !!tags;
    return { item, w, ...result, tags, change, selected: change };
  } catch {
    return { item, w, status: 'read' };
  }
}

export async function scan(items, mode, api, options, token, progress) {
  const rows = new Array(items.length);
  let cursor = 0,
    completed = 0,
    changes = 0;
  async function worker() {
    while (!token.cancelled && cursor < items.length) {
      const index = cursor++;
      const row = await inspect(items[index], mode, api, options);
      if (token.cancelled) break;
      rows[index] = row;
      if (row.change) changes++;
      progress(++completed, changes, row);
      if (completed % 40 === 0) await Zotero.Promise.delay(15);
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, items.length) }, worker));
  return items.map((item, i) => rows[i] || { item, status: 'cancelled' });
}

export async function apply(row) {
  const { item, w, tags, doi } = row;
  if (!row.selected || !row.change) return;
  if (
    !editable(item) ||
    item.hasChanged() ||
    JSON.stringify(w) !== JSON.stringify(describe(item)) ||
    (tags && JSON.stringify(tags.before) !== JSON.stringify(item.getTags()))
  )
    return 'stale';
  try {
    if (doi && doi !== w.doi) item.setField('DOI', doi);
    if (tags) {
      for (const tag of tags.remove) item.removeTag(tag);
      if (tags.add) item.addTag(tags.add, 1);
    }
    if ((await item.saveTx()) === false) throw Error('save');
    return 'saved';
  } catch {
    // Zotero normally reloads after rollback. Revert only our own pending changes.
    if (doi && item.getField('DOI') === doi) item.setField('DOI', w.doi);
    if (tags) item.setTags(tags.before);
    return 'save';
  }
}

export async function writeChanges(rows, token, progress) {
  const chosen = rows.filter((r) => r.change && r.selected);
  let done = 0,
    saved = 0;
  for (const row of chosen) {
    if (token.cancelled) break;
    try {
      row.status = await apply(row);
    } catch {
      row.status = 'save';
    }
    if (row.status === 'saved') saved++;
    row.change = row.selected = false;
    progress(++done, saved, chosen.length);
  }
  return saved;
}
