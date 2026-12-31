// SPDX-License-Identifier: MPL-2.0
import { clean, isLong, localHints, matches, norm, same, unique } from './doi.js';

// Parse only the fields needed to match a tagged CNKI RefWorks export.
// Neither the clipboard nor its abstracts are sent to any service.
export function indexExport(input) {
  if (typeof input !== 'string' || input.length > 16000000) throw Error('export');
  const index = new Map();
  let record;
  function finish() {
    if (!record || record.DS?.trim().toUpperCase() !== 'CNKI' || !norm(record.T1)) return;
    const dois = unique(record.values.filter(isLong));
    if (!dois.length) return;
    const key = norm(record.T1);
    if (!index.has(key)) index.set(key, []);
    index.get(key).push({
      title: record.T1,
      author: (record.A1 || '').split(/[,，;；、]/)[0],
      year: (record.YR || record.FD || '').match(/(?:19|20)\d{2}/)?.[0],
      venue: record.JF || record.PB,
      dois,
    });
  }
  for (const line of input.replace(/^\uFEFF/, '').split(/\r\n?|\n/)) {
    const field = line
      .trim()
      .match(/^(RT|T1|A1|YR|FD|JF|PB|DS|DO|LK)(?:[ \t]+|(?=\p{Script=Han}))(.+)$/u);
    if (!field) continue;
    const [, code, value] = field;
    if (code === 'RT') {
      finish();
      record = { values: [] };
    }
    if (!record) continue;
    if (code === 'DO' || code === 'LK') record.values.push(clean(value, code === 'LK'));
    else record[code] ??= value.trim();
  }
  finish();
  if (!index.size) throw Error('export');
  return function match(w) {
    const hits = (index.get(norm(w.title)) || []).filter((c) => matches(w, c));
    const ids = unique(hits.flatMap((c) => c.dois));
    if (!ids.length) return { status: 'missing' };
    const hint = localHints(w);
    if (ids.length > 1 || (hint && !same(hint.doi, ids[0]))) throw Error('ambiguous');
    return { status: 'change', doi: ids[0], source: 'CNKI · RefWorks' };
  };
}
