// SPDX-License-Identifier: MPL-2.0
import { clean, isLong, matches, norm, unique } from './doi.js';

const origin = 'https://kns.cnki.net';
const hosts = new Set([
  'kns.cnki.net',
  'kns8.cnki.net',
  'kns.cnki.com.cn',
  'kns.cnki.net.cn',
  'link.cnki.net',
  'link.oversea.cnki.net',
  'oversea.cnki.net',
]);
const detailPath =
  /^\/(?:kcms2?\/(?:article\/abstract(?:info)?|detail\/(?:detail\.aspx|[^/]+\.html))|doi\/10\.\d+\/.+|urlid\/[\w.-]+)\/?$/i;
function trusted(raw) {
  try {
    const u = new URL(raw);
    if (!hosts.has(u.hostname) || !/^https?:$/.test(u.protocol) || u.port || u.username || u.password)
      return;
    u.protocol = 'https:';
    u.hash = '';
    return u;
  } catch {
    return;
  }
}

export function detailURL(url, extra = '') {
  const u = trusted(url);
  const params = new URLSearchParams();
  for (const key of ['dbcode', 'dbname', 'filename']) {
    const value =
      [...(u?.searchParams || [])].find(([k]) => k.toLowerCase() === key)?.[1] ||
      extra.match(new RegExp('^' + key + '[ \\t]*[:：][ \\t]*([\\w.-]+)[ \\t]*$', 'im'))?.[1];
    if (/^[\w.-]{1,96}$/.test(value || '')) params.set(key, value);
  }
  if (params.has('filename') && params.has('dbname'))
    return origin + '/KCMS/detail/detail.aspx?' + params;
  if (u && detailPath.test(u.pathname)) {
    for (const key of [...u.searchParams.keys()]) {
      if (!/^(v|uniplatform|dbcode|dbname|filename|language|tablename|dflag)$/i.test(key))
        u.searchParams.delete(key);
    }
    return u.href;
  }
}

export function searchURL(title) {
  return origin + '/kns8s/defaultresult/index?korder=TI&kw=' + encodeURIComponent(title);
}
const text = (root, q) => root.querySelector(q)?.textContent?.trim() || '';
const attr = (root, q, name = 'content') => root.querySelector(q)?.getAttribute(name)?.trim() || '';

export function findRecord(doc, w) {
  const links = new Set();
  for (const row of doc.querySelectorAll('table tbody tr')) {
    const a = row.querySelector('td.name a,td.title a');
    if (
      !a ||
      !matches(w, {
        title: a.textContent.trim(),
        author: (text(row, 'td.author a') || text(row, 'td.author')).split(/[;；,，、]/)[0],
        year: text(row, 'td.date,td.year').match(/(?:19|20)\d\d/)?.[0],
        venue: text(row, 'td.source a') || text(row, 'td.source'),
      })
    )
      continue;
    const href = a.getAttribute('href');
    if (!href) continue;
    const link = detailURL(new URL(href, origin).href);
    if (link) links.add(link);
  }
  if (links.size > 1) throw Error('ambiguous');
  return [...links][0];
}

// Read article metadata only. A DOI in references or a recommendation is unrelated.
export function detailDOI(doc, w) {
  const h = doc.querySelector('.wx-tit h1, h1.title, h1#title')?.cloneNode(true);
  h?.querySelectorAll('#corr-video,.video,script,style').forEach((n) => n.remove());
  const title =
    attr(doc, 'meta[name="citation_title"]') || h?.textContent?.trim().replace(/\s+附视频$/, '');
  if (!title) throw Error('page');
  const year = attr(doc, 'meta[name="citation_publication_date"]').match(/\d{4}/)?.[0];
  const author = (
    attr(doc, 'meta[name="citation_author"]') || text(doc, '#authorpart a,.wx-tit .author a,.author a')
  ).replace(/[0-9,*\s]+$/, '');
  if (
    !norm(w.title) ||
    norm(w.title) !== norm(title) ||
    (year && w.year && year !== w.year) ||
    (author && w.author && /[\p{Script=Han}]/u.test(w.author) && norm(w.author) !== norm(author))
  )
    throw Error('mismatch');
  const values = [...doc.querySelectorAll('meta[name="citation_doi"],meta[name="DC.Identifier" i]')].map(
    (n) => n.getAttribute('content')
  );
  for (const el of doc.querySelectorAll('[class^="rowtit"],.rowtit2,dt')) {
    if (!/^DOI\s*[:：]?$/i.test(el.textContent.trim()) || el.closest('#references,.references,#RefList'))
      continue;
    values.push(
      el.nextElementSibling?.textContent || el.parentElement.textContent.replace(/^\s*DOI\s*[:：]?/i, '')
    );
  }
  const dois = unique(values.map((v) => clean(v)).filter(isLong));
  if (dois.length > 1) throw Error('ambiguous');
  return dois[0];
}

export function checkPage(doc, url, status, body = '') {
  const u = trusted(url);
  if (status === 429) throw Error('limited');
  if (
    !u ||
    status === 403 ||
    status === 401 ||
    /\/(verify|captcha|login)\b/i.test(u.pathname) ||
    /^(?:中国知网[- ]*)?(?:登录|安全验证|身份验证|访问异常|访问受限|异常访问|captcha|login)(?:$|\s*[-|])/i.test(
      doc.title.trim()
    ) ||
    /请完成.{0,8}验证|访问过于频繁|拖动.{0,20}拼图/.test(body.slice(0, 600))
  )
    throw Error('blocked');
  if (
    status !== 200 ||
    (!detailPath.test(u.pathname) && !/^\/kns8s\/defaultresult\/index\/?$/i.test(u.pathname))
  )
    throw Error('page');
}

export async function loadPage(url, token) {
  if (!trusted(url)) throw Error('page');
  const { HiddenBrowser } = ChromeUtils.importESModule('chrome://zotero/content/HiddenBrowser.mjs');
  const browser = new HiddenBrowser({ allowJavaScript: true });
  const search = url.startsWith(origin + '/kns8s/');
  let timer, abort;
  const interrupt = new Promise((_, reject) => {
    timer = setTimeout(() => reject(Error('service')), 22000);
    abort = () => reject(Error('cancelled'));
    token.aborters.add(abort);
  });
  async function read() {
    if (!(await browser.load(url))) throw Error('page');
    for (let i = 0; i < 13; i++) {
      token.check();
      const p = await browser.getPageData(['channelInfo', 'documentHTML', 'bodyText'], {
        timeout: 6000,
      });
      const doc = new DOMParser().parseFromString(p.documentHTML, 'text/html');
      checkPage(doc, browser.currentURI.spec, p.channelInfo?.responseStatus, p.bodyText);
      if (
        search
          ? doc.querySelector('td.name a,td.title a,.no-result,.no-data') ||
            /未检索到|没有找到相关/.test(p.bodyText)
          : doc.querySelector('.wx-tit h1, h1.title, h1#title, meta[name="citation_title"]')
      )
        return doc;
      await Zotero.Promise.delay(500);
    }
    throw Error('page');
  }
  try {
    return await Promise.race([read(), interrupt]);
  } finally {
    clearTimeout(timer);
    token.aborters.delete(abort);
    browser.destroy();
  }
}
