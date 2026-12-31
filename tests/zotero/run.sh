#!/usr/bin/env bash
# SPDX-License-Identifier: MPL-2.0
set -eu
umask 077
cd "$(dirname "$0")/../.."
export ZOTERO_BIN="${ZOTERO_BIN:-/Applications/Zotero.app/Contents/MacOS/zotero}"
test -x "$ZOTERO_BIN"
python3 - <<'PY'
import json, os, shutil, subprocess, tempfile
from pathlib import Path
tmp = Path(tempfile.mkdtemp(prefix="doi-plus-",dir="/tmp"))
print("Isolated test directory", tmp, flush=True)
for folder in ["profile/extensions","driver","data"]:
    (tmp/folder).mkdir(parents=True)
m=json.loads(Path("manifest.json").read_text())
z=m["applications"]["zotero"]
shutil.copyfile("dist/doi-manager-plus-"+m["version"]+".xpi",tmp/"profile/extensions"/(z["id"]+".xpi"))
del m["icons"]
z["id"]="driver@doiplus.test"
z["update_url"]="https://doi-plus.invalid/updates.json"
m["name"]="DOI Plus Integration Test"
(tmp/"driver/manifest.json").write_text(json.dumps(m))
(tmp/"profile/extensions"/z["id"]).write_text(str(tmp/"driver"))
live=os.environ.get("DOI_LIVE")=="1"
driver=Path("tests/zotero/driver.js").read_text().replace("REPLACE_TMP",str(tmp)).replace("REPLACE_LIVE",str(int(live)))
(tmp/"driver/bootstrap.js").write_text(driver)
prefs={
  "extensions.zotero.dataDir":str(tmp/"data"),"extensions.zotero.useDataDir":True,
  "extensions.zotero.automaticScraperUpdates":False,"extensions.zotero.firstRun2":False,
  "extensions.zotero.firstRunGuidance":False,"extensions.zotero.sync.autoSync":False,
  "extensions.zotero.httpServer.enabled":False,"extensions.zoteroMacWordIntegration.skipInstallation":True,
  "extensions.zoteroOpenOfficeIntegration.skipInstallation":True,"extensions.autoDisableScopes":0,
  "extensions.update.enabled":False,"extensions.startupScanScopes":15,"intl.locale.requested":"zh-CN"
}
(tmp/"profile/user.js").write_text("".join(f'user_pref("{k}", {json.dumps(v)});\n' for k,v in prefs.items()))
with (tmp/"log").open("wb") as log:
    subprocess.run([os.environ["ZOTERO_BIN"], "-no-remote","-profile",tmp/"profile","-datadir",tmp/"data",
      "-skip-bundled-files","-skip-feed-updates","-debug-text"],stdout=log,stderr=log,timeout=130,check=True)
result=json.loads((tmp/"out").read_text())
print(json.dumps(result,ensure_ascii=False,indent=2))
assert result.get("passed") and not result.get("error")
PY
