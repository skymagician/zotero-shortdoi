# DOI Manager Plus

在 Zotero 中批量补齐、验证和转换 DOI。先核对每条文献的原值、建议值和来源，再勾选写入。支持中国知网、Crossref、DOI.org 和 shortDOI.org。

[下载安装包](https://github.com/skymagician/zotero-shortdoi/releases/latest) · [English](#english) · [源项目](https://github.com/bwiernik/zotero-shortdoi) · [MPL 2.0](LICENSE)

## 安装

1. 打开上面的发布页，下载以 `.xpi` 结尾的附件。
2. 在 Zotero 中进入 **工具 → 插件**，点击齿轮，选择 **从文件安装插件**。
3. 多选文献，右键打开 **DOI 管理 Plus**。第一次使用建议选择 **只补缺失的 DOI**。

插件声明支持 Zotero 8–11，在 macOS 的 Zotero 11.0.1 测试版上实测。界面支持中文、英文和德文。插件使用独立 ID、设置和更新地址。若同时保留其他 DOI 插件，请只让一个插件自动处理新条目。

## 选择命令

| 右键命令 | 作用 |
| --- | --- |
| 只补缺失的 DOI | 跳过已有值。从 Extra 和 DOI 链接读取线索，再按文献情况查询知网或 Crossref。 |
| 从知网补充缺失的 DOI | 使用知网线索、详情页或题名检索，不查 Crossref。 |
| 验证并清理已有 DOI | 只处理非空字段。验证后去掉网址或 `doi:` 前缀，并将短 DOI 展开。 |
| 获取完整 DOI | 展开短 DOI，同时查找缺失值。 |
| 获取短 DOI | 通过 shortDOI.org 转换。确认写入后，短 DOI 将替换原值。 |
| 从剪贴板匹配知网 RefWorks（离线） | 从复制的导出记录中匹配缺失 DOI。只在本机处理，不联网验证。 |

### 批量核对与重试

- 仅处理可编辑且具备 DOI 字段的常规条目。跳过附件、笔记、订阅、只读和已删除条目。
- 结果按原选择顺序分页，每页 20 条。默认勾选可更新项。**全选可更新项** 与 **全不选** 适用于整个批次。
- 查询时点击 **停止** 可先核对已完成的结果。点击 **重试未完成项** 只处理被中断、受限或发生临时错误的条目。
- 点击 **写入已选** 后逐条保存。插件会复查条目，跳过预览后已修改的记录。停止写入会保留已保存的更改，其余更改可在面板中继续写入。
- 关闭面板会丢弃本次未保存的结果。重试进度仅在面板打开时有效。

### 知网文献

例如，条目网址是 [知网 DOI 链接](https://link.cnki.net/doi/10.13207/j.cnki.jnwafu.2024.07.011)，而 DOI 字段为空，插件会提取并向 DOI.org 验证 `10.13207/j.cnki.jnwafu.2024.07.011`。已有 DOI 的验证无需依赖 Crossref 是否收录该文献。

对于知网详情链接或 Extra 中的 `dbcode`、`dbname`、`filename`，插件会核对详情页题名，只提取文献自身标明的 DOI。没有链接时，可用题名检索。题名检索和离线导入都要求规范化题名一致，且第一作者、年份、刊名中至少两项吻合。有冲突或多个候选时不填 DOI。

知网可能要求登录或安全验证。插件会停止该批次的后续知网访问，保留原值。可点击 **打开知网** 自行完成验证，再点击 **重试未完成项**。访问权限或旧链接可能仍然限制查询。

**离线批量匹配** 适合已从知网导出题录的场景。在知网选择 RefWorks 格式，复制导出文件的文本，选中 Zotero 条目并运行离线命令。每条记录应以 `RT` 开始，含 `DS CNKI`、`T1`、可核对的书目信息，以及 `DO` 或含 DOI 的 `LK`。导出中没有 DOI 的记录无法用于补齐。可在写入后另行运行验证命令。

## 设置与数据使用

**设置 → DOI 管理 Plus** 可切换知网优先、题名检索、新条目自动处理和结果标签。新条目自动处理默认关闭。启用自动处理后，个人文库新条目会直接写入，不显示预览。插件不会定期扫描整个文库。

结果标签沿用原版默认值。可在设置中自定义，清空对应输入框可关闭该标签。

| 结果 | 默认标签 |
| --- | --- |
| DOI 格式无法识别 | `⚠️ Invalid DOI` |
| 有多个候选 DOI | `❓ Multiple DOI` |
| 未找到可靠匹配 | `⛔ No DOI found` |

插件仅清理与配置名称相同的自动标签，保留手动标签。网络异常、知网访问受限或 DOI 暂未解析时不会添加结果标签。

联网验证或转换会向 DOI.org、shortDOI.org 发送标识符。检索缺失值可能向知网发送题名或文献链接，向 Crossref 发送题名、第一作者、年份和刊名。知网页面在 Zotero 浏览器环境中加载，可能使用已有的网站会话。插件不上传笔记、附件、批注或整个 Extra 字段。仅离线命令读取剪贴板文本。

## English

**DOI Manager Plus** is an independent fork of [Brenton M. Wiernik’s Zotero DOI Manager](https://github.com/bwiernik/zotero-shortdoi). It targets Zotero 8–11 and has been tested with Zotero 11 beta on macOS.

Download the [latest XPI](https://github.com/skymagician/zotero-shortdoi/releases/latest), then choose **Tools → Plugins → Gear → Install Plugin From File**. Select records, right-click **DOI Manager Plus** and choose **Fill missing DOIs only**. Review proposed changes before applying them. You can also clean existing identifiers, expand or retrieve shortDOIs, search CNKI or match copied CNKI RefWorks exports offline.

A batch shares duplicate requests, limits requests per service and lets you retry pending items until you close the review panel. All changes are selected initially. Saving is incremental. Stopping does not undo completed saves. A valid DOI registration alone does not prove that the DOI belongs to the selected paper.

Online operations send identifiers to DOI.org or shortDOI.org. Missing-DOI searches may send titles or record links to CNKI and bibliographic metadata to Crossref. CNKI can require authentication or verification. Only the offline RefWorks command reads clipboard text. Background processing of new personal-library items is opt-in and bypasses preview. There is no scheduled full-library scan.

Result tags use the original defaults of `⚠️ Invalid DOI`, `❓ Multiple DOI` and `⛔ No DOI found`. Clear a field in Settings to disable that tag. Temporary service failures do not add tags.

## Development

Use Node.js 22+, npm and Python 3. The build bundles only the plugin code and listed assets. It writes an XPI, an update feed and SHA-256 checksums to `dist/`.

```sh
npm ci
npm test
npm run build
npm run test:zotero
DOI_LIVE=1 npm run test:zotero
```

The last two commands start a disposable Zotero profile with a separate data directory on macOS. Set `ZOTERO_BIN` to override the executable. The live run queries public records and may be limited by network access. The default integration run uses mock DOI responses.

## Attribution and license

Copyright © 2017 Brenton M. Wiernik and contributors. Maintained in this fork by skymagician. Distributed under the [Mozilla Public License 2.0](LICENSE). The fork retains the original project history and artwork. It replaces the legacy bootstrap, menus, request handling and batch workflow. The original authors also credit [Zotero Google Scholar Citations](https://github.com/beloglazov/zotero-scholar-citations) by Anton Beloglazov.
