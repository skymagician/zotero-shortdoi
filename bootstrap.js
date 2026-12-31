// SPDX-License-Identifier: MPL-2.0
// The build prepends the bundled application to these Zotero lifecycle hooks.
async function startup(data) {
  await Zotero.initializationPromise;
  await DOIPlus.start(data);
}
function shutdown() {
  DOIPlus.stop();
}
function install() {}
function uninstall() {}
function onMainWindowLoad() {}
function onMainWindowUnload({ window }) {
  DOIPlus.detach(window);
}
