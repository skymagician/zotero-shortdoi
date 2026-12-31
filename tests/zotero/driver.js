// SPDX-License-Identifier: MPL-2.0
function install() {}
function uninstall() {}
function shutdown() {}
function startup() {
  setTimeout(test, 3800);
}
async function test() {
  const dir = 'REPLACE_TMP',
    live = 'REPLACE_LIVE' === '1';
  if (Zotero.DataDirectory.dir !== dir + '/data' || PathUtils.profileDir !== dir + '/profile') return;
  const out = { version: Zotero.version, live };
  const request = Zotero.HTTP.request;
  const delay = (ms) => Zotero.Promise.delay(ms);
  function assert(value, msg) {
    if (!value) throw Error(msg);
  }
  try {
    const win = Zotero.getMainWindow(),
      doc = win.document;
    const pane = Zotero.PreferencePanes.pluginPanes.find((p) => p.rawLabel?.includes('DOI'));
    assert(pane, 'preferences');
    const prefs = Zotero.Utilities.Internal.openPreferences(pane.id);
    await delay(1500);
    out.auto = prefs.document.querySelector('[preference="extensions.doiplus.autoretrieve"]')?.value;
    out.cnki = prefs.document.querySelector('[preference="extensions.doiplus.cnki"]')?.label;
    const expectedTags = ['⚠️ Invalid DOI', '❓ Multiple DOI', '⛔ No DOI found'];
    out.resultTags = ['format', 'ambiguous', 'missing'].map(
      (key) => prefs.document.querySelector('[preference="extensions.doiplus.tag_' + key + '"]')?.value
    );
    assert(
      expectedTags.every((tag, i) => out.resultTags[i] === tag),
      'original tag defaults'
    );
    prefs.close();
    assert(out.auto === 'none' && out.cnki?.includes('知网'), 'preference values');
    const menu = Zotero.MenuManager._menuManager
      .getCustomMenuOptions('main/library/item')
      .find((m) => m.pluginID.startsWith('doi-manager-plus')).menus[0];
    const ctx = {
      menuElem: doc.createXULElement('menuitem'),
      items: [],
      setEnabled() {},
      setVisible() {},
    };
    const cmds = menu.menus.filter((m) => m.menuType === 'menuitem');
    out.labels = cmds.map((m) => {
      m.onShowing(null, ctx);
      return ctx.menuElem.getAttribute('label');
    });
    const panel = () => doc.getElementById('doi-plus-panel');
    function click(key) {
      const b = panel()?.querySelector('[data-action="' + key + '"]');
      assert(b && !b.disabled, 'button ' + key);
      b.click();
    }
    async function review() {
      for (let i = 0; i < 620; i++) {
        await delay(80);
        if (panel()?.dataset.stage === 'review') return panel().textContent;
      }
      throw Error('timeout ' + panel()?.textContent);
    }
    async function run(index, items) {
      ctx.items = items;
      cmds[index].onCommand(null, ctx);
      return await review();
    }
    async function article(fields) {
      const item = new Zotero.Item('journalArticle');
      for (const [field, value] of Object.entries(fields)) item.setField(field, value);
      await item.saveTx();
      return item;
    }
    const doi = '10.13207/j.cnki.jnwafu.2024.07.011',
      url = 'https://link.cnki.net/doi/' + doi;
    const title = '黄瓜胚性愈伤组织的诱导保存和再生';
    const a = await article({ title, url }),
      b = await article({ title, extra: 'DOI: ' + doi + '\nTest: unchanged' });
    const c = await article({ title, DOI: 'doi: ' + doi });
    let calls = 0;
    if (!live)
      Zotero.HTTP.request = async (method, target, options) => {
        if (!target.startsWith('https://doi.org/api/handles/'))
          return request.call(Zotero.HTTP, method, target, options);
        calls++;
        await delay(120);
        return { status: 200, responseText: JSON.stringify({ responseCode: 1, handle: doi }) };
      };
    out.preview = await run(0, [a, b, c]);
    out.width = panel().getBoundingClientRect().width;
    assert(!a.getField('DOI') && !b.getField('DOI') && out.width > 300, 'preview');
    assert(live || calls === 1, 'dedup');
    const checks = panel().querySelectorAll('input');
    assert(checks.length === 2, 'change count');
    checks[1].click();
    click('apply');
    await review();
    assert(
      a.getField('DOI') === doi && !b.getField('DOI') && c.getField('DOI') === 'doi: ' + doi,
      'selection'
    );
    click('close');
    await run(2, [c]);
    c.setField('title', 'Edited');
    await c.saveTx();
    click('apply');
    out.stale = await review();
    assert(out.stale.includes('条目已变更') && c.getField('DOI') === 'doi: ' + doi, 'stale');
    click('close');
    cmds[2].onCommand(null, { ...ctx, items: [c] });
    click('stop');
    assert((await review()).includes('未处理'), 'stop');
    click('retry');
    await review();
    click('apply');
    await review();
    click('close');
    assert(c.getField('DOI') === doi, 'retry');
    const offline = await article({ title, date: '2024', publicationTitle: '示例期刊' });
    const getClipboard = Zotero.Utilities.Internal.getClipboard;
    try {
      Zotero.Utilities.Internal.getClipboard = () =>
        ['RT Journal Article', 'DS CNKI', 'T1 ' + title, 'YR 2024', 'JF 示例期刊', 'DO ' + doi].join(
          '\n'
        );
      out.offline = await run(5, [offline]);
      assert(out.offline.includes(doi) && out.offline.includes('RefWorks'), 'RefWorks match');
      click('apply');
      await review();
      click('close');
      assert(offline.getField('DOI') === doi, 'RefWorks save');
    } finally {
      Zotero.Utilities.Internal.getClipboard = getClipboard;
    }
    if (!live) {
      const invalid = await article({ title: 'Malformed', DOI: 'bad DOI' });
      const ambiguous = await article({ title: 'Two hints', url, extra: 'DOI: 10.1234/conflict' });
      const missing = await article({ title: 'Missing', date: '2020', publicationTitle: 'Journal' });
      const get = Zotero.HTTP.request;
      Zotero.HTTP.request = async (method, target, opts) =>
        target.startsWith('https://api.crossref.org/works?')
          ? { status: 200, responseText: JSON.stringify({ message: { items: [] } }) }
          : get(method, target, opts);
      try {
        for (const [i, item] of [invalid, ambiguous, missing].entries()) {
          const preview = await run(i === 0 ? 2 : 0, [item]);
          assert(preview.includes(expectedTags[i]) && !item.hasTag(expectedTags[i]), 'tag preview ' + i);
          click('apply');
          await review();
          click('close');
          assert(
            item.getTags().some((t) => t.type === 1 && t.tag === expectedTags[i]),
            'automatic tag ' + i
          );
        }
        invalid.setField('DOI', doi);
        await invalid.saveTx();
        await run(2, [invalid]);
        click('apply');
        await review();
        click('close');
        assert(!invalid.hasTag(expectedTags[0]), 'clear resolved tag');
      } finally {
        Zotero.HTTP.request = get;
      }
      const items = [];
      for (let i = 1; i <= 120; i++) items.push(await article({ title: 'Batch ' + i, url }));
      calls = 0;
      await run(0, items);
      assert(panel().querySelectorAll('input').length === 20, 'pagination');
      click('next');
      assert(panel().textContent.includes('Batch 21'), 'second page');
      panel().querySelector('input').click();
      click('apply');
      await review();
      click('close');
      out.batch = { requests: calls, saved: items.filter((i) => i.getField('DOI') === doi).length };
      assert(calls === 1 && out.batch.saved === 119 && !items[20].getField('DOI'), 'batch writes');
      Zotero.Prefs.set('extensions.doiplus.autoretrieve', 'fill', true);
      const added = await article({ title, url });
      for (let i = 0; i < 70 && !added.getField('DOI'); i++) await delay(100);
      out.autoFill = added.getField('DOI');
      assert(out.autoFill === doi && !panel(), 'auto-fill');
    }
    if (live) {
      const { HiddenBrowser } = ChromeUtils.importESModule('chrome://zotero/content/HiddenBrowser.mjs');
      const browser = new HiddenBrowser({ allowJavaScript: true });
      let link;
      try {
        await browser.load(url);
        link = browser.currentURI.spec;
        assert(link.startsWith('https://kns.cnki.net/kcms2/article/abstract'), 'public CNKI redirect');
      } finally {
        browser.destroy();
      }
      const record = await article({ title, url: link, date: '2024' });
      const result = await run(1, [record]);
      out.cnkiPage = result.replace(/https?:\S+/g, '[URL]');
      assert(result.includes(doi), 'CNKI article DOI');
      click('apply');
      await review();
      click('close');
      assert(record.getField('DOI') === doi, 'CNKI save');
      const s = await article({ title: 'Public DOI', DOI: '10/f45thf' });
      out.long = await run(3, [s]);
      assert(out.long.toLowerCase().includes('10.1038/nature12373'), 'shortDOI expansion');
      click('close');
      const nature = await article({
        title: 'Nanometre-scale thermometry in a living cell',
        date: '2013',
        publicationTitle: 'Nature',
      });
      out.crossref = await run(0, [nature]);
      assert(out.crossref.toLowerCase().includes('10.1038/nature12373'), 'Crossref title');
      click('apply');
      await review();
      click('close');
      out.short = await run(4, [nature]);
      assert(out.short.includes('10/f45thf'), 'shortDOI lookup');
      click('close');
      const search = await article({
        title,
        date: '2024',
        publicationTitle: '西北农林科技大学学报（自然科学版）',
      });
      out.search = await run(1, [search]);
      assert(
        out.search.includes(doi) || out.search.includes('知网需验证') || out.search.includes('请求受限'),
        'CNKI search'
      );
      click('close');
    }
    out.passed = true;
  } catch (e) {
    out.error = String(e) + ' ' + e.stack;
  } finally {
    Zotero.HTTP.request = request;
    await IOUtils.writeUTF8(dir + '/out', JSON.stringify(out));
    Services.startup.quit(Services.startup.eAttemptQuit);
  }
}
