// SPDX-License-Identifier: MPL-2.0
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const read = (path) => readFileSync(path, 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const { version } = manifest;
const { id, update_url, strict_min_version, strict_max_version } = manifest.applications.zotero;
const base = 'https://github.com/skymagician/zotero-shortdoi/releases';
assert.equal(update_url, base + '/latest/download/updates.json');
assert.equal(id, 'doi-manager-plus@skymagician.github.io');
assert.match(version, /^\d+\.\d+\.\d+$/);
for (const path of ['package.json', 'package-lock.json'])
  assert.equal(JSON.parse(read(path)).version, version);
const entries = [
  'manifest.json',
  'prefs.js',
  'LICENSE',
  'README.md',
  'content/options.xhtml',
  'skin/icon.png',
  'skin/icon@2x.png',
  ...['zh-CN', 'en-US', 'de'].map((lang) => 'locale/' + lang + '/doi-plus.ftl'),
];
mkdirSync('dist', { recursive: true });
for (const entry of entries) {
  mkdirSync('build/' + entry.split('/').slice(0, -1).join('/'), { recursive: true });
  copyFileSync(entry, 'build/' + entry);
}
await build({
  entryPoints: ['zoteroshortdoi.js'],
  format: 'iife',
  globalName: 'DOIPlus',
  bundle: true,
  target: 'firefox140',
  outfile: 'build/bootstrap.js',
  charset: 'utf8',
  footer: { js: read('bootstrap.js') },
});
const name = 'doi-manager-plus-' + version + '.xpi';
execFileSync('python3', [
  '-c',
  `
from pathlib import Path
import sys, zipfile
with zipfile.ZipFile(sys.argv[1],'w') as archive:
    for entry in sorted(sys.argv[2:]):
        archive.writestr(zipfile.ZipInfo(entry), (Path('build') / entry).read_bytes(), zipfile.ZIP_DEFLATED)
`,
  'dist/' + name,
  'bootstrap.js',
  ...entries,
]);
const hash = (file) =>
  createHash('sha256')
    .update(readFileSync('dist/' + file))
    .digest('hex');
const update = {
  version,
  update_link: base + '/download/v' + version + '/' + name,
  update_hash: 'sha256:' + hash(name),
  applications: { zotero: { strict_min_version, strict_max_version } },
};
writeFileSync(
  'dist/updates.json',
  JSON.stringify({ addons: { [id]: { updates: [update] } } }, null, 2) + '\n'
);
writeFileSync('dist/SHA256SUMS', [name, 'updates.json'].map((f) => hash(f) + '  ' + f + '\n').join(''));
console.log('dist/' + name);
