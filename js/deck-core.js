/* deck-core.js — flashcards-open 纯逻辑核心（浏览器与 Node 自测共用）
 * 卡组格式见方案第二节：{id,title,source,createdAt,updatedAt,cards:[{id,type,stem,options?,answer,explain,images}]}
 * type: judge（判断，answer 为 正确/错误）| choice（单选，answer 为选项字母）| qa（问答，answer 为参考答案）
 */
(function (global) {
  'use strict';

  var SAMPLE_DECK_ID = 'hv-electrician';
  var CARD_TYPES = ['judge', 'choice', 'qa'];
  var TYPE_LABEL = { judge: '判断题', choice: '单选题', qa: '问答卡' };

  function uid(prefix) {
    return (prefix || 'id') + '-' + Date.now().toString(36) + '-' +
      Math.random().toString(36).slice(2, 9);
  }

  /* 进度键：deckId + ':' + cardId，多卡组隔离 */
  function recKey(deckId, cardId) { return String(deckId) + ':' + String(cardId); }

  /* 旧版进度键是纯数字题号（高压电工题库），迁移到示例卡组 */
  function migrateRecKey(key) {
    var k = String(key);
    if (/^\d+$/.test(k)) return recKey(SAMPLE_DECK_ID, 'q' + k);
    return k;
  }

  function normalizeCard(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    var type = CARD_TYPES.indexOf(raw.type) >= 0 ? raw.type : 'qa';
    var stem = String(raw.stem || '').trim();
    if (!stem) return null;
    var card = {
      id: String(raw.id || ('c' + (idx + 1))),
      type: type,
      stem: stem,
      answer: String(raw.answer == null ? '' : raw.answer).trim(),
      explain: String(raw.explain || ''),
      images: Array.isArray(raw.images) ? raw.images.map(String) : []
    };
    if (type === 'choice') {
      card.options = (Array.isArray(raw.options) ? raw.options : []).map(function (o, i) {
        if (typeof o === 'string') return { label: 'ABCDEFGH'[i] || String(i + 1), text: o };
        return { label: String(o.label || 'ABCDEFGH'[i] || (i + 1)), text: String(o.text || '') };
      }).filter(function (o) { return o.text; });
      card.answer = card.answer.toUpperCase();
    }
    if (type === 'judge') {
      if (card.answer === '对' || card.answer === '√' || card.answer === 'true') card.answer = '正确';
      if (card.answer === '错' || card.answer === '×' || card.answer === 'false') card.answer = '错误';
    }
    return card;
  }

  function normalizeDeck(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.cards)) {
      throw new Error('卡组格式不对：缺少 cards 数组');
    }
    var cards = raw.cards.map(normalizeCard).filter(Boolean);
    if (!cards.length) throw new Error('卡组里没有可用的卡片');
    var seen = {};
    cards.forEach(function (c, i) {
      if (seen[c.id]) c.id = c.id + '-' + (i + 1);
      seen[c.id] = true;
    });
    return {
      id: String(raw.id || uid('deck')),
      title: String(raw.title || '未命名卡组'),
      source: String(raw.source || ''),
      createdAt: raw.createdAt == null ? Date.now() : Number(raw.createdAt),
      updatedAt: raw.updatedAt == null ? Date.now() : Number(raw.updatedAt),
      cards: cards
    };
  }

  /* 旧 data.js 题目 → 示例卡组（卡 id 用 q<题号>，与旧进度迁移键对齐） */
  function legacyToDeck(questions, title) {
    var cards = (questions || []).map(function (q) {
      var type = q.type === '判断题' ? 'judge' : 'choice';
      return {
        id: 'q' + q.n,
        type: type,
        stem: q.stem,
        options: type === 'choice' ? (q.options || []) : undefined,
        answer: type === 'judge' ? q.answerText : q.answerLetter,
        explain: q.explain || '',
        images: q.images || []
      };
    });
    return normalizeDeck({
      id: SAMPLE_DECK_ID,
      title: title || '高压电工作业 · 安全培训闪卡',
      source: '示例卡组（原高压电工作业题库）',
      createdAt: 0, updatedAt: 0,
      cards: cards
    });
  }

  /* 卡组卡片 → 现有 UI 使用的题目对象（保留 n 显示序号与旧字段名） */
  function cardToQuestion(card, idx) {
    var q = {
      id: card.id,
      n: idx + 1,
      type: TYPE_LABEL[card.type] || '问答卡',
      cardType: card.type,
      stem: card.stem,
      options: card.options || [],
      explain: card.explain || '',
      images: card.images || [],
      answer: card.answer,
      answerText: '',
      answerLetter: ''
    };
    if (card.type === 'judge') q.answerText = card.answer;
    else if (card.type === 'choice') {
      q.answerLetter = card.answer;
      var hit = q.options.filter(function (o) { return o.label === card.answer; })[0];
      q.answerText = hit ? hit.text : '';
    } else q.answerText = card.answer;
    return q;
  }

  function deckToQuestions(deck) {
    return (deck.cards || []).map(cardToQuestion);
  }

  /* qa 自评判分：right=true 记掌握，false 记没掌握 */
  function gradeQa(rec, right) {
    if (right) { rec.r = (rec.r || 0) + 1; rec.last = 'right'; }
    else { rec.w = (rec.w || 0) + 1; rec.last = 'wrong'; }
    return rec;
  }

  /* 手工圈选挖空：把选中文本替换成 ____，答案即选中文本 */
  function clozeCard(text, start, end) {
    var sel = String(text || '').slice(start, end).trim();
    if (!sel) return null;
    var stem = String(text).slice(0, start) + '____' + String(text).slice(end);
    stem = stem.replace(/\s+/g, ' ').trim();
    return { id: uid('c'), type: 'qa', stem: stem, answer: sel, explain: '', images: [] };
  }

  function qaCard(stem, answer) {
    stem = String(stem || '').trim(); answer = String(answer || '').trim();
    if (!stem || !answer) return null;
    return { id: uid('c'), type: 'qa', stem: stem, answer: answer, explain: '', images: [] };
  }

  /* ---------------- 规则生成：从文档纯文本识别已有题目 ----------------
   * 支持的常见格式：
   *  选择题：题干行（可带题号）+ A. / A、/ （A）/ A 空格 选项行（可写在同一行）+ 「答案：B」行
   *  判断题：题干以（√）（×）（对）（错）结尾，或题干后跟「答案：正确/错误」，或末尾答案区
   *  填空题：题干含 ____ 或（  ）+「答案：xxx」→ 转 qa 卡
   *  问答题：「问：…」/「Q：…」+「答：…」/「A：…」
   *  解析：题目后跟「解析：…」/「【解析】…」/「答案解析：…」行，可多行（空行结束），挂到卡片 explain
   *  试卷格式：前面是完整试卷，末尾统一给答案（「参考答案」标题，或直接 1.A 2.C / 1-5 ABCDA /
   *           题号 1 2 3 + 答案 A B C / 竖排对照表），按题号把答案和解析补回对应题目
   *  简答题 / 论述题 / 计算题等主观题所在章节会跳过，不生成卡片
   */
  var OPT_RE = /^\s*[（(]?([A-H])[）).、．:：。]\s*(.+)$/;
  var ANS_RE = /^\s*(?:【\s*(?:参考|标准|正确)?答案\s*】\s*[:：]?|(?:参考|标准|正确)?答案\s*(?:[:：]\s*|\s+|(?:是|为|选)\s*[:：]?\s*))(.+)$/;
  var ANS_ONLY_RE = /^\s*(?:【\s*(?:参考|标准|正确)?答案\s*】|(?:参考|标准|正确)?答案)\s*[:：]?\s*$/;
  var EXPLAIN_RE = /^\s*(?:【\s*(?:答案)?解析\s*】\s*[:：]?|(?:答案|试题)?解析\s*[:：])\s*(.*)$/;
  var EXPLAIN_ONLY_RE = /^\s*(?:【\s*(?:答案)?解析\s*】|(?:答案|试题)?解析)\s*[:：]?\s*$/;
  var NUM_RE = /^\s*(?:第?\s*\d+\s*[题.、．)）]|\(\d+\)|（\d+）)\s*/;
  var NUM_GET_RE = /^\s*(?:第?\s*(\d+)\s*[题.、．)）]|\((\d+)\)|（(\d+)）)\s*/;
  var KEY_HEAD_RE = /^\s*(?:#+\s*)?(?:【\s*)?(?:参考|标准|正确|试题)?答案(?:\s*(?:与|及|和)?\s*(?:解析|评分标准|部分))?\s*(?:】)?\s*(?:[（(][^）)]*[）)])?\s*[:：]?\s*$/;
  var SECTION_RE = /^\s*(?:#+\s*)?(?:[（(]?(?:[一二三四五六七八九十]+|\d+)\s*[）)、.．]\s*)?(判断题|是非题|正误题|单选题|单项选择题|选择题|多选题|多项选择题|不定项选择题|填空题|问答题|简答题|论述题|计算题|案例分析题?|主观题|名词解释|综合题|应用题|证明题|计算分析题|实务题|操作题)(?=\s*(?:[（(]|[:：]|$|[，,。.、；;]))/;
  var SKIP_SECTION_RE = /(简答题|论述题|计算题|案例分析题?|主观题|名词解释|综合题|应用题|证明题|多项选择题|多选题|不定项选择题|计算分析题|实务题|操作题)/;
  var PAGE_RE = /^\s*(?:第\s*\d+\s*页(?:\s*[，,]?\s*共\s*\d+\s*页)?|共\s*\d+\s*页(?:\s*第\s*\d+\s*页)?|Page\s*\d+(?:\s*(?:of|\/)\s*\d+)?|\d+\s*\/\s*\d+)\s*$/i;
  var RANGE_SEP = '[-~—–至到～－〜]';
  var KEY_SEP = '[.、．:：)）\\-—。]';

  function normalizeText(s) {
    return String(s || '')
      .replace(/[\uFF10-\uFF19\uFF21-\uFF3A\uFF41-\uFF5A]/g, function (c) {
        return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
      })
      .replace(/\u3000/g, ' ')
      .replace(/\*\*(.+?)\*\*/g, '$1')
      .replace(/(^|[^_])__([^\s_，。、；：？！,.!?;:][^_，。、；：？！,.!?;:]{0,38})__(?!_)/g, '$1$2')
      .replace(/`/g, '')
      .replace(/^\s{0,3}#{1,6}\s+/gm, '')
      .replace(/^\s{0,3}>\s?/gm, '')
      .replace(/([\u4e00-\u9fff])[ \t]+(?=[\u4e00-\u9fff])/g, '$1');
  }

  function normalizeSection(name) {
    var n = String(name || '');
    if (/判断|是非|正误/.test(n)) return '判断题';
    if (/单选|单项选择/.test(n) || n === '选择题') return '单选题';
    if (/多选|多项选择|不定项/.test(n)) return '多选题';
    if (/填空/.test(n)) return '填空题';
    if (/问答/.test(n)) return '问答题';
    if (/简答/.test(n)) return '简答题';
    if (/论述/.test(n)) return '论述题';
    if (/计算/.test(n)) return '计算题';
    return n;
  }

  function cleanStem(s) { return String(s || '').replace(NUM_RE, '').trim(); }
  function blankCount(s) {
    var m = String(s || '').match(/_{2,}|＿{2,}|[（(]\s*[)）]/g);
    return m ? m.length : 0;
  }
  /* 填空题有多个空时，答案按空的顺序用「；」分隔，避免连在一起像一个答案 */
  function normalizeFillAnswer(stem, ans) {
    var v = String(ans || '').trim();
    if (blankCount(stem) < 2) return v;
    var parts = v.split(/[\s、，,;；/|]+/).filter(Boolean);
    if (parts.length >= 2) return parts.join('；');
    return v;
  }
  function numOf(line) {
    var m = String(line || '').match(NUM_GET_RE);
    return m ? parseInt(m[1] || m[2] || m[3], 10) : null;
  }

  function normalizeKeyAnswer(s) {
    var v = String(s || '').trim()
      .replace(/^[（(]\s*/, '').replace(/\s*[）)]$/, '')
      .replace(/^(?:【\s*(?:参考|标准|正确)?答案\s*】\s*[:：]?|(?:参考|标准|正确)?答案\s*[:：]\s*)/, '')
      .replace(/[。.，,；;]+$/, '')
      .trim();
    if (/^[A-Ha-h]$/.test(v)) return v.toUpperCase();
    if (v === '√' || v === '对' || v === '正确' || v === 'T' || v === 't' || v === '是') return '正确';
    if (v === '×' || v === '错' || v === '错误' || v === 'F' || v === 'f' || v === '否') return '错误';
    return v;
  }

  function splitKeyValues(s) {
    var v = String(s || '').trim();
    if (!v) return [];
    if (/^[A-Ha-h√×TF]+$/.test(v)) return v.split('');
    if (/^(?:正确|错误|[√×对错TF])+$/.test(v)) {
      var out = [];
      var re = /正确|错误|[√×对错TF]/g;
      var m;
      while ((m = re.exec(v))) out.push(m[0]);
      return out;
    }
    return v.split(/[\s,，、]+/).filter(Boolean);
  }

  /* 去掉答案区行首的序号 / 章节前缀 / 表格竖线 */
  function stripKeyPrefix(line) {
    var s = String(line || '').replace(/\|/g, ' ').replace(/^[-*•·]\s+/, '').trim();
    s = s.replace(/^(?:[（(]?(?:[一二三四五六七八九十]+|\d+)\s*[）)、.．]\s*)?(?:判断题|是非题|正误题|单选题|单项选择题|选择题|多选题|多项选择题|不定项选择题|填空题|问答题|简答题|论述题|计算题|案例分析题?|主观题|名词解释|综合题|应用题|证明题|计算分析题|实务题|操作题)\s*[:：]?\s*/, '');
    return s.trim();
  }

  /* 一行答案拆成多条：1.A 2.C / 1. A 2. C / 1-5 ABCDA / 1、A 2、C / 1.A2.C */
  function parseKeyTokens(head) {
    var s = String(head || '').trim();
    if (!s) return null;
    if (!/[\s,，;；、/|]/.test(s)) {
      var cre = /(\d+)\s*[.、．:：)）\-—。]?\s*([A-Ha-h√×对错正确错误TF])(?=\d|$)/g;
      var cEntries = [];
      var cm;
      while ((cm = cre.exec(s))) cEntries.push({ num: parseInt(cm[1], 10), answer: normalizeKeyAnswer(cm[2]) });
      if (cEntries.length >= 2) return cEntries;
    }
    var tokens = s.split(/[\s,，;；、/|]+/).filter(Boolean);
    if (!tokens.length) return null;
    var entries = [];
    var pendingRange = null;
    var pendingNum = null;
    var used = 0;

    function finishRange() {
      if (!pendingRange) return true;
      var need = pendingRange.to - pendingRange.from + 1;
      if (pendingRange.letters.length !== need) return false;
      for (var k = 0; k < pendingRange.letters.length; k++) {
        entries.push({ num: pendingRange.from + k, answer: normalizeKeyAnswer(pendingRange.letters[k]) });
      }
      pendingRange = null;
      return true;
    }

    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      if (pendingRange) {
        if (/^[A-Ha-h√×对错正确错误TF]+$/.test(t)) {
          pendingRange.letters += t;
          used++;
          if (pendingRange.letters.length > pendingRange.to - pendingRange.from + 1) return null;
          if (pendingRange.letters.length === pendingRange.to - pendingRange.from + 1) finishRange();
          continue;
        }
        return null;
      }
      if (pendingNum != null) {
        entries.push({ num: pendingNum, answer: normalizeKeyAnswer(t) });
        pendingNum = null;
        used++;
        continue;
      }
      var rl = t.match(new RegExp('^(?:第\\s*)?[（(]?(\\d+)\\s*' + RANGE_SEP + '\\s*(\\d+)\\s*(?:题)?\\s*[）)]?\\s*[:：.、]?\\s*([A-Ha-h√×对错正确错误TF]+)$'));
      if (rl) {
        var f2 = parseInt(rl[1], 10), t2 = parseInt(rl[2], 10), ls = rl[3];
        var need2 = t2 - f2 + 1;
        if (t2 < f2 || need2 > 200 || ls.length > need2) return null;
        pendingRange = { from: f2, to: t2, letters: ls };
        used++;
        if (ls.length === need2) finishRange();
        continue;
      }
      var rm = t.match(new RegExp('^(?:第\\s*)?[（(]?(\\d+)\\s*' + RANGE_SEP + '\\s*(\\d+)\\s*(?:题)?\\s*[）)]?\\s*[:：.、]?$'));
      if (rm) {
        var from = parseInt(rm[1], 10), to = parseInt(rm[2], 10);
        if (to < from || to - from > 200) return null;
        pendingRange = { from: from, to: to, letters: '' };
        used++;
        continue;
      }
      var em = t.match(new RegExp('^(?:第\\s*)?[（(]?(\\d+)\\s*(?:题)?\\s*[）)]?\\s*' + KEY_SEP + '?\\s*[（(]?\\s*([A-Ha-h](?![A-Za-z])|√|×|对|错|正确|错误|T|F)\\s*[）)]?[.。]?$'));
      if (em) {
        entries.push({ num: parseInt(em[1], 10), answer: normalizeKeyAnswer(em[2]) });
        used++;
        continue;
      }
      var nm = t.match(new RegExp('^(?:第\\s*)?[（(]?(\\d+)\\s*(?:题)?\\s*[）)]?\\s*' + KEY_SEP + '$'));
      if (nm) {
        pendingNum = parseInt(nm[1], 10);
        used++;
        continue;
      }
      var numOnly = t.match(/^(?:第\s*)?[（(]?(\d+)\s*(?:题)?\s*[）)]?$/);
      if (numOnly) {
        pendingNum = parseInt(numOnly[1], 10);
        used++;
        continue;
      }
      var tm = t.match(new RegExp('^(?:第\\s*)?[（(]?(\\d+)\\s*(?:题)?\\s*[）)]?\\s*' + KEY_SEP + '\\s*(.+)$'));
      if (tm) {
        entries.push({ num: parseInt(tm[1], 10), answer: normalizeKeyAnswer(tm[2]) });
        used++;
        continue;
      }
      return null;
    }
    if (pendingRange && !finishRange()) return null;
    if (pendingNum != null) return null;
    return used ? entries : null;
  }

  function parseKeySingle(head) {
    var m = String(head || '').match(new RegExp('^\\s*(?:第\\s*)?[（(]?(\\d+)\\s*(?:题)?\\s*[）)]?\\s*' + KEY_SEP + '?\\s*(.+)$'));
    if (!m) return null;
    var rest = m[2].trim();
    if (!rest) return null;
    return { num: parseInt(m[1], 10), answer: normalizeKeyAnswer(rest) };
  }

  /* 解析末尾答案区：返回 { 题号: {answer, explain} } */
  function parseAnswerKey(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var map = {};
    var lastNum = null;
    var lastHadExplain = false;
    var lastNums = null;
    var curKeySection = '';

    function put(num, ans, explain) {
      if (curKeySection) {
        var sk = curKeySection + ':' + num;
        if (!map[sk]) map[sk] = { answer: '', explain: '' };
        if (ans) map[sk].answer = ans;
        if (explain) map[sk].explain = (map[sk].explain ? map[sk].explain + '\n' : '') + explain;
        if (!map[num]) map[num] = { answer: ans || '', explain: explain || '' };
        else if (!map[num].answer && ans) map[num].answer = ans;
      } else {
        if (!map[num]) map[num] = { answer: '', explain: '' };
        if (ans) map[num].answer = ans;
        if (explain) map[num].explain = (map[num].explain ? map[num].explain + '\n' : '') + explain;
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var raw = lines[i].trim();
      if (!raw) { lastHadExplain = false; continue; }
      var secM = raw.match(SECTION_RE);
      if (secM) curKeySection = normalizeSection(secM[1]);
      var line = stripKeyPrefix(raw);
      if (!line) continue;
      if (KEY_HEAD_RE.test(line)) continue;
      if (/^(?:[一二三四五六七八九十]+\s*[、.．]|#)/.test(line)) continue;
      // 纯范围标题：一、判断题（1-10）
      if (new RegExp('^[（(]?\\d+\\s*' + RANGE_SEP + '\\s*\\d+\\s*(?:题)?[）)]?$').test(line)) continue;

      // 竖排对照表：题号 / 1 / 2 / 3 / 答案 / A / B / C
      if (/^题号\s*[:：]?$/.test(line)) {
        var nums = [];
        var j = i + 1;
        for (; j < lines.length; j++) {
          var lj = stripKeyPrefix(lines[j]);
          if (!lj) continue;
          if (/^(?:参考|标准|正确)?答案\s*[:：]?$/.test(lj)) break;
          if (/^[\d\s,，、]+$/.test(lj)) {
            lj.split(/[\s,，、]+/).filter(Boolean).forEach(function (x) { nums.push(parseInt(x, 10)); });
          } else { nums = []; break; }
        }
        if (nums.length && j < lines.length) {
          var vals = [];
          for (var k = j + 1; k < lines.length && vals.length < nums.length; k++) {
            var lk = stripKeyPrefix(lines[k]);
            if (!lk) continue;
            if (/^[A-Ha-h√×对错正确错误TF\s,，、]+$/.test(lk)) {
              splitKeyValues(lk).forEach(function (x) { vals.push(x); });
            } else break;
          }
          if (vals.length >= nums.length) {
            for (var z = 0; z < nums.length; z++) put(nums[z], normalizeKeyAnswer(vals[z]), '');
            lastNum = nums[nums.length - 1];
            lastHadExplain = false;
            continue;
          }
        }
        continue;
      }

      // 横排对照表：题号 1 2 3 4 5
      var tn = line.match(/^题号\s*[:：]?\s*([\d\s,，、]+)$/);
      if (tn) {
        lastNums = tn[1].split(/[\s,，、]+/).filter(Boolean).map(function (x) { return parseInt(x, 10); });
        continue;
      }
      // 答案行：答案 A B C D A（与上一行题号一一对应）
      var an = line.match(/^(?:参考|标准|正确)?答案\s*[:：]?\s*([A-Ha-h√×对错正确错误TF\s,，、]+)$/);
      if (an && lastNums && lastNums.length) {
        var vals2 = splitKeyValues(an[1]);
        if (vals2.length === lastNums.length) {
          for (var z2 = 0; z2 < vals2.length; z2++) put(lastNums[z2], normalizeKeyAnswer(vals2[z2]), '');
          lastNum = lastNums[lastNums.length - 1];
          lastHadExplain = false;
          lastNums = null;
          continue;
        }
      }

      if (EXPLAIN_ONLY_RE.test(line)) { lastHadExplain = true; continue; }

      var expIdx = line.search(/(?:【\s*(?:答案)?解析\s*】|(?:答案|试题)?解析\s*[:：])/);
      var head = expIdx >= 0 ? line.slice(0, expIdx).trim() : line;
      var tail = expIdx >= 0 ? line.slice(expIdx).replace(/^\s*(?:【\s*(?:答案)?解析\s*】\s*[:：]?|(?:答案|试题)?解析\s*[:：])\s*/, '').trim() : '';

      if (!head) {
        if (tail && lastNum != null) { put(lastNum, '', tail); lastHadExplain = true; }
        continue;
      }

      var entries = parseKeyTokens(head);
      if (entries && entries.length) {
        entries.forEach(function (e) { put(e.num, e.answer, ''); });
        lastNum = entries[entries.length - 1].num;
        if (tail) { put(lastNum, '', tail); lastHadExplain = true; }
        else lastHadExplain = false;
        continue;
      }

      var single = parseKeySingle(head);
      if (single) {
        put(single.num, single.answer, '');
        lastNum = single.num;
        if (tail) { put(lastNum, '', tail); lastHadExplain = true; }
        else lastHadExplain = false;
        continue;
      }

      if (lastNum != null && lastHadExplain) put(lastNum, '', raw);
    }
    return map;
  }

  function looksLikeKeyLine(line) {
    var raw = String(line || '').trim();
    if (/^(?:[一二三四五六七八九十]+\s*[、.．]|#)/.test(raw)) return true;
    var l = stripKeyPrefix(raw);
    if (!l) return false;
    if (/^题号/.test(l)) return true;
    if (new RegExp('^(?:第\\s*)?[（(]?\\d+\\s*' + RANGE_SEP + '\\s*\\d+').test(l)) return true;
    var entries = parseKeyTokens(l);
    return !!(entries && entries.length);
  }

  /* 找末尾答案区的起始行：独立标题行，或没有标题时第一行答案 */
  function findAnswerKeyStart(lines) {
    var seenQuestion = false;
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) continue;
      if (NUM_RE.test(line) || /^\s*(?:问|Q)\s*[:：]/i.test(line)) seenQuestion = true;
      if (KEY_HEAD_RE.test(line) && seenQuestion) {
        if (/(?:参考|标准|正确|试题|解析|评分标准|部分|#)/.test(line)) return i;
        // 只有「答案」/「答案：」：下一行像答案区才算末尾答案区，否则是逐题的「答案：」换行写答案
        var next = '';
        for (var n = i + 1; n < lines.length; n++) { if (lines[n].trim()) { next = lines[n].trim(); break; } }
        if (next && looksLikeKeyLine(next)) return i;
      }
    }
    var rangeRe = new RegExp('^(?:[（(]?(?:[一二三四五六七八九十]+|\\d+)\\s*[）)、.．]\\s*)?(?:判断题|是非题|正误题|单选题|单项选择题|选择题|多选题|多项选择题|不定项选择题|填空题|问答题)?\\s*[:：]?\\s*(?:第\\s*)?[（(]?\\d+\\s*' + RANGE_SEP + '\\s*\\d+\\s*(?:题)?\\s*[）)]?\\s*[:：.、]?\\s*[A-Ha-h√×对错正确错误TF\\s,，、;；|]+$');
    for (var j = 0; j < lines.length; j++) {
      var l = stripKeyPrefix(lines[j]);
      if (!l) continue;
      if (/^题号\s*[:：]?(\s*\d.*)?$/.test(l)) return j;
      if (/^(?:参考|标准|正确)?答案\s*[:：]?\s*(?:[A-Ha-h√×对错正确错误TF]\s+){1,}[A-Ha-h√×对错正确错误TF]\s*$/.test(l)) return j;
      if (rangeRe.test(l)) return j;
      var entries = parseKeyTokens(l);
      if (entries && entries.length >= 2) return j;
    }
    var singleRe = new RegExp('^(?:第\\s*)?[（(]?\\d+\\s*(?:题)?\\s*[）)]?\\s*' + KEY_SEP + '\\s*(?:[A-Ha-h]|√|×|对|错|正确|错误|T|F)\\s*$');
    for (var k = 0; k < lines.length; k++) {
      if (!singleRe.test(stripKeyPrefix(lines[k]))) continue;
      var cnt = 0;
      for (var q = k; q < lines.length; q++) {
        var s = stripKeyPrefix(lines[q]);
        if (!s) continue;
        if (singleRe.test(s)) cnt++;
        else break;
      }
      if (cnt >= 2) return k;
    }
    return -1;
  }

  /* 一行多个选项：A. 甲 B. 乙 C. 丙 D. 丁（也支持无空格 A.甲B.乙C.丙D.丁 和 （A）甲（B）乙） */
  function optionMarks(s, needSpace) {
    var re = needSpace
      ? /(?:^|[\s　])[（(]?([A-H])\s*[）).、．:：。]\s*/g
      : /[（(]?([A-H])\s*[）).、．:：。]\s*/g;
    var marks = [];
    var m;
    while ((m = re.exec(s))) marks.push({ label: m[1], start: m.index, end: re.lastIndex });
    return marks;
  }

  function consecutiveMarks(marks, requireA) {
    for (var i = 0; i < marks.length; i++) {
      if (requireA && marks[i].label !== 'A') continue;
      var ok = marks.length - i >= 2;
      for (var j = i + 1; ok && j < marks.length; j++) {
        if (marks[j].label.charCodeAt(0) !== marks[j - 1].label.charCodeAt(0) + 1) ok = false;
      }
      if (ok) return i;
    }
    return -1;
  }

  function splitInlineOptions(line) {
    var s = String(line || '');
    var marks = optionMarks(s, true);
    var startIdx = consecutiveMarks(marks, false);
    if (startIdx < 0) {
      marks = optionMarks(s, false);
      startIdx = consecutiveMarks(marks, false);
    }
    if (startIdx < 0) return null;
    var opts = [];
    for (var k = startIdx; k < marks.length; k++) {
      var textEnd = k + 1 < marks.length ? marks[k + 1].start : s.length;
      var text = s.slice(marks[k].end, textEnd).trim();
      if (text) opts.push({ label: marks[k].label, text: text });
    }
    return opts.length >= 2 ? opts : null;
  }

  function splitStemInlineOptions(line) {
    var s = String(line || '');
    var marks = optionMarks(s, true);
    var startIdx = consecutiveMarks(marks, true);
    if (startIdx < 0) {
      marks = optionMarks(s, false);
      startIdx = consecutiveMarks(marks, true);
    }
    if (startIdx < 0) return null;
    var stem = s.slice(0, marks[startIdx].start).trim();
    if (!stem) return null;
    var opts = [];
    for (var k = startIdx; k < marks.length; k++) {
      var textEnd = k + 1 < marks.length ? marks[k + 1].start : s.length;
      var text = s.slice(marks[k].end, textEnd).trim();
      if (text) opts.push({ label: marks[k].label, text: text });
    }
    return opts.length >= 2 ? { stem: stem, options: opts } : null;
  }

  function parseQuestions(text) {
    var rawLines = normalizeText(text).replace(/\r\n?/g, '\n').split('\n');
    var keyStart = findAnswerKeyStart(rawLines);
    var keyMap = null;
    var lines = rawLines;
    if (keyStart >= 0) {
      keyMap = parseAnswerKey(rawLines.slice(keyStart).join('\n'));
      lines = rawLines.slice(0, keyStart);
    }
    var cards = [];
    var cur = null; // {num, stemLines:[], answer:'', explainLines:[], tail:false, explainClosed:false, awaitAnswer:false, awaitExplain:false}
    var curOptions = null;
    var skipSection = false;
    var curSection = '';

    function newCur(line) {
      return { num: numOf(line), section: curSection, stemLines: [line], answer: '', explainLines: [], tail: false, explainClosed: false, awaitAnswer: false, awaitExplain: false };
    }

    function startQuestion(line) {
      var so = splitStemInlineOptions(line);
      if (so) {
        cur = newCur(so.stem);
        curOptions = so.options;
      } else {
        cur = newCur(line);
      }
    }

    function flush() {
      if (!cur) return;
      var stem = cleanStem(cur.stemLines.join(' ')).replace(/\s+/g, ' ').trim();
      var ans = (cur.answer || '').trim();
      var explain = (cur.explainLines || []).join('\n').trim();
      var opts = curOptions;
      var num = cur.num;
      var section = cur.section;
      cur = null;
      curOptions = null;
      if (!stem) return;
      // 题干括号里的答案：选择题（ B ），判断题（√）（×）（对）（错）
      var bm = stem.match(/[（(]\s*([A-Ha-h]|√|×|对|错|正确|错误)\s*[）)]\s*[。.]?\s*$/);
      if (bm && !ans) {
        var bv = bm[1];
        if (opts && opts.length >= 2) {
          if (/^[A-Ha-h]$/.test(bv)) { ans = bv.toUpperCase(); stem = stem.slice(0, bm.index).trim(); }
        } else if (bv === '√' || bv === '×' || bv === '对' || bv === '错' || bv === '正确' || bv === '错误') {
          ans = (bv === '√' || bv === '对' || bv === '正确') ? '正确' : '错误';
          stem = stem.slice(0, bm.index).trim();
        }
      }
      // 末尾答案区：按题号补答案和解析（优先按章节匹配）
      if (!ans && keyMap && num != null) {
        var kk = (section && keyMap[section + ':' + num]) ? keyMap[section + ':' + num] : keyMap[num];
        if (kk) {
          ans = kk.answer || '';
          if (!explain && kk.explain) explain = kk.explain;
        }
      }
      var ansKey = ans.replace(/[。.，,；;]+$/, '').trim();
      if (/^(正确|错误|对|错|√|×)(?:\s*[（(].*[）)])?$/.test(ansKey)) {
        ansKey = (ansKey.charAt(0) === '正' || ansKey.charAt(0) === '对' || ansKey.charAt(0) === '√') ? '正确' : '错误';
      } else if (ansKey === 'T' || ansKey === 't' || ansKey === '是') ansKey = '正确';
      else if (ansKey === 'F' || ansKey === 'f' || ansKey === '否') ansKey = '错误';
      else if (curSection === '判断题' && /^[AB]$/.test(ansKey)) ansKey = ansKey === 'A' ? '正确' : '错误';
      if (opts && opts.length >= 2) {
        var letter = (ansKey.match(/[A-H]/) || [''])[0].toUpperCase();
        if (letter && opts.some(function (o) { return o.label === letter; })) {
          cards.push({ id: uid('c'), type: 'choice', stem: stem, options: opts, answer: letter, explain: explain, images: [] });
          return;
        }
        // 有选项但没识别到答案：不生成，避免错题污染
        return;
      }
      if (ansKey === '正确' || ansKey === '错误') {
        cards.push({ id: uid('c'), type: 'judge', stem: stem, answer: ansKey, explain: explain, images: [] });
        return;
      }
      if (ans) {
        // 填空 / 问答 → qa 卡
        cards.push({ id: uid('c'), type: 'qa', stem: stem, answer: normalizeFillAnswer(stem, ans), explain: explain, images: [] });
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) {
        if (cur && cur.explainLines.length) cur.explainClosed = true;
        continue;
      }
      if (PAGE_RE.test(line)) continue;
      line = line.replace(/^[-*•·]\s+/, '').trim();
      if (!line) continue;
      // 章节标题：判断是否跳过主观题章节
      var secM = line.match(SECTION_RE);
      if (secM) {
        curSection = normalizeSection(secM[1]);
        skipSection = SKIP_SECTION_RE.test(secM[1]);
        flush();
        continue;
      }
      if (skipSection) continue;

      var optM = line.match(OPT_RE);
      var ansM = line.match(ANS_RE);
      var ansOnlyM = !ansM && line.match(ANS_ONLY_RE);
      var expM = line.match(EXPLAIN_RE);
      var expOnlyM = !expM && line.match(EXPLAIN_ONLY_RE);
      var qM = line.match(/^\s*(?:第?\s*\d+\s*[题.、．)）]|\(\d+\)|（\d+）)?\s*(?:问|Q)\s*[:：]\s*(.+)$/i);
      var aM = line.match(/^\s*(?:答|A)\s*[:：]\s*(.+)$/i);

      // 上一行是「答案：」单独一行，这一行就是答案
      if (cur && cur.awaitAnswer) {
        cur.awaitAnswer = false;
        cur.answer = line.trim();
        continue;
      }
      // 上一行是「解析」单独一行，这一行就是解析
      if (cur && cur.awaitExplain) {
        cur.awaitExplain = false;
        cur.explainLines.push(line);
        continue;
      }
      // 解析行：附到当前题（可多行，空行结束）
      if (expM && cur) {
        cur.explainLines.push(expM[1].trim());
        continue;
      }
      if (expOnlyM && cur) { cur.awaitExplain = true; continue; }
      // 解析续行：空行之前、且不是新题/答案/选项/标题
      if (cur && cur.explainLines.length && !cur.explainClosed && !qM && !ansM && !ansOnlyM &&
          !(optM && !cur.answer) && !NUM_RE.test(line) && !/^#/.test(line) &&
          !/[（(]\s*(√|×|对|错)\s*[）)]\s*[。.]?\s*$/.test(line)) {
        cur.explainLines.push(line);
        continue;
      }
      if (qM) { flush(); cur = newCur(qM[1]); continue; }
      if (aM && cur && !curOptions && !cur.answer) { cur.answer = aM[1].trim(); continue; }
      if (ansM && cur) { cur.answer = ansM[1].trim(); continue; }
      if (ansOnlyM && cur) { cur.awaitAnswer = true; continue; }
      // 选项：A. / A、/ A) / （A）/ A 空格
      if (!optM && cur && !cur.answer) {
        var sm = line.match(/^\s*([A-H])\s+(.+)$/);
        if (sm) {
          var expect = curOptions && curOptions.length ? String.fromCharCode(curOptions[curOptions.length - 1].label.charCodeAt(0) + 1) : 'A';
          if (sm[1] === expect) optM = [line, sm[1], sm[2]];
        }
      }
      if (optM && cur && !cur.answer) {
        var optLine = line;
        var inlineAns = optLine.match(/\s*(?:【\s*(?:参考|标准|正确)?答案\s*】\s*[:：]?|(?:参考|标准|正确)?答案\s*[:：]\s*)(.+)$/);
        if (inlineAns) {
          cur.answer = inlineAns[1].trim();
          optLine = optLine.slice(0, inlineAns.index).trim();
        }
        if (!curOptions) curOptions = [];
        var inlineOpts = splitInlineOptions(optLine);
        if (inlineOpts) {
          inlineOpts.forEach(function (o) { curOptions.push(o); });
        } else {
          curOptions.push({ label: optM[1].toUpperCase(), text: optM[2].trim() });
        }
        continue;
      }
      // 当前题已收尾（有答案 / 有解析 / 判断题尾标），遇到新内容先收尾
      if (cur && (cur.answer || cur.explainLines.length || cur.tail)) flush();
      // 判断题尾部标记可独立成卡（保留 cur 以便后续解析行挂上）
      if (/[（(]\s*(√|×|对|错)\s*[）)]\s*[。.]?\s*$/.test(line) && !cur) {
        cur = newCur(line); cur.tail = true; continue;
      }
      // 新题干：带题号，或上一题已收尾
      if (NUM_RE.test(line) || !cur) {
        flush(); startQuestion(line); continue;
      }
      // 续行并入题干（选项之后出现的普通行视为新题干）
      if (curOptions && curOptions.length) {
        flush(); startQuestion(line);
      } else {
        cur.stemLines.push(line);
      }
    }
    flush();
    return cards;
  }

  /* 诊断：没识别到卡片时告诉用户缺什么 */
  function diagnoseQuestions(text) {
    var raw = normalizeText(text).replace(/\r\n?/g, '\n');
    var lines = raw.split('\n');
    var numbered = 0, optionLines = 0, answerLines = 0;
    var keyStart = findAnswerKeyStart(lines);
    var keyMap = keyStart >= 0 ? parseAnswerKey(lines.slice(keyStart).join('\n')) : {};
    lines.forEach(function (l) {
      var t = l.trim();
      if (!t) return;
      if (NUM_RE.test(t)) numbered++;
      if (OPT_RE.test(t) || splitInlineOptions(t)) optionLines++;
      if (ANS_RE.test(t) || ANS_ONLY_RE.test(t) || EXPLAIN_RE.test(t)) answerLines++;
    });
    var cards = parseQuestions(text);
    return {
      chars: raw.length,
      numbered: numbered,
      optionLines: optionLines,
      answerLines: answerLines,
      keyStart: keyStart,
      keyCount: Object.keys(keyMap).filter(function (k) { return /^\d+$/.test(k); }).length,
      cards: cards.length
    };
  }

  var api = {
    SAMPLE_DECK_ID: SAMPLE_DECK_ID,
    CARD_TYPES: CARD_TYPES,
    TYPE_LABEL: TYPE_LABEL,
    uid: uid,
    recKey: recKey,
    migrateRecKey: migrateRecKey,
    normalizeCard: normalizeCard,
    normalizeDeck: normalizeDeck,
    legacyToDeck: legacyToDeck,
    cardToQuestion: cardToQuestion,
    deckToQuestions: deckToQuestions,
    gradeQa: gradeQa,
    clozeCard: clozeCard,
    qaCard: qaCard,
    parseQuestions: parseQuestions,
    diagnoseQuestions: diagnoseQuestions
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.DeckCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
