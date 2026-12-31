// SPDX-License-Identifier: MPL-2.0
export const isShort = (doi) => /^10\/[a-z0-9]+$/i.test(doi);
export const isLong = (doi) => /^10\.\d{4,9}\/[^\s\x00-\x1f"'\\]+$/iu.test(doi);

function decode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

// Accept a bare identifier or a resolver URL. Do not scan prose for a DOI.
export function clean(value, urlField = false) {
  if (typeof value !== 'string' || value.length > 4096) return '';
  let s = value.trim().replace(/^(?:doi|shortdoi)\s*[:：]\s*/i, '');
  if (
    /^(?:https?:\/\/)?(?:(?:dx\.|www\.)?doi\.org|link\.(?:oversea\.)?cnki\.net|(?:www\.)?chndoi\.org)\//i.test(
      s
    ) ||
    /^https?:\/\//i.test(s)
  ) {
    try {
      const u = new URL(/^https?:/i.test(s) ? s : 'https://' + s);
      if (u.username || u.password || u.port) return '';
      const path = decode(u.pathname.slice(1));
      if (/^(?:(?:dx|www)\.)?doi\.org$/i.test(u.hostname)) s = path;
      else if (/^link\.(?:oversea\.)?cnki\.net$/i.test(u.hostname) && /^doi\//i.test(path))
        s = path.slice(4);
      else if (/^(www\.)?chndoi\.org$/i.test(u.hostname) && /^resolution\/handler$/i.test(path))
        s = u.searchParams.get('doi') || '';
      else if (!urlField) s = path.match(/(?:^|\/)(10\.\d{4,9}\/.+)$/)?.[1] || '';
      else return '';
    } catch {
      return '';
    }
  } else if (urlField) return '';
  s = s.trim().replace(/[.。；，、,]+$/u, '');
  for (const [open, close] of [
    ['(', ')'],
    ['[', ']'],
    ['（', '）'],
  ]) {
    while (s.endsWith(close) && s.split(close).length > s.split(open).length) s = s.slice(0, -1);
  }
  if (s.length > 512 || /(?:^|\/)\.{1,2}(?:\/|$)|[,;，；]10(?:\.\d+)?\//i.test(s)) return '';
  return isLong(s) || isShort(s) ? s : '';
}

export const pathFor = (doi) => doi.split('/').map(encodeURIComponent).join('/');
export const same = (a, b) => a.toLowerCase() === b.toLowerCase();
export function unique(values) {
  const seen = new Map();
  for (const value of values)
    if (value && !seen.has(value.toLowerCase())) seen.set(value.toLowerCase(), value);
  return [...seen.values()];
}

export function localHints(w) {
  const extra = [...w.extra.matchAll(/^\s*(?:DOI|shortDOI)\s*[:：]\s*([^\r\n]+)$/gim)].map((m) =>
    clean(m[1])
  );
  const url = clean(w.url, true);
  const hints = unique([...extra, url]);
  if (hints.length > 1) throw Error('ambiguous');
  return hints.length ? { doi: hints[0], source: url ? 'URL' : 'Extra' } : null;
}

export function readHandle(data, requested) {
  if (data?.responseCode === 100 && (!data.handle || same(data.handle, requested))) return null;
  if (data?.responseCode !== 1 || typeof data.handle !== 'string' || !same(data.handle, requested))
    throw Error('service');
  if (!isShort(requested)) return requested;
  const targets = unique(
    (data.values || [])
      .filter((v) => v.type === 'HS_ALIAS')
      .map((v) => clean(v.data?.value))
      .filter(isLong)
  );
  if (targets.length !== 1) throw Error('service');
  return targets[0];
}
export function readShort(data, requested) {
  const doi = clean(data?.DOI);
  const short = clean(data?.ShortDOI);
  if (!same(doi, requested) || !isShort(short)) throw Error('service');
  return short.toLowerCase();
}

export function norm(s = '') {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/<\/?(?:b|i|sub|sup|em|span|strong)\b[^>]*>/gi, '')
    .replace(/[^\p{L}\p{N}+#]/gu, '');
}

export function matches(w, candidate) {
  if (!norm(w.title) || norm(w.title) !== norm(candidate.title)) return false;
  const year = w.year && candidate.year && w.year === candidate.year;
  const author =
    norm(w.author) &&
    [candidate.author, candidate.fullName].some((name) => norm(name) === norm(w.author));
  const venue = norm(w.venue) && norm(w.venue) === norm(candidate.venue);
  if (w.year && candidate.year && !year) return false;
  if (norm(w.venue) && norm(candidate.venue) && !venue) return false;
  if (norm(w.author) && norm(candidate.author) && !author) return false;
  return [year, author, venue].filter(Boolean).length >= 2;
}

export function crossrefMatch(w, data) {
  const rows = data?.message?.items;
  if (!Array.isArray(rows)) throw Error('service');
  const hits = [];
  for (const row of rows) {
    const a = row.author?.[0] || {};
    const c = {
      title: row.title?.[0],
      author: a.family || a.name,
      fullName: (a.family || '') + (a.given || ''),
      year: String((row.issued || row.published)?.['date-parts']?.[0]?.[0] || ''),
      venue: row['container-title']?.[0],
    };
    const doi = clean(row.DOI);
    if (isLong(doi) && matches(w, c)) hits.push(doi);
  }
  const result = unique(hits);
  if (result.length > 1) throw Error('ambiguous');
  return result[0];
}
