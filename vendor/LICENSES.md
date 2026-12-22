# 第三方库（本地 vendoring，懒加载）

| 文件 | 库 | 版本 | 许可证 | 来源 |
|---|---|---|---|---|
| pdf.min.js / pdf.worker.min.js | Mozilla PDF.js | 3.11.174 | Apache License 2.0 | https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/ |
| mammoth.browser.min.js | Mammoth.js | 1.6.0 | BSD 2-Clause | https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/ |

- PDF.js: Copyright Mozilla Foundation and contributors, Apache-2.0
  （https://www.apache.org/licenses/LICENSE-2.0）。
- Mammoth.js: Copyright (c) 2013, Michael Williamson, BSD 2-Clause
  （https://github.com/mwilliamson/mammoth.js/blob/master/LICENSE）。

两个库只在用户导入 PDF / DOCX 时懒加载，文档解析全部在浏览器本地完成。
