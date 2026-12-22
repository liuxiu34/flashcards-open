const fs=require('fs'), path=require('path');
let JSDOM;
try{ ({JSDOM}=require('jsdom')); }catch(e){ console.log('skip: jsdom not installed (npm i -D jsdom)'); process.exit(0); }
const root=require('path').join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const errors=[];
const dom=new JSDOM(html,{url:'http://localhost/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window;
w.addEventListener('error',e=>errors.push(String(e.message||e.error)));
// fetch polyfill: read local files
w.fetch=async(url)=>{ const fp=path.join(root,url); const ok=fs.existsSync(fp);
  return {ok, json:async()=>JSON.parse(fs.readFileSync(fp,'utf8')), text:async()=>fs.readFileSync(fp,'utf8')}; };
w.scrollTo=()=>{}; w.confirm=()=>true;
w.HTMLElement.prototype.scrollIntoView=()=>{};
// seed legacy progress: q809 wrong, q1 right, fav q2
w.localStorage.setItem('hv_flashcards_v2',JSON.stringify({rec:{'809':{w:2,r:0,fav:false,last:'wrong'},'1':{w:0,r:3,fav:false,last:'right'},'2':{w:0,r:1,fav:true,last:'right'}},exam:null}));
const core=fs.readFileSync(path.join(root,'js/deck-core.js'),'utf8');
w.eval(core);
const inline=[...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(m=>m[1]).join('\n');
w.eval(inline);
(async()=>{
  const F=w.__flash;
  await F.ensureDecks();
  const QS=F.getQS();
  console.log('QS length',QS.length);
  console.log('brand',w.document.getElementById('brandTitle').textContent);
  console.log('sub',w.document.getElementById('sub').textContent);
  console.log('legacy rec migrated',JSON.stringify(F.DB.rec['hv-electrician:q809']),JSON.stringify(F.DB.rec['hv-electrician:q1']));
  F.show('practice');
  console.log('practice stage has card',!!w.document.querySelector('#stage .card'));
  console.log('rec keys',Object.keys(F.DB.rec)); console.log('tabs',[...w.document.querySelectorAll('#tabs .tab')].map(b=>b.textContent).join(' | '));
  F.show('decks');
  console.log('deck packs',w.document.querySelectorAll('#packStage .pack').length, w.document.getElementById('packInfo').textContent.replace(/\s+/g,' ').slice(0,120));
  console.log('pack dots',w.document.querySelectorAll('#packDots .pack-dot').length,'center pack',!!w.document.querySelector('#packStage .pack.is-center'));
  // deck sub-tabs + editor search/pagination
  console.log('deck subtabs',[...w.document.querySelectorAll('#deckSubtabs .tab')].map(b=>b.dataset.deckTab).join(' | '),'choose shown',w.document.getElementById('deckPaneChoose').style.display!=='none');
  w.document.querySelector('#deckSubtabs .tab[data-deck-tab="import"]').click();
  console.log('import pane shown',w.document.getElementById('deckPaneImport').style.display!=='none');
  w.document.getElementById('btnTrySample').click();
  await new Promise(r=>setTimeout(r,100));
  const edRows=()=>w.document.querySelectorAll('#editorList .edit-row').length;
  console.log('editor tab',w.document.querySelector('#deckSubtabs .tab[aria-pressed="true"]').dataset.deckTab,'rows',edRows(),'status',w.document.getElementById('edStatus').textContent);
  const si=w.document.getElementById('edSearchInput');
  si.value='10'; si.dispatchEvent(new w.Event('input',{bubbles:true}));
  console.log('search #10 hit',w.document.querySelector('#editorList .edit-row.is-hit b').textContent,w.document.querySelector('#editorList .edit-row.is-hit [data-f="answer"]').value);
  w.document.getElementById('edSearchClear').click();
  const ps=w.document.getElementById('edPageSize'); ps.value='10'; ps.dispatchEvent(new w.Event('change',{bubbles:true}));
  console.log('page size 10 rows',edRows(),'pager',w.document.getElementById('edPager').textContent.replace(/\s+/g,' ').slice(0,40));
  w.document.querySelector('#edPager [data-pg="next"]').click();
  console.log('page 2 rows',edRows(),'first',w.document.querySelector('#editorList .edit-row b').textContent);
  // custom qa deck + self grade + isolation
  const deck=w.DeckCore.normalizeDeck({id:'deck-qa',title:'问答测试',cards:[{id:'c1',type:'qa',stem:'水的化学式？',answer:'H2O'}]});
  F.DB.decks.push(deck); F.applyDeck(deck); F.show('practice');
  console.log('qa front',w.document.querySelector('#stage .stem').textContent, !!w.document.querySelector('[data-qaflip]'));
  F.flip();
  console.log('qa back self buttons',w.document.querySelectorAll('[data-self]').length);
  F.selfGrade(false);
  console.log('qa rec',JSON.stringify(F.DB.rec['deck-qa:c1']));
  F.show('wrongbook');
  console.log('wrongbook rows',w.document.querySelectorAll('#wbList .wb-row').length);
  F.show('exam');
  console.log('exam qa-only stage',w.document.getElementById('examStage').textContent.replace(/\s+/g,' ').slice(0,80));
  // back to sample, exam build + draft
  const sample=w.DeckCore.normalizeDeck(JSON.parse(fs.readFileSync(path.join(root,'decks/sample-hv.json'),'utf8')));
  F.applyDeck(sample); F.show('exam');
  console.log('exam list',F.state.exam.list.length,'draft saved',!!w.localStorage.getItem('flashcards_open_exam_draft_v1'));
  console.log('exam buttons',[...w.document.querySelectorAll('.exam-hud .btn')].map(b=>b.textContent).join(' | '));
  console.log('JS errors',errors);
  if(errors.length||QS.length!==1425) process.exit(1);
  console.log('SMOKE OK'); process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
