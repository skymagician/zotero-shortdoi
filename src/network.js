// SPDX-License-Identifier: MPL-2.0
import { crossrefMatch, pathFor, readHandle, readShort } from './doi.js';
import { findRecord, detailDOI, searchURL, loadPage } from './cnki.js';

export function cancellation() {
  return {
    cancelled: false,
    aborters: new Set(),
    check() {
      if (this.cancelled) throw Error('cancelled');
    },
    cancel() {
      this.cancelled = true;
      for (const abort of this.aborters) {
        try {
          abort();
        } catch {}
      }
      this.aborters.clear();
    },
  };
}

async function request(url, token) {
  let cancel;
  try {
    const r = await Zotero.HTTP.request('GET', url, {
      headers: { Accept: 'application/json' },
      responseType: 'text',
      timeout: 14000,
      noRetryOnThrottle: true,
      errorDelayMax: 0,
      successCodes: false,
      cancellerReceiver(fn) {
        cancel = fn;
        token.aborters.add(fn);
        if (token.cancelled) fn();
      },
    });
    return { status: r.status, body: r.responseText, retry: r.getResponseHeader?.('Retry-After') };
  } finally {
    token.aborters.delete(cancel);
  }
}

// One queue per service. A slow CNKI page does not block DOI.org. Share in-flight
// requests as well as results within this batch, never cache a rendered page.
export function services(
  token,
  { get = request, page = loadPage, delay = (ms) => Zotero.Promise.delay(ms), now = Date.now } = {}
) {
  const cache = new Map();
  function lane(interval) {
    let tail = Promise.resolve(),
      next = 0,
      failures = 0,
      blocked;
    return (key, work) => {
      if (cache.has(key)) return cache.get(key);
      const result = tail.then(async () => {
        token.check();
        if (blocked) throw Error(blocked);
        while (next > now()) {
          await delay(Math.min(200, next - now()));
          token.check();
        }
        next = now() + interval;
        try {
          const result = await work();
          failures = 0;
          return result;
        } catch (e) {
          if (['blocked', 'limited'].includes(e.message)) blocked = e.message;
          // Stop queuing thousands of timeouts during a service outage.
          if (e.message === 'service' && ++failures >= 3) blocked = 'service';
          else if (e.message !== 'service') failures = 0;
          throw e;
        }
      });
      tail = result.catch(() => {});
      cache.set(key, result);
      return result;
    };
  }
  const handles = lane(170),
    shorts = lane(500),
    crossref = lane(1100),
    cnki = lane(2400);
  async function json(url, handle = false) {
    for (let attempt = 0; attempt < 2; attempt++) {
      token.check();
      let response;
      try {
        response = await get(url, token);
      } catch {
        response = { status: 0 };
      }
      token.check();
      const { status, body, retry } = response;
      if (status === 429 || (status === 503 && retry)) throw Error('limited');
      if (!status || status >= 500) {
        if (attempt) throw Error('service');
        await delay(900);
        continue;
      }
      if (status !== 200 && !(handle && status === 404)) throw Error('service');
      try {
        const data = JSON.parse(body);
        if (status === 404 && data?.responseCode !== 100) throw Error();
        return data;
      } catch {
        throw Error('service');
      }
    }
  }
  return {
    handle(doi) {
      return handles('doi:' + doi.toLowerCase(), async () => {
        const data = await json('https://doi.org/api/handles/' + pathFor(doi), true);
        return readHandle(data, doi);
      });
    },
    shorten(doi) {
      return shorts('short:' + doi.toLowerCase(), async () => {
        const data = await json('https://shortdoi.org/' + pathFor(doi) + '?format=json');
        return readShort(data, doi);
      });
    },
    crossref(w) {
      const query = new URLSearchParams({
        'query.bibliographic': [w.title, w.venue, w.year].filter(Boolean).join(' '),
        rows: '8',
      });
      if (w.author) query.set('query.author', w.author);
      const url = 'https://api.crossref.org/works?' + query;
      return crossref(JSON.stringify([url, w.title, w.venue, w.year]), async () =>
        crossrefMatch(w, await json(url))
      );
    },
    async cnki(w) {
      const identity = JSON.stringify([w.title, w.author, w.year, w.venue]);
      const url =
        w.link ||
        (await cnki('search:' + identity, async () =>
          findRecord(await page(searchURL(w.title), token), w)
        ));
      if (!url) return;
      return cnki('article:' + url + identity, async () => detailDOI(await page(url, token), w));
    },
  };
}
