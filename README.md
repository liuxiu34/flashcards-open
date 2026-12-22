# flashcards-open

把自己的文档变成闪卡来刷：导入 TXT / Markdown / DOCX / PDF，规则识别已有题目或手工圈选变卡，
用基础练习、错题集、考试模拟三种模式复习。纯前端、零后端，文档只在浏览器本地解析，不上传服务器。

在线示例：高压电工作业题库（1425 题）作为示例卡组随站加载。

## 功能

- **多卡组**：卡组页用卡包转盘（封面流，像 Apple 专辑封面那样左右滑动）选一套卡组，导入/导出 JSON 单独成区，进度按卡组隔离
- **文档生成闪卡**：本地解析 TXT/MD/DOCX/PDF（pdf.js、mammoth 本地 vendoring；DOCX 表格题库也能识别）；
  规则识别判断/选择/填空/问答格式及解析（`解析：`/`【解析】`/`答案解析：`，可多行，显示在卡片背面），
  选项支持每行一个或写在同一行（`A. 甲 B. 乙 C. 丙 D. 丁`），题干括号里的答案（`（ B ）`/`（√）`）也能识别；
  兼容全角字符、Markdown 加粗/标题、列表符号、页眉页脚、字间空格；
  支持「前面完整试卷、末尾统一答案」的试卷格式（`参考答案` 标题，或 `1.A 2.C` / `1-5 ABCDA` / `题号 1 2` + `答案 A B` 对照表 /
  竖排对照表 / 分节重新编号），按题号把答案和解析补回题目；简答题、论述题、计算题等主观题章节会跳过；
  「一键生成」直接保存卡组并切换，「规则识别生成」先进编辑页确认再保存；没识别到时提示缺什么（题号/选项/答案）；
  手工圈选原文挖空/问答变卡收在「高级」按钮里；
  内置示例文档（`decks/sample-doc.md`）和试卷示例（`decks/sample-exam.md`）可在线预览、下载、一键试生成，
  并提供两套 AI 改写提示词（标准格式 / 试卷格式），方便先对照自己的题库文档格式是否合适，不合适时让 AI 改完再导入
- **三种卡型**：判断题、单选题、问答卡（翻面自评掌握/没掌握）
- **基础练习**：本轮 / 未遇见 / 全部 / 未作答 / 待复习 / 已掌握 / 收藏 / 按题型筛选，每轮题数可选
- **考试模拟**：70 判断 + 30 单选（卡组不足时按现有题量组卷），每题 1 分，90 分钟，
  选答自动跳下一题；未交卷草稿存本机，刷新恢复同一张卷
- **错题集与收藏**、错题热力图
- **密码锁 + 端到端加密云同步**：进度用你的密码加密后同步到自选通道
  （GitHub Gist / 私有仓库 / Upstash / JSONBin / ntfy / 自备接口），配对链接换设备恢复

## 卡组格式

```json
{
  "id": "deck-uuid",
  "title": "卡组名",
  "source": "来源文档名",
  "createdAt": 0,
  "updatedAt": 0,
  "cards": [
    {"id":"c1","type":"judge","stem":"题干","answer":"正确","explain":"解析","images":[]},
    {"id":"c2","type":"choice","stem":"题干","options":[{"label":"A","text":"…"}],"answer":"A","explain":"…"},
    {"id":"c3","type":"qa","stem":"问题","answer":"参考答案","explain":"…"}
  ]
}
```

导出卡组 JSON 即可分享，别人导入就能刷。

## 本地运行

纯静态站，任意静态服务器即可（示例卡组用 fetch 加载，不要用 file:// 直接打开）：

```bash
python3 -m http.server 8000
# 打开 http://localhost:8000
```

部署到 Cloudflare Pages / GitHub Pages 等静态托管同理，推送自动部署。

## 目录

- `index.html` — 应用本体（UI + 练习/考试/同步逻辑）
- `js/deck-core.js` — 纯逻辑核心：卡组格式、规则生成、挖空、进度键（浏览器与 Node 共用）
- `decks/sample-hv.json` — 示例卡组（高压电工作业 1425 题）
- `decks/sample-doc.md` — 示例题库文档（演示 4 种可识别的题型格式）
- `decks/sample-exam.md` — 示例试卷（演示「前面完整试卷、末尾统一答案」格式）
- `vendor/` — pdf.js、mammoth 本地副本及许可证说明
- `tests/` — 逻辑自测与冒烟测试
- `tools/build-sample-deck.js` — 旧题库 data.js 转示例卡组

## 测试

```bash
node tests/deck-core.test.js   # 逻辑自测
npm i -D jsdom && node tests/smoke.js   # 首屏/流程冒烟（可选）
```

## 许可证

MIT，见 [LICENSE](LICENSE)。第三方库许可证见 [vendor/LICENSES.md](vendor/LICENSES.md)。
示例卡组题库内容的权利归原权利人，公开分发前请自行确认。
