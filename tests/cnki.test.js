// SPDX-License-Identifier: MPL-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { detailURL, findRecord, checkPage, detailDOI } from '../src/cnki.js';
const doc = (html) => parseHTML('<html><head></head><body>' + html + '</body></html>').document;
const w = { title: '示例研究', author: '李明', year: '2024', venue: '示例杂志' };
const heading =
  '<div class="wx-tit"><h1>示例研究 <span>附视频</span></h1></div><div id="authorpart"><a>李明1</a></div>';
const label = '<li><span class="rowtit">DOI：</span><p>10.1234/j.cnki.test.1</p></li>';
const url = 'https://kns.cnki.net/kcms2/article/abstract?v=sample';
const link =
  'https://kns.cnki.net/KCMS/detail/detail.aspx?dbcode=CJFQ&dbname=CJFD2024&filename=TEST202407011';
test('builds canonical CNKI links without loading arbitrary URLs', () => {
  assert.equal(detailURL('', 'dbcode: CJFQ\ndbname: CJFD2024\nfilename: TEST202407011'), link);
  assert.equal(detailURL(link.replace('dbcode', 'DbCode')), link);
  assert.equal(detailURL(url + '&tracking=0#foo'), url);
  for (const u of [
    'javascript:alert(1)',
    'file:///path',
    url.replace('kns.cnki.net', 'kns.cnki.net.example.org'),
    url.replace('kns.', 'x@kns.'),
    'https://kns.cnki.net/unknown',
  ])
    assert.equal(detailURL(u), undefined);
});
test('extracts labelled CNKI DOI and ignores references, even with video badge', () => {
  const refs = '<div id="references">' + label.replace('test.1', 'test.2') + '</div>';
  assert.equal(detailDOI(doc(heading + label + refs), w), '10.1234/j.cnki.test.1');
  assert.equal(detailDOI(doc(heading + refs + ' 10.1234/unrelated'), w), undefined);
});
test('accepts citation metadata and rejects contradictory DOIs', () => {
  const meta =
    '<meta name="citation_title" content="示例研究"><meta name="citation_doi" content="10.1234/ok">';
  assert.equal(detailDOI(doc(meta), w), '10.1234/ok');
  assert.throws(() => detailDOI(doc(meta + label), w), /ambiguous/);
});
test('rejects wrong title, author or year', () => {
  for (const change of [{ title: '其他' }, { author: '王明' }, { year: '2023' }])
    assert.throws(
      () =>
        detailDOI(doc(heading + label + '<meta name="citation_publication_date" content="2024">'), {
          ...w,
          ...change,
        }),
      /mismatch/
    );
});
test('checks search result identity and uniqueness before following a link', () => {
  const table = (rows) => doc('<table><tbody>' + rows + '</tbody></table>');
  const row =
    '<tr><td class="name"><a href="' +
    url +
    '">示例研究</a></td><td class="author"><a>李明</a></td><td class="date">2024-06-01</td></tr>';
  assert.equal(findRecord(table(row), w), url);
  assert.equal(findRecord(table(row.replace('李明', '李红')), w), undefined);
  assert.equal(findRecord(table(row.replace('kns.cnki.net', 'localhost')), w), undefined);
  assert.throws(() => findRecord(table(row + row.replace('sample', 'two')), w), /ambiguous/);
});
test('login, captcha, throttle and off-site redirects do not mean missing DOI', () => {
  for (const [u, status, body] of [
    [url, 403, ''],
    [url, 200, '请完成安全验证'],
    ['https://login.cnki.net/login', 200, ''],
  ])
    assert.throws(() => checkPage(doc(''), u, status, body), /blocked/);
  assert.throws(() => checkPage(doc(''), url, 429), /limited/);
  assert.throws(() => checkPage(doc(''), url, 500), /page/);
});
