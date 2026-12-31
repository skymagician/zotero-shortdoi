# DOI Manager Plus

[Download the latest release](https://github.com/skymagician/zotero-shortdoi/releases/latest) · [中文说明](README.zh-CN.md) · [Original project](https://github.com/bwiernik/zotero-shortdoi) · [MPL 2.0](LICENSE)

Find missing DOIs in Zotero, clean up existing ones and convert between full DOIs and shortDOIs. Review each proposed change and its source before saving a batch.

<img src="docs/review-en.png" width="700" alt="Zotero review panel showing four proposed DOIs from Crossref, URL and Extra, with three changes selected">

*In this sample library, four of six items have proposed changes. Unchecking the third suggestion leaves three changes to save.*

## Get started

1. Download the **`.xpi`** file from [Releases](https://github.com/skymagician/zotero-shortdoi/releases/latest).
2. In Zotero, open **Tools → Plugins**, click the gear icon and choose **Install Plugin From File…**. Select the downloaded file.
3. Select one or more items, right-click and choose **DOI Manager Plus → Fill missing DOIs only**. Items that already have a DOI are skipped.
4. Review the suggestions, uncheck any you want to skip and click **Apply selected**.

**Compatibility** — Designed for Zotero 8–11. Tested on macOS with Zotero 11.0.1 beta. The interface supports English, Chinese and German. Plus has its own plugin ID, settings and update feed. If you keep another DOI plugin installed, enable automatic processing in only one of them.

## Choose a command

| Right-click command | What it does |
| --- | --- |
| **Fill missing DOIs only** | Checks the item's URL and Extra field for a DOI, then searches CNKI or Crossref if needed. |
| **Fill missing DOIs from CNKI** | Uses CNKI links, article pages or title searches to fill empty fields without querying Crossref. |
| **Verify and clean existing DOIs** | Checks nonempty fields with DOI.org, removes prefixes such as `doi:` or `https://doi.org/` and expands shortDOIs. |
| **Get long DOIs** | Expands shortDOIs, verifies full DOIs and looks up missing ones. |
| **Get shortDOIs** | Retrieves shortDOIs from shortDOI.org. Applying a change replaces the current DOI with the short form. |
| **Match CNKI RefWorks from clipboard (offline)** | Matches missing DOIs against a copied CNKI export locally, without online verification. |

The plugin processes editable items that have a DOI field. It skips attachments, notes, feed items, read-only records and items in the trash.

## Review a batch

The plugin shares duplicate requests within a batch and limits requests separately for each service. **Stop** lets you review results collected so far. **Retry pending** retries interrupted items, temporary failures and requests that hit an access or rate limit.

<img src="docs/progress-en.png" width="430" alt="DOI lookup in progress with four of six items processed, two proposed changes and a Stop button">

- **All**, **Changes** and **Needs attention** filter the results. Each page shows up to 20 items in selection order.
- All proposed changes start checked. **Select all changes** and **Clear selection** work across every page.
- **Apply selected** saves one item at a time. If an item changed after the preview, the plugin skips it. Stopping a save leaves completed changes in place.
- **Close** discards unsaved proposals and the list of items waiting for a retry.

## How matching works

An online lookup checks the DOI with DOI.org. A successful check confirms that the identifier is registered. Review the title and source to make sure it belongs to the paper you selected.

For example, if the URL field contains [a CNKI DOI link](https://link.cnki.net/doi/10.13207/j.cnki.jnwafu.2024.07.011), the plugin can extract and verify `10.13207/j.cnki.jnwafu.2024.07.011` even if Crossref has no record of the article.

For CNKI article links or record identifiers in **Extra** (`dbcode`, `dbname`, `filename`), the plugin checks the page title and reads the article's own DOI. Without a link, it can search by title. For title searches and offline imports, the normalized titles must match. The plugin also checks the first author, year and publication. At least two of those details must match. Conflicting records or multiple possible DOIs leave the DOI field unchanged.

### If CNKI requests verification

The plugin pauses further CNKI requests for the batch. Choose **Open CNKI**, complete the sign-in or verification step, then click **Retry pending**. Access restrictions or expired links can still prevent a match.

### Match a CNKI export offline

1. Export the records from CNKI in **RefWorks** format and copy the text of the export.
2. Select the corresponding Zotero items and choose **DOI Manager Plus → Match CNKI RefWorks from clipboard (offline)**.
3. Review the matches and click **Apply selected**. To check the saved identifiers online, run **Verify and clean existing DOIs** afterward.

Each record should start with `RT` and include `DS CNKI`, a title in `T1`, supporting bibliographic details and either a DOI in `DO` or a DOI link in `LK`. Records without a DOI cannot supply a match.

## Settings and result tags

Open **Settings → DOI Manager Plus** to choose when to use CNKI, configure automatic processing and edit the result tags.

<img src="docs/settings-en.png" width="583" alt="DOI Manager Plus settings with both CNKI options enabled, new-item processing off and the original three result tags">

**Process newly added items** is off by default. If enabled, it updates new items in **My Library** without a preview. The plugin does not periodically scan the entire library.

| Result | Default tag |
| --- | --- |
| Unrecognized DOI format | `⚠️ Invalid DOI` |
| Multiple possible DOIs | `❓ Multiple DOI` |
| No confident match | `⛔ No DOI found` |

Clear a tag field to disable it. The plugin only removes automatic tags with the configured names. It preserves manual tags. Network errors, CNKI access restrictions and unresolved registrations do not add result tags.

## Privacy

Verification and conversion send identifiers to DOI.org or shortDOI.org. To find a missing DOI, the plugin may send a title or record link to CNKI and the title, first author, year and publication to Crossref. CNKI pages load in Zotero's browser and may use your existing session.

The plugin does not upload notes, attachments, annotations or the full contents of Extra. Only the offline RefWorks command reads clipboard text.

## Development

Use Node.js 22+, npm and Python 3. The build writes an XPI, an update feed and SHA-256 checksums to `dist/`.

```sh
npm ci
npm test
npm run build
npm run test:zotero
DOI_LIVE=1 npm run test:zotero
```

The last two commands launch Zotero with a disposable profile and a separate data directory on macOS. Set `ZOTERO_BIN` to override the executable. The default integration test uses mock DOI responses. The live test queries public records and depends on network access.

## Attribution and license

DOI Manager Plus is an independent fork of [Brenton M. Wiernik’s Zotero DOI Manager](https://github.com/bwiernik/zotero-shortdoi), maintained by skymagician. It retains the original project history and artwork and replaces the legacy startup code, menus, request handling and batch workflow. The original authors also credit [Zotero Google Scholar Citations](https://github.com/beloglazov/zotero-scholar-citations) by Anton Beloglazov.

Copyright © 2017 Brenton M. Wiernik and contributors. Distributed under the [Mozilla Public License 2.0](LICENSE).
