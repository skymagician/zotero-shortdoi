// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { services, cancellation } from '../src/network.js';
import { scan, inspect, apply, writeChanges } from '../src/batch.js';

globalThis.Zotero = {
  ItemFields: { getID: () => 1, isValidForType: () => true },
  Promise: { delay: async () => {} },
};
const noop = () => {};
const doi = '10.1234/j.cnki.test.2';
const reply = (id = doi) => ({ status: 200, body: JSON.stringify({ responseCode: 1, handle: id }) });
function mock(get) {
  let time = 0;
  const token = cancellation();
  const api = services(token, {
    get,
    now: () => time,
    delay: async (ms) => {
      time += ms;
    },
  });
  return { api, token, elapsed: () => time };
}
function item(id, fields = {}) {
  return {
    id,
    fields: { title: '示例', url: 'https://link.cnki.net/doi/' + doi, ...fields },
    tags: [],
    saves: 0,
    isRegularItem: () => true,
    isEditable: () => true,
    hasChanged: () => false,
    getField(name) {
      return this.fields[name] || '';
    },
    setField(name, v) {
      this.fields[name] = v;
    },
    getCreators: () => [],
    getTags() {
      return this.tags.slice();
    },
    setTags(tags) {
      this.tags = tags;
    },
    addTag(tag, type) {
      this.tags.push({ tag, type });
    },
    removeTag(tag) {
      this.tags = this.tags.filter((t) => t.tag !== tag);
    },
    async saveTx() {
      this.saves++;
    },
  };
}

test('1000 items share one lookup and keep order, with no saves during preview', async () => {
  let calls = 0;
  const { api, token } = mock(async () => {
    calls++;
    return reply();
  });
  const items = Array.from({ length: 1000 }, (_, i) => item(i + 1));
  const rows = await scan(items, 'fill', api, {}, token, noop);
  assert.equal(calls, 1);
  assert.ok(rows.every((r, i) => r.item.id === i + 1 && !r.item.saves && r.doi === doi && r.selected));
  rows[2].selected = false;
  const count = await writeChanges(rows, token, (n) => {
    if (n === 40) token.cancel();
  });
  assert.equal(count, 40);
  assert.equal(items[2].saves, 0);
  assert.equal(items[41].saves, 0);
  assert.ok(rows[41].selected);
});
test('serializes requests per service, retries one transient error and respects throttle', async () => {
  let calls = 0;
  const { api, elapsed } = mock(async () => {
    calls++;
    return calls === 1 ? { status: 503 } : calls === 2 ? reply() : { status: 429 };
  });
  assert.equal(await api.handle(doi), doi);
  assert.equal(elapsed(), 900);
  await assert.rejects(api.handle('10.1234/next'), /limited/);
  await assert.rejects(api.handle('10.1234/not-sent'), /limited/);
  assert.equal(calls, 3);
});
test('a rate-limited DOI provider cannot block a separate provider', async () => {
  const { api } = mock(async (url) =>
    url.includes('api.crossref.org')
      ? { status: 200, body: '{"message":{"items":[]}}' }
      : { status: 503, retry: '900' }
  );
  await assert.rejects(api.handle(doi), /limited/);
  assert.equal(await api.crossref({ title: 'demo' }), undefined);
});
test('cancellation prevents dispatch of queued requests', async () => {
  let calls = 0;
  const { api, token } = mock(async () => {
    calls++;
    token.cancel();
    return reply();
  });
  const result = await Promise.allSettled([api.handle(doi), api.handle('10.1234/other')]);
  assert.ok(result.every((r) => r.reason?.message === 'cancelled'));
  assert.equal(calls, 1);
});
test('a transport error cannot create failure tags or corrupt existing values', async () => {
  for (const response of [
    { status: 401 },
    { status: 404, body: 'Not found' },
    { status: 200, body: '<html>' },
    { status: 503 },
  ]) {
    const { api } = mock(async () => response);
    const row = await inspect(item(1, { DOI: doi }), 'check', api, {
      tags: { format: 'invalid', missing: 'missing' },
    });
    assert.equal(row.status, 'service');
    assert.equal(row.change, false);
    assert.equal(row.item.saves, 0);
  }
});
test('never writes to feeds, read-only, deleted or edited records', async () => {
  const { api } = mock(async () => reply());
  for (const patch of [
    { isFeedItem: true },
    { isEditable: () => false },
    { deleted: true },
    { isRegularItem: () => false },
  ]) {
    const row = await inspect({ ...item(1), ...patch }, 'fill', api, {});
    assert.equal(row.status, 'skipped');
  }
  const row = await inspect(item(1), 'fill', api, {});
  row.item.fields.title = 'updated';
  assert.equal(await apply(row), 'stale');
  assert.equal(row.item.saves, 0);
});
test('configured tags never remove manual tags and failed writes roll back', async () => {
  const { api } = mock(async () => reply());
  const i = item(1);
  i.tags = [
    { tag: 'missing', type: 1 },
    { tag: 'invalid', type: 0 },
  ];
  const opts = { tags: { missing: 'missing', format: 'invalid' } };
  const row = await inspect(i, 'fill', api, opts);
  i.saveTx = async () => {
    throw Error('disk');
  };
  assert.equal(await apply(row), 'save');
  assert.equal(i.getField('DOI'), '');
  assert.equal(i.tags.length, 2);
  i.saveTx = async () => true;
  assert.equal(await apply(row), 'saved');
  assert.deepEqual(i.tags, [{ tag: 'invalid', type: 0 }]);
});
test('previews result tags without modifying the stored DOI', async () => {
  const i = item(1, { DOI: 'unrecognizable' });
  const row = await inspect(i, 'check', {}, { tags: { format: 'invalid' } });
  assert.ok(row.change && row.tags.add === 'invalid');
  assert.equal(await apply(row), 'saved');
  assert.deepEqual(i.tags, [{ tag: 'invalid', type: 1 }]);
  assert.equal(i.getField('DOI'), 'unrecognizable');
});

test('a prolonged outage stops further dispatch in the affected queue', async () => {
  let calls = 0;
  const { api } = mock(async () => {
    calls++;
    return { status: 503 };
  });
  const replies = await Promise.allSettled(
    Array.from({ length: 100 }, (_, i) => api.handle('10.1234/test' + i))
  );
  assert.ok(replies.every((r) => r.reason?.message === 'service'));
  assert.equal(calls, 6);
});
