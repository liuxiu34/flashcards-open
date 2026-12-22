/* 把旧 data.js（window.QUESTIONS）转成示例卡组 decks/sample-hv.json
 * 用法：node tools/build-sample-deck.js <data.js 路径>
 */
const fs = require('fs');
const path = require('path');
const DeckCore = require('../js/deck-core.js');

const src = process.argv[2] || path.join(__dirname, '../../deploy/upload-extracted/flashcards/data.js');
const text = fs.readFileSync(src, 'utf8');
const m = text.match(/=\s*(\[[\s\S]*\])\s*;?\s*$/);
if (!m) { console.error('无法解析 data.js'); process.exit(1); }
const questions = JSON.parse(m[1]);
const deck = DeckCore.legacyToDeck(questions);
const out = path.join(__dirname, '../decks/sample-hv.json');
fs.writeFileSync(out, JSON.stringify(deck, null, 1) + '\n');
const byType = {};
deck.cards.forEach(c => { byType[c.type] = (byType[c.type] || 0) + 1; });
console.log('wrote', out, deck.cards.length, 'cards', byType);
