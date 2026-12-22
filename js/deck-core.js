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
   *  选择题：题干行（可带题号）+ A. / A、/ （A）选项行 + 「答案：B」行
   *  判断题：题干以（√）（×）（对）（错）结尾，或题干后跟「答案：正确/错误」
   *  填空题：题干含 ____ 或（  ）+「答案：xxx」→ 转 qa 卡
   *  问答题：「问：…」/「Q：…」+「答：…」/「A：…」
   *  解析：题目后跟「解析：…」/「【解析】…」/「答案解析：…」行，可多行（空行结束），挂到卡片 explain
   */
  var OPT_RE = /^\s*[（(]?([A-H])[）).、．:：]\s*(.+)$/;
  var ANS_RE = /^\s*(?:参考)?答案\s*[:：]?\s*(.+)$/;
  var EXPLAIN_RE = /^\s*(?:【\s*解析\s*】\s*[:：]?|(?:答案|试题)?解析\s*[:：])\s*(.*)$/;
  var NUM_RE = /^\s*(?:第?\s*\d+\s*[题.、．)）]|\(\d+\)|（\d+）)\s*/;

  function cleanStem(s) { return String(s || '').replace(NUM_RE, '').trim(); }

  function parseQuestions(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    var cards = [];
    var cur = null; // {stemLines:[], answer:'', explainLines:[], tail:false, explainClosed:false}
    var curOptions = null;

    function newCur(line) {
      return { stemLines: [line], answer: '', explainLines: [], tail: false, explainClosed: false };
    }

    function flush() {
      if (!cur) return;
      var stem = cleanStem(cur.stemLines.join(' ')).replace(/\s+/g, ' ').trim();
      var ans = (cur.answer || '').trim();
      var explain = (cur.explainLines || []).join('\n').trim();
      var opts = curOptions;
      cur = null;
      curOptions = null;
      if (!stem) return;
      // 判断题：题干尾部标记
      var m = stem.match(/[（(]\s*(√|×|对|错|正确|错误)\s*[）)]\s*[。.]?\s*$/);
      if (m && !ans) {
        ans = (m[1] === '√' || m[1] === '对' || m[1] === '正确') ? '正确' : '错误';
        stem = stem.slice(0, m.index).trim();
      }
      if (opts && opts.length >= 2) {
        var letter = (ans.match(/[A-H]/) || [''])[0].toUpperCase();
        if (letter && opts.some(function (o) { return o.label === letter; })) {
          cards.push({ id: uid('c'), type: 'choice', stem: stem, options: opts, answer: letter, explain: explain, images: [] });
          return;
        }
        // 有选项但没识别到答案：不生成，避免错题污染
        return;
      }
      if (ans === '正确' || ans === '错误' || ans === '对' || ans === '错' || ans === '√' || ans === '×') {
        cards.push({ id: uid('c'), type: 'judge', stem: stem, answer: (ans === '对' || ans === '√') ? '正确' : (ans === '错' || ans === '×') ? '错误' : ans, explain: explain, images: [] });
        return;
      }
      if (ans) {
        // 填空 / 问答 → qa 卡
        cards.push({ id: uid('c'), type: 'qa', stem: stem, answer: ans, explain: explain, images: [] });
      }
    }

    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line) {
        if (cur && cur.explainLines.length) cur.explainClosed = true;
        continue;
      }
      var optM = line.match(OPT_RE);
      var ansM = line.match(ANS_RE);
      var expM = line.match(EXPLAIN_RE);
      var qM = line.match(/^\s*(?:问|Q)\s*[:：]\s*(.+)$/i);
      var aM = line.match(/^\s*(?:答|A)\s*[:：]\s*(.+)$/i);

      // 解析行：附到当前题（可多行，空行结束）
      if (expM && cur) {
        cur.explainLines.push(expM[1].trim());
        continue;
      }
      // 解析续行：空行之前、且不是新题/答案/选项/标题
      if (cur && cur.explainLines.length && !cur.explainClosed && !qM && !ansM &&
          !(optM && !cur.answer) && !NUM_RE.test(line) && !/^#/.test(line) &&
          !/[（(]\s*(√|×|对|错)\s*[）)]\s*[。.]?\s*$/.test(line)) {
        cur.explainLines.push(line);
        continue;
      }
      if (qM) { flush(); cur = newCur(qM[1]); continue; }
      if (aM && cur && !curOptions && !cur.answer) { cur.answer = aM[1].trim(); continue; }
      if (ansM && cur) { cur.answer = ansM[1].trim(); continue; }
      if (optM && cur && !cur.answer) {
        if (!curOptions) curOptions = [];
        curOptions.push({ label: optM[1].toUpperCase(), text: optM[2].trim() });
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
        flush(); cur = newCur(line); continue;
      }
      // 续行并入题干（选项之后出现的普通行视为新题干）
      if (curOptions && curOptions.length) {
        flush(); cur = newCur(line);
      } else {
        cur.stemLines.push(line);
      }
    }
    flush();
    return cards;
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
    parseQuestions: parseQuestions
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.DeckCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
