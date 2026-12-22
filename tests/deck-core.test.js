/* deck-core 自测：node tests/deck-core.test.js */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const DeckCore = require('../js/deck-core.js');

let passed = 0;
function ok(name, fn) { fn(); passed++; console.log('ok -', name); }

/* 1. 卡组导入/导出往返 */
ok('deck export/import roundtrip', () => {
  const deck = DeckCore.normalizeDeck({
    id: 'deck-test', title: '测试卡组', source: '自测',
    cards: [
      { id: 'a', type: 'judge', stem: '地球是圆的。', answer: '对' },
      { id: 'b', type: 'choice', stem: '1+1=?', options: ['1', '2', '3'], answer: 'b' },
      { id: 'c', type: 'qa', stem: '水的化学式？', answer: 'H2O' }
    ]
  });
  const again = DeckCore.normalizeDeck(JSON.parse(JSON.stringify(deck)));
  assert.strictEqual(again.cards.length, 3);
  assert.strictEqual(again.cards[0].answer, '正确');
  assert.strictEqual(again.cards[1].answer, 'B');
  assert.strictEqual(again.cards[1].options[1].text, '2');
  const qs = DeckCore.deckToQuestions(again);
  assert.strictEqual(qs[0].type, '判断题');
  assert.strictEqual(qs[1].answerLetter, 'B');
  assert.strictEqual(qs[1].answerText, '2');
  assert.strictEqual(qs[2].type, '问答卡');
  assert.strictEqual(qs[2].answerText, 'H2O');
});

/* 2. 规则生成：选择 / 判断 / 填空 / 问答 */
ok('parseQuestions rule generation', () => {
  const text = [
    '1. 设备编号中，罗马数字表示（）。',
    'A. 设备顺序号',
    'B. 设备数量',
    'C. 安装单位编号',
    '答案：C',
    '',
    '2. 装设接地线应佩戴棉纱手套。（×）',
    '',
    '3. 相线颜色应为____色。',
    '答案：黄绿红',
    '',
    '问：水的沸点是多少？',
    '答：100℃',
    '',
    '4. 这道选择题没有答案行',
    'A. 甲',
    'B. 乙'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 4, JSON.stringify(cards, null, 1));
  assert.strictEqual(cards[0].type, 'choice');
  assert.strictEqual(cards[0].answer, 'C');
  assert.strictEqual(cards[0].options.length, 3);
  assert.strictEqual(cards[1].type, 'judge');
  assert.strictEqual(cards[1].answer, '错误');
  assert.strictEqual(cards[2].type, 'qa');
  assert.strictEqual(cards[2].answer, '黄绿红');
  assert.strictEqual(cards[3].type, 'qa');
  assert.strictEqual(cards[3].answer, '100℃');
});

/* 3. 手工圈选挖空 + 问答卡 */
ok('cloze and qa card', () => {
  const text = '装设接地线应佩戴绝缘手套。';
  const start = text.indexOf('绝缘手套');
  const card = DeckCore.clozeCard(text, start, start + 4);
  assert.strictEqual(card.type, 'qa');
  assert.strictEqual(card.answer, '绝缘手套');
  assert.ok(card.stem.indexOf('____') >= 0);
  assert.strictEqual(DeckCore.clozeCard(text, 2, 2), null);
  assert.strictEqual(DeckCore.qaCard('', 'x'), null);
  assert.strictEqual(DeckCore.qaCard('问题', '答案').answer, '答案');
});

/* 4. 进度隔离与旧键迁移 */
ok('progress isolation and legacy key migration', () => {
  assert.strictEqual(DeckCore.recKey('deckA', 'c1'), 'deckA:c1');
  assert.notStrictEqual(DeckCore.recKey('deckA', 'c1'), DeckCore.recKey('deckB', 'c1'));
  assert.strictEqual(DeckCore.migrateRecKey('809'), 'hv-electrician:q809');
  assert.strictEqual(DeckCore.migrateRecKey('deckA:c1'), 'deckA:c1');
});

/* 5. qa 自评判分 */
ok('qa self grading', () => {
  const rec = { w: 0, r: 0, fav: false, last: null };
  DeckCore.gradeQa(rec, true);
  assert.strictEqual(rec.r, 1); assert.strictEqual(rec.last, 'right');
  DeckCore.gradeQa(rec, false);
  assert.strictEqual(rec.w, 1); assert.strictEqual(rec.last, 'wrong');
});

/* 6. 示例卡组完整性 */
ok('sample deck integrity', () => {
  const deck = DeckCore.normalizeDeck(JSON.parse(
    fs.readFileSync(path.join(__dirname, '../decks/sample-hv.json'), 'utf8')));
  assert.strictEqual(deck.id, 'hv-electrician');
  assert.strictEqual(deck.cards.length, 1425);
  const judge = deck.cards.filter(c => c.type === 'judge');
  const choice = deck.cards.filter(c => c.type === 'choice');
  assert.strictEqual(judge.length, 838);
  assert.strictEqual(choice.length, 587);
  judge.forEach(c => assert.ok(c.answer === '正确' || c.answer === '错误', c.id));
  choice.forEach(c => assert.ok(c.options.some(o => o.label === c.answer), c.id));
  const q809 = deck.cards.filter(c => c.id === 'q809')[0];
  assert.ok(q809); assert.strictEqual(q809.answer, '错误');
});

/* 7. 旧题库转换与进度键对齐 */
ok('legacy conversion aligns progress keys', () => {
  const deck = DeckCore.legacyToDeck([
    { n: 809, type: '判断题', stem: '题干', options: [], answerText: '错误', explain: '', images: ['img/image16.jpg'] }
  ]);
  assert.strictEqual(deck.cards[0].id, 'q809');
  assert.strictEqual(DeckCore.migrateRecKey('809'), DeckCore.recKey(deck.id, deck.cards[0].id));
});

/* 8. 示例文档可被规则识别 */
ok('sample document parses into expected cards', () => {
  const text = fs.readFileSync(path.join(__dirname, '../decks/sample-doc.md'), 'utf8');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 12);
  const byType = t => cards.filter(c => c.type === t);
  assert.strictEqual(byType('judge').length, 4);
  assert.strictEqual(byType('choice').length, 3);
  assert.strictEqual(byType('qa').length, 5);
  assert.deepStrictEqual(byType('judge').map(c => c.answer), ['正确', '错误', '正确', '错误']);
  assert.deepStrictEqual(byType('choice').map(c => c.answer), ['B', 'C', 'C']);
  assert.strictEqual(byType('qa')[0].answer, '119');
  assert.strictEqual(byType('qa')[2].answer, '119；120');
  assert.strictEqual((byType('qa')[2].stem.match(/____/g) || []).length, 2);
  assert.ok(byType('qa')[0].stem.indexOf('____') >= 0);
  cards.forEach(c => assert.ok(c.explain && c.explain.length > 0, c.id));
  assert.ok(cards[4].explain.indexOf('切断电源') >= 0);
});

/* 9. 解析识别：单行 / 多行 / 【解析】 / 答案解析 / 问答 */
ok('parseQuestions keeps explanations', () => {
  const text = [
    '1. 发现有人触电时，应先切断电源再施救。（√）',
    '解析：正确表述：发现有人触电时，应先切断电源再施救。',
    '',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '答案：B',
    '解析：首先应切断电源。',
    '所以空缺处的正确答案是 B「切断电源」。',
    '',
    '3. 安全帽的主要作用是防止头部受到伤害。',
    '答案：正确',
    '【解析】该表述正确。',
    '',
    '4. 我国的火警电话是____。',
    '答案：119',
    '答案解析：火警电话是 119。',
    '',
    '问：心肺复苏时胸外按压的频率是多少？',
    '答：每分钟 100～120 次。',
    '解析：按压频率为每分钟 100～120 次。'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 5, JSON.stringify(cards, null, 1));
  assert.strictEqual(cards[0].type, 'judge');
  assert.strictEqual(cards[0].explain, '正确表述：发现有人触电时，应先切断电源再施救。');
  assert.strictEqual(cards[1].type, 'choice');
  assert.strictEqual(cards[1].answer, 'B');
  assert.strictEqual(cards[1].explain, '首先应切断电源。\n所以空缺处的正确答案是 B「切断电源」。');
  assert.strictEqual(cards[2].type, 'judge');
  assert.strictEqual(cards[2].explain, '该表述正确。');
  assert.strictEqual(cards[3].type, 'qa');
  assert.strictEqual(cards[3].answer, '119');
  assert.strictEqual(cards[3].explain, '火警电话是 119。');
  assert.strictEqual(cards[4].type, 'qa');
  assert.strictEqual(cards[4].explain, '按压频率为每分钟 100～120 次。');
});

/* 10. 试卷格式：末尾统一答案（带「参考答案」标题） */
ok('exam paper with answer key heading', () => {
  const text = [
    '一、判断题',
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 灭火器可以放在高温暴晒的地方。（ ）',
    '二、单选题',
    '3. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    'C. 打开门窗通风',
    '4. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 黄色',
    'C. 绿色',
    '三、填空题',
    '5. 我国的火警电话是____。',
    '参考答案',
    '1.√ 2.× 3.B 4.C 5. 119'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 5, JSON.stringify(cards, null, 1));
  assert.deepStrictEqual(cards.map(c => c.type), ['judge', 'judge', 'choice', 'choice', 'qa']);
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误', 'B', 'C', '119']);
});

/* 11. 试卷格式：没有标题的末尾答案、区间写法、带解析 */
ok('exam paper answer key without heading, range and explanations', () => {
  const text = [
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 灭火器可以放在高温暴晒的地方。（ ）',
    '3. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    'C. 打开门窗通风',
    '4. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 黄色',
    'C. 绿色',
    '1-4 √×BC'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 4, JSON.stringify(cards, null, 1));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误', 'B', 'C']);

  const text2 = [
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '参考答案及解析',
    '1.√ 解析：正确表述：发现有人触电时，应先切断电源再施救。',
    '2.B 解析：首先应切断电源。'
  ].join('\n');
  const cards2 = DeckCore.parseQuestions(text2);
  assert.strictEqual(cards2.length, 2, JSON.stringify(cards2, null, 1));
  assert.strictEqual(cards2[0].answer, '正确');
  assert.strictEqual(cards2[0].explain, '正确表述：发现有人触电时，应先切断电源再施救。');
  assert.strictEqual(cards2[1].answer, 'B');
  assert.strictEqual(cards2[1].explain, '首先应切断电源。');
});

/* 12. 试卷格式：题号 / 答案 对照表 */
ok('exam paper answer table', () => {
  const text = [
    '1. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '2. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 黄色',
    'C. 绿色',
    '题号 1 2',
    '答案 B C'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 2, JSON.stringify(cards, null, 1));
  assert.deepStrictEqual(cards.map(c => c.answer), ['B', 'C']);
});

/* 13. 主观题 / 计算题章节跳过 */
ok('subjective and calculation sections are skipped', () => {
  const text = [
    '一、判断题',
    '1. 安全帽的主要作用是防止头部受到伤害。（√）',
    '二、简答题',
    '2. 简述发现电气火灾时的处置步骤。',
    '答案：先切断电源，再用灭火器灭火。',
    '三、计算题',
    '3. 计算 220V 电路中的电流。',
    '答案：I = U / R = 22A',
    '四、单选题',
    '4. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '答案：B'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 2, JSON.stringify(cards, null, 1));
  assert.deepStrictEqual(cards.map(c => c.type), ['judge', 'choice']);
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B']);
});

/* 14. 示例试卷文档 */
ok('sample exam document parses with answer key', () => {
  const text = fs.readFileSync(path.join(__dirname, '../decks/sample-exam.md'), 'utf8');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 6, JSON.stringify(cards, null, 1));
  assert.deepStrictEqual(cards.map(c => c.type), ['judge', 'judge', 'judge', 'choice', 'choice', 'qa']);
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误', '正确', 'B', 'C', '119；120']);
});

/* 15. 选项写在同一行（含无空格、题干与选项同行） */
ok('inline options on one line', () => {
  const text = [
    '一、判断题',
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '二、单选题',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭 B. 切断电源 C. 打开门窗通风 D. 继续观察',
    '3. 安全出口标志的颜色通常是？',
    'A.红色B.黄色C.绿色D.蓝色',
    '4. 使用灭火器时，喷射口应对准火焰的？',
    'A、上部  B、中部',
    'C、根部  D、任意位置',
    '5. 题干和选项在同一行的是哪道题？ A. 甲 B. 乙 C. 丙 D. 丁',
    '参考答案',
    '1.√ 2.B 3.C 4.C 5.A'
  ].join('\n');
  const cards = DeckCore.parseQuestions(text);
  assert.strictEqual(cards.length, 5, JSON.stringify(cards, null, 1));
  assert.deepStrictEqual(cards.map(c => c.type), ['judge', 'choice', 'choice', 'choice', 'choice']);
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B', 'C', 'C', 'A']);
  assert.deepStrictEqual(cards[1].options.map(o => o.text), ['用水直接扑灭', '切断电源', '打开门窗通风', '继续观察']);
  assert.deepStrictEqual(cards[2].options.map(o => o.text), ['红色', '黄色', '绿色', '蓝色']);
  assert.deepStrictEqual(cards[3].options.map(o => o.text), ['上部', '中部', '根部', '任意位置']);
  assert.strictEqual(cards[4].stem, '题干和选项在同一行的是哪道题？');
});

/* 16. 宽松格式：全角、Markdown 加粗、括号答案、答案换行、答案区多种写法 */
ok('lenient formats and answer key variants', () => {
  // 全角数字/字母 + 末尾答案区
  let cards = DeckCore.parseQuestions([
    '１．发现有人触电时，应先切断电源再施救。（ ）',
    '２．发现电气火灾时，首先应该做什么？',
    'Ａ．用水直接扑灭',
    'Ｂ．切断电源',
    '参考答案',
    '１．√ ２．Ｂ'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B']);

  // Markdown 加粗 + 解析
  cards = DeckCore.parseQuestions([
    '**1. 发现有人触电时，应先切断电源再施救。（√）**',
    '**解析：正确表述。**',
    '',
    '**2. 发现电气火灾时，首先应该做什么？**',
    '**A. 用水直接扑灭**',
    '**B. 切断电源**',
    '**答案：B**',
    '**解析：先切断电源。**'
  ].join('\n'));
  assert.strictEqual(cards.length, 2);
  assert.strictEqual(cards[0].explain, '正确表述。');
  assert.strictEqual(cards[1].answer, 'B');
  assert.strictEqual(cards[1].explain, '先切断电源。');

  // 题干括号里的答案
  cards = DeckCore.parseQuestions([
    '1. 发现电气火灾时，首先应该做什么？（ B ）',
    'A. 用水直接扑灭',
    'B. 切断电源'
  ].join('\n'));
  assert.strictEqual(cards.length, 1);
  assert.strictEqual(cards[0].answer, 'B');
  assert.strictEqual(cards[0].stem, '发现电气火灾时，首先应该做什么？');

  // 【答案】/ 正确答案是 / 答案单独一行
  cards = DeckCore.parseQuestions([
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '【答案】正确',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '正确答案是B',
    '3. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '答案：',
    'B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B', 'B']);

  // 答案区：短横线 / 括号 / 句号分隔、无空格连写、区间带顿号、章节前缀
  cards = DeckCore.parseQuestions([
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '3. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '参考答案',
    '1-√ 2-B 3。（B）'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B', 'B']);

  cards = DeckCore.parseQuestions([
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '3. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '参考答案',
    '1.√2.B3.B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B', 'B']);

  cards = DeckCore.parseQuestions([
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '3. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '参考答案',
    '1-3：√、B、B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', 'B', 'B']);

  cards = DeckCore.parseQuestions([
    '一、判断题',
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 灭火器可以放在高温暴晒的地方。（ ）',
    '二、单选题',
    '3. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '参考答案',
    '一、判断题：1-2 √×',
    '二、单选题：3.B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误', 'B']);

  // Markdown 表格答案 / 竖排对照表
  cards = DeckCore.parseQuestions([
    '1. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '2. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '',
    '| 题号 | 1 | 2 |',
    '| --- | --- | --- |',
    '| 答案 | B | B |'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['B', 'B']);

  cards = DeckCore.parseQuestions([
    '1. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '2. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '参考答案',
    '题号',
    '1',
    '2',
    '答案',
    'B',
    'B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['B', 'B']);

  // 页脚、空格选项、字间空格、T/F、判断题 A/B、解析单独一行、列表符号
  cards = DeckCore.parseQuestions([
    '1. 发现电气火灾时，首先应该做什么？',
    'A 用水直接扑灭',
    'B 切断电源',
    '第 1 页 共 3 页',
    '答案：B'
  ].join('\n'));
  assert.strictEqual(cards.length, 1);
  assert.strictEqual(cards[0].answer, 'B');

  cards = DeckCore.parseQuestions('1. 发 现 有 人 触 电 时 ， 应 先 切 断 电 源 再 施 救 。 （ √ ）');
  assert.strictEqual(cards.length, 1);
  assert.strictEqual(cards[0].answer, '正确');

  cards = DeckCore.parseQuestions([
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '答案：T',
    '2. 灭火器可以放在高温暴晒的地方。（ ）',
    '答案：F'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误']);

  cards = DeckCore.parseQuestions([
    '一、判断题',
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 灭火器可以放在高温暴晒的地方。（ ）',
    '参考答案',
    '1.A 2.B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误']);

  cards = DeckCore.parseQuestions([
    '1. 发现有人触电时，应先切断电源再施救。（√）',
    '解析',
    '正确表述：发现有人触电时，应先切断电源再施救。'
  ].join('\n'));
  assert.strictEqual(cards[0].explain, '正确表述：发现有人触电时，应先切断电源再施救。');

  cards = DeckCore.parseQuestions('- 1. 发现有人触电时，应先切断电源再施救。（√）\n- 2. 灭火器可以放在高温暴晒的地方。（×）');
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误']);
});

/* 17. 诊断信息 */
ok('diagnoseQuestions reports what is missing', () => {
  const d1 = DeckCore.diagnoseQuestions('1. 发现有人触电时，应先切断电源再施救。（ ）\n2. 灭火器可以放在高温暴晒的地方。（ ）');
  assert.strictEqual(d1.cards, 0);
  assert.strictEqual(d1.numbered, 2);
  assert.strictEqual(d1.answerLines, 0);
  assert.strictEqual(d1.keyCount, 0);
  const d2 = DeckCore.diagnoseQuestions('1. 发现有人触电时，应先切断电源再施救。（√）');
  assert.strictEqual(d2.cards, 1);
});

/* 18. 分节重新编号的答案区 + 选项行尾答案 */
ok('section-restarting answer keys and inline answers', () => {
  let cards = DeckCore.parseQuestions([
    '一、判断题',
    '1. 发现有人触电时，应先切断电源再施救。（ ）',
    '2. 灭火器可以放在高温暴晒的地方。（ ）',
    '二、单选题',
    '1. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭',
    'B. 切断电源',
    '2. 安全出口标志的颜色通常是？',
    'A. 红色',
    'B. 绿色',
    '参考答案',
    '一、判断题',
    '1.√ 2.×',
    '二、单选题',
    '1.B 2.B'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['正确', '错误', 'B', 'B']);

  cards = DeckCore.parseQuestions([
    '1. 发现电气火灾时，首先应该做什么？',
    'A. 用水直接扑灭 B. 切断电源 C. 打开门窗通风 D. 继续观察 答案：B',
    '2. 安全出口标志的颜色通常是？',
    'A.红色B.黄色C.绿色D.蓝色答案：C'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['B', 'C']);
});

/* 19. 填空题多个空的答案用「；」分隔 */
ok('multi-blank fill answers are separated', () => {
  let cards = DeckCore.parseQuestions([
    '1. 我国的火警电话是____，急救电话是____。',
    '答案：119 120',
    '',
    '2. 装设接地线应先____，再____。',
    '答案：切断电源、验电',
    '',
    '3. 我国的火警电话是____，急救电话是____。',
    '答案：119；120',
    '',
    '4. 干粉灭火器使用前应先____，使干粉松动。',
    '答案：上下摇晃',
    '',
    '5. 心肺复苏时胸外按压的频率是____。',
    '答案：每分钟 100～120 次'
  ].join('\n'));
  assert.deepStrictEqual(cards.map(c => c.answer), ['119；120', '切断电源；验电', '119；120', '上下摇晃', '每分钟 100～120 次']);

  cards = DeckCore.parseQuestions([
    '1. 我国的火警电话是____，急救电话是____。',
    '',
    '参考答案',
    '1. 119；120'
  ].join('\n'));
  assert.strictEqual(cards.length, 1);
  assert.strictEqual(cards[0].answer, '119；120');
});

console.log('\nAll ' + passed + ' tests passed.');
