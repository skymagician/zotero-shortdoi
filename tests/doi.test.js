// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { clean, readHandle, readShort, localHints, crossrefMatch } from '../src/doi.js';
import { resolve } from '../src/batch.js';
const doi = '10.13207/j.cnki.jnwafu.2024.07.011';
const w = {
  doi: '',
  extra: '',
  url: '',
  title: 'Field Study',
  author: 'Smith',
  year: '2022',
  venue: 'Journal of Tests',
};
const api = { handle: async (value) => value };
const payload = (items) => ({ message: { items } });
const ref = {
  title: [w.title],
  author: [{ family: w.author }],
  issued: { 'date-parts': [[2022]] },
  DOI: doi,
};

test('normalizes resolver prefixes, full-width punctuation and encoded slashes', () => {
  for (const value of [
    doi,
    ' DOI： ' + doi + '。',
    'https://doi.org/' + doi + '?x=1',
    'http://dx.doi.org/' + doi,
    'https://link.cnki.net/doi/' + doi.replace('/', '%2F'),
    'https://link.oversea.cnki.net/doi/' + doi + '#test',
    'https://www.chndoi.org/Resolution/Handler?doi=' + doi,
    'https://example.org/article/doi/' + doi,
  ])
    assert.equal(clean(value), doi);
  assert.equal(clean('https://doi.org/10/f45thf'), '10/f45thf');
  assert.equal(clean('doi:10.1002/a(123)).'), '10.1002/a(123)');
});
test('rejects prose, multiple IDs, malformed paths and untrusted URL hints', () => {
  for (const value of [
    '10.123/abc',
    'text ' + doi,
    '10.1234/../a',
    doi + ';' + doi,
    doi + ' another',
    null,
    {},
    '10.1234/',
  ])
    assert.equal(clean(value), '');
  for (const value of [
    'https://link.cnki.net.other.org/doi/' + doi,
    'https://example.org/' + doi,
    'https://doi.org@example.org/' + doi,
  ])
    assert.equal(clean(value, true), '');
});
test('only explicit Extra fields count, conflicting identifiers require review', () => {
  assert.equal(localHints({ ...w, extra: 'References: ' + doi }), null);
  assert.equal(localHints({ ...w, extra: 'Title: x\nDOI: ' + doi + '\nTest' }).doi, doi);
  assert.throws(
    () => localHints({ ...w, extra: 'DOI: ' + doi, url: 'https://doi.org/10.1234/x' }),
    /ambiguous/
  );
});
test('uses HS_ALIAS by type, rejects mismatched handles and aliases', () => {
  const alias = { type: 'HS_ALIAS', data: { value: doi } };
  const data = { handle: '10/x', responseCode: 1, values: [alias, { type: 'HS_ADMIN' }] };
  assert.equal(readHandle(data, '10/x'), doi);
  assert.throws(() => readHandle({ ...data, values: [] }, '10/x'), /service/);
  assert.throws(() => readHandle(data, '10/y'), /service/);
  assert.equal(readHandle({ responseCode: 100, handle: doi }, doi), null);
  assert.equal(readShort({ DOI: doi, ShortDOI: '10/ABC' }, doi), '10/abc');
  assert.throws(() => readShort({ DOI: doi, ShortDOI: '10/abc' }, '10.1234/x'), /service/);
});
test('Crossref requires corroboration and one distinct identifier', () => {
  assert.equal(crossrefMatch(w, payload([ref, { ...ref, DOI: doi.toUpperCase() }])), doi);
  assert.equal(crossrefMatch(w, payload([{ ...ref, author: [] }])), undefined);
  assert.equal(crossrefMatch(w, payload([{ ...ref, title: ['Another paper'] }])), undefined);
  assert.equal(
    crossrefMatch(w, payload([{ ...ref, author: [{ family: 'Other' }], 'container-title': [w.venue] }])),
    undefined
  );
  assert.throws(() => crossrefMatch(w, payload([ref, { ...ref, DOI: '10.1234/second' }])), /ambiguous/);
  assert.throws(() => crossrefMatch(w, {}), /service/);
});
test('fill never replaces non-empty fields and check never searches for missing DOIs', async () => {
  for (const mode of ['fill', 'cnki'])
    assert.equal((await resolve({ ...w, doi: 'invalid' }, mode, {})).status, 'skipped');
  assert.equal((await resolve(w, 'check', {})).status, 'skipped');
  assert.equal((await resolve({ ...w, doi: 'bad' }, 'long', {})).status, 'format');
});
test('normalizes verified identifiers and refuses unregistered hints', async () => {
  assert.equal((await resolve({ ...w, doi: 'doi: ' + doi }, 'check', api)).doi, doi);
  assert.equal((await resolve({ ...w, doi }, 'check', api)).status, 'valid');
  const row = await resolve({ ...w, url: 'https://link.cnki.net/doi/' + doi }, 'fill', {
    handle: async () => null,
  });
  assert.equal(row.status, 'unresolved');
  assert.equal(row.doi, undefined);
});
test('chooses CNKI for Chinese items, with independent title search control', async () => {
  const chinese = { ...w, chinese: true };
  const mock = { ...api, cnki: async () => doi, crossref: async () => '10.1234/other' };
  assert.equal((await resolve(chinese, 'fill', mock)).source, 'CNKI');
  assert.equal((await resolve(chinese, 'fill', mock, { search: false })).source, 'Crossref');
  assert.equal(
    (await resolve({ ...chinese, link: 'https://kns.cnki.net/' }, 'fill', mock, { search: false }))
      .source,
    'CNKI'
  );
  assert.equal((await resolve(w, 'cnki', mock)).source, 'CNKI');
  assert.equal((await resolve(w, 'fill', mock)).source, 'Crossref');
});
test('shortDOI conversion waits for verification and returns a single proposal', async () => {
  const mock = { ...api, crossref: async () => doi, shorten: async () => '10/abc' };
  assert.equal((await resolve(w, 'short', mock)).doi, '10/abc');
  assert.equal((await resolve({ ...w, doi: '10/abc' }, 'long', { handle: async () => doi })).doi, doi);
});
