// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { indexExport } from '../src/refworks.js';
import { resolve } from '../src/batch.js';

const w = {
  title: '示例研究',
  author: '李明',
  year: '2024',
  venue: '示例杂志',
  doi: '',
  url: '',
  extra: '',
};
const block =
  'RT Journal Article\r\nA1 李明;王五\r\nT1 示例研究\r\nJF 示例杂志\r\nYR 2024\r\nDS CNKI\r\nDO 10.1234/example\r\n';

test('matches exported records locally without contacting any service', async () => {
  const match = indexExport('\uFEFF' + block + block.replace('示例研究', '其他论文'));
  const row = await resolve(w, 'refworks', {}, { match });
  assert.equal(row.doi, '10.1234/example');
  assert.equal(
    (await resolve({ ...w, doi: '10.1234/keep' }, 'refworks', {}, { match })).status,
    'skipped'
  );
  assert.equal(match({ ...w, author: '其他' }).status, 'missing');
  assert.equal(match({ ...w, year: '2023' }).status, 'missing');
});
test('does not guess when multiple export records or Extra conflict', () => {
  const match = indexExport(block + block.replace('example', 'other'));
  assert.throws(() => match(w), /ambiguous/);
  assert.throws(() => indexExport(block)({ ...w, extra: 'DOI: 10.1234/different' }), /ambiguous/);
});
test('accepts link field only for resolver URLs and requires a CNKI export', () => {
  const url = block.replace('DO 10.', 'LK https://link.cnki.net/doi/10.');
  assert.equal(indexExport(url)(w).doi, '10.1234/example');
  assert.throws(() => indexExport(url.replace('link.cnki.net', 'unrelated.org')), /export/);
  assert.throws(() => indexExport(block.replace('DS CNKI', '')), /export/);
  assert.throws(() => indexExport('ordinary clipboard text'), /export/);
});
