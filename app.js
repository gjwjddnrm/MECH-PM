(function(){
/* ======================= 공통 ======================= */
const $=id=>document.getElementById(id);
const pad=n=>String(n).padStart(2,'0');
const iso=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
let TODAY=iso(new Date());   // 자정을 넘기면 갱신 (dayTick)
function dayTick(){const t=iso(new Date());if(t!==TODAY){TODAY=t;if(S&&S.month&&S.month<t.slice(0,7))S.month=t.slice(0,7);return true;}return false;}
const parse=s=>{if(!s)return null;const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d)};
const days=(a,b)=>Math.round((parse(b)-parse(a))/864e5);
const md=s=>s?Number(s.slice(5,7))+'/'+Number(s.slice(8,10)):'';
const fmt=n=>{n=Number(n)||0;return Number.isInteger(n)?n.toLocaleString('ko-KR'):n.toLocaleString('ko-KR',{maximumFractionDigits:2})};
const isDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
const DOW='일월화수목금토';
function h(tag,attrs,...kids){const e=document.createElement(tag);
  /* 브라우저가 입력한 내용을 따로 저장·추천하지 않게 기본 '자동완성 끔' (비밀번호 칸은 각자 지정) */
  if(tag==='input'||tag==='textarea')e.setAttribute('autocomplete','off');
  if(attrs)for(const [k,v] of Object.entries(attrs)){if(v==null||v===false)continue;
    if(k==='class')e.className=v;else if(k==='text')e.textContent=v;else if(k.startsWith('on'))e[k]=v;else if(k==='style')e.style.cssText=v;else if(k in e&&k!=='list')e[k]=v;else e.setAttribute(k,v===true?'':v);}
  for(const c of kids.flat()){if(c==null||c===false)continue;e.append(c instanceof Node?c:document.createTextNode(String(c)));}return e;}
const icon=id=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('class','i');const u=document.createElementNS('http://www.w3.org/2000/svg','use');u.setAttribute('href','#'+id);s.append(u);return s;};
function armed(btn,label,confirmLabel,fn){btn.onclick=()=>{if(btn.dataset.armed!=='1'){btn.dataset.armed='1';btn.textContent=confirmLabel;setTimeout(()=>{btn.dataset.armed='';btn.textContent=label},3000);return;}btn.dataset.armed='';btn.textContent=label;fn();};}
function setStatus(msg,ms){const s=$('status');s.textContent=msg||'';s.hidden=!msg;if(msg&&ms)setTimeout(()=>{if(s.textContent===msg)s.hidden=true;},ms);}
function download(name,data,type){const url=URL.createObjectURL(new Blob([data],{type}));const a=h('a',{href:url,download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);}

/* ======================= 저장소 =======================
   모든 읽기·쓰기는 보안 코어(sec.js, window.MSec)를 거쳐 암호화됩니다.
   저장 폴더 구조 (파일 내용은 모두 AES-256 암호문)
     보안정보.json                      잠금 정보 (솔트·감싼 자료 키, 비밀번호·실명 없음)
     설정.enc                           현장명·담당자·공기
     작업일보/2026/2026-12-02.enc        하루 한 파일
     원본PDF/2026/2026-12-02_xxxx.enc    올린 원본 PDF (암호화)
     공정/작업목록.enc · 이슈/이슈목록.enc · 일일기록/2026-12.enc
     임시/작성중.enc                     잠글 때 저장 안 한 작성 내용 보관 */
const Sec=window.MSec;

/* ======================= 데이터 ======================= */
const S={cfg:{},tasks:[],daily:{},issues:[],reports:{},repAll:{},draftsBy:{},month:TODAY.slice(0,7),drafts:[],q:'',pf:'',sortBy:'proc',checked:new Set(),editingTask:null,tab:{},dailyDate:TODAY};
/* 협력업체별로 작업일보 · 계획을 따로 보관. 첫 업체(c0)는 예전 경로 그대로, 추가 업체는 업체작업일보/<id>/ 아래 */
const SUB0='c0',repDir=id=>id===SUB0?'작업일보':`업체작업일보/${id}`,repPath=(id,k)=>`${repDir(id)}/${k.slice(0,4)}/${k}`;
const draftPath=id=>id===SUB0?'임시/작성중':`임시/작성중_${id}`,draftPdfPath=(id,i)=>id===SUB0?`임시/원본_${i}`:`임시/원본_${id}_${i}`;
const P={cfg:'설정',tasks:'공정/작업목록',issues:'이슈/이슈목록',report:k=>repPath(curSubId(),k),daily:ym=>`일일기록/${ym}`,get draft(){return draftPath(curSubId());},draftPdf:i=>draftPdfPath(curSubId(),i)};
function subs(){const c=S.cfg;if(Array.isArray(c.subs)&&c.subs.length)return c.subs;const cf={};for(const r of Object.values(S.repAll?.[SUB0]||{}))for(const e of r.entries||[]){const n=(e.company||'').trim();if(n)cf[n]=(cf[n]||0)+1;}
  return[{id:SUB0,name:c.mplan?.company||topN(cf,1)[0]||'협력업체 1',pre:c.mplan?.pre||'소방'}];}
const curSubId=()=>{const id=S.cfg.subCur||SUB0;return subs().some(x=>x.id===id)?id:subs()[0].id;};
const curSub=()=>subs().find(x=>x.id===curSubId());
/* 다른 공종 인원인지: 공정 글자가 이 업체 공종이 아니라 다른 협력업체 공종(소방 등)으로 시작하면 그 공종을 돌려줌 */
const preOf=x=>x?.pre||(x?.id===SUB0?'소방':'');
function foreignPre(e,sb){const own=preOf(sb),p=String(e?.process||'').trim();if(!own||!p||p.startsWith(own))return'';
  return [...new Set(['소방',...subs().map(preOf)].filter(Boolean))].find(x=>x!==own&&p.startsWith(x))||'';}
/* 불러온 작업일보가 어느 협력업체 것인지: {s,why} 확실 · {ask:공종,many} 모름 · null 지금 업체 그대로 */
function guessSub(fn,ents,cur){const L=subs(),nf=normCoName(fn).replace(/\.pdf$/i,'');
  const byName=L.filter(x=>x.name&&nf.includes(normCoName(x.name)));if(byName.length===1)return{s:byName[0],why:'파일 이름'};
  const ps=ents.map(e=>String(e.process||'').trim()).filter((p,i)=>p&&(ents[i].name||'').trim());if(!ps.length)return null;
  const fit=x=>{const p=preOf(x);return p?ps.filter(q=>q.startsWith(p)).length:0;};if(fit(cur)*2>=ps.length)return null;
  const pres=[...new Set(['소방','기계','전기',...L.map(preOf)].filter(Boolean))],top=pres.map(p=>[p,ps.filter(q=>q.startsWith(p)).length]).sort((a,b)=>b[1]-a[1])[0];
  if(!top||top[1]*2<ps.length)return null;const c=L.filter(x=>preOf(x)===top[0]);
  return c.length===1?{s:c[0],why:`공정 「${top[0]}」`}:{ask:top[0],many:c.length>1};}
const subLabel=x=>`${x.name}${x.pre?` (${x.pre})`:''}`;
async function loadAll(){
  S.cfg=(await Sec.readJSON(P.cfg))||{};
  if(Array.isArray(S.cfg.links)&&!S.cfg.lynnSeen){
    if(!S.cfg.links.some(l=>l&&l.id==='lynngpt'))S.cfg.links=[...S.cfg.links,{id:'lynngpt',name:'LynnGPT',url:'https://lynngpt.ilovewm.co.kr/home',icon:'i-chat',color:'#3b5bdb'}];
    S.cfg.lynnSeen=true;try{await Sec.writeJSON(P.cfg,S.cfg);}catch(_){}
  }
  if(Array.isArray(S.cfg.links)&&!S.cfg.aiSeen){
    const add=[{id:'gemini',name:'제미나이',url:'https://gemini.google.com',icon:'i-spark',color:'#1a73e8'},{id:'claude',name:'클로드',url:'https://claude.ai',icon:'i-star8',color:'#d97757'}].filter(a=>!S.cfg.links.some(l=>l&&l.id===a.id));
    if(add.length)S.cfg.links=[...S.cfg.links,...add];
    S.cfg.aiSeen=true;try{await Sec.writeJSON(P.cfg,S.cfg);}catch(_){}
  }
  S.tasks=(await Sec.readJSON(P.tasks))?.items||[];
  S.issues=(await Sec.readJSON(P.issues))?.items||[];
  S.repAll={};for(const sb of subs()){const o=S.repAll[sb.id]={};for(const p of await Sec.list(repDir(sb.id))){const r=await Sec.readJSON(p);if(r&&isDate(r.date)){const n0=(r.entries||[]).length;r.entries=cleanEnts(r.entries);let fix=r.entries.length!==n0;
    // 업체별로 나눠 둔 기록(첫 업체 말고)은 업체명이 그 업체 하나 — 스캔에서 잘못 읽힌 업체명(처명싱을 등)은 여기서 바로잡아 저장
    if(sb.id!==SUB0&&sb.name)for(const e of r.entries)if((e.company||'')&&e.company!==sb.name&&!foreignPre(e,sb)){e.company=sb.name;fix=true;}
    if(fix)Sec.writeJSON(p,r).catch(()=>{});o[r.date]=r;}}}
  S.reports=S.repAll[curSubId()]||(S.repAll[curSubId()]={});
  S.daily={};for(const p of await Sec.list('일일기록')){const m=await Sec.readJSON(p);if(m&&m.days)Object.assign(S.daily,m.days);}
  for(const f of EXT.onLoad)await f();
  // 암호화 전 버전에서 평문으로 저장된 원본 PDF가 있으면 암호화해서 옮김
  for(const r of Object.values(S.repAll[SUB0]||{})){if(r.file&&/\.pdf$/i.test(r.file)){const lg=await Sec.takeLegacyFile(r.file).catch(()=>null);
    if(lg){const np=`원본PDF/${r.date.slice(0,4)}/${r.date}_${uid()}`;await Sec.writeBlob(np,lg.blob);r.fileName=r.fileName||r.file.split('/').pop().replace(/^\d{4}-\d{2}-\d{2}_/,'');r.file=np;await Sec.writeJSON(repPath(SUB0,r.date),r);await lg.done();}else{r.fileName=r.fileName||r.file.split('/').pop();r.file='';}}}
}
async function save(fn,okMsg){try{await fn();if(okMsg)setStatus(okMsg,3500);return true;}catch(e){console.error(e);
  setStatus(e.name==='NotAllowedError'?'폴더 쓰기 권한이 없습니다. 잠근 뒤 폴더를 다시 연결하세요.':'저장하지 못했습니다: '+(e.message||e.name));return false;}}
const saveTasks=()=>Sec.writeJSON(P.tasks,{items:S.tasks,updated:new Date().toISOString()});
const saveIssues=()=>Sec.writeJSON(P.issues,{items:S.issues,updated:new Date().toISOString()});
const saveDailyMonth=ym=>{const o={};for(const [k,v] of Object.entries(S.daily))if(k.startsWith(ym))o[k]=v;return Sec.writeJSON(P.daily(ym),{month:ym,days:o});};
/* 하루 집계용 명단: 이름 있는 줄이 있으면 이름 있는 사람만 1명씩(같은 이름 한 번), 이름 없는 인원수 줄(예: '▶자재승인 2명')은 빼서 이중 집계를 막음. 이름이 하나도 없는 날만 인원수 줄을 씀 */
const dayEnts=r=>{const es=r?.entries||[];if(!es.some(e=>(e.name||'').trim()))return es;const seen=new Set();return es.filter(e=>{if(e.absent)return false;const n=(e.name||'').trim();if(!n||seen.has(n)||isLabel(n.replace(/\s/g,'')))return false;seen.add(n);return true;});};
/* 결근자(사유 기록용) — 집계엔 안 들어가지만 기록·표시용으로 따로 뽑음 */
const absentEnts=r=>(r?.entries||[]).filter(e=>e.absent&&(e.name||'').trim());
/* 저장된 명단 정리: 양식 칸 이름 줄 빼기 · 같은 이름은 한 줄로 (빈 칸은 뒤 줄 내용으로 채움). 이름 빈 줄은 그대로 */
const cleanEnts=es=>{const out=[],by=new Map();for(const e of es||[]){const n=(e.name||'').replace(/\s/g,'');if(!n){out.push(e);continue;}if(isLabel(n))continue;
    const k=by.get(n);if(k){for(const f of ['process','trade','work','company','note'])if((!k[f]||k[f]==='미분류')&&e[f]&&e[f]!=='미분류')k[f]=e[f];continue;}const c={...e};by.set(n,c);out.push(c);}return out;};
const eCnt=e=>(e.name||'').trim()?1:(Number(e.count)||1);
const reportCount=r=>dayEnts(r).reduce((s,e)=>s+(eCnt(e)),0);
const reportGongsu=r=>dayEnts(r).reduce((s,e)=>s+(eCnt(e)),0);   // 공수는 모두 1공수

function docTitle(no,name,right){return h('div',{class:'doc-title'},h('div',{class:'no',text:no}),h('div',{class:'nm'},h('span',{text:name}),right?h('small',{text:right}):null));}
function siteTable(extraLabel,extraVal){const c=S.cfg;return h('table',{class:'form'},h('tbody',null,
  h('tr',null,h('th',{text:'현장명',style:'width:110px'}),h('td',{text:c.site||'',colSpan:3}),h('th',{text:'공정',style:'width:90px'}),h('td',{text:c.trade||'기계설비',style:'width:140px'})),
  h('tr',null,h('th',{text:'업체 / 담당'}),h('td',{text:c.company||''}),h('th',{text:'공기',style:'width:70px'}),h('td',{class:'num',text:(c.start&&c.end)?`${c.start} ~ ${c.end}`:''}),h('th',{text:extraLabel}),h('td',{class:'num',text:extraVal}))));}
function printDoc(){$('pageSize').textContent='@page{size:A4 portrait;margin:12mm}@page land{size:A4 landscape;margin:12mm}';window.print();}
/* A4 틀 고정: 용지 크기(세로 794px·가로 1123px)는 그대로 두고, 미리보기 칸이 좁으면 통째로 축소 */
function fitPapers(){for(const p of document.querySelectorAll('#preview .paper')){const w=p.parentElement.clientWidth,base=p.classList.contains('wide')?1123:794;p.style.zoom=w>0?String(Math.min(1,w/base)):'1';}}
new ResizeObserver(()=>fitPapers()).observe(document.getElementById('preview'));

/* ======================= 모듈 =======================
   새 메뉴 = MODULES 에 항목 하나 추가.
   { id, group, label, icon, title, sub, badge(), actions(), tabs:[{id,label,render(pane)}], preview(box) } */
const MODULES=[];
/* 따로 된 파일(meeting.js 등)이 메뉴를 더할 때 쓰는 연결 고리 */
const EXT={onLoad:[],onBeforeLock:[],backup:[],restore:[]};

/* ---------- 1. 작업일보 · 출력 집계 ---------- */
MODULES.push({
  id:'manpower',group:'인력',label:'작업일보 · 출력 집계',icon:'i-people',
  title:'작업일보 · 출력 집계',sub:'PDF 작업일보 → 공정별 출력인원 · 이름별 출력일 자동 정리',
  badge:()=>S.drafts.filter(d=>!d.saved).length||null,
  actions(){return[
    h('button',{onclick:()=>{newDraft();openTab('direct');}},icon('i-plus'),'새로 작성'),
    h('button',{onclick:()=>printDoc()},icon('i-print'),'인쇄 · PDF'),
    h('button',{onclick:exportCsv},icon('i-sheet'),'엑셀(CSV)'),
    (n=>h('button',{class:'primary',disabled:!n,title:'고친 내용은 자동으로 저장됩니다. 이 버튼은 아직 한 번도 저장되지 않은 것을 한꺼번에 저장합니다.',onclick:saveAllDrafts},icon('i-save'),n?`미저장 ${n}건 저장`:'모두 자동 저장됨'))(S.drafts.filter(d=>!d.saved).length)];},
  tabs:[
    {id:'load',label:'기록 · 불러오기',render(p){p.append(subBar());
      const drop=h('div',{class:'drop',tabIndex:0,role:'button','aria-label':'작업일보 PDF·엑셀 선택',onclick:()=>$('file').click(),onkeydown:e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();$('file').click();}}},
        h('b',{text:'작업일보 PDF·엑셀을 끌어다 놓거나, 눌러서 선택하세요'}),h('span',{text:'여러 장·여러 날짜가 든 PDF, 시트가 여러 장인 엑셀(.xlsx)도 됩니다'}));
      ['dragenter','dragover'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.add('over');}));
      ['dragleave','drop'].forEach(t=>drop.addEventListener(t,e=>{e.preventDefault();drop.classList.remove('over');}));
      drop.addEventListener('drop',e=>{e.stopPropagation();$('dropAll').hidden=true;const fs=[...(e.dataTransfer?.files||[])];if(fs.length)handleFiles(fs);});
      p.append(h('div',{class:'card'},h('h3',null,'PDF·엑셀 불러오기 (작업일보 자동 채움)'),drop,
        h('div',{class:'prog',id:'prog',hidden:true}),
        h('div',{class:'hint',text:'PDF 안의 표에서 날짜·성명·공종·직종·공수를 읽어 [직접 작성] 탭에 채웁니다. 판독은 이 컴퓨터 안에서만 이뤄지며, 저장 전에 표에서 고칠 수 있어요. 원본 PDF도 저장 폴더에 함께 보관됩니다.'})));
      if(S.drafts.length){const dl=h('ul',{class:'recs'});
        S.drafts.forEach(d=>{const n=d.entries.filter(e=>(e.name||'').trim()).length,chk=d.ok?0:d.entries.filter(e=>e._chk).length,warn=!d.date||(!d.ok&&/⚠/.test(d.notes||''));
          dl.append(h('li',{class:S.curD===d?'on':''},h('span',{class:'chip '+(warn?'c-bad':chk?'c-warn':'c-ok'),title:d.saved?'저장됨':'아직 저장 안 됨',text:(!d.date?'날짜?':warn?'확인':chk?`확인 ${chk}`:'OK')+(d.saved?' ✓':'')}),
            h('div',{class:'m',onclick:()=>editDraft(d)},h('b',{class:'num',text:d.date&&!isNaN(parse(d.date))?`${d.date} (${DOW[parse(d.date).getDay()]})${d.saved?'':' · 저장 전'}`:'날짜 없음 — 눌러서 입력'}),
              (nm=>h('span',{title:nm.join(', '),text:`${n}명 · ${shortNames(nm)}`}))(d.entries.map(e=>(e.name||'').trim()).filter(Boolean))),
            h('button',{class:'ghost',onclick:()=>editDraft(d)},'수정')));});
        const drop2=h('button',{},'확인 끝 · 목록 비우기');armed(drop2,'확인 끝 · 목록 비우기','한 번 더 누르면 목록만 비웁니다 (저장된 기록은 그대로)',async()=>{await flushAllSaves();S.drafts=S.drafts.filter(d=>!d.saved);S.curD=null;refresh();});
        p.append(h('div',{class:'card'},h('h3',null,h('span',null,`확인 목록 ( ${S.drafts.length} 건 )`),(u=>h('span',{class:'chip '+(u?'c-warn':'c-ok'),text:u?`저장 전 ${u}건`:'모두 저장됨'}))(S.drafts.filter(d=>!d.saved).length)),
          h('div',{class:'hint',text:'읽은 내용은 이미 저장돼 있어요. 줄을 누르면 [직접 작성]에서 그 날짜만 열리고, 고치는 즉시 자동 저장됩니다. 노란·빨간 표시가 확인할 날짜예요. 다 봤으면 [확인 끝 · 목록 비우기].'}),
          dl,h('div',{class:'row2'},drop2)));}
      const [rf,rt]=periodRange(),ks=Object.keys(S.reports).filter(k=>k.slice(0,7)>=rf&&k.slice(0,7)<=rt).sort().reverse();
      const list=h('ul',{class:'recs'});let lastM='';
      for(const k of ks){const r=S.reports[k];if(rf!==rt&&k.slice(0,7)!==lastM){lastM=k.slice(0,7);list.append(h('li',{class:'rmh'},h('b',{text:`${lastM.slice(0,4)}년 ${Number(lastM.slice(5))}월`}),h('small',{text:`${ks.filter(x=>x.startsWith(lastM)).length}건`})));}
        list.append(h('li',null,h('input',{type:'checkbox',checked:S.checked.has(k),'aria-label':k+' 선택',onchange:e=>{e.target.checked?S.checked.add(k):S.checked.delete(k);}}),
          h('div',{class:'m',onclick:()=>openReport(k)},h('b',{class:'num',text:`${k} (${DOW[parse(k).getDay()]})`}),h('span',{title:dayEnts(r).map(e=>e.name).filter(Boolean).join(', '),text:`${reportCount(r)}명 (${shortNames(dayEnts(r).map(e=>e.name).filter(Boolean))}) · 공수 ${fmt(reportGongsu(r))}${absentEnts(r).length?` · 결근 ${absentEnts(r).length}`:''} · ${repFiles(r).length?repFiles(r).map(f=>f.name||'원본 PDF').join(', '):(r.fileName?r.fileName+' (원본 없음)':'직접 입력')}`})),
          h('div',{class:'racts'},origBtn(repFiles(r)),h('button',{class:'ghost',onclick:()=>openReport(k)},'수정'))));}
      const del=h('button',{class:'danger block'},'체크한 기록 삭제');
      armed(del,'체크한 기록 삭제','한 번 더 누르면 삭제합니다',async()=>{for(const k of [...S.checked]){const fs=repFiles(S.reports[k]||{});if(await save(async()=>{await Sec.remove(P.report(k));for(const f of fs)await Sec.remove(f.path);})){delete S.reports[k];S.checked.delete(k);}}refresh();});
      p.append(h('div',{class:'card'},h('h3',null,h('span',null,`저장된 기록 ( ${ks.length} 건 )`)),h('div',{class:'recrng'},periodCtl(true)),
        ks.length?h('div',{class:'row2'},h('button',{onclick:()=>{ks.forEach(k=>S.checked.add(k));refresh();}},'전체 선택'),h('button',{onclick:()=>{S.checked.clear();refresh();}},'선택 해제')):null,
        ks.length?list:h('div',{class:'empty',text:Object.keys(S.reports).length?'이 기간에 저장된 작업일보가 없습니다.':'아직 저장된 기록이 없어요. 작업일보를 올리거나 [새로 작성] 후 "새 기록 저장"을 눌러 주세요.'}),
        ks.length?del:null,h('div',{class:'hint',text:'기록을 누르면 "직접 작성" 탭에서 내용을 고칠 수 있어요.'})));
      p.append(...[foreignCard(),coCleanCard(),planDocCard(),mplanCard()].filter(Boolean));
    }},
    {id:'direct',label:'직접 작성',render(p){p.append(subBar());
      if(!S.drafts.length){p.append(h('div',{class:'card'},h('h3',null,'작성 중인 작업일보 없음'),
        h('div',{class:'empty',text:'PDF를 불러오면 여기에 자동으로 채워집니다. 손으로 쓰려면 아래 버튼을 누르세요.'}),
        h('button',{class:'primary block',onclick:()=>{newDraft();refresh();}},'오늘 작업일보 새로 작성')));return;}
      // 한 번에 한 날짜만: 목록([기록 · 불러오기])에서 고르거나 ◀ ▶ 로 넘김
      let di=S.drafts.indexOf(S.curD);if(di<0)di=Math.min(S.curI||0,S.drafts.length-1);const d=S.drafts[di];S.curD=d;S.curI=di;
      if(S.drafts.length>1)p.append(h('div',{class:'dnav'},
        h('button',{disabled:di===0,'aria-label':'이전 날짜',onclick:()=>{S.curD=S.drafts[di-1];refresh();}},'◀'),
        h('select',{'aria-label':'작성 중인 날짜 고르기',onchange:e=>{S.curD=S.drafts[Number(e.target.value)];refresh();}},...S.drafts.map((x,i)=>h('option',{value:i,selected:i===di,text:`${i+1}/${S.drafts.length} · ${x.date||'날짜 없음'} · ${x.entries.filter(e=>(e.name||'').trim()).length}명`}))),
        h('button',{disabled:di===S.drafts.length-1,'aria-label':'다음 날짜',onclick:()=>{S.curD=S.drafts[di+1];refresh();}},'▶'),
        h('button',{class:'ghost',onclick:()=>openTab('load')},'목록')));
      p.append(draftCard(d,di));
    }},
    {id:'person',label:'인원 검색',render(p){p.append(subBar());
      const cnt={};for(const r of Object.values(S.reports))for(const e of dayEnts(r)){const n=(e.name||'').trim();if(n)cnt[n]=(cnt[n]||0)+1;}
      const names=Object.entries(cnt).map(([name,days])=>({name,days})).sort((a,b)=>a.name.localeCompare(b.name,'ko'));
      const inp=h('input',{type:'search',id:'psQ',placeholder:'성명 입력 (예: 고진우)',value:S.pq||'',autocomplete:'off','aria-label':'성명'}),list=h('div',{class:'pslist'}),info=h('div',{class:'hint2'});
      const hits=()=>{const q=inp.value.trim();return names.filter(n=>!q||n.name.includes(q));};
      const pick=n=>{S.pq=n;inp.value=n;S.sheet='s3';renderPreviewOnly();draw();};
      const draw=()=>{const hs=hits();info.textContent=`${hs.length}명${inp.value.trim()?' 찾음':''} · 이름을 누르면 오른쪽에 출역 내역이 나옵니다`;
        list.replaceChildren(...hs.slice(0,120).map(n=>h('button',{class:'psn'+(n.name===S.pq?' on':''),onclick:()=>pick(n.name)},h('span',{text:n.name}),h('small',{text:`${n.days}일`}))));};
      const onType=()=>{draw();const q=inp.value.trim();if(cnt[q]&&q!==S.pq)pick(q);};
      inp.oninput=e=>{if(!e.isComposing)onType();};inp.addEventListener('compositionend',onType);
      inp.onkeydown=e=>{if(e.key==='Enter'){const f=hits()[0];if(f)pick(f.name);}};
      draw();
      p.append(h('div',{class:'card'},h('h3',null,'인원 검색'),inp,info,names.length?list:h('div',{class:'empty',text:'저장된 작업일보에 이름이 아직 없습니다.'})));
    }}],
  preview(box){
    const ym=S.month,dates=monthDays(ym),inMonth=dates.filter(k=>S.reports[k]);
    const {proc,people,tot,totG}=aggregate(inMonth);
    box.append(h('div',{class:'pv-head'},h('div',{class:'l'},h('b',null,'미리보기'),` · ${curSub().name} · `+(()=>{const [f]=periodRange(),y=m=>`${Number(m.slice(0,4))}년 ${Number(m.slice(5))}월`;return f<ym?`${y(f)} ~ ${f.slice(0,4)===ym.slice(0,4)?Number(ym.slice(5))+'월':y(ym)}`:y(ym);})()),
      h('div',{class:'tools'},h('select',{'aria-label':'양식 고르기',onchange:e=>{S.sheet=e.target.value;renderPreviewOnly();}},...[['','양식 전체'],['s1','기계-1 투입인원 현황'],['s2','기계-2 업체별 일별'],['s3','기계-3 인원 검색'],['s4','기계-4 인원별'],['s5','기계-5 기간별 투입현황']].map(([v,t])=>h('option',{value:v,text:t,selected:v===(S.sheet||'')}))),
        periodCtl())));
    const show=S.sheet||'';summarySheets(box,ym,show);
    const p1=h('div',{class:'paper'});
    // 기계-1: 사람별(성명 · 직종 · 주요 작업내용 · 이달 · 총누계)을 관리자 / 기계 / 전기 작업자로 나눠서
    const c0=S.cfg,mEnd=dates[dates.length-1];p1.append(docTitle('기계-4','월간 출력 현황표 (인원별)',`${ym.replace('-','년 ')}월`),
      h('div',{class:'m1info'},h('span',null,h('b',{text:'현장 '}),c0.site||'-'),h('span',null,h('b',{text:'공기 '}),(c0.start&&c0.end)?`${c0.start} ~ ${c0.end}`:'-'),
        h('span',null,h('b',{text:'이달 '}),`출력 ${inMonth.length}일 · 연인원 ${fmt(tot)}명 · 실명 ${Object.keys(people).length}명 · 일평균 ${inMonth.length?fmt(Math.round(tot/inMonth.length*10)/10):0}명`)));
    const PP=personStats(mEnd,ym);const order=Object.keys(GRP);
    const gs=order.map(g=>{const all=Object.values(PP).filter(p=>p.g===g);const cur=all.filter(p=>p.m>0).sort((a,b)=>b.m-a.m||b.cum-a.cum||a.name.localeCompare(b.name,'ko'));
      return{g,all,cur,m:cur.reduce((a,p)=>a+p.m,0),cum:all.reduce((a,p)=>a+p.cum,0)};}).filter(x=>x.all.length);
    if(gs.length){
      // 1) 구분별 요약
      const st=h('table',{class:'form msum'});st.append(h('thead',null,h('tr',null,...['구분','이달 인원','이달 연인원','총 인원','총누계'].map(x=>h('th',{text:x})))));
      const sb=h('tbody');for(const x of gs)sb.append(h('tr',null,h('td',{class:'l',text:GRP[x.g].label}),h('td',{class:'num',text:fmt(x.cur.length)+'명'}),h('td',{class:'num',text:fmt(x.m)}),h('td',{class:'num',text:fmt(x.all.length)+'명'}),h('td',{class:'num',text:fmt(x.cum)})));
      const T=gs.reduce((a,x)=>({c:a.c+x.cur.length,m:a.m+x.m,a:a.a+x.all.length,cum:a.cum+x.cum}),{c:0,m:0,a:0,cum:0});
      sb.append(h('tr',{class:'sum'},h('td',{class:'l',text:'합 계'}),h('td',{class:'num',text:fmt(T.c)+'명'}),h('td',{class:'num',text:fmt(T.m)}),h('td',{class:'num',text:fmt(T.a)+'명'}),h('td',{class:'num',text:fmt(T.cum)})));
      st.append(sb);p1.append(h('div',{class:'m1h',text:'구분별 요약 (관리자 · 작업자)'}),st);
      // 2) 구분별 인원 명단
      for(const x of gs){if(!x.cur.length)continue;const t=h('table',{class:'form mon m1p'});
        t.append(h('thead',null,h('tr',null,h('th',{class:'no',text:'No'}),h('th',{class:'nm2',text:'성명'}),h('th',{class:'tr',text:'직종 (직급)'}),h('th',{class:'wk',text:'주요 작업내용'}),h('th',{class:'c',text:'이달'}),h('th',{class:'c',text:'총누계'}))));
        const tb=h('tbody');x.cur.forEach((p,i)=>tb.append(h('tr',null,h('td',{class:'num',text:i+1}),h('td',{class:'nm2',text:p.name}),h('td',{class:'tr',text:p.trade||''}),h('td',{class:'wk',text:p.works}),h('td',{class:'num',text:fmt(p.m)}),h('td',{class:'num',text:fmt(p.cum)}))));
        const rest=x.all.length-x.cur.length;
        t.append(tb,h('tfoot',null,h('tr',{class:'sum'},h('td',{colSpan:4,text:`소계 · 이달 ${x.cur.length}명`+(rest?` (이달 안 나온 ${rest}명 포함 총누계)`:'')}),h('td',{class:'num',text:fmt(x.m)}),h('td',{class:'num',text:fmt(x.cum)}))));
        p1.append(h('div',{class:'m1h',text:`${GRP[x.g].label} (${x.cur.length}명)`}),t);}
      p1.append(h('div',{class:'p-note',text:'단위: 일(=공수, 1인 1일 1공수). 총누계는 이 달 말까지 전체 기간. 구분은 직종·공정·작업내용 글자로 자동 분류합니다 (소장·대리인·공무·관리 → 관리자, 전기·전공 → 전기, 그 밖 → 기계).'}));}
    else p1.append(h('div',{class:'p-empty',text:'이 달에 저장된 작업일보가 없습니다. 왼쪽에서 작업일보 PDF를 불러와 주세요.'}));
    if(!show||show==='s4')box.append(h('div',{class:'paper-wrap'},p1));
    if(!show||show==='s5')periodSheet(box);
  }
});
function monthDays(ym){const [y,m]=ym.split('-').map(Number);const n=new Date(y,m,0).getDate();const a=[];for(let d=1;d<=n;d++)a.push(`${ym}-${pad(d)}`);return a;}
const weClass=k=>{const d=parse(k).getDay();return d===0||d===6?'we':''};
function calHead(first,dates,tails){return h('thead',null,h('tr',null,h('th',{class:'l',text:first}),...dates.map(k=>h('th',{class:weClass(k)+(k===TODAY?' today':''),title:`${k} (${DOW[parse(k).getDay()]})`,text:Number(k.slice(8))})),...tails.map(([t,c])=>h('th',{class:c,text:t}))));}
const coOf=e=>((e.company||'').trim()||companyForProc(e.process)||(e.process||'').trim()||'미분류');
const shortNames=a=>{a=[...new Set(a)];return !a.length?'이름 없음':a.length===1?a[0]:`${a[0]} 외 ${a.length-1}명`;};
/* ---------- 공정 ↔ 협력업체 · 투입 계획 ----------
   S.cfg.procs = [{proc:'소방', company:'○○소방', total:11000, monthly:{'2026-09':125, …}}]  (단위: 명 = M/D) */
function procList(){const l=Array.isArray(S.cfg.procs)?S.cfg.procs:null;if(l)return l;
  return Object.entries(S.cfg.coPlan||{}).map(([c,t])=>({proc:'',company:c,total:t,monthly:{}}));}   // 예전 '업체별 예상인원'
const pKey=p=>(p.company||'').trim()||(p.proc||'').trim();
function companyForProc(proc){proc=(proc||'').trim();if(!proc)return'';const p=procList().find(x=>(x.proc||'').trim()===proc);return p?(p.company||'').trim():'';}
function procForCompany(co){co=(co||'').trim();if(!co)return'';const p=procList().find(x=>(x.company||'').trim()===co);return p?(p.proc||'').trim():'';}
const planOf=key=>procList().find(p=>pKey(p)===key)||null;
const planMonth=(key,ym)=>{const p=planOf(key);return p&&p.monthly?Number(p.monthly[ym])||0:0;};
const planTotal=key=>{const p=planOf(key);if(!p)return 0;return Number(p.total)||Object.values(p.monthly||{}).reduce((a,b)=>a+(Number(b)||0),0);};
const keyLabel=key=>{const p=planOf(key);return p&&p.proc&&p.company?`${p.company} (${p.proc})`:key;};
function orderKeys(keys){const o=procList().map(pKey);return [...new Set(keys)].sort((a,b)=>{const ia=o.indexOf(a),ib=o.indexOf(b);return (ia<0?99:ia)-(ib<0?99:ib)||a.localeCompare(b,'ko');});}
function colorIdx(key){const all=orderKeys([...procList().map(pKey),...companyNames()]);const i=all.indexOf(key);return i>=0&&i<6?i+1:0;}   // 6개 넘으면 회색(기타)
/* 월별 실제 투입: {key:{sum, byDay:{date:n}}} */
function monthActual(ym){const o={};for(const [id,rs] of Object.entries(S.repAll)){const sn=id===SUB0?'':(subs().find(x=>x.id===id)?.name||'').trim();for(const [k,r] of Object.entries(rs))if(k.startsWith(ym))for(const e of dayEnts(r)){const c=sn||coOf(e),n=eCnt(e);const x=o[c]=o[c]||{sum:0,byDay:{}};x.sum+=n;x.byDay[k]=(x.byDay[k]||0)+n;}}return o;}
/* 계획 대비 경고 — bad: 이미 초과, warn: 이 속도면 초과 예상 / 하루 인원 초과 */
function planAlerts(ym){ym=ym||TODAY.slice(0,7);const act=monthActual(ym),out=[];const [y,m]=ym.split('-').map(Number),dim=new Date(y,m,0).getDate();
  for(const key of orderKeys([...Object.keys(act),...procList().map(pKey)])){const pl=planMonth(key,ym);if(!pl)continue;const a=act[key]?.sum||0,lb=keyLabel(key);
    if(a>pl){out.push({level:'bad',key,ym,text:`${lb} ${y}년 ${m}월 투입 ${fmt(a)}명 — 계획 ${fmt(pl)}명 초과 (+${fmt(a-pl)})`});continue;}
    if(ym===TODAY.slice(0,7)){const el=Number(TODAY.slice(8));if(el>=5&&a>0){const pj=Math.round(a/el*dim);if(pj>pl)out.push({level:'warn',key,ym,text:`${lb} 이 속도면 ${m}월 말 약 ${fmt(pj)}명 — 계획 ${fmt(pl)}명 초과 예상`});}}
    const perDay=Math.ceil(pl/25),over=Object.entries(act[key]?.byDay||{}).filter(([,n])=>n>perDay);
    if(over.length)out.push({level:'warn',key,ym,text:`${lb} 하루 계획 ${perDay}명보다 많이 나온 날 ${over.length}일 (${over.slice(0,4).map(([k,n])=>`${md(k)} ${n}명`).join(', ')}${over.length>4?' …':''})`});}
  return out;}
function aggregate(keys){const proc={},people={};let tot=0,totG=0;
  for(const k of keys)for(const e of dayEnts(S.reports[k])){
    const p=(e.process||'미분류').trim()||'미분류',c=Number(e.count)||1,g=c;
    proc[p]=proc[p]||{byDay:{},sum:0,g:0};proc[p].byDay[k]=(proc[p].byDay[k]||0)+c;proc[p].sum+=c;proc[p].g+=g;tot+=c;totG+=g;
    const nm=(e.name||'').trim();if(!nm)continue;const P=people[nm]=people[nm]||{name:nm,procs:{},trades:{},byDay:{},days:0,g:0};
    if(!P.byDay[k]){P.days++;P.byDay[k]={g:0,p};}P.byDay[k].g=1;P.byDay[k].p=p;P.g=P.days;P.procs[p]=(P.procs[p]||0)+1;if(e.trade)P.trades[e.trade]=1;}
  return{proc,people,tot,totG};}
/* 협력업체별 예상인원 (공사 전체 예상 투입 연인원) — 설정에 암호화 저장 */
function companyNames(){const s=new Set(procList().map(pKey).filter(Boolean));Object.values(S.reports).forEach(r=>(r.entries||[]).forEach(e=>s.add(coOf(e))));return [...s].sort((a,b)=>a.localeCompare(b,'ko'));}
function coTotals(){const t={};Object.values(S.reports).forEach(r=>dayEnts(r).forEach(e=>{const c=coOf(e);t[c]=(t[c]||0)+(eCnt(e));}));return t;}
function parsePlan(text){const out={};let col=-1;
  for(const ln of String(text).split(/\r?\n/)){if(/^\s*#/.test(ln)||!ln.trim())continue;const c=ln.split(/[,\t;]|\s{1,}/).map(x=>x.trim()).filter(Boolean);
    const m=(c[0]||'').match(/^(20\d{2})\s*[-./년]\s*(\d{1,2})/);
    if(!m){const i=c.findIndex(x=>/M\/?D|공수|월예상/i.test(x));if(i>=0)col=i;continue;}
    const v=Number(String(col>0?c[col]||'':c[c.length-1]).replace(/[^\d.]/g,''));if(v>0&&+m[2]>=1&&+m[2]<=12)out[`${m[1]}-${pad(+m[2])}`]=Math.round(v);}
  return out;}
/* 원본 버튼 하나: 같은 이름 원본은 하나로, 여러 개면 [원본 N ▾] → 골라 열기 */
function origBtn(fs){const u=[];for(const f of fs)if(!u.some(x=>(x.name||x.path)===(f.name||f.path)))u.push(f);if(!u.length)return null;
  if(u.length===1)return h('button',{class:'ghost',title:'원본 열기: '+(u[0].name||''),onclick:()=>openOriginal(u[0].path,u[0].name)},'원본');
  const w=h('span',{class:'opop'}),menu=h('span',{class:'opm',hidden:true},...u.map(f=>h('button',{class:'ghost',title:f.name||'',onclick:()=>{menu.hidden=true;openOriginal(f.path,f.name);}},f.name||'원본 PDF')));
  w.append(h('button',{class:'ghost','aria-haspopup':'true',onclick:e=>{e.stopPropagation();menu.hidden=!menu.hidden;const b=e.currentTarget.getBoundingClientRect();menu.style.top=Math.min(b.bottom+4,innerHeight-40*u.length-16)+'px';menu.style.right=Math.max(8,innerWidth-b.right)+'px';if(!menu.hidden)setTimeout(()=>document.addEventListener('click',()=>{menu.hidden=true;},{once:true}),0);}},`원본 ${u.length} ▾`),menu);return w;}
function repFiles(r){return Array.isArray(r.files)?r.files.filter(f=>f&&f.path):(r.file?[{path:r.file,name:r.fileName||'',process:''}]:[]);}
function newDraft(){const d={date:TODAY,file:'',entries:[{name:'',process:'',trade:'',gongsu:1,count:1}],notes:''};S.drafts.push(d);S.curD=d;}
function editDraft(d){S.curD=d;openTab('direct');}
function openReport(k){const r=S.reports[k];const allKeys=new Set((r.entries||[]).map(coOf));const ex=S.drafts.find(d=>d.origDate===k&&(d.full||[...allKeys].every(c=>(d.keys||[]).includes(c))));if(ex){editDraft(ex);return;}const cs=[...new Set((r.entries||[]).map(e=>e.company||''))];const d={date:k,origDate:k,full:true,saved:true,savedAt:r.savedAt||'',company:cs.length===1?cs[0]:'',files:repFiles(r),fileName:r.fileName||'',entries:(r.entries||[]).map(e=>({...e})),notes:''};S.drafts.unshift(d);editDraft(d);}
const XLSX_MIME='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
async function openOriginal(path,name){try{const xl=/\.(xlsx|xlsm)$/i.test(name||'');const f=await Sec.readBlob(path,xl?XLSX_MIME:'application/pdf');if(!f){setStatus('원본 파일을 찾지 못했습니다.',4000);return;}
  if(xl){download(name,f,XLSX_MIME);setStatus('원본 엑셀을 내려받았습니다. (암호가 풀린 사본이니 다 보면 지워 주세요)',6000);return;}
  const url=URL.createObjectURL(f);const w=window.open(url,'_blank','noopener');if(!w)download('원본.pdf',f,'application/pdf');setTimeout(()=>URL.revokeObjectURL(url),60000);}catch(e){setStatus(e.message);}}
/* 확인할 칸 그림: 보관 중인 원본 PDF에서 그 쪽을 다시 그려 문제 되는 칸만 잘라 보여 줌 (예전에 불러온 초안도 됨)
   날짜를 못 읽음 → 날짜 칸 · 출력인원 수가 다름 → 인원 칸 + 명단 표 · 노란 칸 → 그 줄 */
const CROPS=new WeakMap();
function scanCheckBox(d){const nt=d.notes||'',noDate=/날짜를 읽지 못했어요/.test(nt),cntBad=/⚠ 출력인원 칸은/.test(nt),chk=d.entries.filter(e=>e._chk);
  if(d.ok||!(d.fileObj||d.savedPath)||!(d.pages||[]).length||!(noDate||cntBad||chk.length))return null;
  const box=h('div',{class:'cellchk'},h('b',{class:'cch0',text:'확인할 칸 — 원본 스캔에서 잘라 온 그림'}),h('span',{class:'hint2',text:'그림 만드는 중…'}));
  const show=list=>{box.lastChild.remove();if(!list.length){box.append(h('span',{class:'hint2',text:'그림을 만들지 못했어요. 아래 [원본 스캔 그림 보기]를 펼쳐 확인해 주세요.'}));return;}
    for(const c of list)box.append(h('div',{class:'cc1'},h('b',{text:c.t}),h('img',{src:c.u,alt:c.t})));};
  const got=CROPS.get(d);if(got){show(got);return box;}
  (async()=>{const out=[];try{
    // 저장 전: 불러온 파일 전체 · 저장 후: 그 날짜 쪽만 떼어 암호화 보관한 원본
    const blob=d.fileObj||await Sec.readBlob(d.savedPath,'application/pdf');if(!blob)throw new Error('원본 없음');
    const doc=await pdfjsLib.getDocument({data:await blob.arrayBuffer(),isEvalSupported:false}).promise;
    for(const [k,pi] of d.pages.entries()){const no=pi+1,at=d.fileObj?no:k+1;if(at>doc.numPages)continue;const pg=await doc.getPage(at),vp1=pg.getViewport({scale:1}),vp=pg.getViewport({scale:1654/vp1.width});
      const cv=document.createElement('canvas');cv.width=vp.width|0;cv.height=vp.height|0;const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
      await pg.render({canvasContext:ctx,viewport:vp}).promise;pg.cleanup();const lay=layoutTBM(toGray(cv),true);if(!lay)continue;
      const cut=(x0,y0,x1,y1,pad=6)=>{x0=Math.max(0,x0-pad);y0=Math.max(0,y0-pad);x1=Math.min(cv.width,x1+pad);y1=Math.min(cv.height,y1+pad);const w=x1-x0,hh=y1-y0;if(w<8||hh<8)return '';
        const k=Math.min(1,900/w),o=document.createElement('canvas');o.width=w*k|0;o.height=hh*k|0;o.getContext('2d').drawImage(cv,x0,y0,w,hh,0,0,o.width,o.height);return o.toDataURL('image/jpeg',.82);};
      const F=lay.fields,mid=([x0,y0,x1,y1])=>{const w=x1-x0;return[x0+w*.28,y0,x1-w*.28,y1];},rowOf=(hh,r)=>lay.rows.find(x=>x.h===hh&&x.r===r),span=x=>[x.trade[0],x.trade[1],x.work[2],x.work[3]];
      if(noDate&&F.date){const u=cut(...mid(F.date));if(u)out.push({t:`${no}쪽 날짜 칸`,u});}
      if(cntBad&&F.count){const u=cut(...mid(F.count));if(u)out.push({t:`${no}쪽 출력인원 칸`,u});}
      const rcs=chk.filter(e=>e._rc&&e._rc[0]===no);
      for(const e of rcs){const x=rowOf(e._rc[1],e._rc[2]);if(x){const u=cut(...span(x),4);if(u)out.push({t:`${no}쪽 ${e._rc[1]?'오른쪽 ':''}${e._rc[2]+1}번째 줄 — 읽은 이름 「${e.name||''}」`,u});}}
      // 인원 수가 다르거나(빠진 사람 찾기) 줄 위치를 모르는 노란 칸이 있으면 명단 표 전체
      if(cntBad||chk.some(e=>!e._rc)){const L=lay.rows.filter(x=>x.h===0),R=lay.rows.filter(x=>x.h===1),n=Math.min(L.length,Math.max(d.entries.length+3,6));
        const a=L[0],z=L[n-1],rz=R.length?R[Math.min(R.length,n)-1]:null;if(a&&z){const u=cut(a.trade[0]-90,a.trade[1],(rz||z).work[2],z.work[3]);if(u)out.push({t:`${no}쪽 출력인원 명단`,u});}}}
  }catch(e){console.error(e);}
  CROPS.set(d,out);show(out);})();
  return box;}
/* 확인 끝: 그림을 보고 문제없으면 눌러 노란 칸 · ⚠ 표시를 지우고 저장 → 확인 목록에서 OK, 다음 확인할 날짜로 */
const needsCheck=d=>!d.ok&&(!d.date||/⚠/.test(d.notes||'')||d.entries.some(e=>e._chk));
function reviewBar(d){if(!needsCheck(d))return d.ok?h('div',{class:'rvok'},h('span',{text:'✓ 확인 완료'}),h('button',{class:'ghost',title:'다시 확인할 날짜로 표시',onclick:()=>{d.ok=false;queueSave(d,0);refresh();}},'확인 취소')):null;
  const go=async next=>{if(!d.date){$('dDate')?.focus();return;}d.entries.forEach(e=>{delete e._chk;});d.ok=true;queueSave(d,0);
    const nx=next&&S.drafts.find(x=>x!==d&&needsCheck(x));if(nx)editDraft(nx);else refresh();};
  return h('div',{class:'rvbar'},h('span',{class:'hint2',text:d.date?'그림과 비교해 고칠 곳을 고친 뒤, 문제없으면 누르세요. 노란 칸 · ⚠ 표시가 지워집니다.':'작업일자를 먼저 넣어야 확인 완료할 수 있어요.'}),
    h('span',{style:'flex:1'}),h('button',{disabled:!d.date,onclick:()=>go(false)},'확인 완료 · 저장'),h('button',{class:'primary',disabled:!d.date,onclick:()=>go(true)},'확인 완료 · 다음 →'));}
function draftCard(d,di){
  const cnt=()=>{const w=d.entries.reduce((s,e)=>s+(e.absent?0:(Number(e.count)||1)),0),a=d.entries.filter(e=>e.absent&&(e.name||'').trim()).length;return `${w}명${a?` · 결근 ${a}`:''}`;};
  const chip=h('span',{class:'chip c-info',text:cnt()});
  const ss=h('span',{class:'savestate',id:'saveState'});saveStateText(d,ss);
  const ch=()=>queueSave(d);   // 고칠 때마다 자동 저장 (잠깐 멈추면 저장)
  const t=h('table',{class:'edit'},h('thead',null,h('tr',null,...['#','성명','공정','직종','작업내용','인원',''].map(x=>h('th',{text:x})))));const tb=h('tbody');
  d.entries.forEach((e,ei)=>{const mk=(k,type,attrs)=>h('td',null,h('input',Object.assign({type:type||'text',class:e._chk&&(k==='name'||k==='trade')?'chk':'',value:e[k]??'',id:`d${di}_${ei}_${k}`,oninput:ev=>{e[k]=type==='number'?Number(ev.target.value):ev.target.value;if(k==='name'){e._chk=false;ev.target.classList.remove('chk');}
      if(k==='process'&&!(d.company||'').trim()){const c=companyForProc(e.process);if(c){d.company=c;const ci=$('dCo'+di);if(ci)ci.value=c;}}   // 공정 → 업체 자동
      chip.textContent=cnt();ch();}},attrs||{})));
    const proc=mk('process','text',{placeholder:'배관'});proc.firstChild.setAttribute('list','procList');
    const ab=!!e.absent;
    const workCell=ab
      ?h('td',null,h('input',{type:'text',class:'reason',value:e.reason||'',placeholder:'결근 사유 (예: 병가 · 개인사정 · 무단)',id:`d${di}_${ei}_reason`,oninput:ev=>{e.reason=ev.target.value;ch();}}))
      :mk('work','text',{placeholder:'현장관리'});
    const cntCell=ab?h('td',null,h('span',{class:'abc',text:'결근'})):mk('count','number',{step:'1',min:'1',style:'width:54px'});
    const absBtn=h('button',{class:'ghost','aria-label':ab?'결근 해제':'결근 처리',title:ab?'결근 해제 (다시 출력으로)':'결근 처리 (사유 적기)',onclick:()=>{e.absent=!ab;if(e.absent){e.count=0;}else{e.count=1;e.reason='';}chip.textContent=cnt();queueSave(d,0);refresh();}},ab?'↩':'🚫');
    const hasNote=!!(e.note||'').trim();if(hasNote&&e._noteOpen===undefined)e._noteOpen=true;
    const noteBtn=h('button',{class:'ghost'+(hasNote?' on':''),'aria-label':'특이사항',title:hasNote?('특이사항: '+e.note):'특이사항 적기',onclick:()=>{e._noteOpen=!e._noteOpen;refresh();}},'📝');
    tb.append(h('tr',{class:ab?'absent':''},h('td',{class:'n',text:ei+1}),mk('name','text',{placeholder:'(이름 없음)'}),proc,mk('trade'),workCell,cntCell,
      h('td',{class:'rowbtns'},noteBtn,absBtn,h('button',{class:'ghost','aria-label':'이 줄 삭제',title:'이 줄 삭제',onclick:()=>{d.entries.splice(ei,1);queueSave(d,0);refresh();}},'✕'))));
    if(e._noteOpen)tb.append(h('tr',{class:'noterow'+(ab?' absent':'')},h('td',{class:'n'}),h('td',{colSpan:5},h('div',{class:'notewrap'},h('span',{class:'notelbl',text:'특이사항'}),h('input',{type:'text',class:'note',value:e.note||'',placeholder:'예: 조퇴(14시) · 안전교육 이수 · 반장 교체 · 민원 대응 · 지원 투입',id:`d${di}_${ei}_note`,oninput:ev=>{e.note=ev.target.value;ch();}}))),h('td')));});
  t.append(tb);
  const prev=Object.keys(S.reports).filter(k=>k<(d.date||TODAY)).sort().pop();
  return h('div',{class:'card'},h('h3',null,h('span',null,d.full?'작업일보 수정':d.saved?'작업일보 (자동 저장됨)':'새 작업일보'),chip),
    h('div',{style:'display:flex;gap:8px;align-items:center;flex-wrap:wrap'},h('label',{class:'f',style:'display:flex;gap:6px;align-items:center'},'작업일자',h('input',{type:'date',value:d.date,id:'dDate'+di,style:'width:auto',onchange:e=>{d.date=e.target.value;queueSave(d,0);refresh();}})),
      !d.date?h('span',{class:'chip c-bad',text:'날짜를 넣으면 자동 저장됩니다'}):(!d.full&&S.reports[d.date]&&d.date!==d.origDate)?h('span',{class:'chip c-warn',text:'이미 기록이 있는 날짜 · 같은 업체 줄만 바꾸고 합침'}):null,
      d.fileName?h('span',{class:'chip c-mute',text:d.fileName}):null),
    h('label',{class:'f',style:'display:flex;gap:6px;align-items:center;margin-top:6px'},'협력업체',h('input',{type:'text',value:d.company||'',id:'dCo'+di,list:'coList',placeholder:[...new Set(d.entries.map(e=>e.company).filter(Boolean))].join(', ')||'예: ○○소방',style:'flex:1',oninput:ev=>{d.company=ev.target.value;const pr=procForCompany(d.company);   // 업체 → 빈 공정 자동
      if(pr)d.entries.forEach((e,ei)=>{if(!(e.process||'').trim()){e.process=pr;const x=$(`d${di}_${ei}_process`);if(x)x.value=pr;}});ch();}})),
    d.notes?h('div',{class:'hint',text:d.ok?d.notes.replace(/⚠\s*/g,'(확인함) '):d.notes}):null,
    scanCheckBox(d),reviewBar(d),
    d.preview&&d.preview.length?h('details',{class:'scanprev'},h('summary',{text:'원본 스캔 그림 전체 보기'}),...d.preview.map(u=>/^data:image\/jpeg;base64,/.test(u)?h('img',{src:u,alt:'스캔 원본'}):null)):null,
    h('div',{class:'scroll'},t),
    h('div',{class:'row2'},h('button',{onclick:()=>{const l=d.entries[d.entries.length-1]||{};d.entries.push({name:'',process:l.process||'',trade:'',gongsu:1,count:1});refresh();}},'+ 줄 추가'),
      h('button',{disabled:!prev,title:prev?`${prev} 명단을 그대로 가져옵니다`:'',onclick:()=>{d.entries=(S.reports[prev].entries||[]).map(e=>{const {absent,reason,note,_noteOpen,...r}=e;return {...r,count:Math.max(1,Math.round(Number(r.count)||1))};});queueSave(d,0);refresh();}},prev?`전날(${md(prev)}) 명단 불러오기`:'이전 기록 없음')),
    h('div',{class:'fa',style:'align-items:center'},ss,h('button',{class:'ghost',title:d.saved?'저장된 기록은 그대로 두고 이 목록에서만 뺍니다':'저장하지 않고 버립니다',onclick:async()=>{await flushSave(d);S.drafts.splice(S.drafts.indexOf(d),1);if(!S.drafts.length)S.tab.manpower='load';refresh();}},d.saved?'목록에서 빼기':'버리기')));
}
/* ---------- 자동 저장 ---------- */
const saveTimers=new Map(),saveChains=new WeakMap();
function saveStateText(d,el){el=el||$('saveState');if(!el||S.curD!==d)return;
  el.textContent=!d.date?'날짜를 넣으면 자동 저장':d._busy?'저장 중…':d._err?'⚠ 저장 실패 — '+d._err:d.savedAt?`✓ 자동 저장됨 ${new Date(d.savedAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})}`:'고치면 자동으로 저장됩니다';
  el.className='savestate'+(d._err?' bad':d.savedAt&&!d._busy?' ok':'');}
function queueSave(d,delay=700){clearTimeout(saveTimers.get(d));saveTimers.set(d,setTimeout(()=>{saveTimers.delete(d);runSave(d);},delay));}
function runSave(d){const p=(saveChains.get(d)||Promise.resolve()).then(async()=>{d._busy=true;saveStateText(d);await storeDraft(d);d._busy=false;saveStateText(d);
  if(cur().id==='manpower')renderPreviewOnly();renderMenu();});saveChains.set(d,p.catch(()=>{}));return p;}
async function flushSave(d){if(saveTimers.has(d)){clearTimeout(saveTimers.get(d));saveTimers.delete(d);await runSave(d);}else await (saveChains.get(d)||Promise.resolve());}
async function flushAllSaves(){for(const d of [...saveTimers.keys()])await flushSave(d);}
const cleanEntries=d=>d.entries.filter(e=>(e.name||'').trim()||(e.process||'').trim()).map(e=>{const co=(d.company||'').trim()||(e.company||'').trim()||companyForProc(e.process);
  const note=(e.note||'').trim().slice(0,80);
  if(e.absent&&(e.name||'').trim())return{name:(e.name||'').trim(),process:(e.process||'').trim()||procForCompany(co)||'미분류',company:co,trade:(e.trade||'').trim(),work:'',gongsu:0,count:0,absent:true,reason:(e.reason||'').trim().slice(0,60),...(note?{note}:{})};
  return{name:(e.name||'').trim(),process:(e.process||'').trim()||procForCompany(co)||'미분류',company:co,trade:(e.trade||'').trim(),work:(e.work||'').trim().slice(0,60),gongsu:1,count:Math.max(1,Math.round(Number(e.count)||1)),...(note?{note}:{})};});
/* 작성 중인 한 날짜를 저장 기록에 반영. full(기록 수정) = 그 날짜 전체를 바꿈, 아니면 같은 업체(공정) 줄만 바꾸고 다른 업체 줄은 그대로 둠 */
async function storeDraft(d){
  d._err='';if(!d.date||!isDate(d.date)||isNaN(parse(d.date)))return false;
  const entries=cleanEntries(d);if(!entries.length&&!d.saved)return false;
  const keys=new Set([...entries.map(coOf),...(d.keys||[])]),procs=new Set(entries.map(e=>e.process));
  const mine=e=>keys.has(coOf(e))||(!e.company&&procs.has(e.process));
  const moved=d.origDate&&d.origDate!==d.date,old=S.reports[d.date];let files,all,gone=[];
  if(d.full&&(!old||d.origDate===d.date||moved)){all=entries;files=[...(d.files||[])];if(old&&moved)for(const f of repFiles(old))if(!files.some(x=>x.path===f.path))files.push(f);
    if(old&&moved)all=(old.entries||[]).concat(entries);}
  else{all=(old?.entries||[]).filter(e=>!mine(e)).concat(entries);files=[];
    for(const f of repFiles(old||{}))(f.path!==d.savedPath&&f.process&&f.process.split(',').every(p=>keys.has(p)||procs.has(p))?gone:files).push(f);}
  const rec={date:d.date,files:null,file:'',fileName:'',entries:all,savedAt:new Date().toISOString()};
  let prevRec=null;
  const ok=await save(async()=>{
    if(d.fileObj&&!d.savedPath){const path=`원본PDF/${d.date.slice(0,4)}/${d.date}_${uid()}`;await Sec.writeBlob(path,await extractPages(d.fileObj,d.pages,d.pageCount));d.savedPath=path;}
    if(d.savedPath&&!files.some(f=>f.path===d.savedPath))files.push({path:d.savedPath,name:d.fileName||'',process:[...new Set(entries.map(coOf))].join(',')});
    rec.files=files;rec.file=files[0]?.path||'';rec.fileName=files.map(f=>f.name).filter(Boolean).join(', ');
    if(all.length||files.length)await Sec.writeJSON(P.report(d.date),rec);else await Sec.remove(P.report(d.date));
    for(const f of gone)await Sec.remove(f.path);
    if(moved){const o=S.reports[d.origDate];
      if(o){if(d.full)await Sec.remove(P.report(d.origDate));
        else{const rest=(o.entries||[]).filter(e=>!mine(e)),rf=repFiles(o).filter(f=>f.path!==d.savedPath);
          if(rest.length||rf.length){prevRec={...o,entries:rest,files:rf,file:rf[0]?.path||''};await Sec.writeJSON(P.report(d.origDate),prevRec);}else await Sec.remove(P.report(d.origDate));}}}
  },'');
  if(!ok){d._err='다시 고치면 다시 시도합니다';return false;}
  if(moved){if(prevRec)S.reports[d.origDate]=prevRec;else delete S.reports[d.origDate];}
  if(all.length||files.length)S.reports[d.date]=rec;else delete S.reports[d.date];
  for(const a of planAlerts(d.date.slice(0,7)))if(a.level==='bad'&&d.keys?.concat(entries.map(coOf)).includes(a.key)&&!S.warned?.has(a.key+a.ym)){(S.warned=S.warned||new Set()).add(a.key+a.ym);setStatus('⚠ '+a.text,9000);}
  d.origDate=d.date;d.saved=true;d.savedAt=rec.savedAt;d.keys=[...new Set(entries.map(coOf))];if(d.full)d.files=files;delete d.fileObj;
  return true;
}
/* 아직 저장 안 된 것들을 한 번에 저장 (목록은 그대로 두고 확인용으로 남김) */
async function saveAllDrafts(){await flushAllSaves();const list=S.drafts.filter(d=>!d.saved&&d.date&&d.entries.length);let n=0,i=0;
  for(const d of list){progMsg(`저장 중… ${++i}/${list.length}`);setStatus(`저장 중… ${i}/${list.length}`);if(await storeDraft(d))n++;}
  progMsg('');const fd=list.find(d=>d.saved);if(fd)S.month=fd.date.slice(0,7);refresh();
  const left=S.drafts.filter(d=>!d.saved).length;setStatus(`${n}개 날짜를 저장했습니다.${left?` 날짜가 없는 ${left}건은 날짜를 넣으면 자동 저장됩니다.`:''}`,6000);}
function exportCsv(){const ym=S.month,dates=monthDays(ym),keys=dates.filter(k=>S.reports[k]);const {people}=aggregate(keys);
  const esc=v=>{v=String(v??'');return /[",\n]/.test(v)?'"'+v.replace(/"/g,'""')+'"':v;};
  const rows=[['일자','요일','성명','공정','직종','작업내용','구분','공수','인원','특이사항']];
  for(const k of keys)for(const e of dayEnts(S.reports[k]))rows.push([k,DOW[parse(k).getDay()],e.name,e.process,e.trade,e.work||'',GRP[grpOf(e)].label,1,e.count,e.note||'']);
  rows.push([]);rows.push(['성명','출력일수','공수합계',...dates.map(k=>Number(k.slice(8)))]);
  for(const P of Object.values(people).sort((a,b)=>a.name.localeCompare(b.name,'ko')))rows.push([P.name,P.days,P.g,...dates.map(k=>P.byDay[k]?P.byDay[k].g:'')]);
  const abs=[];for(const k of keys)for(const e of absentEnts(S.reports[k]))abs.push([k,DOW[parse(k).getDay()],e.name,e.trade||'',e.reason||'']);
  if(abs.length){rows.push([]);rows.push(['■ 결근']);rows.push(['일자','요일','성명','직종','사유']);rows.push(...abs);}
  download(`출력집계_${ym}.csv`,'\ufeff'+rows.map(r=>r.map(esc).join(',')).join('\r\n'),'text/csv;charset=utf-8');}

/* ---------- PDF 판독 (이 컴퓨터 안에서만) ---------- */
const PROC_WORDS=['배관','덕트','보온','장비','위생','소방','자동제어','가스','용접','공조','급수','급탕','배수','오수','냉난방','냉온수','기구','도장','관리','설비','방화','스프링클러','소화'];
const NOT_NAME=new Set(['합계','소계','누계','총계','성명','이름','공종','공정','직종','공수','인원','비고','금일','전일','명일','기계','설비','현장','작업','내용','구분','소속','업체','출력','일보','작업일보','관리','반장','팀장','기사','기능','조공','배관','덕트','보온','장비','위생','소방','가스','용접','공조','기타','오전','오후','야간','연장','날씨','맑음','흐림','비','눈','계','명','일','월','화','수','목','금','토','작성','검토','확인','승인','서명','인','공사','기계실','세대','지하','주차장','합','외','동','층','규격','담당','장비명','날짜']);
/* 양식 칸 이름을 사람 이름으로 읽지 않게: 정확히 같은 낱말 + 4글자 칸 이름 끝말 */
const LABEL_WORDS=new Set(['담당자','작업자','근로자','관리자','감독자','참석자','확인자','작성자','점검자','책임자','교육자','미분류','현장관리','안전관리','작업공종','작업구간','출력인원','작업내용','작업장소','작업일자','작업시간','교육내용','교육시간','교육장소','위험요인','안전대책','전기소장','기계소장','현장소장','현장대리','대리인','공무','소장','작업명','협력사','협력업체']);
const LABEL_RE=/^[가-힣]{2}(공종|구간|인원|내용|소장|장소|일자|일시|시간|위치|번호|사항|요인|대책|관리|교육|일지|명단|대리|책임|담당)$/;
const isLabel=s=>LABEL_WORDS.has(s)||LABEL_RE.test(s);
const TITLE_RE=/^[가-힣]{1,3}(부장|차장|과장|소장|대리|주임|사원|이사|상무|전무|대표|반장|팀장|기사|서류|일지|교육|점검|회의)$/;   // 직급 · 서류 낱말 (공사부장 · 공무차장 · 각종서류 …)
const TRADE_RE=/(배관공|용접공|덕트공|보온공|조공|반장|기공|팀장|기능공|설비공|위생공|신호수|양중|보통인부|특별인부|용접|배관|덕트|보온)/;
function findDate(text,fileName){
  const tryRe=(s)=>{let m=s.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/);if(m)return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m=s.match(/(?:^|\D)(\d{2})[.\-](\d{1,2})[.\-](\d{1,2})(?:\D|$)/);if(m&&Number(m[2])<=12)return `20${m[1]}-${pad(m[2])}-${pad(m[3])}`;
    m=s.match(/(?:^|\D)(20\d{2})(\d{2})(\d{2})(?:\D|$)/);if(m&&Number(m[2])<=12)return `${m[1]}-${m[2]}-${m[3]}`;return '';};
  const d=tryRe(text)||tryRe(fileName||'');return isDate(d)&&!isNaN(parse(d))?d:'';}
async function readPdf(file){
  if(!window.pdfjsLib)throw new Error('PDF 읽기 도구(lib 폴더)를 찾지 못했습니다.');
  const doc=await pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false,cMapUrl:'lib/cmaps/',cMapPacked:true}).promise;const pages=[];
  for(let i=1;i<=doc.numPages;i++){const pg=await doc.getPage(i);const tc=await pg.getTextContent();
    const items=tc.items.filter(it=>it.str&&it.str.trim()).map(it=>({x:it.transform[4],y:it.transform[5],w:it.width||0,s:it.str.trim()}));
    const rows=[];for(const it of items){let r=rows.find(r=>Math.abs(r.y-it.y)<3);if(!r){r={y:it.y,items:[]};rows.push(r);}r.items.push(it);}
    rows.sort((a,b)=>b.y-a.y);rows.forEach(r=>{r.items.sort((a,b)=>a.x-b.x);r.text=r.items.map(i=>i.s).join(' ');});pages.push(rows);pg.cleanup();}
  pages.doc=doc;return pages;}
/* ---------- 엑셀(.xlsx) 판독 (이 컴퓨터 안에서만 · 외부 도구 없이 직접 풀기) ----------
   .xlsx = zip 안의 XML. 압축은 브라우저 내장 DecompressionStream 으로 풀고, XML 은 DOMParser 로 읽음 (매크로·수식 실행 없음).
   시트 1장 = 1쪽. 표에 날짜 열(일자·날짜)이 있으면 날짜별로 나눔. 결과는 PDF 와 같은 모양(rows/items)으로 넘겨 parsePage 로 읽음 */
const isXlsx=f=>/\.(xlsx|xlsm)$/i.test(f.name)||/spreadsheetml/.test(f.type||'');
async function unzip(buf,want){const u=new Uint8Array(buf),dv=new DataView(buf),out={};let e=-1;
  for(let i=u.length-22;i>=Math.max(0,u.length-65558);i--)if(dv.getUint32(i,true)===0x06054b50){e=i;break;}
  if(e<0)throw new Error('엑셀 파일 형식이 아닙니다. (.xlsx 로 저장해 주세요)');
  let n=dv.getUint16(e+10,true),o=dv.getUint32(e+16,true),total=0;const dec=new TextDecoder();
  for(let k=0;k<n&&o+46<=u.length;k++){if(dv.getUint32(o,true)!==0x02014b50)break;
    const m=dv.getUint16(o+10,true),cs=dv.getUint32(o+20,true),us=dv.getUint32(o+24,true),nl=dv.getUint16(o+28,true),xl=dv.getUint16(o+30,true),cl=dv.getUint16(o+32,true),lo=dv.getUint32(o+42,true);
    const name=dec.decode(u.subarray(o+46,o+46+nl));o+=46+nl+xl+cl;if(!want(name))continue;
    const ds=lo+30+dv.getUint16(lo+26,true)+dv.getUint16(lo+28,true),raw=u.subarray(ds,Math.min(u.length,ds+cs));
    const cap=Math.min(60e6,200e6-total);   // 머리글의 "푼 용량(us)"을 믿지 않고 실제 푼 바이트를 센다 (압축폭탄 차단)
    if(m===0){if(raw.length>cap)throw new Error('엑셀 파일 안의 내용이 너무 큽니다.');total+=raw.length;out[name]=dec.decode(raw);}
    else if(m===8){if(!window.DecompressionStream)throw new Error('이 브라우저는 엑셀 읽기를 지원하지 않습니다. 엣지·크롬 최신 버전을 써 주세요.');
      const rd=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const chunks=[];let got=0;
      for(;;){const {done,value}=await rd.read();if(done)break;got+=value.length;if(got>cap){await rd.cancel();throw new Error('엑셀 파일 안의 내용이 너무 큽니다.');}chunks.push(value);}
      total+=got;const buf=new Uint8Array(got);let bo=0;for(const c of chunks){buf.set(c,bo);bo+=c.length;}out[name]=dec.decode(buf);}}
  return out;}
async function readXlsx(file){
  if(file.size>40e6)throw new Error('엑셀 파일이 너무 큽니다. (40MB 이하)');
  const Z=await unzip(await file.arrayBuffer(),n=>/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|styles\.xml|worksheets\/[^/]+\.xml)$/.test(n));
  const X=t=>t?new DOMParser().parseFromString(t,'application/xml'):null,T=(el,tag)=>[...el.getElementsByTagName(tag)];
  const wb=X(Z['xl/workbook.xml']);if(!wb)throw new Error('엑셀 파일 형식이 아닙니다. (.xlsx 로 저장해 주세요)');
  const rel={};const rd=X(Z['xl/_rels/workbook.xml.rels']);if(rd)for(const r of T(rd,'Relationship'))rel[r.getAttribute('Id')]=r.getAttribute('Target');
  const sst=[];const sd=X(Z['xl/sharedStrings.xml']);if(sd)for(const si of T(sd,'si'))sst.push(T(si,'t').filter(t=>!t.closest('rPh')).map(t=>t.textContent).join(''));
  // 날짜 서식 칸: 숫자(일련번호) → yyyy-mm-dd
  const dateXf=new Set();const st=X(Z['xl/styles.xml']);if(st){const fm={};for(const f of T(st,'numFmt'))fm[f.getAttribute('numFmtId')]=f.getAttribute('formatCode')||'';
    const isD=id=>{id=+id;if(id>=14&&id<=22||id>=27&&id<=36||id>=45&&id<=47||id>=50&&id<=58)return true;const c=(fm[id]||'').replace(/"[^"]*"|\[[^\]]*\]|\\./g,'');return /[yd]/i.test(c)||/m/i.test(c)&&!/^[hms:.0 ]+$/i.test(c)&&/[ymd]/i.test(c);};
    const xfs=st.getElementsByTagName('cellXfs')[0];if(xfs)T(xfs,'xf').forEach((x,i)=>{if(isD(x.getAttribute('numFmtId')))dateXf.add(i);});}
  const serial=v=>{const d=new Date(Date.UTC(1899,11,30)+Math.round(v*864e5));return `${d.getUTCFullYear()}-${pad(d.getUTCMonth()+1)}-${pad(d.getUTCDate())}`;};
  const colN=r=>{let n=0;for(const ch of r.replace(/\d+/g,''))n=n*26+ch.charCodeAt(0)-64;return n-1;};
  const pages=[];
  for(const sh of T(wb,'sheet')){if(/hidden/i.test(sh.getAttribute('state')||''))continue;
    let tg=rel[sh.getAttribute('r:id')||sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')]||'';tg=tg.replace(/^\/?(xl\/)?/,'xl/');
    const ws=X(Z[tg]);if(!ws)continue;const rows=[];
    for(const r of T(ws,'row')){const ri=+r.getAttribute('r')||rows.length+1,items=[];
      for(const c of T(r,'c')){const t=c.getAttribute('t')||'n',v=c.getElementsByTagName('v')[0]?.textContent??'';let s='';
        if(t==='s')s=sst[+v]||'';else if(t==='inlineStr')s=T(c,'t').map(x=>x.textContent).join('');else if(t==='b')s=v==='1'?'TRUE':'';
        else if(t==='n'&&v!==''){const num=+v;s=dateXf.has(+c.getAttribute('s'))&&num>20000&&num<80000?serial(num):String(Math.round(num*100)/100);}else s=v;
        s=String(s).replace(/\s+/g,' ').trim();if(!s)continue;const x=colN(c.getAttribute('r')||'A')*100;items.push({x,y:-ri*10,w:80,s});}
      if(items.length){items.sort((a,b)=>a.x-b.x);rows.push({y:-ri*10,items,text:items.map(i=>i.s).join(' ')});}}
    if(!rows.length)continue;
    // 날짜 열이 있는 명단(한 줄 = 날짜·성명…) → 날짜별 쪽으로 나눔
    const hi=rows.findIndex(r=>r.items.some(i=>/성\s*명|이\s*름|근로자명/.test(i.s))&&r.items.some(i=>/^(일\s*자|날\s*짜|작업\s*일(자)?|출역\s*일(자)?|출\s*근\s*일)$/.test(i.s.replace(/\s/g,''))));
    if(hi>=0){const dc=rows[hi].items.find(i=>/^(일자|날짜|작업일(자)?|출역일(자)?|출근일)$/.test(i.s.replace(/\s/g,''))).x,by={};
      for(const r of rows.slice(hi+1)){const c=r.items.find(i=>i.x===dc),d=c&&findDate(c.s,'');if(!d)continue;(by[d]=by[d]||[]).push(r);}
      const ks=Object.keys(by).sort();if(ks.length){for(const d of ks){const pg=[{y:0,items:[{x:-100,y:0,w:80,s:d}],text:d},rows[hi],...by[d]];pg.sheet=sh.getAttribute('name');pages.push(pg);}continue;}}
    rows.sheet=sh.getAttribute('name');pages.push(rows);}
  if(!pages.length)throw new Error('엑셀에서 읽을 내용을 찾지 못했습니다.');
  return pages;}
function parsePage(rows){
  const entries=[];const isName=s=>/^[가-힣]{2,4}$/.test(s)&&!NOT_NAME.has(s)&&!isLabel(s)&&!PROC_WORDS.some(w=>s.includes(w))&&!TRADE_RE.test(s)&&!TITLE_RE.test(s);
  const procOf=s=>{const w=PROC_WORDS.find(w=>s.includes(w));return w?s.replace(/\s/g,'').slice(0,12):'';};
  const gongsuOf=s=>{const m=s.match(/^(\d(?:\.\d{1,2})?)$/);if(!m)return null;const v=Number(m[1]);return v>0&&v<=3?v:null;};
  // 1) 머리줄의 '성명' 칸을 하나하나 찾아, 그 열을 그대로 아래로 읽는다.
  //    (출역표가 좌우·여러 벌이고 장비표가 겹쳐 있는 안전교육·TBM 양식까지 안전하게 처리)
  const colOf=it=>Math.round(it.x/100), nrm=s=>s.replace(/\s/g,'');
  const heads=[];
  rows.forEach((r,ri)=>{for(const it of r.items)if(/^(성명|이름|근로자명)$/.test(nrm(it.s)))heads.push({ri,nc:colOf(it)});});
  if(heads.length){
    const seen=new Set();
    for(const hd of heads){
      const hr=rows[hd.ri].items.map(it=>({c:colOf(it),s:nrm(it.s)}));
      // 같은 머리줄에서 이 '성명' 칸에 가장 가까운 직종(왼쪽)·작업내용(오른쪽)·공수·공종 칸 (8칸 이내)
      const pick=(ok,side)=>{let b=null,bd=1e9;for(const o of hr){if(!ok(o.s))continue;if(side<0&&o.c>=hd.nc||side>0&&o.c<=hd.nc)continue;const d=Math.abs(o.c-hd.nc);if(d<bd){bd=d;b=o.c;}}return bd<=8?b:null;};
      const tc=pick(s=>/^(직종|직책|직급)$/.test(s),-1), wc=pick(s=>/내용|사항/.test(s),1),
            gc=pick(s=>/공수|출력/.test(s),0), pc=pick(s=>/공종|공정|작업구분|공사종류|공사명/.test(s),0);
      let carry='',blank=0;
      for(let ri=hd.ri+1;ri<rows.length;ri++){const r=rows[ri];if(/합\s*계|소\s*계|총\s*계/.test(r.text))break;
        const get=c=>{if(c==null)return'';const it=r.items.find(i=>colOf(i)===c);return it?nrm(it.s):'';};
        const nm=get(hd.nc), pr=get(pc); if(pr&&procOf(pr))carry=pr;
        if(!nm){if(++blank>=25)break;continue;} blank=0;
        if(!isName(nm)||seen.has(nm))continue; seen.add(nm);
        entries.push({name:nm,process:(pr&&procOf(pr)?pr:'')||carry||'',trade:get(tc),work:get(wc).slice(0,60),gongsu:gongsuOf(get(gc))??1,count:1});}
    }
    if(entries.length)return{entries,how:'표 머리줄(성명) 기준'};
  }
  // 2) 줄 단위로 이름 찾기
  let carry='';
  for(const r of rows){if(/합\s*계|소\s*계|총\s*계|누\s*계/.test(r.text))continue;
    const p=r.items.map(i=>i.s.replace(/\s/g,'')).find(s=>procOf(s)&&!TRADE_RE.test(s));if(p)carry=p;
    for(const it of r.items){const s=it.s.replace(/\s/g,'');if(!isName(s)||entries.some(e=>e.name===s))continue;
      const tr=(r.items.map(i=>i.s.replace(/\s/g,'')).find(x=>TRADE_RE.test(x)||TITLE_RE.test(x))||'');
      const gs=r.items.map(i=>gongsuOf(i.s)).find(v=>v!=null);
      entries.push({name:s,process:p||carry||'',trade:tr,gongsu:gs??1,count:1});}}
  return{entries,how:'줄 단위 이름 찾기'};
}
/* ======================= 스캔본 판독 (OCR · 이 컴퓨터 안에서만) =======================
   글자가 없는 스캔 PDF는 쪽마다 그림으로 그려서 표의 칸(날짜·출력인원·성명·직종)을 잘라 읽습니다.
   읽기 도구(tesseract.js·한글 학습자료)는 lib/ocr/ 에 함께 있고, 쓰기 전에 SHA-384 지문을 확인합니다. */
const LIB_SRI=/*LIB-SRI*/{
  'lib/ocr/tesseract.min.js':'sha384-GJqSu7vueQ9qN0E9yLPb3Wtpd7OrgK8KmYzC8T1IysG1bcvxvIO4qtYR/D3A991F',
  'lib/ocr/worker.min.js':'sha384-zxn+VqofFzXpH99dUb3fa4ywoSBQJPy6/6oEaJHPlblZXr53a0g1Jl6720vgSzB7',
  'lib/ocr/tesseract-core-simd-lstm.wasm.js':'sha384-YM1G+zaWYy9VSRP2C101LCgzh7n3Hqb6OEm9qDoZYgCADsni3nnECskC3WialQB7',
  'lib/ocr/tesseract-core-lstm.wasm.js':'sha384-EKWY5JDwphQoyxhvYU7eaCcyQ0EdV6fZK3L2vzfZcv2ichRdNd6pSnyWPNv6fMuR',
  'lib/ocr/kor.traineddata.gz':'sha384-eu5snZFsM5k2sw9qIbInzlwT0ctyneHIJ2+uJlScAs2VRmaudZyp8BOZ3nfUYNVO',
  'lib/pdf-lib.min.js':'sha384-weMABwrltA6jWR8DDe9Jp5blk+tZQh7ugpCsF3JwSA53WZM9/14PjS5LAJNHNjAI',
  'lib/qrcode.js':'sha384-8FWZA6BGMXhsfO+BLtrJK0We6gg5o1JyO8xQm6peWDEUs17ACA5ziE/NIAkl9z2k',
  'forms/meeting-minutes.pdf':'sha384-KkNuJ8duVCpL2TBWOsCvN9HO0ZG3INnrH4Ms08jmzDNbbFO+16TaGhfc4P+5KBTl'
}/*END-LIB-SRI*/;
const loadedScripts={};
function loadScript(src){if(loadedScripts[src])return loadedScripts[src];const sri=LIB_SRI[src];if(!sri)return Promise.reject(new Error(src+' 지문 없음'));
  return loadedScripts[src]=new Promise((res,rej)=>{const s=document.createElement('script');s.src=src+'?v='+encodeURIComponent(sri.slice(7,17));s.integrity=sri;s.crossOrigin='anonymous';
    s.onload=()=>res();s.onerror=()=>{delete loadedScripts[src];rej(new Error('도구를 불러오지 못했습니다 (Ctrl+F5 후 다시 시도): '+src));};document.head.append(s);});}
async function verifyFile(src){const sri=LIB_SRI[src];const buf=await (await fetch(src,{cache:'no-cache'})).arrayBuffer();
  const d=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-384',buf))));if('sha384-'+d!==sri)throw new Error('읽기 도구 파일이 바뀌어 있어 사용을 멈췄습니다: '+src);return buf;}
async function ocrWorker(){
  await loadScript('lib/ocr/tesseract.min.js');
  for(const f of ['lib/ocr/worker.min.js','lib/ocr/tesseract-core-simd-lstm.wasm.js','lib/ocr/tesseract-core-lstm.wasm.js','lib/ocr/kor.traineddata.gz'])await verifyFile(f);
  return Tesseract.createWorker('kor',1,{workerPath:'lib/ocr/worker.min.js',corePath:'lib/ocr',langPath:'lib/ocr',workerBlobURL:false,cacheMethod:'none',gzip:true});}

/* 그레이 이미지 도구 */
function toGray(cv){const W=cv.width,H=cv.height,d=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,g=new Uint8Array(W*H);
  for(let i=0,j=0;i<g.length;i++,j+=4)g[i]=(d[j]*77+d[j+1]*150+d[j+2]*29)>>8;return{g,W,H};}
const DARK=170;
function linesH(G,x0,x1,ratio){const {g,W,H}=G;x0=Math.max(0,x0|0);x1=Math.min(W,x1|0);const n=x1-x0,out=[];
  for(let y=1;y<H-1;y++){let c=0;const a=(y-1)*W,b=y*W,e=(y+1)*W;for(let x=x0;x<x1;x++)if(g[a+x]<DARK||g[b+x]<DARK||g[e+x]<DARK)c++;
    if(c>ratio*n&&(!out.length||y-out[out.length-1]>3))out.push(y);}return out;}
function colsV(G,y0,y1,xa,xb,ratio){const {g,W}=G;const n=y1-y0,out=[];for(let x=Math.max(1,xa|0);x<xb;x++){let c=0;for(let y=y0;y<y1;y++){const i=y*W+x;if(g[i]<DARK||g[i-1]<DARK||g[i+1]<DARK)c++;}if(c>ratio*n)out.push(x);}return out;}
const snapTo=(v,L,tol)=>{let best=null;for(const y of L)if(best==null||Math.abs(y-v)<Math.abs(best-v))best=y;return best!=null&&Math.abs(best-v)<=tol?{v:best,hit:true}:{v,hit:false};};
/* 칸을 잘라 표 선을 지우고 글자 부분만 흰 여백과 함께 캔버스로 돌려줌 (빈칸이면 null) */
function cellImage(G,[X0,Y0,X1,Y1],minInk){const {g,W}=G;X0=Math.max(0,X0|0);Y0=Math.max(0,Y0|0);X1=Math.min(G.W,X1|0);Y1=Math.min(G.H,Y1|0);const w=X1-X0,hh=Y1-Y0;if(w<8||hh<8)return null;
  const c=new Uint8Array(w*hh);for(let y=0;y<hh;y++)for(let x=0;x<w;x++)c[y*w+x]=g[(Y0+y)*W+X0+x];
  const rowD=y=>{let n=0;for(let x=0;x<w;x++)if(c[y*w+x]<DARK)n++;return n/w;},colD=x=>{let n=0;for(let y=0;y<hh;y++)if(c[y*w+x]<DARK)n++;return n/hh;};
  const wr=new Uint8Array(hh),wc=new Uint8Array(w);
  for(let y=0;y<hh;y++){const r=rowD(y),edge=y<hh*.1||y>hh*.9;if(r>.8||(edge&&r>.5)){wr[y]=1;if(y>0)wr[y-1]=1;if(y<hh-1)wr[y+1]=1;}}
  for(let x=0;x<w;x++){if(colD(x)>.8){wc[x]=1;if(x>0)wc[x-1]=1;if(x<w-1)wc[x+1]=1;}}
  const m=3;let ink=0,ya=1e9,yb=-1,xa=1e9,xb=-1;
  for(let y=0;y<hh;y++)for(let x=0;x<w;x++){const i=y*w+x;if(wr[y]||wc[x]||y<m||y>=hh-m||x<m||x>=w-m){c[i]=255;continue;}if(c[i]<DARK){ink++;if(y<ya)ya=y;if(y>yb)yb=y;if(x<xa)xa=x;if(x>xb)xb=x;}}
  if(ink<minInk||yb-ya<8||xb-xa<8)return null;
  ya=Math.max(0,ya-3);xa=Math.max(0,xa-3);yb=Math.min(hh-1,yb+3);xb=Math.min(w-1,xb+3);const P=14,cw=xb-xa+1+2*P,ch=yb-ya+1+2*P;
  const cv=document.createElement('canvas');cv.width=cw;cv.height=ch;const ctx=cv.getContext('2d');const im=ctx.createImageData(cw,ch);im.data.fill(255);
  for(let y=ya;y<=yb;y++)for(let x=xa;x<=xb;x++){const v=c[y*w+x]>200?255:c[y*w+x],j=((y-ya+P)*cw+(x-xa+P))*4;im.data[j]=im.data[j+1]=im.data[j+2]=v;}
  ctx.putImageData(im,0,0);return cv;}

/* 양식: T.B.M 및 안전교육 일지 (하루 한 장 · 출력인원 표 좌우 16줄)
   좌표 단위 = 기준 해상도(A4 너비 827)에서 표 바깥선 왼쪽·위 기준 픽셀 */
const TPL_TBM={id:'tbm',name:'T.B.M 및 안전교육 일지',FW:619,FH:921,
  fields:{company:[80,312,0,23],process:[80,312,23,45],date:[80,619,45,68],count:[80,619,68,90]},
  rowsTop:494,rowH:22.5,rows:16,halves:[{trade:[75,149],name:[149,223],work:[223,309]},{trade:[385,459],name:[459,533],work:[533,617]}]};
function layoutTBM(G,force){const {W,H}=G,s=W/827,T=TPL_TBM;
  const full=linesH(G,.15*W,.85*W,.6);
  // 표 윗선: 그 아래 23·45·68·90 자리에 머리 칸 가로선이 가장 잘 맞는 선(결재 도장 칸 아랫선 등을 윗선으로 잡지 않게)
  const hdr=t=>[23,45,68,90].reduce((n,r)=>n+(full.some(y=>Math.abs(y-(t+r*s))<=6*s)?1:0),0);
  let top=null,tb=-1;for(const y of full)if(y>.07*H&&y<.3*H){const n=hdr(y);if(n>tb){tb=n;top=y;}}
  if(top==null||tb<2){const f=full.find(y=>y>.11*H&&y<.18*H);top=f??null;}if(top==null){if(!force)return null;top=164*s;}
  const bot=[...full].reverse().find(y=>y>.86*H&&y<.95*H);
  // 크기: 가로는 표 좌우 바깥선 간격, 세로는 아래선(기울거나 끊겨 다른 줄을 잡으면 가로 비율로 대신)
  const yb=Math.min(H-1,top+(T.FH*s|0)),Lc=colsV(G,top,yb,.05*W,.22*W,.4),Rc=colsV(G,top,yb,.78*W,.97*W,.4);
  const okS=v=>v>=s*.88&&v<=s*1.12,scw=Lc.length&&Rc.length?(Rc[Rc.length-1]-Lc[0])/T.FW:0,scb=bot?(bot-top)/T.FH:0;
  let sc=okS(scb)&&(!okS(scw)||Math.abs(scb-scw)<scw*.04)?scb:scw;if(!okS(sc)){if(!force)return null;sc=s*1.0045;}
  const scx=okS(scw)?scw:sc;
  // 양식 확인: 머리 칸(업체·공종·날짜·인원) 가로선이 제자리에 있는지
  let hits=0;for(const r of [23,45,68,90])if(snapTo(top+r*sc,full,5*sc).hit)hits++;
  if(!force&&!(hits>=3||(bot&&hits>=2)))return null;
  const left=Lc.length?Lc[0]:104*s;
  const lt=linesH(G,left+5*scx,left+300*scx,.7);const all=[...new Set([...full,...lt])].sort((a,b)=>a-b);
  const X=r=>left+r*scx,box=(x0,x1,ya,yb)=>[X(x0)+4,ya+3,X(x1)-4,yb-3],Y=r=>snapTo(top+r*sc,all,6*sc).v;
  const out={sc,top,left,fields:{},rows:[]};
  for(const [k,[x0,x1,y0,y1]] of Object.entries(T.fields))out.fields[k]=box(x0,x1,Y(y0),Y(y1));
  // 출력인원 줄: 비율로 계산하지 않고 이름 칸의 실제 가로선을 한 줄씩 따라감(스캔이 조금 늘거나 줄어도 맞음)
  // 줄 수는 양식마다 다름(16~19줄): 기본 16줄 뒤로는 가로선이 실제로 있을 때만 더 읽음
  T.halves.forEach((hf,h)=>{const hl=linesH(G,X(hf.name[0])+3,X(hf.name[1])-3,.8),p0=T.rowH*sc;
    // 1번 줄 시작 = 회색 제목 줄(No·직종·성명) 바로 아래 선
    const xa=X(hf.name[0])+6|0,xb=X(hf.name[1])-6|0,grey=(a,b)=>{let n=0,k=0;for(let y=(a+4)|0;y<b-4;y+=2)for(let x=xa;x<xb;x+=2){n++;if(G.g[y*W+x]<240)k++;}return n?k/n:0;};
    const est=top+T.rowsTop*sc,cand=hl.filter(y=>Math.abs(y-est)<1.6*p0);
    let cur=snapTo(est,hl,.6*p0).v;
    for(const y of cand){const k=hl.indexOf(y);if(k>0&&k<hl.length-1&&y-hl[k-1]>.6*p0&&grey(hl[k-1],y)>.6&&grey(y,hl[k+1])<.5){cur=y;break;}}
    // 줄 간격: 1번 줄 시작에서 n×간격 자리에 가로선이 가장 많이 걸리는 값(글자 획이 선처럼 잡혀도 흔들리지 않음)
    let p=p0,bh=-1;for(let q=.85*p0;q<=1.15*p0;q+=.005*p0){let n=0;for(let k=1;k<=T.rows;k++)if(snapTo(cur+k*q,hl,.06*p0).hit)n++;if(n>bh||(n===bh&&Math.abs(q-p0)<Math.abs(p-p0))){bh=n;p=q;}}if(bh<3)p=p0;
    let prev=cur;for(let r=0;r<T.rows+4;r++){const sn=snapTo(cur+(r+1)*p,hl,.15*p);if(r>=T.rows&&!sn.hit)break;const nx=sn.v;if(nx>=H-2)break;
      out.rows.push({trade:box(...hf.trade,prev,nx),name:box(...hf.name,prev,nx),work:box(...hf.work,prev,nx),r,h});prev=nx;}});
  return out;}
/* 표 부분 미리보기 그림 (확인용) */
function previewTBM(cv,lay,lastRow){const sc=lay.sc,x=lay.left,y0=lay.top,y1=lay.top+(TPL_TBM.rowsTop+TPL_TBM.rowH*(Math.max(lastRow,1)+1)+2)*sc,w=TPL_TBM.FW*sc;
  const head=[y0,y0+92*sc],tab=[lay.top+(TPL_TBM.rowsTop-24)*sc,y1];const k=Math.min(1,760/w),ph=(head[1]-head[0]+tab[1]-tab[0])*k;
  const o=document.createElement('canvas');o.width=w*k|0;o.height=ph|0;const c=o.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,o.width,o.height);
  c.drawImage(cv,x,head[0],w,head[1]-head[0],0,0,w*k,(head[1]-head[0])*k);c.drawImage(cv,x,tab[0],w,tab[1]-tab[0],0,(head[1]-head[0])*k,w*k,(tab[1]-tab[0])*k);
  return o.toDataURL('image/jpeg',.7);}

/* 글자 보정: 자주 나온 이름·직종과 한 글자만 다르면 그쪽으로 */
const hangul=s=>(s||'').replace(/[^가-힣/ ]/g,'').replace(/\s+/g,' ').trim();
function lev(a,b){const d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=1;j<=b.length;j++)d[0][j]=j;
  for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++)d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]===b[j-1]?0:1));return d[a.length][b.length];}
// 한글을 자모(초성·중성·종성)로 풀어 비교 → '전기소작'과 '전기소장'은 1 차이
const jamo=s=>{const o=[];for(const ch of s){const c=ch.charCodeAt(0)-0xAC00;if(c>=0&&c<11172){o.push('L'+Math.floor(c/588),'V'+Math.floor(c%588/28));if(c%28)o.push('T'+c%28);}else o.push(ch);}return o;};
const jd=(a,b)=>lev(jamo(a),jamo(b));
const near=(a,b)=>jd(a,b)<=Math.max(1,Math.round(jamo(b).length*.2));
const TRADE_VOCAB=['현장대리인','공무','현장소장','전기소장','기계소장','소방소장','설비소장','통신소장','안전관리자','관리자','반장','작업반장','팀장','기공','조공','배관공','용접공','덕트공','보온공','설비공','위생공','전공','전기공','통신공','신호수','보통인부','특별인부','기능공','소방전기','소방기계','소방설비','화기감시자','유도원','기사','인부','양중','배관','덕트','보온','용접','공사부장','공사과장','공사차장','공사팀장','공무부장','공무과장','공무차장','공무팀장','공무대리','부장','과장','차장','대리','주임'];
const SUM_HEAD=['공정','전일','금일','누계','합계','소계'];
// 공종 칸: 이미 쓰는 공종·업체 공종과 비슷하면 그 이름으로 (래기계설비 → 기계설비)
function fixProc(p,fb){if(!p)return fb||'';const c=[...new Set([curSub()?.pre,...Object.values(S.reports||{}).flatMap(r=>(r.entries||[]).map(e=>e.process)),'기계설비','소방설비','전기설비','통신설비','소방기계','소방전기'].filter(x=>x&&x.length>=2))];
  if(c.includes(p))return p;const inc=c.filter(x=>p.includes(x)).sort((a,b)=>b.length-a.length)[0];if(inc)return inc;
  let best=p,bd=99;for(const x of c){const d=jd(p,x);if(d<bd){bd=d;best=x;}}if(bd<=Math.max(2,jamo(best).length*.35))return best;
  if(fb)return fb;if(oneD()){const cnt={};for(const r of Object.values(S.reports||{}))for(const e of r.entries||[])if(e.process)cnt[e.process]=(cnt[e.process]||0)+1;   // 한 공종 업체: 못 맞추면 이 업체가 늘 쓰는 공정으로
    const top=topN(cnt,1)[0];const pre=curSub()?.pre||'';return top||(pre?(pre.endsWith('설비')?pre:pre+'설비'):p);}
  return p;}
function fixTrade(t){t=hangul(t);if(!t)return t;
  const c=t.replace(/ /g,'');if(TRADE_VOCAB.includes(c))return c;   // '공 무'처럼 띄어 쓴 직종
  if(c.length<=3){const ds=TRADE_VOCAB.map(v=>[jd(c,v),v]).sort((a,b)=>a[0]-b[0]);if(ds[0][0]<=2&&ds[1][0]>ds[0][0])return ds[0][1];}
  return t.split(/([/ ])/).map(seg=>{if(seg==='/'||seg===' '||!seg||TRADE_VOCAB.includes(seg))return seg;
    let best=null,bd=99;for(const v of TRADE_VOCAB){const dd=jd(seg,v);if(dd<bd){bd=dd;best=v;}}
    return best&&bd<=Math.max(1,Math.round(jamo(best).length*.3))?best:seg;}).join('');}
/* 이름: 같은 묶음에서 훨씬 자주 나온 이름과 자모 1~2개만 다르면(또는 한 글자 빠졌으면) 그 이름으로 */
function fixName(n,freq){const f=freq[n]||0;let best=null,bs=-Infinity;
  for(const [k,c] of Object.entries(freq)){if(k===n||c<3||c<f*3)continue;
    const ok=near(n,k)||(c>=10&&c>=f*8&&[...n].length===[...k].length&&[...n].length>=3&&jd(n,k)<=2)||([...n].length>=2&&[...k].length===[...n].length+1&&k.includes(n));
    if(ok){const sc=c-jd(n,k)*100;if(sc>bs){bs=sc;best=k;}}}
  return best||n;}
function knownNames(){const f={};for(const r of Object.values(S.reports))for(const e of r.entries||[])if(e.name)f[e.name]=(f[e.name]||0)+2;return f;}

function cutTBM(i,cv,G,lay){const minInk=120*(G.W/1654)**2,P={i,tpl:'tbm',cells:{},rows:[]};
  for(const [k,r] of Object.entries(lay.fields))P.cells[k]=cellImage(G,r,40);
  let last=0;for(const r of lay.rows){const n=cellImage(G,r.name,minInk);if(n){P.rows.push({n,h:r.h,r:r.r,t:cellImage(G,r.trade,minInk),w:cellImage(G,r.work,minInk)});last=Math.max(last,r.r);}}
  P.preview=previewTBM(cv,lay,last);return P;}
/* 스캔 PDF 판독 → 날짜별 초안 목록 */
async function readScanned(file,doc,progress){
  const pages=[];const worker=await ocrWorker();
  try{
    for(let i=1;i<=doc.numPages;i++){progress(`${file.name} · ${i}/${doc.numPages}쪽 그리는 중…`);
      const pg=await doc.getPage(i),vp1=pg.getViewport({scale:1}),vp=pg.getViewport({scale:1654/vp1.width});
      const cv=document.createElement('canvas');cv.width=vp.width|0;cv.height=vp.height|0;const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);
      await pg.render({canvasContext:ctx,viewport:vp}).promise;const G=toGray(cv);const lay=layoutTBM(G);
      pages.push(lay?cutTBM(i,cv,G,lay):{i,tpl:'',cv});pg.cleanup();}
    // 같은 파일의 절반 이상이 이 양식이면, 줄이 기울거나 흐려서 못 알아본 쪽도 같은 양식으로 읽음
    if(pages.filter(P=>P.tpl).length*2>=pages.length)pages.forEach((P,k)=>{if(!P.tpl){const G=toGray(P.cv);pages[k]=cutTBM(P.i,P.cv,G,layoutTBM(G,true));}});
    const rec=async(cv,digits)=>{if(!cv)return{text:'',conf:0};const {data}=await worker.recognize(cv);return{text:(data.text||'').trim(),conf:data.confidence||0};};
    progress(`${file.name} · 숫자 칸 읽는 중…`);
    await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789-.'});
    for(const P of pages)if(P.tpl){P.date=await rec(P.cells.date);P.count=await rec(P.cells.count);}
    await worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:''});
    let k=0;for(const P of pages)if(P.tpl){progress(`${file.name} · 이름 읽는 중… ${++k}/${pages.length}쪽`);
      P.process=await rec(P.cells.process);P.company=await rec(P.cells.company);
      for(const r of P.rows){r.name=await rec(r.n);r.trade=await rec(r.t);r.work=await rec(r.w);delete r.n;delete r.t;delete r.w;}P.cells=null;}
    // 양식을 못 찾은 쪽: 쪽 전체를 읽어 줄 단위 판독
    await worker.setParameters({tessedit_pageseg_mode:'3'});
    for(const P of pages)if(!P.tpl){progress(`${file.name} · ${P.i}쪽 전체 읽는 중…`);const {data}=await worker.recognize(P.cv);P.cv=null;
      const items=(data.words||[]).filter(w=>w.text.trim()).map(w=>({x:w.bbox.x0,y:-(w.bbox.y0+w.bbox.y1)/2,w:w.bbox.x1-w.bbox.x0,h:w.bbox.y1-w.bbox.y0,s:w.text.trim()}));
      const rows=[];for(const it of items.sort((a,b)=>b.y-a.y)){let r=rows.find(r=>Math.abs(r.y-it.y)<Math.max(8,it.h*.5));if(!r){r={y:it.y,items:[]};rows.push(r);}r.items.push(it);}
      rows.forEach(r=>{r.items.sort((a,b)=>a.x-b.x);r.text=r.items.map(i=>i.s).join(' ');});P.text=data.text||'';P.parsed=parsePage(rows);}
  }finally{await worker.terminate().catch(()=>{});}
  // 이름·직종 보정용 빈도
  const nf=knownNames();
  const pf={},known=new Set(Object.values(S.repAll||{}).flatMap(o=>Object.values(o||{}).flatMap(r=>(r.entries||[]).map(e=>(e.name||'').replace(/\s/g,'')))));const tf={},top1=o=>o&&Object.entries(o).sort((a,b)=>b[1]-a[1])[0];
  for(const P of pages)if(P.tpl){const q=fixProc(hangul(P.process.text).replace(/\s/g,''),'?');if(q!=='?')pf[q]=(pf[q]||0)+1;}
  const fileProc=(top1(pf)||[''])[0];
  for(const P of pages)if(P.tpl)for(const r of P.rows){const n=hangul(r.name.text).replace(/[ /]/g,'');if(!n)continue;nf[n]=(nf[n]||0)+1;
    const t=fixTrade(r.trade.text);if(TRADE_VOCAB.includes(t))(tf[n]??={})[t]=(tf[n][t]||0)+1;}
  // 업체명: 같은 묶음에서 가장 많이 읽힌 표기로 맞춤 (저장된 업체명 우선)
  const cf={};Object.values(S.reports).forEach(r=>(r.entries||[]).forEach(e=>{if(e.company)cf[e.company]=(cf[e.company]||0)+3;}));
  for(const x of subs()){const n=normCoName(x.name);if(n)cf[n]=(cf[n]||0)+50;}
  for(const P of pages)if(P.tpl){P.co=hangul(P.company.text).replace(/[\s/]/g,'').replace(/^주식회사|주식회사$|^주\)?|\(?주$/g,'');if(P.co)cf[P.co]=(cf[P.co]||0)+1;}
  const topCo=Object.entries(cf).sort((a,b)=>b[1]-a[1])[0]?.[0]||'';
  // 비슷한 표기 중 가장 많이 나온 것으로 (자모 절반 이하 차이)
  const normCo=c=>{if(!c)return topCo;let best=c,bn=cf[c]||0;for(const [k,n] of Object.entries(cf))if(n>=3&&n>bn&&jd(c,k)<=Math.ceil(jamo(k).length*.5)){best=k;bn=n;}return best;};
  const drafts={};let lastDate=findDate('',file.name);
  for(const P of pages){let date='',entries=[],notes=[],flags=0;
    if(P.tpl){const dt=P.date.text;let m=dt.match(/(\d{2})\s*[-.]\s*(\d{1,2})\s*[-.]\s*(\d{1,2})/);
      if(m&&+m[2]>=1&&+m[2]<=12&&+m[3]>=1&&+m[3]<=31)date=`20${m[1]}-${pad(m[2])}-${pad(m[3])}`;else{const dg=dt.replace(/\D/g,'');if(dg.length===6)date=`20${dg.slice(0,2)}-${dg.slice(2,4)}-${dg.slice(4,6)}`;}
      if(!isDate(date)||isNaN(parse(date)))date='';
      const proc=fixProc(hangul(P.process.text).replace(/\s/g,''),fileProc);const fixes=[];let blank=0;const stop=new Set();
      for(const r of P.rows){if(stop.has(r.h))continue;let n=hangul(r.name.text).replace(/[ /]/g,'');const conf=r.name.conf;
        // 출력인원 표 아래 '공정·전일·금일·누계' 집계표가 나오면 그 쪽 줄은 여기서 끝
        if([n,hangul(r.trade.text).replace(/\s/g,'')].some(x=>SUM_HEAD.some(w=>x===w||(x.length===2&&jd(x,w)<=1)))){stop.add(r.h);continue;}
        let fx=n;for(let k=0;k<3;k++){const nx=fixName(fx,nf);if(nx===fx)break;fx=nx;}if(fx!==n){fixes.push(`${n}→${fx}`);n=fx;}
        if(!/[가-힣]/.test(n)){blank++;continue;}   // 얼룩만 있고 글자가 안 읽힌 칸은 뺌
        if(isLabel(n))continue;   // 양식 칸 이름(담당자·출력인원 등)은 사람이 아님
        // 같은 파일에서 3번 이상 나왔거나 이미 기록에 있는 이름은 글자가 흐려도 믿음 · 처음 보는 이름이 한 번만 나오면 확인
        const ok=/^[가-힣]{2,4}$/.test(n),seen=(nf[n]||0)>=3||known.has(n),chk=!ok||(conf<70&&!seen)||((nf[n]||0)<2&&!known.has(n));if(chk)flags++;
        // 직종이 깨져 읽히면 그 사람이 평소 쓰던 직종으로
        let tr=fixTrade(r.trade.text);const ut=top1(tf[n]);
        if(ut&&ut[1]>=3&&!TRADE_VOCAB.includes(tr)){fixes.push(`${tr||'빈칸'}→${ut[0]}`);tr=ut[0];}
        entries.push({name:n,process:proc,trade:tr,work:cleanWork(r.work?.text),gongsu:1,count:1,_chk:chk,_rc:[P.i,r.h,r.r]});}
      const cnt=parseInt((P.count.text.match(/\d+/)||[''])[0],10);
      notes.push(`${P.i}쪽 스캔 판독`);
      if(!date)notes.push(`⚠ 날짜를 읽지 못했어요 (읽힌 글자: ${dt?'「'+dt.slice(0,20)+'」':'없음'}) — 아래 「확인할 칸」 그림을 보고 입력해 주세요`);
      if(cnt)notes.push(cnt===entries.length?`출력인원 칸 ${cnt}명 = 읽은 이름 ${entries.length}명 ✓`:`⚠ 출력인원 칸은 ${cnt}명인데 이름은 ${entries.length}명 읽었어요`);

      if(fixes.length)notes.push('자동 보정: '+fixes.join(', '));
      if(blank)notes.push(`글자가 안 읽힌 칸 ${blank}개는 뺐어요`);
      if(flags)notes.push(`노란 칸 ${flags}곳은 확인해 주세요`);
      P.coN=curSubId()!==SUB0&&!foreignPre({process:proc},curSub())?curSub().name:(companyForProc(proc)||normCo(P.co)||proc);   // 다른 공종이면 원래 업체명 그대로 (이 업체 인원을 덮어쓰지 않게)   // 업체를 골라 놓고 읽으면 그 업체로
    }else{date=findDate(P.text,'')||'';entries=P.parsed.entries;notes.push(`${P.i}쪽 스캔 판독 (양식 자동 인식 안 됨 · ${P.parsed.how})`);if(!entries.length)notes.push('이름을 찾지 못했어요. 직접 입력해 주세요.');}
    if(!date&&lastDate&&!P.tpl)date=lastDate;if(date)lastDate=date;
    const key=date||('?'+P.i);
    const d=drafts[key]||(drafts[key]={date,company:P.coN||'',file:'',fileObj:file,fileName:file.name,pages:[],pageCount:doc.numPages,entries:[],notes:'',preview:[]});
    d.pages.push(P.i-1);d.entries.push(...entries);d.notes=(d.notes?d.notes+' / ':'')+notes.join(' · ');if(P.preview)d.preview.push(P.preview);}
  // 작업내용 판독 오타: 비슷한 글자 중 가장 많이 나온 것으로 맞춤
  const wf={};for(const d of Object.values(drafts))for(const e of d.entries)if(e.work)wf[e.work]=(wf[e.work]||0)+1;
  const wfix=w=>{let best=w,bn=wf[w]||0;for(const [k,n] of Object.entries(wf))if(n>bn&&n>=2&&jd(w,k)<=Math.max(1,Math.round(jamo(k).length*.35))){best=k;bn=n;}return best;};
  for(const d of Object.values(drafts))for(const e of d.entries)if(e.work)e.work=wfix(e.work);
  return Object.values(drafts).map(d=>{d.entries=cleanEnts(d.entries);if(!d.entries.length)d.entries=[{name:'',process:'',trade:'',gongsu:1,count:1}];return d;});
}

/* 여러 날짜가 한 파일에 있으면 그 날짜의 쪽만 떼어 원본으로 보관 */
const pdfLibDocs=new WeakMap();
async function extractPages(file,pages,total){
  if(!pages||!pages.length||!total||pages.length>=total)return file;
  try{await loadScript('lib/pdf-lib.min.js');let p=pdfLibDocs.get(file);
    if(!p){p=file.arrayBuffer().then(b=>PDFLib.PDFDocument.load(b,{ignoreEncryption:true,updateMetadata:false}));pdfLibDocs.set(file,p);}
    const src=await p,out=await PDFLib.PDFDocument.create();(await out.copyPages(src,pages)).forEach(pg=>out.addPage(pg));
    return new Blob([await out.save()],{type:'application/pdf'});}
  catch(e){console.warn('쪽 나누기 실패 — 파일 전체를 보관합니다',e);return file;}}
function progMsg(msg){const p=$('prog');if(!p)return;p.hidden=!msg;p.textContent=msg||'';}
$('file').onchange=()=>{const fs=[...$('file').files];$('file').value='';if(fs.length)handleFiles(fs);};
async function handleFiles(files){
  let added=0,msgs=[];
  for(const f of files){
    if(/\.xls$/i.test(f.name)){msgs.push(`${f.name}: 예전 엑셀(.xls)은 엑셀에서 [다른 이름으로 저장 → Excel 통합 문서(.xlsx)]로 저장한 뒤 올려 주세요.`);continue;}
    if(isXlsx(f)){try{progMsg(`${f.name} 읽는 중…`);const pages=await readXlsx(f);const byDate={};let lastDate=findDate('',f.name);
        for(const rows of pages){const d=findDate(rows.map(r=>r.text).join('\n'),'')||findDate(rows.sheet||'','')||lastDate;lastDate=d;(byDate[d]=byDate[d]||[]).push(rows);}
        for(const [d,pgs] of Object.entries(byDate)){let entries=[],how='';for(const rows of pgs){const r=parsePage(rows);entries=entries.concat(r.entries);if(r.entries.length||!how)how=r.how;}
          const seen=new Set();entries=entries.filter(e=>{const k=e.name+'|'+e.process;if(seen.has(k))return false;seen.add(k);return true;});
          S.drafts.push({date:d,file:'',fileObj:f,fileName:f.name,pages:null,pageCount:null,entries:entries.length?entries:[{name:'',process:'',trade:'',gongsu:1,count:1}],
            notes:entries.length?`엑셀 자동 판독 ${entries.length}명 (${how}). 원본과 비교해 확인해 주세요.${entries.some(e=>!e.process)?' 공정이 비어 있는 줄이 있습니다.':''}${d?'':' 날짜를 찾지 못했습니다. 날짜를 넣어 주세요.'}`:'이름을 찾지 못했습니다. 직접 입력해 주세요.'});added++;}
      }catch(e){console.error(e);msgs.push(`${f.name}: ${e.message||'읽지 못했습니다.'}`);}continue;}
    if(!(f.type==='application/pdf'||/\.pdf$/i.test(f.name))){msgs.push(`${f.name}: PDF 또는 엑셀(.xlsx) 파일만 올릴 수 있습니다.`);continue;}
    try{progMsg(`${f.name} 읽는 중…`);const pages=await readPdf(f);
      const chars=pages.reduce((s,rows)=>s+rows.reduce((a,r)=>a+r.text.length,0),0);
      if(chars<30*pages.length){let ds=null;
        try{ds=await readScanned(f,pages.doc,progMsg);}catch(e){console.error(e);msgs.push(`${f.name}: 스캔 판독 실패 — ${e.message||e}`);}
        if(ds&&ds.length){ds.sort((a,b)=>(a.date||'9').localeCompare(b.date||'9'));S.drafts.push(...ds);added+=ds.length;}
        else{S.drafts.push({date:findDate('',f.name),file:'',fileObj:f,fileName:f.name,entries:[{name:'',process:'',trade:'',gongsu:1,count:1}],
          notes:'스캔본을 자동으로 읽지 못했습니다. 원본을 보면서 직접 입력해 주세요. (원본 PDF는 함께 저장됩니다)'});added++;}
        pages.doc.destroy();continue;}
      // 날짜별로 쪽을 묶음
      const byDate={};let lastDate=findDate('',f.name);
      const pgIdx={};pages.forEach((rows,pi)=>{const t=rows.map(r=>r.text).join('\n');const d=findDate(t,'')||lastDate;lastDate=d;(byDate[d]=byDate[d]||[]).push(rows);(pgIdx[d]=pgIdx[d]||[]).push(pi);});
      const allTxt=pages.map(rows=>rows.map(r=>r.text).join(' ')).join(' ');
      if(/TBM|교육\s*일지/i.test(allTxt)&&!pages.some(rows=>parsePage(rows).how.startsWith('표'))){let ds=null;
        try{ds=await readScanned(f,pages.doc,progMsg);}catch(e){console.error(e);}
        if(ds&&ds.length){ds.sort((a,b)=>(a.date||'9').localeCompare(b.date||'9'));S.drafts.push(...ds);added+=ds.length;pages.doc.destroy();continue;}}
      const nDates=Object.keys(byDate).length;pages.doc.destroy();
      for(const [d,pgs] of Object.entries(byDate)){let entries=[],how='';
        for(const rows of pgs){const r=parsePage(rows);entries=entries.concat(r.entries);if(r.entries.length||!how)how=r.how;}
        const seen=new Set();entries=entries.filter(e=>{const k=e.name+'|'+e.process;if(seen.has(k))return false;seen.add(k);return true;});
        S.drafts.push({date:d,file:'',fileObj:f,fileName:f.name,pages:nDates>1?pgIdx[d]:null,pageCount:pages.length,entries:entries.length?entries:[{name:'',process:'',trade:'',gongsu:1,count:1}],
          notes:entries.length?`자동 판독 ${entries.length}명 (${how}). 양식에 따라 틀릴 수 있으니 원본과 비교해 확인해 주세요.${entries.some(e=>!e.process)?' 공정이 비어 있는 줄이 있습니다.':''}`:'이름을 찾지 못했습니다. 직접 입력해 주세요.'});added++;}
    }catch(e){console.error(e);msgs.push(`${f.name}: ${e.message||'읽지 못했습니다.'}`);}
  }
  progMsg(msgs.join(' / '));
  // 파일마다 맞는 협력업체를 찾아 그 업체에 저장 (지금 고른 업체와 달라도): ① 파일 이름에 업체명 ② 공정 글자가 업체 공종(소방 · 기계 …)과 맞음
  const sb0=curSub(),fresh0=S.drafts.filter(d=>!d.saved),byF={},route=[];
  for(const d of fresh0)(byF[d.fileName||'']=byF[d.fileName||'']||[]).push(d);
  for(const [fn,ds] of Object.entries(byF)){const g=guessSub(fn,ds.flatMap(d=>d.entries||[]),sb0);
    if(g?.s&&g.s.id!==sb0.id){route.push({s:g.s,ds,fn,why:g.why});continue;}
    if(g?.ask&&!confirm(`「${fn}」은(는) 「${g.ask}」 작업일보로 보이는데, 그 공종의 협력업체가 ${g.many?'여러 곳이라 고를 수 없습니다':'없습니다'}.\n지금 고른 「${subLabel(sb0)}」에 넣을까요?\n[취소]를 누르면 넣지 않습니다. 위 [협력업체]에서 맞는 업체를 고르거나 추가한 뒤 다시 넣어 주세요.`)){
      S.drafts=S.drafts.filter(d=>!ds.includes(d));added-=ds.length;msgs.push(`${fn}: 넣지 않았습니다`);}}
  for(const r of route){S.drafts=S.drafts.filter(d=>!r.ds.includes(d));}
  if(curSubId()!==SUB0)for(const d of S.drafts.filter(d=>!d.saved&&!route.some(r=>r.ds.includes(d)))){d.company=sb0.name;for(const e of d.entries||[])if((e.name||'').trim()&&!foreignPre(e,sb0))e.company=sb0.name;}   // 협력업체 칸 채우기
  // 읽은 내용은 바로 저장 (확인 목록에 남겨 두고, 고치면 자동 저장)
  const storeAll=async()=>{const fresh=S.drafts.filter(d=>!d.saved&&d.date);let i=0;for(const d of fresh){progMsg(`저장 중… ${++i}/${fresh.length}`);await storeDraft(d);}};
  if(added)await storeAll();
  for(const r of route){await switchSub(r.s.id);for(const d of r.ds){d.company=r.s.name;for(const e of d.entries||[])if((e.name||'').trim())e.company=r.s.name;}S.drafts.push(...r.ds);await storeAll();
    msgs.push(`「${r.fn}」은(는) ${r.why}을(를) 보고 「${r.s.name}」 작업일보로 넣었습니다`);}
  progMsg(msgs.join(' / '));
  if(added>1){const fd=S.drafts.find(d=>d.date);if(fd)S.month=fd.date.slice(0,7);openTab('load');setStatus(`${added}개 날짜를 읽어 저장했습니다. [확인 목록]에서 노란·빨간 표시를 확인하세요.`,7000);}
  else if(added){S.curD=S.drafts[S.drafts.length-1];if(S.curD.date)S.month=S.curD.date.slice(0,7);openTab('direct');setStatus('작업일보를 읽어 저장했습니다. 고치면 자동 저장됩니다.',5000);}else{refresh();if(msgs.length)setStatus(msgs.join(' / '),8000);}
  if(route.length)setStatus('↪ '+route.map(r=>`${r.fn} → 「${r.s.name}」 (${r.why})`).join(' · ')+' 로 자동 분류해 저장했습니다. 지금 화면은 '+route[route.length-1].s.name+'입니다.',10000);
}

/* 화면 어디에 PDF를 끌어다 놓아도 작업일보로 불러옴 (잠금 중에는 무시 — 브라우저가 PDF를 열어 앱을 벗어나지 않도록 항상 막음) */
(function(){let n=0,tm=0;const ind=$('dropAll');const hasFiles=e=>[...(e.dataTransfer?.types||[])].includes('Files');
  const show=on=>{ind.hidden=!on;if(!on)n=0;};
  // 끌기를 취소하거나 창 밖 · 다른 칸에 놓아도 안내가 남지 않게: dragover가 0.4초 끊기면 자동으로 숨김
  const keep=()=>{clearTimeout(tm);tm=setTimeout(()=>show(false),400);};
  document.addEventListener('dragenter',e=>{if(!hasFiles(e))return;e.preventDefault();if($('gate').hidden&&!document.querySelector('dialog[open]')){n++;show(true);keep();}});
  document.addEventListener('dragover',e=>{if(!hasFiles(e))return;e.preventDefault();e.dataTransfer.dropEffect=$('gate').hidden?'copy':'none';if(!ind.hidden)keep();});
  document.addEventListener('dragleave',e=>{if(!hasFiles(e))return;n=Math.max(0,n-1);if(!n||!e.relatedTarget)show(false);});
  for(const ev of ['dragend','blur'])window.addEventListener(ev,()=>show(false));
  document.addEventListener('drop',()=>show(false),true);   // 다른 칸이 놓기를 가로채도 안내는 닫음
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!ind.hidden)show(false);});
  document.addEventListener('drop',e=>{if(!hasFiles(e))return;e.preventDefault();n=0;show(false);
    if(!$('gate').hidden||document.querySelector('dialog[open]')||e.defaultPrevented&&e.target.closest&&e.target.closest('.drop'))return;
    const fs=[...(e.dataTransfer.files||[])];if(!fs.length)return;
    if(cur().id!=='manpower')location.hash='#manpower';handleFiles(fs);});
})();

/* ---------- 2. 공정 진척 ---------- */
function planPct(s,e,at){if(!s||!e)return null;const t=days(s,e)+1;if(t<=0)return null;return Math.max(0,Math.min(1,(days(s,at)+1)/t));}
function taskState(t){const p=t.plan>0?Math.min(1,(t.done||0)/t.plan):0,pp=planPct(t.start,t.end,TODAY);
  if(p>=1)return['완료','c-ok',p,pp];if(t.end&&TODAY>t.end)return['지연','c-bad',p,pp];if(t.start&&TODAY<t.start)return[t.done>0?'선행':'예정','c-mute',p,pp];
  if(pp!=null&&pp-p>0.1)return['지연','c-bad',p,pp];if(pp!=null&&pp-p>0.03)return['주의','c-warn',p,pp];return['진행','c-info',p,pp];}
function overall(){let w=0,a=0,pl=0;for(const t of S.tasks){const [, ,p,pp]=taskState(t);const x=Number(t.w??1)||0;w+=x;a+=x*p;pl+=x*(pp??p);}return{act:w?a/w:0,pln:w?pl/w:0};}
const sortedTasks=()=>[...S.tasks].sort((a,b)=>(a.start||'9').localeCompare(b.start||'9')||(a.name||'').localeCompare(b.name||''));
function workersOn(k){if(S.reports[k])return{v:reportCount(S.reports[k]),src:'작업일보'};const d=S.daily[k];if(d&&d.workers!==''&&d.workers!=null)return{v:Number(d.workers)||0,src:'직접 입력'};return null;}
/* 공정 진척 현황 메뉴는 사용하지 않음 (예전에 저장한 작업 데이터는 파일에 그대로 남아 있음) */

/* ---------- 3. 이슈 · 특이사항 ---------- */
const LV={bad:['긴급','c-bad'],warn:['주의','c-warn'],info:['공유','c-info']};
async function updIssues(fn,msg){const before=S.issues;S.issues=fn(S.issues);if(!(await save(saveIssues,msg)))S.issues=before;refresh();}
MODULES.push({
  id:'issues',group:'공정',label:'이슈 · 특이사항',icon:'i-alert',
  title:'이슈 · 특이사항 관리대장',sub:'자재 지연 · 간섭 · 검측 등 현장 이슈 기록과 처리',
  badge:()=>S.issues.filter(i=>!i.resolved&&i.level==='bad').length||null,
  actions(){return[h('button',{onclick:()=>printDoc()},icon('i-print'),'인쇄 · PDF'),h('button',{class:'primary',onclick:()=>openTab('new')},icon('i-plus'),'이슈 등록')];},
  tabs:[
    {id:'list',label:'목록',render(p){const cos=issueCos();if(S.issCo&&!cos.includes(S.issCo))S.issCo='';
      const sel=h('select',{'aria-label':'협력업체 고르기',style:'width:auto',onchange:e=>{S.issCo=e.target.value;refresh();}},h('option',{value:'',text:'전체 업체'}),...cos.map(c=>h('option',{value:c,selected:c===S.issCo,text:`${issLabel(c)} (미결 ${S.issues.filter(i=>issCo(i)===c&&!i.resolved).length})`})));
      const byDue=(S.issView||'due')==='due';
      const view=h('select',{'aria-label':'정렬',style:'width:auto',onchange:e=>{S.issView=e.target.value;refresh();}},h('option',{value:'due',text:'남은 기한 짧은 순',selected:byDue}),h('option',{value:'co',text:'협력업체별',selected:!byDue}));
      // 카드 하나 · 한 건 = 한 줄 (해결 체크 · 등급 · 내용 · 마감/남은 기한 · 수정)
      const shown=byDue?['*']:(S.issCo?[S.issCo]:cos),list=h('ul',{class:'recs isl'}),pool=S.issues.filter(i=>!S.issCo||issCo(i)===S.issCo);
      for(const co of shown){const its=S.issues.filter(i=>co==='*'?(!S.issCo||issCo(i)===S.issCo):issCo(i)===co).sort(issSort);if(!its.length)continue;
        if(co!=='*')list.append(h('li',{class:'rmh'},h('b',{text:issLabel(co)}),h('small',{text:`미결 ${its.filter(i=>!i.resolved).length} · 전체 ${its.length}`})));
        for(const it of its){const [l,c]=LV[it.level]||LV.info;
          if(S.issEdit===it.id){list.append(issEditForm(it));continue;}
          const ck=h('input',{type:'checkbox',class:'ick1',checked:!!it.resolved,'aria-label':'해결',title:it.resolved?'체크를 풀면 미결로 되돌립니다':'체크하면 해결 처리',onchange:e=>updIssues(xs=>issDone(xs,it.id,e.target.checked),doneMsg(it,e.target.checked,'해결 처리했습니다.','미결로 되돌렸습니다.'))});
          const acts=h('span',{class:'iacts'},h('button',{class:'ghost',title:'내용 · 업체 · 구분 · 마감 고치기',onclick:()=>{S.issEdit=it.id;refresh();setTimeout(()=>$('ieT')?.focus(),0);}},'수정'));
          if(it.resolved){const b=h('button',{class:'ghost danger'},'삭제');armed(b,'삭제','삭제?',()=>updIssues(xs=>xs.filter(x=>x.id!==it.id)));acts.append(b);}
          const di=dueInfo(it),full=(co==='*'?`[${issLabel(issCo(it))}] `:'')+it.text;
          const due=it.resolved?h('span',{class:'idue mute',text:it.resolvedAt?`${md(it.resolvedAt)} 해결`:'해결'}):h('span',{class:'idue'+(di?.d<0?' over':di&&di.d<=3?' soon':'')},it.due?md(it.due):'기한 없음',di?h('b',{text:' · '+di.t}):null);
          list.append(h('li',{class:'iss1'+(it.resolved?' done':''),title:`${full}\n발생 ${it.date||'-'}${it.due?` · 마감 ${it.due}`:''}`},ck,h('span',{class:'chip '+(it.resolved?'c-mute':c),text:it.resolved?'해결':l}),
            h('span',{class:'itx'},it.rep?h('span',{class:'trep',text:'↻'}):null,full),due,acts));}}
      const nOpen=pool.filter(i=>!i.resolved).length,nOver=pool.filter(i=>!i.resolved&&dueInfo(i)?.d<0).length;
      if(S.issues.length)p.append(h('div',{class:'card'},h('h3',null,h('span',null,'이슈 ',h('small',{class:'unit',text:`미결 ${nOpen} · 전체 ${pool.length}`+(nOver?` · 기한 지남 ${nOver}`:'')})),h('span',{style:'display:flex;gap:6px;flex-wrap:wrap'},view,sel)),list));
      if(!S.issues.length)p.append(h('div',{class:'card'},h('div',{class:'empty',text:'등록된 이슈가 없습니다. [이슈 등록]으로 협력업체별 이슈를 적어 주세요.'})));}},
    {id:'new',label:'등록',render(p){const dl=h('datalist',{id:'issCoList'},...companyNames().map(c=>h('option',{value:c,text:keyLabel(c)})));
      const f=h('form',{class:'card',onsubmit:async e=>{e.preventDefault();const g=id=>f.querySelector('#'+id).value;const text=g('iT').trim();if(!text)return;const company=g('iC').trim().slice(0,60);
        S.issCoLast=company;await updIssues(xs=>[...xs,{id:uid(),company,text,level:g('iL'),date:g('iD')||TODAY,due:g('iDue')||'',resolved:false,resolvedAt:''}],'이슈를 등록했습니다.');openTab('list');}},
        h('h3',null,'이슈 · 특이사항 등록'),
        h('label',{class:'f'},'협력업체',h('input',{id:'iC',list:'issCoList',value:(S.issCo&&S.issCo!=='공통'?S.issCo:'')||S.issCoLast||'',placeholder:'예: ○○소방 (비우면 공통)',autocomplete:'off'})),dl,
        h('label',{class:'f'},'내용',h('textarea',{id:'iT',required:true,placeholder:'예: 냉동기 반입 지연 (12/10 → 12/17)'})),
        h('div',{class:'fr'},h('label',{class:'f'},'구분',h('select',{id:'iL'},h('option',{value:'bad',text:'긴급'}),h('option',{value:'warn',text:'주의',selected:true}),h('option',{value:'info',text:'공유'}))),h('label',{class:'f'},'발생일',h('input',{id:'iD',type:'date',value:TODAY}))),
        h('div',{class:'fr'},h('label',{class:'f'},'마감 기한',h('input',{id:'iDue',type:'date',min:TODAY,oninput:e=>{const o=f.querySelector('#iDueLeft');const d=e.target.value?days(TODAY,e.target.value):null;o.textContent=d==null?'':d>0?`남은 기한 ${d}일 (D-${d})`:d===0?'오늘 마감':`${-d}일 지남`;}})),
          h('div',{class:'f',style:'align-self:end;padding-bottom:10px'},h('b',{id:'iDueLeft',class:'num',style:'color:var(--accent)'}))),
        h('div',{class:'qdue'},...[['3일',3],['1주',7],['2주',14],['1달',30]].map(([t,n])=>h('button',{type:'button',class:'ghost',onclick:()=>{const x=parse(TODAY);x.setDate(x.getDate()+n);const v=`${x.getFullYear()}-${pad(x.getMonth()+1)}-${pad(x.getDate())}`;const i=f.querySelector('#iDue');i.value=v;i.dispatchEvent(new Event('input'));}},`+${t}`))),
        h('div',{class:'fa'},h('button',{class:'primary',type:'submit'},'등록')));p.append(f);}}],
  preview(box){const mode=S.issMode==='photos'?'photos':'ledger';
    const tb=(m,t)=>h('button',{type:'button',class:'ghost'+(mode===m?' on':''),onclick:()=>{S.issMode=m;refresh();}},t);
    box.append(h('div',{class:'pv-head'},h('div',{class:'l'},h('b',null,'미리보기'),` · A4${S.issCo?' · '+issLabel(S.issCo):' · 전체 업체'}`),h('div',{class:'pv-r'},tb('ledger','관리대장'),tb('photos','사진대지'))));
    if(mode==='photos'){photoSheets(box);return;}
    const src=S.issues.filter(i=>!S.issCo||issCo(i)===S.issCo),cos=issueCos();
    const view=S.issView||'due',srt=view==='due'?issSort:(a,b)=>cos.indexOf(issCo(a))-cos.indexOf(issCo(b))||issSort(a,b);
    const open=src.filter(i=>!i.resolved).sort(srt),done=src.filter(i=>i.resolved).sort((a,b)=>(b.resolvedAt||'').localeCompare(a.resolvedAt||'')||srt(a,b));
    const pages=[];issLedgerPages(pages,'미결 사항',open,false);issLedgerPages(pages,'완료 (해결) 목록',done,true);
    for(const pg of pages)box.append(h('div',{class:'paper-wrap'},pg));}
});
/* 인원 구분: 관리자 / 기계 작업자 / 전기 작업자 / 장비 / 기타 */
const GRP={mgr:{label:'관리자'},mech:{label:'기계 작업자'},elec:{label:'전기 작업자'},eq:{label:'장비'},etc:{label:'기타'}};
function grpOf(e){const t=e.trade||'',pw=(e.process||'')+' '+(e.work||''),all=t+' '+pw;
  if(/소장|대리인|공무|관리|안전|감독|기사|과장|부장|차장|팀장|대리|주임|사원/.test(t)||/현장관리|공무|안전관리/.test(pw))return'mgr';
  if(/장비|크레인|지게차|고소/.test(all))return'eq';
  if(/전기|전공|통신|배선|결선|감지기/.test(all))return'elec';
  if(/기계|배관|설비|용접|보온|덕트|위생|소화|스프링|펌프|조공|기공|배관공/.test(all))return'mech';
  return'etc';}
const GENERIC_PROC=new Set(['','소방','기계설비','기계','전기','미분류']);
const workOf=e=>(e.work||(!GENERIC_PROC.has(e.process||'')&&!procList().some(p=>p.proc===e.process)?e.process:'')||'').replace(/^[▶►>\-·\s]+/,'').trim();
const topN=(o,n)=>Object.entries(o).sort((a,b)=>b[1]-a[1]).slice(0,n).map(x=>x[0]);
/* 사람별: 구분(가장 많이 나온 쪽) · 직종 · 이달 작업내용 · 이달 일수 · 총누계(upto 까지) */
function personStats(upto,ym){const P={};
  for(const [k,r] of Object.entries(S.reports)){if(k>upto)continue;for(const e of dayEnts(r)){const nm=(e.name||'').trim();if(!nm)continue;
    const p=P[nm]=P[nm]||{name:nm,gc:{},tc:{},wc:{},m:0,cum:0};const g=grpOf(e);p.gc[g]=(p.gc[g]||0)+1;if(e.trade)p.tc[e.trade]=(p.tc[e.trade]||0)+1;p.cum++;
    if(k.startsWith(ym)){p.m++;const w=workOf(e);if(w)p.wc[w]=(p.wc[w]||0)+1;}}}
  for(const p of Object.values(P)){const gk=topN(p.gc,5);p.g=gk.includes('mgr')&&p.gc.mgr*2>=p.cum?'mgr':gk[0]||'etc';p.trade=topN(p.tc,1)[0]||'';const w=topN(p.wc,2);p.works=w.join(' · ')+(Object.keys(p.wc).length>2?' 외':'');}
  return P;}
/* ===== 요약 양식 (투입인원 관리 A4: 1.요약 · 2.월별 · 3.출역 달력) =====
   구분 = 공정(기계 · 전기 · 공통관리) × (관리 · 작업). 단위 M/D(인·일). 계획 = 월 인원 × 월 근무일 */
const MKEYS=['CM','MM','EM','MW','EW'];
const normCoName=s=>String(s||'').replace(/㈜|\(주\)|주식회사|\s/g,'');
const MP=()=>{const m=S.cfg.mplan||{},sb=curSub();return{company:m.company||sb?.name||'',pre:m.pre||sb?.pre||'소방',rows:m.rows||{}};};
/* 기계·전기를 나눠 쓰는 건 소방(소방기계/소방전기)뿐 — 기계 · 설비 등 한 공종 업체는 '관리 · 작업' 두 칸 */
const oneD=()=>MP().pre!=='소방';
const dly=()=>oneD()&&!!S.cfg.mplan?.daily;   // 일일 인원(합계)만 있는 계획 → 관리 · 작업 따로 계획 없음
const wkH=()=>oneD()?['작업']:[mLabel('M'),mLabel('E')];
const wkC=(N,o)=>oneD()?[N((o?.mw||0)+(o?.ew||0))]:[N(o?.mw),N(o?.ew)];
const mLabel=p=>{if(p==='C')return'공통관리';const pre=MP().pre;return(pre==='소방'?pre:'')+(p==='M'?'기계':'전기');};
function catOf(e){const g=grpOf(e),t=(e.trade||'')+' '+(e.process||'');if(oneD())return g==='mgr'?'MM':'MW';
  if(g==='mgr')return(/전기/.test(t)?'E':/기계/.test(t)?'M':'C')+'M';
  return g==='elec'?'EW':'MW';}
function planMD(ym){const r=MP().rows[ym];const o={CM:0,MM:0,EM:0,MW:0,EW:0};if(!r)return o;const d=Number(r.days)||25;for(const k of MKEYS)o[k]=(Number(r[k.toLowerCase()])||0)*d;return o;}
function mdData(){const A={},D={},co=normCoName(MP().company);
  for(const [k,r] of Object.entries(S.reports)){const ym=k.slice(0,7),a=A[ym]=A[ym]||{CM:0,MM:0,EM:0,MW:0,EW:0},f={m:0,mw:0,ew:0};
    for(const e of dayEnts(r)){if(co&&(e.company||'').trim()&&normCoName(e.company)!==co)continue;const c=catOf(e),n=eCnt(e);a[c]+=n;if(c.endsWith('M'))f.m+=n;else if(c==='EW')f.ew+=n;else f.mw+=n;}
    if(f.m||f.mw||f.ew)D[k]=f;}
  return{A,D};}
const sumK=(o,ks)=>ks.reduce((a,k)=>a+(o?.[k]||0),0);
const pctTxt=(a,b)=>b?`${(a/b*100).toFixed(1)}%`:'-';
const rateCls=(a,b)=>b&&a>b?'lo':'';   // 빨강 = 계획 초과일 때만
const SC={plan:'#b9c2d6',act:'#1f4fd1',mgr:'#7a8599',mech:'#1f4fd1',elec:'#e07b16'};
function barSvg(cats,series,W,H,fs=1,over=false){const L=40*fs,R=10,T=18,B=30*fs,ph=H-T-B,vmax=Math.max(10,...series.flatMap(s=>s.vals)),step=[1,2,5,10,20,25,50,100,200,250,500,1000,2000,2500,5000].find(s=>vmax/s<=5)||Math.ceil(vmax/5),ymax=Math.ceil(vmax/step)*step,y=v=>T+ph-v/ymax*ph;
  const g=sv('svg',{class:'pchart',viewBox:`0 0 ${W} ${H}`,width:W,height:H});
  for(let v=0;v<=ymax;v+=step)g.append(sv('line',{x1:L,x2:W-R,y1:y(v),y2:y(v),stroke:v?'#e3e6ee':'#8a93a6','stroke-width':1}),sv('text',{x:L-5,y:y(v)+3.5,'text-anchor':'end','font-size':9*fs,fill:'#5d6678'},fmt(v)));
  const slot=(W-L-R)/cats.length,bw=Math.min(34,slot*.8/(over?1:series.length));
  cats.forEach((c,i)=>{const x0=L+i*slot+(slot-bw*(over?1:series.length))/2;series.forEach((s,j)=>{const v=s.vals[i]||0,sh=over?bw*j*.25:0,x=over?x0+sh:x0+j*bw;g.append(sv('rect',{x:x+(over&&j?0:1),y:y(v),width:Math.max(1,bw-2*sh-(over&&j?0:2)),height:Math.max(0,y(0)-y(v)),fill:s.color}));
      if(cats.length<=12&&v)g.append(sv('text',{x:x+bw/2,y:y(v)-3,'text-anchor':'middle','font-size':8.5*fs,fill:'#1b2233'},fmt(v)));});
    if(cats.length<=12||i%Math.max(3,Math.ceil(cats.length*34*fs/(W-L-R)))===0)g.append(sv('text',{x:L+i*slot+slot/2,y:H-B+12,'text-anchor':'middle','font-size':9*fs,fill:'#1b2233'},c));});
  return g;}
function lineSvg(cats,series,W,H,fs=1){const L=44*fs,R=10,T=14,B=26*fs,ph=H-T-B,vmax=Math.max(10,...series.flatMap(s=>s.vals.filter(v=>v!=null))),step=[10,20,50,100,200,500,1000,2000,2500,5000].find(s=>vmax/s<=5)||Math.ceil(vmax/5),ymax=Math.ceil(vmax/step)*step,y=v=>T+ph-v/ymax*ph,x=i=>L+(cats.length<2?0:i*(W-L-R)/(cats.length-1));
  const g=sv('svg',{class:'pchart',viewBox:`0 0 ${W} ${H}`,width:W,height:H});
  for(let v=0;v<=ymax;v+=step)g.append(sv('line',{x1:L,x2:W-R,y1:y(v),y2:y(v),stroke:v?'#e3e6ee':'#8a93a6','stroke-width':1}),sv('text',{x:L-5,y:y(v)+3.5,'text-anchor':'end','font-size':9*fs,fill:'#5d6678'},fmt(v)));
  for(const s of series){let d='';s.vals.forEach((v,i)=>{if(v==null)return;d+=(d?'L':'M')+x(i)+','+y(v);});g.append(sv('path',{d,fill:'none',stroke:s.color,'stroke-width':2,'stroke-dasharray':s.dash||null}));}
  const ev=Math.max(1,Math.ceil(cats.length*34*fs/(W-L-R)));cats.forEach((c,i)=>{if(i%ev===0)g.append(sv('text',{x:x(i),y:H-B+13,'text-anchor':'middle','font-size':9*fs,fill:'#1b2233'},c));});
  return g;}
const lgdP=items=>h('div',{class:'plgd'},...items.map(([t,c,dash])=>h('span',null,h('i',{style:`background:${dash?'transparent':c};border-top:${dash?`2px dashed ${c}`:'0'}`}),t)));
/* 업체별 일자 집계: 관리 · 기계 작업 · 전기 작업 · 작업내용 */
function coData(){const mp=MP(),pk=normCoName(mp.company),C={};
  for(const [k,r] of Object.entries(S.reports))for(const e of dayEnts(r)){const raw=curSubId()!==SUB0?curSub().name:(e.company||'').trim()||companyForProc(e.process)||mp.company||'미지정',key=normCoName(raw)||'미지정';
    const c=C[key]=C[key]||{key,name:key===pk&&mp.company?mp.company:raw,days:{}},d=c.days[k]=c.days[k]||{m:0,mw:0,ew:0,wc:{}},n=Number(e.count)||1,ct=catOf(e);
    if(ct.endsWith('M'))d.m+=n;else{if(ct==='EW')d.ew+=n;else d.mw+=n;const w=workOf(e);if(w)d.wc[w]=(d.wc[w]||0)+1;}}
  if(pk&&!C[pk]&&Object.keys(mp.rows).length)C[pk]={key:pk,name:mp.company,days:{}};
  const order=Object.values(C).sort((a,b)=>(b.key===pk)-(a.key===pk)||a.name.localeCompare(b.name,'ko'));
  return{order,plk:pk||order[0]?.key||''};}
const dTot=d=>d?d.m+d.mw+d.ew:0;
const actSum=(c,from,to,f=dTot)=>Object.entries(c.days).reduce((a,[k,d])=>k>=from&&k<=to?a+f(d):a,0);
const planMonths=()=>{const mp=MP(),all=[...Object.keys(mp.rows),...Object.values(S.reports).length?Object.keys(S.reports).map(k=>k.slice(0,7)):[]].sort(),o=[];if(all.length)for(let m=all[0];m<=all[all.length-1]&&o.length<72;m=ymAdd(m,1))o.push(m);return o;};
const MG=['CM','MM','EM'],WK=['MW','EW'];
/* ===== 기계-5 기간별 투입현황 — 시작일 ~ 종료일을 골라 그 기간 합계 · 업체별 · 구간별(일/주/월 자동) ===== */
const bkN=(a,b)=>{let n=0;for(let m=a;m<=b&&n<999;m=ymAdd(m,1))n++;return n;};
/* 미리보기 머리의 기간: [시작 월] ~ [끝 월]. 끝 월 = 기준월(기계-1~4), 기계-5는 시작~끝 전체 */
function periodRange(){const t=S.month;let f=S.pmFrom||t;if(f>t)f=t;return[f,t];}
function periodCtl(rec){const [f,t]=periodRange();
  return h('span',{class:'pdctl'},h('input',{type:'month',value:f,'aria-label':'시작 월',title:'시작 월 (기계-5 기간별 투입현황에 쓰임)',onchange:e=>{const v=e.target.value||t;S.pmFrom=v;if(v>S.month)S.month=v;if(!rec&&v<S.month&&S.sheet!=='s5')S.sheet='s5';refresh();}}),'~',
    h('input',{type:'month',value:t,'aria-label':'끝 월 (기준월)',title:'끝 월 = 기준월',onchange:e=>{S.month=e.target.value||TODAY.slice(0,7);if((S.pmFrom||'')>S.month)S.pmFrom=S.month;refresh();}}));}
function periodSheet(box){const [fm,tm]=periodRange(),f=fm+'-01',t=monthDays(tm).slice(-1)[0],mp=MP(),{order}=coData(),N=v=>h('td',{class:'num',text:v?fmt(v):'-'});
  const p=h('div',{class:'paper'});const ymTxt=m=>`${m.slice(0,4)}년 ${Number(m.slice(5))}월`;p.append(docTitle('기계-5','기간별 투입현황',fm===tm?ymTxt(fm):fm.slice(0,4)===tm.slice(0,4)?`${ymTxt(fm)} ~ ${Number(tm.slice(5))}월`:`${ymTxt(fm)} ~ ${ymTxt(tm)}`));
  const keyOf=d=>d.slice(0,7),lab=k=>ymTxt(k),bk=[];for(let m=fm;m<=tm&&bk.length<120;m=ymAdd(m,1))bk.push(m);
  const B={},C=[],T={m:0,mw:0,ew:0},dayT={};for(const k of bk)B[k]={m:0,mw:0,ew:0,wc:{}};
  for(const c of order){const r={name:c.name,m:0,mw:0,ew:0,dd:0};for(const [d,v] of Object.entries(c.days)){if(d<f||d>t)continue;const b=B[keyOf(d)];
      for(const x of ['m','mw','ew']){r[x]+=v[x];T[x]+=v[x];b[x]+=v[x];}if(dTot(v))r.dd++;dayT[d]=(dayT[d]||0)+dTot(v);for(const [w,c2] of Object.entries(v.wc))b.wc[w]=(b.wc[w]||0)+c2;}
    if(dTot(r))C.push(r);}
  const wd=Object.keys(dayT).filter(d=>dayT[d]).sort(),tot=dTot(T),pk=wd.reduce((a,d)=>dayT[d]>(dayT[a]||0)?d:a,'');
  // 계획: 월 계획을 기간에 든 날짜 비율만큼
  let plan=0;const plB={};for(let m=f.slice(0,7);m<=t.slice(0,7);m=ymAdd(m,1)){const md=monthDays(m),pv=sumK(planMD(m),MKEYS);if(!pv)continue;const inD=md.filter(d=>d>=f&&d<=t);plan+=pv*inD.length/md.length;for(const d of inD){const k=keyOf(d);plB[k]=(plB[k]||0)+pv/md.length;}}
  plan=Math.round(plan);const hasPl=plan>0;
  p.append(h('div',{class:'m1info'},h('span',null,h('b',{text:'기간 '}),`${fm} ~ ${tm} (${bkN(fm,tm)}개월)`),h('span',null,h('b',{text:'출역일 '}),`${wd.length}일`),h('span',{text:'단위: 인·일'+(hasPl?' · 계획은 월 계획을 기간 날짜 비율로 나눈 값':'')})));
  p.append(h('table',{class:'form kpi'},h('thead',null,h('tr',null,...['기간 투입','관리',...(oneD()?['작업']:['작업 ('+mLabel('M')+')','작업 ('+mLabel('E')+')']),'출역일당 평균','최대 투입일',...(hasPl?['기간 계획','투입률']:[])].map(x=>h('th',{text:x})))),
    h('tbody',null,h('tr',null,h('td',{text:fmt(tot)}),h('td',{text:fmt(T.m)}),...wkC(v=>h('td',{text:fmt(v)}),T),h('td',{text:wd.length?(tot/wd.length).toFixed(1):'-'}),h('td',{text:pk?`${pk.slice(5)} · ${fmt(dayT[pk])}명`:'-'}),...(hasPl?[h('td',{text:fmt(plan)}),h('td',{class:rateCls(tot,plan),text:pctTxt(tot,plan)})]:[])))));
  if(C.length){const t1=h('table',{class:'form sm'},h('thead',null,h('tr',null,...['업체','관리',...wkH(),'계','출역일수','출역일당 평균','비율'].map(x=>h('th',{text:x})))));
    t1.append(h('tbody',null,...C.map(r=>h('tr',null,h('td',{text:r.name}),N(r.m),...wkC(N,r),N(dTot(r)),N(r.dd),h('td',{class:'num',text:r.dd?(dTot(r)/r.dd).toFixed(1):'-'}),h('td',{class:'num',text:pctTxt(dTot(r),tot)}))),
      ...(C.length>1?[h('tr',{class:'sum'},h('td',{text:'합계'}),N(T.m),...wkC(N,T),N(tot),N(wd.length),h('td',{class:'num',text:wd.length?(tot/wd.length).toFixed(1):'-'}),h('td',{class:'num',text:tot?'100%':'-'}))]:[])));
    p.append(h('div',{class:'m1h',text:'업체별 투입'}),t1);}
  const cols=['월','관리',...wkH(),'계',...(hasPl?['계획','투입률']:[]),'주요 작업내용'];
  const t2=h('table',{class:'form sm dly'},h('thead',null,h('tr',null,...cols.map(x=>h('th',{text:x})))));
  t2.append(h('tbody',null,...bk.map(k=>{const b=B[k],wk=topN(b.wc,3),pv=Math.round(plB[k]||0);
      return h('tr',null,h('td',{class:'c num',text:lab(k)}),N(b.m),...wkC(N,b),N(dTot(b)),...(hasPl?[N(pv),h('td',{class:'num '+rateCls(dTot(b),pv),text:pctTxt(dTot(b),pv)})]:[]),h('td',{class:'wk',text:wk.join(' · ')+(Object.keys(b.wc).length>3?' 외':'')}));}),
    h('tr',{class:'sum'},h('td',{text:'합계'}),N(T.m),...wkC(N,T),N(tot),...(hasPl?[N(plan),h('td',{class:'num '+rateCls(tot,plan),text:pctTxt(tot,plan)})]:[]),h('td'))));
  p.append(h('div',{class:'m1h',text:'월별 투입'}));
  if(bk.length>1){const lb=bk.map(k=>`${k.slice(2,4)}.${k.slice(5)}`),ser=[...(hasPl?[{color:SC.plan,vals:bk.map(k=>Math.round(plB[k]||0))}]:[]),{color:SC.act,vals:bk.map(k=>dTot(B[k]))}];
    p.append(h('div',{class:'hsbox'},barSvg(lb,ser,640,200),lgdP([...(hasPl?[['계획',SC.plan]]:[]),['투입',SC.act]])));}
  p.append(t2);
  if(!tot)p.append(h('div',{class:'p-empty',text:'이 기간에 저장된 작업일보가 없습니다. 위에서 기간을 바꿔 보세요.'}));
  box.append(h('div',{class:'paper-wrap'},p));}
function summarySheets(box,ym,show){
  const mEnd=monthDays(ym).slice(-1)[0],m01=ym+'-01',mp=MP(),hasPlan=Object.keys(mp.rows).length>0,{order,plk}=coData(),months=planMonths();
  const allD=[...new Set(order.flatMap(c=>Object.keys(c.days)))].filter(k=>k<=mEnd).sort(),base=allD[allD.length-1]||'';
  const pl=(c,ks,from,to)=>c.key!==plk?0:months.reduce((a,m)=>m>=from&&m<=to?a+sumK(planMD(m),ks):a,0);
  const rateTd=(a,b)=>h('td',{class:'num '+rateCls(a,b),text:pctTxt(a,b)}),N=v=>h('td',{class:'num',text:fmt(v)});
  const info=h('div',{class:'m1info'},h('span',null,h('b',{text:'기준일 '}),base||'-'),h('span',null,h('b',{text:'기준월 '}),ym),h('span',{text:'단위: 인·일 (계획 = 시공계획서 인원 × 월 근무일)'}));
  const noPlan=hasPlan?null:h('div',{class:'p-warn',text:'구분별 월 투입 계획이 아직 없습니다. [기록 · 불러오기]에서 시공계획서를 읽거나 계획을 넣으면 계획 · 투입률이 채워집니다.'});
  // ---- 기계-1 투입인원 현황
  if(!show||show==='s1'){const p=h('div',{class:'paper wide'});p.append(docTitle('기계-1',`${mp.pre}공사 투입인원 현황`,`${ym.replace('-','년 ')}월`),info);if(noPlan)p.append(noPlan);
    const R=order.map(c=>({c,mp:pl(c,MKEYS,ym,ym),ma:actSum(c,m01,mEnd),td:base?actSum(c,base,base):0,cp:pl(c,MKEYS,'',ym),ca:actSum(c,'',mEnd)}));
    const T=R.reduce((a,r)=>({mp:a.mp+r.mp,ma:a.ma+r.ma,td:a.td+r.td,cp:a.cp+r.cp,ca:a.ca+r.ca}),{mp:0,ma:0,td:0,cp:0,ca:0}),all=months.reduce((a,m)=>a+sumK(planMD(m),MKEYS),0);
    p.append(h('table',{class:'form kpi'},h('thead',null,h('tr',null,...['금일 투입','당월 투입','당월 계획','당월 투입률','누계 투입','누계 계획','누계 투입률','전체계획 대비'].map(t=>h('th',{text:t})))),
      h('tbody',null,h('tr',null,h('td',{text:fmt(T.td)}),h('td',{text:fmt(T.ma)}),h('td',{text:fmt(T.mp)}),rateTd(T.ma,T.mp),h('td',{text:fmt(T.ca)}),h('td',{text:fmt(T.cp)}),rateTd(T.ca,T.cp),h('td',{text:pctTxt(T.ca,all)})))));
    if(R.length>1){const t=h('table',{class:'form sm'},h('thead',null,h('tr',null,...['업체','당월 계획','당월 투입','당월 투입률','금일 투입','누계 계획','누계 투입','누계 투입률'].map(x=>h('th',{text:x})))));
      t.append(h('tbody',null,...[...R,{c:{name:'합계'},...T,sum:1}].map(r=>h('tr',{class:r.sum?'sum':''},h('td',{text:r.c.name}),N(r.mp),N(r.ma),rateTd(r.ma,r.mp),N(r.td),N(r.cp),N(r.ca),rateTd(r.ca,r.cp)))));
      p.append(h('div',{class:'m1h',text:'업체별 계획 대비 투입'}),t);}
    // 그래프 (기존 그대로)
    const {A,D}=mdData(),plCum={},acCum={};for(const k of MKEYS){plCum[k]=0;acCum[k]=0;}const cpl=[],cpA=[],cumP=[],cumA=[];let a1=0,a2=0;
    for(const m of months){const pm=planMD(m),pv=sumK(pm,MKEYS),fut=m>ym,av=fut?0:sumK(A[m],MKEYS);if(!fut)for(const k of MKEYS){plCum[k]+=pm[k];acCum[k]+=A[m]?.[k]||0;}cpl.push(pv);cpA.push(av);cumP.push(a1+=pv);cumA.push(fut?null:(a2+=av));}
    const lb=months.map(m=>`${m.slice(2,4)}.${m.slice(5)}`),ks3=dly()?[MKEYS]:oneD()?[['CM','MM','EM'],['MW','EW']]:[['MM','MW'],['EM','EW'],['CM']];
    const g=(t,el,lg)=>h('div',{class:'hsbox'},h('div',{class:'hst',text:t}),el,lg);
    const vn=dayCal(ym,D);
    p.append(h('div',{class:'m1h',text:'그래프'}),h('div',{class:'grf'},
      g(dly()?'누계 계획 vs 투입':oneD()?'관리 · 작업 누계 계획 vs 투입':'공정별 누계 계획 vs 투입',barSvg(dly()?['전체']:oneD()?['관리','작업']:['M','E','C'].map(mLabel),[{color:SC.plan,vals:ks3.map(k=>sumK(plCum,k))},{color:SC.act,vals:ks3.map(k=>sumK(acCum,k))}],400,230),lgdP([['누계 계획',SC.plan],['누계 투입',SC.act]])),
      g('월별 계획 vs 투입',barSvg(lb,[{color:SC.plan,vals:cpl},{color:SC.act,vals:cpA}],400,230,1,lb.length>12),lgdP([['계획',SC.plan],['투입',SC.act]])),
      g('누계 계획 vs 누계 투입',lineSvg(lb,[{color:SC.plan,vals:cumP,dash:'5 3'},{color:SC.act,vals:cumA}],400,230),lgdP([['누계 계획',SC.plan,true],['누계 투입',SC.act]])),
      g(`${+ym.slice(5)}월 출역 달력 (명)`,vn,null)));
    p.append(h('div',{class:'p-note',text:'※ 단위 인·일: 1명이 하루 나오면 1 (계획 = 그달 인원 × 근무일). 투입률이 100%를 넘어 계획을 초과하면 빨강. 관리/작업, 기계/전기 구분은 직종 글자로 자동 분류 (소장·대리인·공무 → 관리, 전기·전공 → 전기).'}));
    box.append(h('div',{class:'paper-wrap'},p));}
  // ---- 기계-2 업체별 일별 투입현황
  if(!show||show==='s2'){for(const c of order.length?order:[{name:mp.company||'-',key:'',days:{}}]){const p=h('div',{class:'paper'});
      p.append(docTitle('기계-2',`${c.name} 일별 투입현황`,`${ym.replace('-','년 ')}월`),info.cloneNode(true));
      const t=h('table',{class:'form sm dly'},h('thead',null,h('tr',null,...['날짜','요일','관리',...wkH(),'계',...(dly()?['계획']:[]),'주요 작업내용'].map(x=>h('th',{text:x})))));const tb=h('tbody');const S2={m:0,mw:0,ew:0};
      const dpr=MP().rows[ym],dpl=dpr?dpr.cm+dpr.mm+dpr.em+dpr.mw+dpr.ew:0;   // 일일 계획 인원(평일에 표시)
      for(const k of monthDays(ym)){const d=c.days[k],w=parse(k).getDay(),z=v=>h('td',{class:'num',text:d&&v?fmt(v):''});if(d){S2.m+=d.m;S2.mw+=d.mw;S2.ew+=d.ew;}
        const wk=d?topN(d.wc,2):[];tb.append(h('tr',{class:w===0?'sun':w===6?'sat':''},h('td',{class:'c num',text:k.slice(5)}),h('td',{class:'c',text:DOW[w]}),z(d?.m),...wkC(z,d),z(dTot(d)),...(dly()?[h('td',{class:'num pl',text:w>0&&w<6&&dpl?fmt(dpl):''})]:[]),h('td',{class:'wk',text:wk.join(' · ')+(d&&Object.keys(d.wc).length>2?' 외':'')})));}
      tb.append(h('tr',{class:'sum'},h('td',{colSpan:2,text:'월계'}),N(S2.m),...wkC(N,S2),N(dTot(S2)),...(dly()?[N(dpl*(dpr?.days||0))]:[]),h('td')));t.append(tb);p.append(t);
      const f=ks=>d=>(ks.includes('CM')?d.m:0)+(ks.includes('MW')?d.mw+d.ew:0);
      const t2=h('table',{class:'form sm'},h('thead',null,h('tr',null,...['구분','당월 계획','당월 투입','당월 투입률','누계 계획','누계 투입','누계 투입률'].map(x=>h('th',{text:x})))));
      t2.append(h('tbody',null,...[['관리',MG],['작업',WK],['계',MKEYS]].map(([lb,ks])=>{const pz=dly()&&ks!==MKEYS,mp_=pz?0:pl(c,ks,ym,ym),ma=actSum(c,m01,mEnd,f(ks)),cp=pz?0:pl(c,ks,'',ym),ca=actSum(c,'',mEnd,f(ks));
        const P_=v=>pz?h('td',{class:'num',text:'-'}):N(v);return h('tr',{class:lb==='계'?'sum':''},h('td',{text:lb}),P_(mp_),N(ma),rateTd(ma,mp_),P_(cp),N(ca),rateTd(ca,cp));})));
      p.append(h('div',{class:'m1h',text:'계획 대비 투입 (조회월 기준)'}),t2);box.append(h('div',{class:'paper-wrap'},p));}}
  // ---- 기계-3 인원 검색
  if(!show||show==='s3'){const p=h('div',{class:'paper'});p.append(docTitle('기계-3','인원 검색',`${base||ym}까지`));
    const E={};for(const [k,r] of Object.entries(S.reports)){if(k>mEnd)continue;for(const e of dayEnts(r)){const nm=(e.name||'').trim();if(nm)(E[nm]=E[nm]||[]).push([k,e]);}}
    const AB={};for(const [k,r] of Object.entries(S.reports)){if(k>mEnd)continue;for(const e of absentEnts(r)){const nm=(e.name||'').trim();if(nm)(AB[nm]=AB[nm]||[]).push([k,(e.reason||'').trim()]);}}
    const NT={};for(const [k,r] of Object.entries(S.reports)){if(k>mEnd)continue;for(const e of (r.entries||[])){const nm=(e.name||'').trim(),nt=(e.note||'').trim();if(nm&&nt)(NT[nm]=NT[nm]||[]).push([k,nt]);}}
    const names=Object.keys(E).sort((a,b)=>a.localeCompare(b,'ko')),q=(S.pq||'').trim();
    p.append(h('div',{class:'psearch'},h('b',{text:'성명 ▶ '}),h('span',{class:'psname',text:q||'—'}),h('small',{text:' (왼쪽 [인원 검색] 탭에서 고르기)'})));
    const hit=q?(E[q]?[q]:names.filter(n=>n.includes(q))):[];
    if(!q)p.append(h('div',{class:'p-empty',text:`왼쪽 [인원 검색] 탭에서 이름을 고르면 그 사람의 출역일과 작업내용이 나옵니다. (${names.length}명)`}));
    else if(hit.length!==1)p.append(h('div',{class:'p-empty',text:hit.length?`해당 이름이 ${hit.length}명입니다: ${hit.slice(0,12).join(', ')}${hit.length>12?' 외':''}`:'검색 결과가 없습니다.'}));
    else{const nm=hit[0],L=E[nm].sort((a,b)=>a[0]<b[0]?-1:1),cnt=f=>{const o={};for(const [,e] of L){const v=f(e);if(v)o[v]=(o[v]||0)+1;}return topN(o,1)[0]||'-';};
      const byD={};for(const [k,e] of L){(byD[k]=byD[k]||new Set());const w=workOf(e);if(w)byD[k].add(w);}const ds=Object.keys(byD).sort();
      const abL=(AB[nm]||[]).sort((a,b)=>a[0]<b[0]?-1:1),abN=abL.length;
      const ntL=(NT[nm]||[]).sort((a,b)=>a[0]<b[0]?-1:1),ntN=ntL.length,ntM={};ntL.forEach(([k,v])=>{ntM[k]=ntM[k]?ntM[k]+' · '+v:v;});
      const g=cnt(e=>catOf(e).endsWith('M')?'관리':(oneD()?'작업':'작업 ('+mLabel(catOf(e)==='EW'?'E':'M')+')'));
      const t1=h('table',{class:'form sm pinfo'},h('tbody',null,...[['업체',cnt(e=>{const r=(e.company||'').trim();return !r||normCoName(r)===normCoName(mp.company)?mp.company||r:r;})],['직종',cnt(e=>e.trade)],['구분',g],['총누계 출역일수',fmt(ds.length)+'일'],['결근',abN?fmt(abN)+'일':'0일'],['특이사항',ntN?fmt(ntN)+'건':'0건'],['첫 출역일',ds[0]],['최종 출역일',ds[ds.length-1]]].map(([a,b])=>h('tr',{class:(a==='결근'&&abN?'abrow':'')+(a==='특이사항'&&ntN?' ntrow':'')},h('th',{text:a}),h('td',{text:b||'-'})))));
      const mc={};for(const k of ds)mc[k.slice(0,7)]=(mc[k.slice(0,7)]||0)+1;const ms=[];for(let m=ds[0].slice(0,7);m<=ym&&ms.length<72;m=ymAdd(m,1))ms.push(m);
      // 위: 인적사항 + 월별 그래프 / 아래: 출역 현황표 (줄 = 월, 칸 = 1~31일, 일수 · 누계) — 기간이 길어져도 모양은 그대로
      // 표 줄: 공기(착공~준공) 전체 — 없으면 첫 출역 달부터 12개월 이상. 40개월 넘으면 조회월이 들어간 40개월. 앞으로의 달은 빈칸
      let a0=(S.cfg.start||'').slice(0,7),a1=(S.cfg.end||'').slice(0,7);if(!/^\d{4}-\d\d$/.test(a0)||a0>ms[0])a0=ms[0];if(!/^\d{4}-\d\d$/.test(a1)||a1<ym)a1=[ym,ymAdd(a0,11)].sort().pop();
      let GM=[];for(let m=a0;m<=a1&&GM.length<120;m=ymAdd(m,1))GM.push(m);if(GM.length>40){const iy=Math.max(0,GM.indexOf(ym));const st=Math.max(0,Math.min(GM.length-40,iy-39+Math.min(39,GM.length-1-iy)));GM=GM.slice(st,st+40);}
      let acc=Object.entries(mc).reduce((a,[m,n])=>m<GM[0]?a+n:a,0);const MR=GM.map(m=>{const fut=m>ym;if(!fut)acc+=mc[m]||0;return{m,n:mc[m]||0,c:fut?null:acc,fut};});
      const CR=MR.filter(r=>!r.fut),rh=Math.max(12,Math.min(40,Math.floor(510/MR.length)));p.classList.add('s3p');
      const abM={};abL.forEach(([k,rs])=>{abM[k]=rs||'';});
      const grid=h('table',{class:'s3g',style:`--rh:${rh}px`},h('thead',null,h('tr',null,h('th',{text:'월'}),...Array.from({length:31},(_,i)=>h('th',{text:String(i+1)})),h('th',{text:'일수'}),h('th',{text:'누계'}))),
        h('tbody',null,...MR.map(r=>{const [y,mo]=r.m.split('-').map(Number),n=new Date(y,mo,0).getDate();
          return h('tr',{class:r.m===ym?'cur':''},h('th',{text:`${r.m.slice(2,4)}.${r.m.slice(5)}`}),...Array.from({length:31},(_,i)=>{const d=i+1;if(d>n)return h('td',{class:'x'});const k=`${r.m}-${String(d).padStart(2,'0')}`,dw=new Date(y,mo-1,d).getDay(),on=byD[k];
            const hn=holi(k),ab=!on&&abM[k]!=null,nt=ntM[k]||'';const td=h('td',{class:(on?'on':ab?'ab':'')+(dw===0||hn?' sun':dw===6?' sat':'')+(nt?' nt':''),title:[k,hn,on?[...on].join(' · '):'',ab?('결근'+(abM[k]?' · '+abM[k]:'')):'',nt?('특이: '+nt):''].filter(Boolean).join(' ')},'일월화수목금토'[dw]);if(nt)td.append(h('i',{class:'ndot','aria-hidden':'true'}));return td;}),h('td',{class:'num',text:r.fut?'':r.n?String(r.n):'-'}),h('td',{class:'num b',text:r.fut?'':String(r.c)}));})));
      const absBox=abN?h('div',{class:'psabs'},h('div',{class:'psabs-h',text:`■ 결근 ${fmt(abN)}일`}),h('table',{class:'form sm'},h('thead',null,h('tr',null,h('th',{text:'일자'}),h('th',{text:'요일'}),h('th',{text:'사유'}))),h('tbody',null,...abL.slice(0,40).map(([k,rs])=>{const w=parse(k).getDay();return h('tr',null,h('td',{class:'num',text:k}),h('td',{class:'c'+(w===0||holi(k)?' sun':w===6?' sat':''),text:DOW[w]}),h('td',{text:rs||'사유 미기재'}));}),abL.length>40?h('tr',null,h('td',{colSpan:3,text:`외 ${fmt(abL.length-40)}일`})):null))):null;
      const ntBox=ntN?h('div',{class:'psnote'},h('div',{class:'psnote-h',text:`■ 특이사항 ${fmt(ntN)}건`}),h('table',{class:'form sm'},h('thead',null,h('tr',null,h('th',{text:'일자'}),h('th',{text:'요일'}),h('th',{text:'특이사항'}))),h('tbody',null,...ntL.slice(0,40).map(([k,v])=>{const w=parse(k).getDay();return h('tr',null,h('td',{class:'num',text:k}),h('td',{class:'c'+(w===0||holi(k)?' sun':w===6?' sat':''),text:DOW[w]}),h('td',{text:v}));}),ntL.length>40?h('tr',null,h('td',{colSpan:3,text:`외 ${fmt(ntL.length-40)}건`})):null))):null;
      p.append(h('div',{class:'s3grid'},h('div',null,t1,h('div',{class:'hint2',text:'■ 출역일 파란칸 · 결근일 빨간칸 · 노란 점은 특이사항 · 토 파랑·일/공휴일 빨강 글자 · 칸에 마우스를 올리면 작업내용/사유/특이사항'}),absBox,ntBox),
          h('div',null,h('div',{class:'m1h',text:'월별 출역일수 · 누계'}),monDaysSvg(CR,470,230),lgdP([['월 출역일수',SC.act],['누계 출역일수',SC.elec]]))),
        h('div',{class:'s3mon'},h('div',{class:'m1h',text:`출역 현황표 (${MR[0].m.replace('-','.')} ~ ${MR[MR.length-1].m.replace('-','.')}${GM[0]>a0?' · 앞 달은 누계에 포함':''})`}),grid));}
    box.append(h('div',{class:'paper-wrap'},p));}
}
/* 당월 출역 달력: 날짜마다 총인원 + 관리 · 작업 (소방은 관리 · 기계 · 전기) */
/* 공휴일 (대체공휴일 자동 계산) — 음력 명절은 표로 관리 */
const HOLI=(()=>{const M={},iso=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`,D=k=>new Date(+k.slice(0,4),+k.slice(5,7)-1,+k.slice(8,10)),nx=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate()+1);
  /* 설날·부처님오신날·추석(양력). 국경일·어린이날·부처님오신날은 토·일, 설·추석은 일요일이나 다른 공휴일과 겹치면 대체공휴일 */
  const LUNAR={2024:['02-10','05-15','09-17'],2025:['01-29','05-05','10-06'],2026:['02-17','05-24','09-25'],2027:['02-07','05-13','09-15'],2028:['01-26','05-02','10-03'],2029:['02-13','05-20','09-22'],2030:['02-03','05-09','09-12'],2031:['01-23','05-28','10-01'],2032:['02-11','05-16','09-19']};
  const EXTRA={'2025-01-27':'임시공휴일','2025-06-03':'대통령 선거일','2026-06-03':'지방선거일','2028-04-12':'국회의원 선거일','2030-06-12':'지방선거일','2032-04-14':'국회의원 선거일'};
  const add=(k,n)=>{M[k]=M[k]?M[k]+' · '+n:n;};
  for(let y=2024;y<=2032;y++){const W=[],L=[];
    [['01-01','신정',0],['03-01','삼일절',1],['05-05','어린이날',2],['06-06','현충일',0],['08-15','광복절',1],['10-03','개천절',1],['10-09','한글날',1],['12-25','성탄절',1]].forEach(([md,n,t])=>{add(`${y}-${md}`,n);if(t)W.push([`${y}-${md}`,n,t]);});
    const lu=LUNAR[y];if(lu){const g=nm=>{const c=D(`${y}-${nm[0]}`);const ks=[-1,0,1].map(o=>iso(new Date(c.getFullYear(),c.getMonth(),c.getDate()+o)));return ks;};
      const sl=g([lu[0]]),cs=g([lu[2]]);sl.forEach(k=>add(k,'설날'));cs.forEach(k=>add(k,'추석'));add(`${y}-${lu[1]}`,'부처님오신날');W.push([`${y}-${lu[1]}`,'부처님오신날',1]);L.push([sl,'설날'],[cs,'추석']);}
    Object.entries(EXTRA).forEach(([k,n])=>{if(+k.slice(0,4)===y)add(k,n);});
    const free=d=>!M[iso(d)]&&d.getDay()!==0&&d.getDay()!==6,sub=(d,n)=>{while(!free(d))d=nx(d);add(iso(d),'대체공휴일('+n+')');};
    for(const [k,n,t] of W){const d=D(k),dw=d.getDay();if(/설날|추석/.test(M[k])||(dw!==0&&dw!==6&&M[k]!==n&&M[k].indexOf(n)>0))continue;if(dw===0||dw===6||M[k]!==n)sub(nx(d),n);}
    for(const [ks,n] of L){if(ks.some(k=>D(k).getDay()===0||M[k]!==n))sub(nx(D(ks[2])),n);}}
  return M;})();
const holi=k=>HOLI[k]||'';
function dayCal(ym,D){const [y,mo]=ym.split('-').map(Number),n=new Date(y,mo,0).getDate(),st=new Date(y,mo-1,1).getDay(),cells=[];let T=0,ON=0;
  for(const w of '일월화수목금토')cells.push(h('i',{class:'dch'+(w==='일'?' sun':w==='토'?' sat':''),text:w}));for(let i=0;i<st;i++)cells.push(h('i'));
  for(let d=1;d<=n;d++){const k=`${ym}-${String(d).padStart(2,'0')}`,f=D[k],m=f?.m||0,w=(f?.mw||0)+(f?.ew||0),t=m+w,dw=(st+d-1)%7;T+=t;if(t)ON++;
    cells.push(h('i',{class:'dcd'+(t?' on':'')+(dw===0||holi(k)?' sun':dw===6?' sat':'')+(k===TODAY?' td':''),title:(holi(k)?holi(k)+' · ':'')+(t?(oneD()?`${k} 관리 ${m}명 · 작업 ${w}명`:`${k} 관리 ${m}명 · ${mLabel('M')} ${f?.mw||0}명 · ${mLabel('E')} ${f?.ew||0}명`):'')},h('em',{text:String(d)}),t?h('b',{text:String(t)}):null,t?h('small',{text:oneD()?(w?`관${m}·작${w}`:`관${m}`):[['관',m],['기',f?.mw||0],['전',f?.ew||0]].filter(x=>x[1]).map(x=>x[0]+x[1]).join('·')}):null));}
  return h('div',{class:'dcal'},h('div',{class:'dcg'},...cells),h('div',{class:'dcs',text:`출역 ${ON}일 · 연인원 ${fmt(T)}명 · 하루 평균 ${ON?(T/ON).toFixed(1):0}명`}));}
/* 기계-3: 월 출역일수(막대, 왼쪽 눈금 0~31) + 누계 출역일수(선, 오른쪽 눈금) */
function monDaysSvg(R,W,H){const L=34,Rr=40,T=14,B=26,ph=H-T-B,n=R.length,slot=(W-L-Rr)/Math.max(1,n),cmax=Math.max(10,...R.map(r=>r.c)),cst=[5,10,20,25,50,100,200,250,500].find(s=>cmax/s<=5)||Math.ceil(cmax/5),cy=Math.ceil(cmax/cst)*cst;
  const y1=v=>T+ph-v/31*ph,y2=v=>T+ph-v/cy*ph,g=sv('svg',{class:'pchart',viewBox:`0 0 ${W} ${H}`,width:W,height:H});
  for(const v of [0,10,20,31])g.append(sv('line',{x1:L,x2:W-Rr,y1:y1(v),y2:y1(v),stroke:v?'#e3e6ee':'#8a93a6'}),sv('text',{x:L-5,y:y1(v)+3.5,'text-anchor':'end','font-size':9,fill:SC.act},String(v)));
  for(let v=0;v<=cy;v+=cst)g.append(sv('text',{x:W-Rr+5,y:y2(v)+3.5,'font-size':9,fill:SC.elec},fmt(v)));
  const bw=Math.min(26,slot*.62);let d='';
  R.forEach((r,i)=>{const x=L+i*slot+slot/2;if(r.n)g.append(sv('rect',{x:x-bw/2,y:y1(r.n),width:bw,height:y1(0)-y1(r.n),fill:SC.act,rx:2},sv('title',null,`${r.m} 출역 ${r.n}일 · 누계 ${r.c}일`)));
    if(r.n&&n<=18)g.append(sv('text',{x,y:y1(r.n)-3,'text-anchor':'middle','font-size':9,fill:'#1b2233'},String(r.n)));
    d+=(d?'L':'M')+x+','+y2(r.c);const mm=+r.m.slice(5);if(n<=18||i===0||mm===1||mm%3===1)g.append(sv('text',{x,y:H-B+12,'text-anchor':'middle','font-size':9,fill:'#1b2233'},i===0||mm===1?`${r.m.slice(2,4)}.${mm}`:String(mm)));});
  g.append(sv('path',{d,fill:'none',stroke:SC.elec,'stroke-width':2}));R.forEach((r,i)=>g.append(sv('circle',{cx:L+i*slot+slot/2,cy:y2(r.c),r:2.5,fill:SC.elec})));
  return g;}
/* 홈: 투입인원 요약 (기계-1~3 내용을 한 카드에) */
/* 협력업체 고르기 · 추가 · 이름 바꾸기 */
async function switchSub(id){if(id===curSubId())return;await flushAllSaves().catch(()=>{});
  const c={...S.cfg},list=subs().map(x=>({...x})),cur=list.find(x=>x.id===curSubId()),nx=list.find(x=>x.id===id);if(!nx)return;
  if(c.mplan)cur.mplan=c.mplan;else delete cur.mplan;if(c.planDoc)cur.planDoc=c.planDoc;else delete cur.planDoc;
  if(nx.mplan)c.mplan=nx.mplan;else delete c.mplan;if(nx.planDoc)c.planDoc=nx.planDoc;else delete c.planDoc;delete nx.mplan;delete nx.planDoc;
  c.subs=list;c.subCur=id;S.draftsBy[curSubId()]=S.drafts;
  if(!(await save(()=>Sec.writeJSON(P.cfg,c),`${subLabel(nx)} 로 바꿨습니다.`)))return;
  S.cfg=c;S.reports=S.repAll[id]||(S.repAll[id]={});S.drafts=S.draftsBy[id]||[];S.curD=null;S.checked=new Set();S.pq='';PD.doc=null;PD.pdf=null;S.subAdd=S.subRen=false;refresh();}
async function addSub(name,pre){const list=subs().map(x=>({...x}));if(list.some(x=>normCoName(x.name)===normCoName(name))){setStatus('같은 이름의 협력업체가 이미 있습니다.',4000);return;}
  const id='s'+uid().replace(/[^a-z0-9]/gi,'').slice(0,14),c={...S.cfg,subs:[...list,{id,name,pre}],subCur:curSubId()};
  if(!(await save(()=>Sec.writeJSON(P.cfg,c))))return;S.cfg=c;S.repAll[id]={};await switchSub(id);}
async function renameSub(id,name,pre){const list=subs().map(x=>x.id===id?{...x,name,pre}:{...x}),c={...S.cfg,subs:list,subCur:curSubId()};
  if(id===curSubId()&&c.mplan)c.mplan={...c.mplan,company:name,pre:pre||c.mplan.pre};else{const x=list.find(y=>y.id===id);if(x.mplan)x.mplan={...x.mplan,company:name,pre:pre||x.mplan.pre};}
  if(await save(()=>Sec.writeJSON(P.cfg,c),'협력업체 이름을 바꿨습니다.')){S.cfg=c;S.subAdd=S.subRen=false;refresh();}}
/* 협력업체 삭제: 그 업체 작업일보 · 투입계획 · 시공계획서를 함께 지움 (다른 업체가 같이 쓰는 원본 PDF는 남김) */
async function delSub(id){const L=subs();if(L.length<2){setStatus('협력업체가 하나뿐이라 지울 수 없습니다. 먼저 다른 업체를 추가하세요.',5000);return;}
  const x=L.find(y=>y.id===id);if(!x)return;const R=S.repAll[id]||{},nd=Object.keys(R).length;
  if(!confirm(`「${subLabel(x)}」를 삭제할까요?\n\n이 업체의 작업일보 ${nd}일 · 투입계획 · 시공계획서가 함께 지워지고 되돌릴 수 없습니다.${nd?'\n(옮겨야 할 인원이 있으면 먼저 [기록] 탭에서 다른 업체로 옮기세요.)':''}`))return;
  if(id===curSubId())await switchSub(L.find(y=>y.id!==id).id);
  const sb=subs().find(y=>y.id===id)||x,used=new Set();for(const [oid,o] of Object.entries(S.repAll))if(oid!==id)for(const r of Object.values(o))for(const f of repFiles(r))used.add(f.path);
  const blobs=new Set();for(const r of Object.values(R))for(const f of repFiles(r))if(!used.has(f.path))blobs.add(f.path);if(sb.planDoc?.path)blobs.add(sb.planDoc.path);
  const c={...S.cfg,subs:subs().filter(y=>y.id!==id).map(y=>({...y}))};
  const ok=await save(async()=>{await Sec.writeJSON(P.cfg,c);for(const k of Object.keys(R))await Sec.remove(repPath(id,k)).catch(()=>{});for(const b of blobs)await Sec.remove(b).catch(()=>{});},`「${x.name}」를 삭제했습니다.`);
  if(ok){S.cfg=c;delete S.repAll[id];delete S.draftsBy?.[id];S.subRen=false;refresh();}}
function subBar(){const L=subs(),cur=curSubId(),n=id=>Object.keys(S.repAll[id]||{}).length;
  const sel=h('select',{'aria-label':'협력업체 고르기',onchange:e=>{const v=e.target.value;if(v==='+'){e.target.value=cur;S.subAdd=true;S.subRen=false;refresh();setTimeout(()=>$('sbNm')?.focus(),0);return;}switchSub(v);}},
    ...L.map(x=>h('option',{value:x.id,text:`${subLabel(x)} · ${n(x.id)}일`,selected:x.id===cur})),h('option',{value:'+',text:'＋ 협력업체 추가…'}));
  const box=h('div',{class:'card subbar'},h('div',{class:'sbrow'},h('b',{text:'협력업체'}),sel,
    h('button',{class:'ghost',onclick:()=>{S.subAdd=!S.subAdd;S.subRen=false;refresh();setTimeout(()=>$('sbNm')?.focus(),0);}},'＋ 추가'),h('button',{class:'ghost',onclick:()=>{S.subRen=!S.subRen;S.subAdd=false;refresh();}},'이름 · 삭제')));
  if(S.subAdd||S.subRen){const x=S.subRen?curSub():null,nm=h('input',{type:'text',id:'sbNm',maxLength:30,placeholder:'업체명 (예: △△설비)',value:x?.name||'','aria-label':'업체명'}),
      pr=h('input',{type:'text',id:'sbPre',maxLength:10,list:'sbPreL',placeholder:'공종 (예: 기계)',value:x?.pre||'','aria-label':'공종'});
    const ok=async()=>{const a=nm.value.trim(),b=pr.value.trim();if(!a){nm.focus();return;}if(x)await renameSub(x.id,a,b);else await addSub(a,b);};
    nm.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)ok();});pr.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)ok();});
    box.append(h('div',{class:'sbform'},nm,pr,h('datalist',{id:'sbPreL'},...['기계','소방','전기','자동제어','가스','위생','공조'].map(v=>h('option',{value:v}))),
      h('button',{class:'primary',onclick:ok},x?'저장':'추가'),x?(subs().length>1?h('button',{class:'danger',title:'이 업체와 작업일보 · 계획을 함께 삭제',onclick:()=>delSub(x.id)},'삭제'):null):h('button',{onclick:()=>{S.subAdd=S.subRen=false;refresh();}},'취소')),
      h('div',{class:'hint2',text:x?'이름을 바꿔도 이 업체의 작업일보는 그대로입니다. [삭제]는 작업일보 · 계획까지 함께 지웁니다. 닫으려면 위 [이름 · 삭제]를 다시 누르세요.':'업체마다 작업일보 · 시공계획서 · 투입계획이 따로 저장됩니다. 추가하면 바로 그 업체로 바뀝니다.'}));}
  const pd=planDoc(),mr=Object.keys(MP().rows).sort(),ok=(b,t)=>h('span',{class:'sbst'+(b?' ok':'')},(b?'✓ ':'○ ')+t);
  box.append(h('div',{class:'sbsts'},ok(n(cur)>0,`작업일보 ${n(cur)}일`),ok(!!pd,pd?'시공계획서 있음':'시공계획서 없음'),ok(mr.length>0,mr.length?`투입계획 ${mr.length}개월`:'투입계획 없음')),
    h('div',{class:'hint2',text:`아래 불러오기 · 시공계획서 · 투입계획 · 미리보기는 모두 「${curSub().name}」 것입니다. 위에서 업체를 바꾸면 전부 그 업체 것으로 바뀝니다.`}));
  return box;}
/* 다른 공종 인원 정리: 이 업체 기록에 섞인 다른 공종(소방 등) 인원을 맞는 업체로 옮기거나 지움 */
function foreignCard(){const id=curSubId(),sb=curSub(),R=S.repAll[id]||{},G={};
  for(const [k,r] of Object.entries(R))for(const e of r.entries||[]){const fp=foreignPre(e,sb);if(!fp)continue;const g=G[fp]=G[fp]||{n:0,d:new Set()};g.n+=eCnt(e);g.d.add(k);}
  const ks=Object.keys(G);if(!ks.length)return null;
  return h('div',{class:'card warnbox'},h('h3',null,h('span',null,'⚠ 다른 공종 인원이 섞여 있음')),
    h('div',{class:'hint',text:`「${subLabel(sb)}」 작업일보에 공정이 다른 공종인 인원이 들어 있습니다. 다른 업체 작업일보 PDF를 이 업체를 고른 채로 넣으면 이렇게 됩니다. 맞는 업체로 옮기거나, 그 업체에 이미 있으면 지우세요. 옮기거나 지우면 누계도 바로 바로잡힙니다.`}),
    ...ks.map(fp=>{const g=G[fp],ds=[...g.d].sort(),others=subs().filter(x=>x.id!==id).sort((a,b)=>(preOf(b)===fp)-(preOf(a)===fp));
      const to=h('select',{'aria-label':'옮길 협력업체',style:'width:auto'},...others.map(x=>h('option',{value:x.id,text:`→ ${subLabel(x)}`})));
      const mv=h('button',{class:'primary'},'옮기기');armed(mv,'옮기기','정말 옮길까요?',()=>foreignFix(fp,to.value));
      const rm=h('button',{class:'ghost'},'지우기');armed(rm,'지우기','한 번 더 누르면 지웁니다',()=>foreignFix(fp,''));
      return h('div',{class:'ccr',style:'flex-wrap:wrap;align-items:center'},h('b',{text:`공정 「${fp}」 ${fmt(g.n)}명 · ${ds.length}일`}),h('small',{text:` (${ds[0]} ~ ${ds[ds.length-1]})`}),others.length?to:null,others.length?mv:null,rm);}));}
async function foreignFix(fp,tid){const id=curSubId(),sb=curSub(),R=S.repAll[id],T=tid?(S.repAll[tid]=S.repAll[tid]||{}):null,tn=tid?(subs().find(x=>x.id===tid)||{}).name||'':'';let n=0,m=0;
  const isF=e=>foreignPre(e,sb)===fp,fFile=f=>{const nm=f.name||'';return !nm.includes(sb.name)&&(nm.includes(fp)||(tn&&nm.includes(tn)));};
  const ok=await save(async()=>{for(const [k,r] of Object.entries(R)){const mv=(r.entries||[]).filter(isF);if(!mv.length)continue;const fs=repFiles(r),rest=(r.entries||[]).filter(e=>!isF(e)),mine=fs.some(f=>(f.name||'').includes(sb.name)),mf=fs.filter(f=>!rest.length||fFile(f)||mine&&!(f.name||'').includes(sb.name));   // 남는 인원이 없으면 원본도 함께, 이 업체 이름이 든 원본은 남김
    if(T){const t=T[k]||{date:k,entries:[],files:[],file:''},tf=repFiles(t);t.entries=cleanEnts([...(t.entries||[]),...mv.map(e=>({...e,company:tn}))]);t.files=[...tf,...mf.filter(f=>!tf.some(x=>x.path===f.path))];await Sec.writeJSON(repPath(tid,k),t);T[k]=t;}
    r.entries=(r.entries||[]).filter(e=>!isF(e));r.files=fs.filter(f=>!mf.includes(f));r.file='';r.fileName='';m+=mv.length;
    if(!r.entries.length&&!r.files.length){await Sec.remove(repPath(id,k));delete R[k];}else await Sec.writeJSON(repPath(id,k),r);n++;}});
  if(ok)setStatus(`${n}일 작업일보에서 공정 「${fp}」 인원 ${m}명을 ${tid?tn+'(으)로 옮겼습니다':'지웠습니다'}.`,7000);refresh();}
/* 작업일보 속 업체명 정리: PDF에서 잘못 읽힌 업체명 고치기 · 다른 협력업체 자료로 옮기기 */
function coCleanCard(){const id=curSubId(),sb=curSub(),R=S.repAll[id]||{},M={};
  for(const [k,r] of Object.entries(R))for(const e of r.entries||[]){const c=(e.company||'').trim(),m=M[c]=M[c]||{n:0,d:new Set()};m.n+=eCnt(e);m.d.add(k);}
  const ks=Object.keys(M).sort((a,b)=>M[b].n-M[a].n);if(!ks.length||(ks.length===1&&normCoName(ks[0])===normCoName(sb.name)))return null;
  const others=subs().filter(x=>x.id!==id),near=c=>{if(!c)return null;let b=null,bd=1e9;for(const x of subs()){const d=jd(normCoName(c),normCoName(x.name));if(d<bd){bd=d;b=x;}}return b&&bd<=Math.ceil(jamo(normCoName(b.name)).length*.45)?b:null;};
  const ul=h('ul',{class:'ccl'});
  for(const c of ks){const m=M[c],nb=near(c),same=normCoName(c)===normCoName(sb.name);
    const nm=h('input',{type:'text',value:nb&&nb.id===id&&!same?sb.name:c,maxLength:40,list:'ccL','aria-label':'바꿀 업체명',placeholder:'업체명'});
    const ren=h('button',{onclick:async()=>{const v=nm.value.trim();if(v===c)return;await coRename(c,v);}},'이름 바꾸기');
    const to=h('select',{'aria-label':'옮길 협력업체',style:'width:auto'},h('option',{value:'',text:'다른 업체로 옮기기…'}),...others.map(x=>h('option',{value:x.id,text:`→ ${x.name}`,selected:nb&&nb.id===x.id})));
    const mv=h('button',{class:'ghost'},'옮기기');armed(mv,'옮기기','정말 옮길까요?',async()=>{if(!to.value){setStatus('옮길 협력업체를 고르세요.',3000);return;}await coMove(c,to.value);});
    ul.append(h('li',{class:same?'ok':''},h('div',{class:'cch'},h('b',{text:c||'(업체 칸 비어 있음)'}),h('small',{text:`${fmt(m.n)}인·일 · ${m.d.size}일`}),
        same?h('span',{class:'chip c-ok',text:'이 업체'}):nb&&nb.id!==id?h('span',{class:'chip c-warn',text:`${nb.name} 자료?`}):nb?h('span',{class:'chip c-info',text:`${sb.name} 오타?`}):null),
      same?null:h('div',{class:'ccr'},nm,ren,others.length?to:null,others.length?mv:null)));}
  return h('div',{class:'card'},h('h3',null,h('span',null,'작업일보 속 업체명'),h('span',{class:'chip c-mute',text:`${ks.length}가지`})),
    h('div',{class:'hint',text:`「${sb.name}」 작업일보에 적힌 업체명입니다. PDF에서 잘못 읽힌 이름은 [이름 바꾸기]로 고치고, 다른 협력업체 인원이면 그 업체로 [옮기기] 하세요. 옮기면 그 업체 작업일보로 들어가고 여기서는 빠집니다.`}),
    h('datalist',{id:'ccL'},...subs().map(x=>h('option',{value:x.name}))),ul);}
async function coRename(from,to){const id=curSubId(),R=S.repAll[id];let n=0;
  const ok=await save(async()=>{for(const [k,r] of Object.entries(R)){let ch=false;for(const e of r.entries||[])if((e.company||'').trim()===from){e.company=to;ch=true;}if(ch){r.entries=cleanEnts(r.entries);await Sec.writeJSON(repPath(id,k),r);n++;}}});
  if(ok)setStatus(`${n}일 작업일보의 업체명을 「${to||'(비움)'}」(으)로 바꿨습니다.`,5000);refresh();}
async function coMove(from,tid){const id=curSubId(),R=S.repAll[id],T=S.repAll[tid]=S.repAll[tid]||{},tn=(subs().find(x=>x.id===tid)||{}).name||'';let n=0;
  const ok=await save(async()=>{for(const [k,r] of Object.entries(R)){const mv=(r.entries||[]).filter(e=>(e.company||'').trim()===from);if(!mv.length)continue;
    const t=T[k]||{date:k,entries:[],files:[],file:''};t.entries=cleanEnts([...(t.entries||[]),...mv.map(e=>({...e,company:tn}))]);await Sec.writeJSON(repPath(tid,k),t);T[k]=t;
    r.entries=(r.entries||[]).filter(e=>(e.company||'').trim()!==from);if(!r.entries.length&&!repFiles(r).length){await Sec.remove(repPath(id,k));delete R[k];}else await Sec.writeJSON(repPath(id,k),r);n++;}});
  if(ok)setStatus(`${n}일 작업일보에서 「${from||'(비어 있음)'}」 인원을 ${tn}(으)로 옮겼습니다.`,6000);refresh();}
/* 다른 협력업체의 자료로 잠시 바꿔서 계산 (동기 함수만) */
function withSub(id,fn){const R=S.reports,C=S.cfg;if(id!==curSubId()){const sb=subs().find(x=>x.id===id)||{};S.cfg={...C,subCur:id,mplan:sb.mplan,planDoc:sb.planDoc};S.reports=S.repAll[id]||{};}
  try{return fn();}finally{S.reports=R;S.cfg=C;}}
function homeSummaryCard(){const ym=TODAY.slice(0,7),L=subs();
  const base=[...new Set(Object.values(S.repAll).flatMap(o=>Object.keys(o)))].filter(k=>k<=TODAY).sort().pop()||'';
  const R=L.map(x=>withSub(x.id,()=>{const mp=MP(),{order}=coData(),months=planMonths(),sumA=(f,t)=>order.reduce((a,c)=>a+actSum(c,f,t),0),plan=(f,t)=>months.reduce((a,m)=>m>=f&&m<=t?a+sumK(planMD(m),MKEYS):a,0);
    return{x,tdA:base?sumA(base,base):0,mA:sumA(ym+'-01',TODAY),mP:plan(ym,ym),cA:sumA('',TODAY),cP:plan('',ym),tot:plan('','9999'),has:Object.keys(S.reports).length>0||Object.keys(mp.rows).length>0,pl:Object.keys(mp.rows).length>0};}));
  if(!R.some(r=>r.has))return null;const T=R.reduce((a,r)=>{for(const k of ['tdA','mA','mP','cA','cP','tot'])a[k]+=r[k];return a;},{tdA:0,mA:0,mP:0,cA:0,cP:0,tot:0});
  const row=(lb,a,p)=>{const r=p?a/p:0;return h('div',{class:'hsr'+(p&&a>p?' over':'')},h('span',{class:'l',text:lb}),h('span',{class:'v num',text:p?`${fmt(a)} / ${fmt(p)}`:fmt(a)}),
    h('span',{class:'bar2'},h('i',{style:`width:${Math.min(100,r*100).toFixed(1)}%`})),h('b',{class:'num',text:p?pctTxt(a,p):'-'}));};
  const multi=R.filter(r=>r.has).length>1,el=Number(TODAY.slice(8)),dim=monthDays(ym).length,mo=+ym.slice(5);
  // 누계 기준 경보: 누계 투입 > 누계 계획 = 초과, 이 속도로 이달 말 누계가 계획을 넘거나 95% 이상 = 주의
  for(const r of R){r.lv='';if(!r.cP)continue;const pj=Math.round(r.cA-r.mA+(el>=5?r.mA/el*dim:r.mA));
    if(r.cA>r.cP){r.lv='bad';r.msg=`누계 ${fmt(r.cA)}명 — 누계 계획 ${fmt(r.cP)}명보다 ${fmt(r.cA-r.cP)}명 초과 (${pctTxt(r.cA,r.cP)})`;}
    else if(el>=5&&pj>r.cP){r.lv='warn';r.msg=`이 속도면 ${mo}월 말 누계 약 ${fmt(pj)}명 — 누계 계획 ${fmt(r.cP)}명 초과 예상`;}
    else if(r.cA>=r.cP*.95){r.lv='warn';r.msg=`누계 ${pctTxt(r.cA,r.cP)} — 누계 계획 ${fmt(r.cP)}명에 거의 닿음`;}}
  // 공정 · 협력업체별 누계: 2열 · 이름 + 금일 배지 + 슬림 막대(세로선 = 누계 계획) + 누계/계획 (%) + 주의/초과
  const re=()=>{const c=document.querySelector('.hcard.hsum'),n=homeSummaryCard();if(c&&n)c.replaceWith(n);};
  const st=r=>!r.pl?['계획 없음','c-mute']:!r.cP?['계획 전','c-mute']:r.lv==='bad'?['초과','c-bad']:r.lv==='warn'?['주의','c-warn']:['정상','c-info'];
  const coRow=r=>{const [sl,sc]=st(r);
    return h('tr',{class:r.lv||'',title:r.lv?`${r.x.name} ${r.msg}`:''},h('td',{class:'cqn'},h('b',{text:r.x.name}),r.x.pre?h('small',{text:` (${r.x.pre})`}):null),
      h('td',{class:'num',text:`${fmt(r.tdA)}명`}),h('td',{class:'num',text:`${fmt(r.mA)} / ${r.mP?fmt(r.mP):'-'}`}),h('td',{class:'num',text:r.cP?`${fmt(r.cA)} / ${fmt(r.cP)}`:`${fmt(r.cA)} / -`}),
      h('td',{class:'cqbar',title:r.tot?`누계 ${fmt(r.cA)} / 전체 계획 ${fmt(r.tot)}`:'전체 계획 없음'},h('div',{class:'cqbw'},h('span',{class:'cqb'},r.tot?h('i',{class:'in',style:`width:${Math.min(100,r.cA/r.tot*100).toFixed(1)}%`}):null),h('b',{class:'num',text:r.tot?pctTxt(r.cA,r.tot):'-'}))),
      h('td',{class:'c'},h('span',{class:'chip '+sc,text:sl})));};
  const H=R.filter(r=>r.has),al=H.filter(r=>r.lv).sort((a,b)=>(a.lv==='bad'?0:1)-(b.lv==='bad'?0:1)),F=S_HOME.cqF||'',nTd=H.filter(r=>r.tdA).length;
  const rows=F==='td'?H.filter(r=>r.tdA):F==='al'?al:H;
  const fb=(k,t,n,cls)=>h('button',{class:'cqf'+(F===k?' on':'')+(cls?' '+cls:''),'aria-pressed':F===k?'true':'false',onclick:()=>{S_HOME.cqF=F===k?'':k;re();}},t,h('b',{text:String(n)}));
  const alx=!!S_HOME.alx,alBox=al.length?h('div',{class:'cqal '+(al[0].lv==='bad'?'bad':'warn')},
    h('div',{class:'cqal1'},...(alx?al:al.slice(0,1)).map(r=>h('div',null,h('span',{class:'chip '+(r.lv==='bad'?'c-bad':'c-warn'),text:r.lv==='bad'?'초과':'주의'}),h('span',{text:`${r.x.name} ${r.msg}`})))),
    al.length>1?h('button',{class:'ghost cqmore',onclick:()=>{S_HOME.alx=!alx;re();}},alx?'접기 ‹':`외 ${al.length-1}건 ›`):null):null;
  return h('div',{class:'hcard hsum'},h('div',{class:'hh'},h('h3',null,'투입인원 현황 ',h('small',{class:'unit',text:multi?`인·일 · 협력업체 ${H.length}곳 합계`:'인·일'})),
      h('span',{class:'cqfs'},...(multi?[fb('','전체',H.length),fb('td','금일 투입',nTd),al.length?fb('al','주의 · 초과',al.length,al.some(r=>r.lv==='bad')?'bad':'warn'):null]:[]),h('a',{class:'more',href:'#manpower'},'자세히 +'))),
    h('div',{class:'hsplit'},h('div',{class:'hsg hsbx'},h('div',{class:'hst1'},h('small',{text:base?`금일 투입 (${base.slice(5).replace('-','/')})`:'금일 투입'}),h('b',{class:'num',text:fmt(T.tdA)}),h('small',{text:'명'})),
      h('div',{class:'hsrs'},row('당월',T.mA,T.mP),row('누계',T.cA,T.cP),row('전체 계획',T.cA,T.tot))),
    H.length?h('div',{class:'cq'},rows.length?h('div',{class:'scroll'},h('table',{class:'cqt'},h('thead',null,h('tr',null,...['협력업체 (공정)','금일','당월 / 계획','누계 / 계획'].map(t=>h('th',{text:t})),h('th',null,'전체 계획 대비',h('small',{class:'cqhs',text:' (누계)'})),h('th',{text:'상태'}))),h('tbody',null,...rows.map(coRow)))):h('div',{class:'hint2',text:'해당하는 업체가 없습니다.'})):null),
    alBox,
    R.some(r=>r.pl)?null:h('div',{class:'hint2',text:'계획을 넣으면 투입률이 나옵니다 (작업일보 → 기록 · 불러오기).'}));}
/* 시공계획서 PDF — 저장 폴더에 암호화 보관, 인원 투입 계획 쪽을 보며 계획 수량 입력 / 글자로 된 표면 자동으로 읽기 */
const PD={doc:null,pdf:null,page:0};
const planDoc=()=>S.cfg.planDoc||null;
async function savePlanDoc(file){if(!file)return;if(!/\.pdf$/i.test(file.name)&&file.type!=='application/pdf'){setStatus('PDF 파일만 넣을 수 있어요.',4000);return;}if(file.size>150e6){setStatus('파일이 너무 큽니다 (150MB까지).',4000);return;}
  try{setStatus('시공계획서를 암호화해서 저장하는 중…');const buf=await file.arrayBuffer();const doc=await pdfjsLib.getDocument({data:buf.slice(0),isEvalSupported:false,cMapUrl:'lib/cmaps/',cMapPacked:true}).promise;
    const path=`시공계획서/${TODAY}_${uid()}`;await Sec.writeBlob(path,new Blob([buf],{type:'application/pdf'}));const old=planDoc();
    const pd={path,name:String(file.name).slice(0,120),size:file.size,pages:doc.numPages,savedAt:new Date().toISOString(),page:Math.min(doc.numPages,old?.page||13)};
    const c={...S.cfg,planDoc:pd};if(await save(()=>Sec.writeJSON(P.cfg,c),'시공계획서를 저장했습니다.')){S.cfg=c;PD.doc=null;PD.pdf=null;if(old&&old.path!==path)Sec.remove?.(old.path).catch(()=>{});}
    refresh();}catch(e){setStatus('PDF를 열지 못했어요: '+e.message,6000);}}
async function planPdf(){const d=planDoc();if(!d)return null;if(PD.doc===d.path&&PD.pdf)return PD.pdf;const b=await Sec.readBlob(d.path,'application/pdf');if(!b)throw new Error('저장 폴더에서 시공계획서를 찾지 못했습니다.');
  PD.pdf=await pdfjsLib.getDocument({data:await b.arrayBuffer(),isEvalSupported:false,cMapUrl:'lib/cmaps/',cMapPacked:true}).promise;PD.doc=d.path;return PD.pdf;}
async function renderPlanPage(cv,n){const pdf=await planPdf();const pg=await pdf.getPage(n),v1=pg.getViewport({scale:1}),sc=Math.min(2,1400/v1.width),vp=pg.getViewport({scale:sc});
  cv.width=vp.width|0;cv.height=vp.height|0;const ctx=cv.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);await pg.render({canvasContext:ctx,viewport:vp}).promise;}
/* 쪽 글자 → 줄 (같은 높이끼리 묶고 칸은 탭으로) */
async function pageLines(n){const pdf=await planPdf();const pg=await pdf.getPage(n);const tc=await pg.getTextContent();const rows=[];
  for(const it of tc.items){const t=(it.str||'').trim();if(!t)continue;const y=it.transform[5],x=it.transform[4];let r=rows.find(r=>Math.abs(r.y-y)<3);if(!r){r={y,items:[]};rows.push(r);}r.items.push({x,t});}
  return rows.sort((a,b)=>b.y-a.y).map(r=>r.items.sort((a,b)=>a.x-b.x).map(i=>i.t));}
function planFromLines(lines,baseYear){const ymOf=t=>{let m=t.match(/^(20\d\d)[-./년\s]*(\d{1,2})월?$/);if(m)return`${m[1]}-${pad(+m[2])}`;m=t.match(/^'?(\d\d)[./년]\s*(\d{1,2})월?$/);if(m)return`20${m[1]}-${pad(+m[2])}`;return null;};
  // 1) 한 줄 = 한 달
  const r1=parseMPlan(lines.map(l=>l.map(t=>ymOf(t)||t).join('\t')).join('\n'));if(Object.keys(r1.rows).length>=3)return r1.rows;
  // 2) 가로 표: 월이 머리줄에 나란히
  let head=null;for(const l of lines){const ms=l.map(ymOf).filter(Boolean);if(ms.length>=3){head=ms;break;}}
  if(!head){for(const l of lines){const ms=l.map(t=>{const m=t.match(/^(\d{1,2})월$/);return m?+m[1]:null;}).filter(v=>v);if(ms.length>=3&&baseYear){let y=baseYear,prev=0;head=ms.map(m=>{if(m<prev)y++;prev=m;return`${y}-${pad(m)}`;});break;}}}
  if(!head)return{};const out={};head.forEach(m=>out[m]={cm:0,mm:0,em:0,mw:0,ew:0,days:25});let hit=0;
  for(const l of lines){const lab=l.filter(t=>!/^[\d.,]+$/.test(t)).join(''),nums=l.filter(t=>/^[\d.,]+$/.test(t)).map(t=>Number(t.replace(/,/g,'')));if(nums.length<head.length)continue;
    const k=/공통/.test(lab)?'cm':/(기계.*관리|관리.*기계)/.test(lab)?'mm':/(전기.*관리|관리.*전기)/.test(lab)?'em':/기계/.test(lab)?'mw':/전기/.test(lab)?'ew':/근무/.test(lab)?'days':null;if(!k)continue;hit++;
    head.forEach((m,i)=>out[m][k]=Math.round(nums[nums.length-head.length+i])||0);}
  return hit?out:{};}
/* 그림으로 된 인원투입 계획표 읽기 — 가로 막대(회색=공통관리, 파랑=기계관리, 초록=전기관리) + 세로 쌓은 막대(파랑=기계 작업, 초록=전기 작업)의 길이를 재서 인원으로 환산 */
async function pageCanvas(n,w=2000){const pdf=await planPdf();const pg=await pdf.getPage(n),v1=pg.getViewport({scale:1}),vp=pg.getViewport({scale:w/v1.width});
  const cv=document.createElement('canvas');cv.width=vp.width|0;cv.height=vp.height|0;const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,cv.width,cv.height);await pg.render({canvasContext:ctx,viewport:vp}).promise;return cv;}
function chartPlan(cv,nHint){const W=cv.width,H=cv.height,d=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data,C=new Uint8Array(W*H);
  for(let i=0,p=0;i<W*H;i++,p+=4){const r=d[p],g=d[p+1],b=d[p+2];C[i]=(b-r>80&&b-g>40)?1:(g-r>40&&g-b>20&&g>110)?2:(Math.abs(r-g)<14&&Math.abs(g-b)<18&&r>70&&r<150)?3:0;}
  const gap=Math.max(2,Math.round(W/700)),med=a=>{const s=[...a].sort((x,y)=>x-y);return s.length?s[s.length>>1]:0;};
  // 1) 가로 막대(관리 상주)
  const bands=[],open={};
  for(let y=0;y<H;y++){const best={};let c0=0,s=0,e=0,lg=0;
    const close=()=>{if(c0&&(!best[c0]||e-s>best[c0][1]-best[c0][0]))best[c0]=[s,e];};
    for(let x=0;x<W;x++){const c=C[y*W+x];if(c&&c===c0&&x-e<=gap){e=x;}else if(c){close();c0=c;s=e=x;}}close();
    for(const c of [1,2,3]){const r=best[c],ok=r&&r[1]-r[0]>W*.25&&r[1]-r[0]<W*.8;
      if(ok){if(open[c]&&open[c].y1===y-1){open[c].y1=y;open[c].xs.push(r);}else{open[c]={c,y0:y,y1:y,xs:[r]};bands.push(open[c]);}}}}
  const hb=bands.filter(b=>b.y1-b.y0>=W*.002&&b.y1-b.y0<=W*.03).map(b=>({c:b.c,y0:b.y0,y1:b.y1,x0:med(b.xs.map(r=>r[0])),x1:med(b.xs.map(r=>r[1]))}));
  if(!hb.length)return null;
  const X0=Math.min(...hb.map(b=>b.x0)),X1=Math.max(...hb.map(b=>b.x1)),Y=Math.max(...hb.map(b=>b.y1))+Math.round(W*.012);
  // 2) 세로 막대 위치 → 한 달 칸 너비
  const cnt=new Int32Array(W);for(let x=Math.max(0,X0-20);x<Math.min(W,X1+20);x++){let k=0;for(let y=Y;y<H;y++){const c=C[y*W+x];if(c===1||c===2)k++;}cnt[x]=k;}
  const vb=[];let s=-1;for(let x=0;x<=W;x++){const on=x<W&&cnt[x]>W*.007;if(on&&s<0)s=x;if(!on&&s>=0){if(x-s>W*.006)vb.push((s+x-1)/2);s=-1;}}
  if(vb.length<3)return null;
  const p=med(vb.slice(1).map((v,i)=>v-vb[i]).filter(v=>v>W*.008)),nf=(X1-X0)/p,N=nHint&&Math.abs(nHint-nf)<1.6?nHint:Math.round(nf+.25);if(!(N>=2&&N<=72))return null;
  const off=med(vb.map(cx=>{const i=Math.round((cx-X0)/p-.5);return cx-(X0+p*(i+.5));}));
  // 3) 달마다 막대 길이
  const seg=cx=>{cx=Math.round(cx);let y=Y;while(y<H&&!(C[y*W+cx]===1||C[y*W+cx]===2))y++;if(y>=H)return null;const top=y;let nb=0,ng=0,g=0,bot=y;
    for(;y<H;y++){const c=C[y*W+cx];if(c===1||c===2){g=0;bot=y;if(c===1)nb++;else ng++;}else if(++g>gap+1)break;}return{top,bot,nb,ng};};
  const cols=[...Array(N)].map((_,i)=>{const cx=X0+p*(i+.5)+off;return{cx,s:seg(cx)};});
  const base=med(cols.filter(c=>c.s).map(c=>c.s.bot));
  cols.forEach(c=>{if(c.s&&Math.abs(c.s.bot-base)>W*.01)c.s=null;});
  const hs=cols.flatMap(c=>c.s?[c.s.nb,c.s.ng]:[]).filter(v=>v>2);if(!hs.length)return null;
  let unit=0;const mn=Math.min(...hs);for(let k=mn*1.15;k>=Math.max(mn/4,2);k-=.05){if(hs.every(h=>Math.round(h/k)>=1&&Math.abs(h/k-Math.round(h/k))<.3)){unit=k;break;}}
  if(!unit)return null;
  const cover=(c,cx)=>hb.filter(b=>b.c===c&&cx>=b.x0-gap&&cx<=b.x1+gap).length;
  return cols.map(({cx,s})=>({cm:cover(3,cx),mm:cover(1,cx),em:cover(2,cx),mw:s&&s.nb>2?Math.round(s.nb/unit):0,ew:s&&s.ng>2?Math.round(s.ng/unit):0}));}
/* 한 가지 색 세로 막대그래프(월별 일일 인원) 읽기: 가장 많이 쓰인 막대 색 → 막대마다 높이, 왼쪽 눈금 숫자(글자 읽기)로 높이를 인원으로 환산 */
async function barPlan(cv){const W=cv.width,H=cv.height,d=cv.getContext('2d',{willReadFrequently:true}).getImageData(0,0,W,H).data;
  const hue=(r,g,b)=>{const mx=Math.max(r,g,b),mn=Math.min(r,g,b);if(mx-mn<45||mx>240)return -1;const c=mx-mn;let h=mx===r?((g-b)/c)%6:mx===g?(b-r)/c+2:(r-g)/c+4;return Math.round(((h*60)+360)%360/15);};
  const hist=new Int32Array(24);for(let p=0;p<d.length;p+=16){const k=hue(d[p],d[p+1],d[p+2]);if(k>=0)hist[k]++;}
  const hb=hist.indexOf(Math.max(...hist));if(hist[hb]<W*H/16*.002)return null;
  const M=new Uint8Array(W*H);for(let i=0,p=0;i<W*H;i++,p+=4){const k=hue(d[p],d[p+1],d[p+2]);M[i]=k>=0&&Math.min(Math.abs(k-hb),24-Math.abs(k-hb))<=1?1:0;}
  const cnt=new Int32Array(W);for(let x=0;x<W;x++){let k=0;for(let y=0;y<H;y++)k+=M[y*W+x];cnt[x]=k;}
  const runs=[];let s0=-1;for(let x=0;x<=W;x++){const on=x<W&&cnt[x]>H*.004;if(on&&s0<0)s0=x;if(!on&&s0>=0){if(x-s0>W*.004)runs.push([s0,x-1]);s0=-1;}}
  if(runs.length<3)return null;
  const med=a=>{const t=[...a].sort((x,y)=>x-y);return t[t.length>>1];};
  // 막대 = 그 줄에서 가장 긴 연속 구간(아래 표의 같은 색 글자는 빼고)
  let bars=runs.map(([a,b])=>{const cx=(a+b)>>1;let top=-1,bot=-1,st=-1;for(let y=0;y<=H;y++){const on=y<H&&M[y*W+cx];if(on&&st<0)st=y;if(!on&&st>=0){if(y-1-st>bot-top){top=st;bot=y-1;}st=-1;}}return{a,b,cx,top,bot,w:b-a};});
  let base=med(bars.map(b=>b.bot));
  // 2차: 밑선에서 위로 곧게 이어진 색만 셈 → 막대 아래 표의 같은 색 글자가 막대 사이를 이어 붙이지 않게
  const up=x=>{let y=-1;for(let k=-3;k<=3;k++){const yy=base+k;if(yy>=0&&yy<H&&M[yy*W+x])y=yy;}if(y<0)return 0;let n=0;while(y-n>=0&&M[(y-n)*W+x])n++;return n;};
  runs.length=0;s0=-1;for(let x=0;x<=W;x++){const on=x<W&&up(x)>2;if(on&&s0<0)s0=x;if(!on&&s0>=0){if(x-s0>W*.004)runs.push([s0,x-1]);s0=-1;}}
  if(runs.length<3)return null;
  bars.length=0;for(const [a,b] of runs){const cx=(a+b)>>1,n=Math.max(up(cx),up(cx-1),up(cx+1));let bot=base;for(let k=3;k>=-3;k--)if(base+k<H&&base+k>=0&&M[(base+k)*W+cx]){bot=base+k;break;}bars.push({a,b,cx,top:bot-n+1,bot,w:b-a});}
  const bw=med(bars.map(b=>b.w));base=med(bars.map(b=>b.bot));
  const B=bars.filter(b=>Math.abs(b.w-bw)<=bw*.4&&Math.abs(b.bot-base)<=Math.max(3,H*.004));if(B.length<3)return null;
  const pitch=med(B.slice(1).map((b,i)=>b.cx-B[i].cx));if(!(pitch>bw))return null;
  // 눈금 숫자: 첫 막대 왼쪽 띠를 글자 읽기
  const x1=Math.max(0,B[0].a-pitch*.3|0),x0=Math.max(0,x1-Math.round(W*.08)),yT=Math.max(0,Math.min(...B.map(b=>b.top))-Math.round(H*.06)),yB=Math.min(H,base+Math.round(H*.02));
  const strip=document.createElement('canvas');strip.width=(x1-x0)*2;strip.height=(yB-yT)*2;const sc=strip.getContext('2d');sc.fillStyle='#fff';sc.fillRect(0,0,strip.width,strip.height);sc.drawImage(cv,x0,yT,x1-x0,yB-yT,0,0,strip.width,strip.height);
  const w=await ocrWorker();let pts=[];try{await w.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:'0123456789'});
    const {data}=await w.recognize(strip,{},{blocks:true});
    for(const bl of data.blocks||[])for(const pa of bl.paragraphs||[])for(const ln of pa.lines||[])for(const wd of ln.words||[]){const t=(wd.text||'').trim();if(/^\d{1,4}$/.test(t))pts.push({v:+t,y:yT+(wd.bbox.y0+wd.bbox.y1)/4});}}finally{await w.terminate();}
  // 값 = k × (밑선 - y): 눈금마다 k를 구해 가운데 값(잘못 읽은 숫자 하나는 무시)
  const ks=pts.filter(q=>q.v>0&&base-q.y>4).map(q=>q.v/(base-q.y));if(ks.length<2)return null;const k=med(ks);
  const okN=ks.filter(x=>Math.abs(x-k)/k<.08).length;if(okN<2)return null;
  const N=Math.round((B[B.length-1].cx-B[0].cx)/pitch)+1;if(N<2||N>96)return null;
  const vals=[...Array(N)].map((_,i)=>{const cx=B[0].cx+i*pitch,b=B.find(z=>Math.abs(z.cx-cx)<pitch*.4);return b?Math.max(0,Math.round((base-b.top)*k)):0;});
  return vals;}
/* 첫 달 · 근무일수: 그림 글자 읽기(OCR) */
async function chartMeta(cv){const w=await ocrWorker();try{const {data}=await w.recognize(cv);const t=(data.text||'').replace(/\s+/g,' ');
    const m=t.match(/(20\d\d)\s*[.\-년]\s*(\d{1,2})\s*\.?\s*월?\s*[~∼～\-]\s*(20\d\d)\s*[.\-년]\s*(\d{1,2})/),dd=t.match(/근무\s*일\s*수?\s*(\d{2})/)||t.match(/월\s*(\d{2})\s*일\s*기준/);
    const all=[...t.matchAll(/(20\d\d)\s*[.\-년]\s*(\d{1,2})(?!\d)/g)].map(x=>`${x[1]}-${pad(+x[2])}`).filter(v=>+v.slice(5)>=1&&+v.slice(5)<=12).sort(),st0=all[0]||null;
    return{text:t,start:m&&+m[2]>=1&&+m[2]<=12?`${m[1]}-${pad(+m[2])}`:st0,end:m&&+m[4]>=1&&+m[4]<=12?`${m[3]}-${pad(+m[4])}`:null,days:dd&&+dd[1]>=15&&+dd[1]<=31?+dd[1]:null};}
  finally{w.terminate();}}
function planDocCard(){const d=planDoc();
  const fi=h('input',{type:'file',accept:'application/pdf,.pdf',hidden:true,onchange:e=>{const f=e.target.files[0];e.target.value='';savePlanDoc(f);}});
  const card=h('div',{class:'card'},h('h3',null,h('span',null,'시공계획서 '),h('span',{class:'chip c-info',text:curSub().name})),fi);
  if(!d){card.append(h('div',{class:'hint',text:'시공계획서 PDF를 넣어 두면 저장 폴더에 암호화해서 보관하고, 인원 투입 계획 쪽을 옆에 띄워 놓고 아래 [구분별 월 투입 계획]에 계획 수량을 넣을 수 있어요. 계획표가 글자로 된 PDF면 자동으로 읽어 옵니다.'}),
    h('div',{class:'row2'},h('button',{class:'primary',onclick:()=>fi.click()},'시공계획서 PDF 넣기')));return card;}
  const pgIn=h('input',{type:'number',min:1,max:d.pages,value:d.page||1,style:'width:72px','aria-label':'쪽'});
  const cv=h('canvas',{class:'pdpage'}),msg=h('div',{class:'hint2'});
  const show=async()=>{const n=Math.min(d.pages,Math.max(1,Number(pgIn.value)||1));pgIn.value=n;msg.textContent='쪽을 그리는 중…';try{await renderPlanPage(cv,n);cv.dataset.drawn='1';msg.textContent=`${n} / ${d.pages}쪽`;
      if(n!==d.page){const c={...S.cfg,planDoc:{...d,page:n}};Sec.writeJSON(P.cfg,c).then(()=>{S.cfg=c;}).catch(()=>{});d.page=n;}}catch(e){msg.textContent=e.message;}};
  const read=async()=>{const n=Number(pgIn.value)||1;msg.textContent='글자를 읽는 중…';try{const lines=await pageLines(n);const by=Number((S.cfg.start||'').slice(0,4))||Number(TODAY.slice(0,4));
      const rows=planFromLines(lines,by),ks=Object.keys(rows).sort();
      if(ks.length){fill(rows);msg.textContent=`${n}쪽 글자 표에서 ${ks.length}개월(${ks[0]} ~ ${ks[ks.length-1]})을 읽었어요. 아래 칸에서 확인하고 [저장]을 누르세요.`;return;}
      msg.textContent='그림으로 된 표를 읽는 중… (10~30초)';const pc=await pageCanvas(n);let meta={};try{meta=await chartMeta(pc);}catch(e){}
      if(oneD()){const vals=await barPlan(pc).catch(e=>{console.error(e);return null;});
        if(vals){// 근무일: 계획서 표의 연인원 숫자(176 · 2,156 …)가 그대로 나오는 일수를 고름 (글자 읽기 숫자보다 확실)
          const nums=new Set(((meta.text||'').replace(/(\d),(\d{3})/g,'$1$2').match(/\d{3,6}/g)||[]).map(Number)),sum=vals.reduce((a,b)=>a+b,0);let D0=meta.days||22,bh=2;   // 표 숫자 2개 이상(또는 합계)이 맞을 때만 바꿈
          const pre=[0];vals.forEach(v=>pre.push(pre[pre.length-1]+v));
          for(let dd=18;dd<=31;dd++){const got=new Set();for(let i=0;i<vals.length;i++)for(let j=i+1;j<=vals.length;j++){const x=(pre[j]-pre[i])*dd;if(x>=100&&nums.has(x))got.add(x);}let hit=got.size;if(nums.has(sum*dd))hit+=3;if(hit>bh){bh=hit;D0=dd;}}
          const ta=$('dpTa'),D=D0,st=meta.start||Object.keys(S.cfg.mplan?.rows||{}).sort()[0]||(S.cfg.start||TODAY).slice(0,7),rows={};vals.forEach((v,i)=>rows[ymAdd(st,i)]={cm:0,mm:0,em:0,mw:v,ew:0,days:D});
          const dIn=$('dpDays');if(dIn)dIn.value=D;if(ta){ta.value=dailyText(rows,D);ta.dispatchEvent(new Event('input'));ta.scrollIntoView({block:'center'});}
          msg.textContent=`${n}쪽 막대그래프에서 ${vals.length}개월(${st} ~ ${ymAdd(st,vals.length-1)})을 읽었어요 · 최대 ${Math.max(...vals)}명 · 월 ${D}일 기준. `+(meta.start?'':'⚠ 그래프에서 첫 달을 찾지 못했어요. 첫 줄의 달이 맞는지 확인해 주세요. ')+'아래 표의 연인원이 계획서와 같은지 확인하고 [저장]을 누르세요.';return;}}
      const nH=meta.start&&meta.end&&meta.end>=meta.start?(+meta.end.slice(0,4)-+meta.start.slice(0,4))*12+(+meta.end.slice(5)-+meta.start.slice(5))+1:0,cols=chartPlan(pc,nH);
      if(!cols){msg.textContent=`${n}쪽에서 인원 막대그래프를 찾지 못했어요. 보면서 아래 칸에 옮겨 적어 주세요.`;return;}
      const first=Object.keys(S.cfg.mplan?.rows||{}).sort()[0],st=meta.start||first||(S.cfg.start||TODAY).slice(0,7),days=meta.days||25;
      CH={cols,days,n,end:meta.end,found:!!meta.start};stIn.value=st;fillChart();}catch(e){msg.textContent=e.message;}};
  let CH=null;const stIn=h('input',{type:'month','aria-label':'첫 달',onchange:()=>CH&&fillChart()});
  const fill=rows=>{const ks=Object.keys(rows).sort();const ta=$('mplanTa');if(ta){ta.value=ks.map(k=>{const r=rows[k];return [k,r.cm,r.mm,r.em,r.mw,r.ew,r.days||25].join('\t');}).join('\n');ta.dispatchEvent(new Event('planfill'));ta.scrollIntoView({block:'center'});}};
  const fillChart=()=>{const st=stIn.value;if(!/^\d{4}-\d\d$/.test(st))return;const rows={};CH.cols.forEach((c,i)=>rows[ymAdd(st,i)]={...c,days:CH.days});fill(rows);stIn.parentNode.hidden=false;
    const last=ymAdd(st,CH.cols.length-1),tot=CH.cols.map(c=>c.cm+c.mm+c.em+c.mw+c.ew),md=tot.reduce((a,b)=>a+b,0)*CH.days;
    msg.textContent=`${CH.n}쪽 그래프에서 ${CH.cols.length}개월(${st} ~ ${last})을 읽었어요 · 최대 ${Math.max(...tot)}명 · 누계 ${md.toLocaleString()} M/D (월 ${CH.days}일). `+
      (CH.found?(CH.end&&CH.end!==last?`⚠ 계획서 기간 끝(${CH.end})과 달라요. `:''):'⚠ 첫 달을 찾지 못했어요. 옆 칸에서 첫 달을 맞춰 주세요. ')+'계획서 표의 총투입·누적 공수와 같은지 확인하고 [저장]을 누르세요.';};
  const del=h('button',{class:'danger'},'빼기');armed(del,'빼기','한 번 더 누르면 뺍니다',async()=>{const c={...S.cfg};delete c.planDoc;if(await save(()=>Sec.writeJSON(P.cfg,c),'시공계획서를 뺐습니다.')){S.cfg=c;Sec.remove?.(d.path).catch(()=>{});PD.doc=null;PD.pdf=null;}refresh();});
  const det=h('details',{class:'pdview',ontoggle:e=>{if(e.target.open&&!cv.dataset.drawn)show();}},h('summary',null,h('span',{class:'pvo',text:'▸ 인원 투입 계획 쪽 펼치기'}),h('span',{class:'pvc',text:'▾ 접기'})),
    h('div',{class:'row2',style:'align-items:center'},h('button',{onclick:()=>{pgIn.value=Math.max(1,(Number(pgIn.value)||1)-1);show();}},'◀'),pgIn,h('button',{onclick:()=>{pgIn.value=Math.min(d.pages,(Number(pgIn.value)||1)+1);show();}},'▶'),h('button',{onclick:show},'이 쪽 보기'),h('button',{class:'primary',onclick:read},'이 쪽에서 계획 읽기')),msg,h('label',{class:'pdfirst',hidden:true},'첫 달 ',stIn),cv);
  card.append(h('div',{class:'pdfile'},h('span',{class:'pdic'},icon('i-pdf')),h('div',{class:'pdmeta'},h('b',{title:d.name,text:d.name}),h('small',{class:'num',text:`${d.pages}쪽 · ${(d.size/1048576).toFixed(1)}MB · ${d.savedAt.slice(0,10)} 저장`})),
      h('div',{class:'pdbtns'},h('button',{onclick:()=>openOriginal(d.path)},'PDF 열기'),h('button',{onclick:()=>fi.click()},'다른 파일로 바꾸기'),del)),det);
  return card;}
/* 구분별 월 투입 계획 입력 (엑셀 [투입계획] 시트를 복사해 붙여 넣기 · CSV) */
function parseMPlan(text){const rows={};let co='';
  for(const line of String(text||'').split(/\r?\n/)){const c=line.split(/\t|,/).map(s=>s.trim().replace(/^"|"$/g,''));let mi=-1,ym='';
    for(let i=0;i<c.length;i++){const m=c[i].match(/^(20\d\d)[-./년 ]\s*(\d{1,2})/);if(m){mi=i;ym=`${m[1]}-${pad(Number(m[2]))}`;break;}}
    if(mi<0||Number(ym.slice(5))<1||Number(ym.slice(5))>12)continue;if(mi>0&&!co&&c[0]&&!/^\d/.test(c[0]))co=c[0];
    const n=c.slice(mi+1).filter(x=>x!=='').map(x=>Number(x.replace(/[^\d.]/g,''))).filter(x=>!isNaN(x));if(n.length<5)continue;
    const [cm,mm,em,mw,ew]=n.map(v=>Math.max(0,Math.round(v)));const s5=cm+mm+em+mw+ew;let days=25;
    if(n.length>=7)days=n[6];else if(n.length===6&&n[5]!==s5)days=n[5];days=Math.min(31,Math.max(1,Math.round(days)||25));
    rows[ym]={cm,mm,em,mw,ew,days};}
  return{rows,company:co};}
/* 한 공종 업체(기계 등)의 투입 계획: 월(또는 기간)마다 '일일 인원'만 — 연인원 = 일일 인원 × 월 근무일(기본 22일) */
function parseDaily(text,D){const rows={};const ymRe=/(20\d\d)\s*[-./년]\s*(\d{1,2})\s*월?/g;
  for(const line of String(text||'').split(/\r?\n/)){const ms=[...line.matchAll(ymRe)].map(m=>`${m[1]}-${pad(+m[2])}`).filter(m=>+m.slice(5)>=1&&+m.slice(5)<=12);if(!ms.length)continue;
    const nums=(line.replace(ymRe,' ').match(/\d+(\.\d+)?/g)||[]).map(Number);if(!nums.length)continue;
    const n=Math.max(0,Math.round(nums[0])),dd=Math.min(31,Math.max(1,Math.round(nums[1]||D)||D));
    const a=ms[0],b=ms.length>1?ms[ms.length-1]:a;for(let m=a,k=0;m<=b&&k<240;m=ymAdd(m,1),k++)rows[m]={cm:0,mm:0,em:0,mw:n,ew:0,days:dd};}
  return rows;}
const dailyOf=x=>x?x.cm+x.mm+x.em+x.mw+x.ew:0;
function dailyText(rows,D){const ks=Object.keys(rows).sort(),out=[];for(let i=0;i<ks.length;){let j=i;const v=dailyOf(rows[ks[i]]),dd=rows[ks[i]].days;
    while(j+1<ks.length&&ks[j+1]===ymAdd(ks[j],1)&&dailyOf(rows[ks[j+1]])===v&&rows[ks[j+1]].days===dd)j++;
    out.push(`${ks[i]}${j>i?'~'+ks[j]:''}\t${v}${dd!==D?'\t'+dd:''}`);i=j+1;}return out.join('\n');}
function dailyPlanCard(){const mp=MP(),ks0=Object.keys(mp.rows).sort();let D=ks0.length?(mp.rows[ks0[0]].days||22):22,rows={...mp.rows};
  const ta=h('textarea',{id:'dpTa',rows:8,style:'width:100%;font-family:var(--mono);font-size:12.5px',placeholder:'월(또는 기간)  일일 인원  [근무일]\n2026-09~2027-04  2\n2027-05~2027-06  5\n2027-07  11\n…'});ta.value=dailyText(rows,D);
  const dIn=h('input',{type:'number',id:'dpDays',min:1,max:31,value:D,style:'width:64px','aria-label':'월 근무일'});
  const info=h('div',{class:'dpinfo'});
  const apply=()=>{D=Math.min(31,Math.max(1,Math.round(+dIn.value)||22));rows=parseDaily(ta.value,D);const ks=Object.keys(rows).sort();info.replaceChildren();
    if(!ks.length){info.append(h('div',{class:'hint2',text:'아직 계획이 없습니다. 위 칸에 월과 일일 인원을 적어 주세요.'}));return;}
    const md=m=>dailyOf(rows[m])*rows[m].days,tot=ks.reduce((a,m)=>a+md(m),0),mx=Math.max(...ks.map(m=>dailyOf(rows[m])));
    info.append(h('div',{class:'hint2',text:`${ks.length}개월 (${ks[0]} ~ ${ks[ks.length-1]}) · 최대 ${mx}명 · 연인원 ${fmt(tot)} 인·일`}));
    const nz=ks.filter(m=>dailyOf(rows[m])>0),gap=ks.filter(m=>!dailyOf(rows[m])&&m>nz[0]&&m<nz[nz.length-1]);
    if(gap.length)info.append(h('div',{class:'p-warn',text:`⚠ 공사 기간 중간에 계획 0명인 달이 ${gap.length}개 있습니다 (${dailyText(Object.fromEntries(gap.map(m=>[m,rows[m]])),D).split('\n').map(l=>l.split(/\s+/)[0]).join(', ')}). 실제로 쉬는 달이 아니라면 잘못 읽힌 값입니다 — 위 칸에서 인원을 고치고 [저장]을 누르거나, 시공계획서를 다시 불러와 주세요.`}));
    info.append(h('div',{class:'dpchart'},barSvg(ks.map(m=>String(+m.slice(5))),[{color:'#2e8b67',vals:ks.map(m=>dailyOf(rows[m]))}],Math.max(420,ks.length*22),200)));
    const ys=[...new Set(ks.map(m=>m.slice(0,4)))],t=h('table',{class:'form sm'});
    const rng=y=>{const ms=ks.filter(m=>m.startsWith(y));return `${y}.${ms[0].slice(5)}–${ms[ms.length-1].slice(5)}`;},dr=ms=>{const v=ms.map(m=>dailyOf(rows[m])),b=v[v.length-1],lo=Math.min(...v),hi=Math.max(...v);return lo===hi?`${lo}명`:b>=v[0]?`${lo}–${hi}명`:`${hi}–${b}명`;};   // 늘어나는 해는 최소–최대, 줄어드는 해는 최대–마지막
    t.append(h('thead',null,h('tr',null,h('th',{text:'기간'}),...ys.map(y=>h('th',{text:rng(y)})),h('th',{text:'전체'}))),
      h('tbody',null,h('tr',null,h('td',{text:'일일 계획'}),...ys.map(y=>h('td',{class:'num',text:dr(ks.filter(m=>m.startsWith(y)))})),h('td',{class:'num',text:`최대 ${mx}명`})),
        h('tr',null,h('td',{text:'연인원 (인·일)'}),...ys.map(y=>h('td',{class:'num',text:fmt(ks.filter(m=>m.startsWith(y)).reduce((a,m)=>a+md(m),0))})),h('td',{class:'num',text:fmt(tot)}))));
    info.append(h('div',{class:'scroll'},t));};
  ta.oninput=apply;dIn.oninput=apply;apply();
  const saveBtn=h('button',{class:'primary',onclick:async()=>{apply();const company=curSub().name,pre=mp.pre;
    const procs=procList().map(p=>({...p,monthly:{...(p.monthly||{})}}));const nm=companyNames().find(c=>normCoName(c)===normCoName(company))||company;
    let pr=procs.find(p=>normCoName(p.company)===normCoName(company));if(pr)pr.company=nm;if(!pr){pr={proc:pre,company:nm,total:0,monthly:{}};procs.push(pr);}
    pr.monthly={};for(const [m,x] of Object.entries(rows))pr.monthly[m]=dailyOf(x)*x.days;pr.total=Object.values(pr.monthly).reduce((a,b)=>a+b,0);
    const c={...S.cfg,mplan:{company,pre,rows,daily:true},procs};delete c.coPlan;if(await save(()=>Sec.writeJSON(P.cfg,c),'월별 일일 인원 계획을 저장했습니다.'))S.cfg=c;refresh();}},'저장');
  return h('div',{class:'card'},h('h3',null,h('span',null,'월별 일일 인원 계획'),h('span',{class:'chip c-info',text:curSub().name})),
    h('div',{class:'hint',text:'시공계획서의 월별 일일 인원을 적으면 연인원(= 일일 인원 × 월 근무일)을 자동 계산해 기계-1 · 기계-2 · 기계-5의 계획 · 투입률과 홈 그래프에 씁니다. 같은 인원이 이어지는 달은 「2026-09~2027-04  2」처럼 한 줄로, 근무일이 다른 달만 세 번째 칸에 적으면 됩니다.'}),
    h('div',{class:'row2',style:'align-items:center'},h('label',{class:'f'},'월 근무일 (기본)',h('span',{style:'display:flex;gap:4px;align-items:center'},dIn,'일'))),ta,info,h('div',{class:'row2'},saveBtn));}
function mplanCard(){if(oneD())return dailyPlanCard();const mp=MP();let cur={company:mp.company,pre:mp.pre,rows:{...mp.rows}};
  const ta=h('textarea',{id:'mplanTa',rows:6,placeholder:'엑셀 [투입계획] 시트에서 업체 · 월 · 공통관리 · 기계관리 · 전기관리 · 기계작업 · 전기작업 · (계) · 월 근무일 칸을 복사해 붙여 넣으세요.\n예) 2026-09  1  1  1  1  1  25',style:'width:100%;font-family:var(--mono);font-size:12px'});
  const ks=Object.keys(cur.rows).sort();ta.value=ks.map(k=>{const r=cur.rows[k];return [k,r.cm,r.mm,r.em,r.mw,r.ew,r.days].join('\t');}).join('\n');
  const info=h('div',{class:'hint2'});
  cur.company=curSub().name;const coIn=h('b',{text:cur.company,title:'업체는 위 [협력업체]에서 고릅니다'});
  const preIn=h('input',{type:'text',value:cur.pre,placeholder:'소방',style:'width:70px','aria-label':'공정 머리글',oninput:e=>{cur.pre=e.target.value;}});
  const apply=()=>{const r=parseMPlan(ta.value);cur.rows=r.rows;
    const k=Object.keys(r.rows).sort();let t={CM:0,MM:0,EM:0,MW:0,EW:0};for(const m of k){const x=r.rows[m];for(const q of MKEYS)t[q]+=x[q.toLowerCase()]*x.days;}
    info.textContent=k.length?`${k.length}개월 (${k[0]} ~ ${k[k.length-1]}) · 관리 ${fmt(t.CM+t.MM+t.EM)} · 작업 ${fmt(t.MW+t.EW)} · 합계 ${fmt(sumK(t,MKEYS))} M/D`:'계획 없음';};
  ta.oninput=apply;ta.addEventListener('planfill',apply);apply();
  const fi=h('input',{type:'file',accept:'.csv,.txt,text/csv,text/plain',hidden:true,onchange:async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;if(f.size>1e6){setStatus('파일이 너무 큽니다.');return;}ta.value=await f.text();apply();}});
  const saveBtn=h('button',{class:'primary',onclick:async()=>{apply();const company=(cur.company||'').trim().slice(0,40),pre=(cur.pre||'').trim().slice(0,10)||'소방';
    const mplan={company,pre,rows:cur.rows};
    // 홈 그래프 · 초과 경고용 월별 합계(M/D)도 같은 업체 줄에 맞춰 둠
    const procs=procList().map(p=>({...p,monthly:{...(p.monthly||{})}}));const nm=companyNames().find(c=>normCoName(c)===normCoName(company))||company;
    let pr=procs.find(p=>company&&normCoName(p.company)===normCoName(company));if(pr)pr.company=nm;
    if(!pr&&company){pr={proc:pre,company:nm,total:0,monthly:{}};procs.push(pr);}
    if(pr&&Object.keys(cur.rows).length){pr.monthly={};for(const [m,x] of Object.entries(cur.rows))pr.monthly[m]=(x.cm+x.mm+x.em+x.mw+x.ew)*x.days;pr.total=Object.values(pr.monthly).reduce((a,b)=>a+b,0);}
    const c={...S.cfg,mplan,procs};delete c.coPlan;if(await save(()=>Sec.writeJSON(P.cfg,c),'구분별 월 투입 계획을 저장했습니다.'))S.cfg=c;refresh();}},'저장');
  return h('div',{class:'card'},h('h3',null,h('span',null,'구분별 월 투입 계획'),h('span',{class:'chip c-info',text:curSub().name})),
    h('div',{class:'hint',text:'공통관리 · 기계관리 · 전기관리 · 기계작업 · 전기작업 인원과 월 근무일을 넣으면 기계-1 투입인원 현황, 기계-2 업체별 일별, 홈 그래프, 초과 경고에 쓰입니다. (M/D = 인원 × 근무일)'}),
    h('div',{class:'row2',style:'align-items:center'},h('label',{class:'f'},'업체',coIn),h('label',{class:'f'},'공정 머리글',preIn)),
    ta,info,h('div',{class:'row2'},h('button',{onclick:()=>fi.click()},'파일 불러오기 (CSV)'),saveBtn),fi);}
/* 작업내용 글자 정리 (판독 잡티 제거) */
const cleanWork=t=>String(t||'').replace(/[^가-힣A-Za-z0-9·/()\- ]/g,'').replace(/\s+/g,' ').trim().slice(0,40);
/* 마감 기한 → 남은 기한 */
/* 이슈 한 건 고치기 (목록 안에서 바로) */
/* ---------- 이슈 사진: 자동 축소 → 암호화 저장(이 기기 안에서만) ---------- */
async function shrinkImage(file,max=1600,q=0.82){
  if(file.size>25e6)throw new Error('사진이 너무 큽니다 (25MB 이하).');
  let bmp;try{bmp=await createImageBitmap(file);}catch(e){return{blob:file};}   // 디코드 못 하면(예: HEIC) 원본 보관
  const sc=Math.min(1,max/Math.max(bmp.width,bmp.height)),w=Math.round(bmp.width*sc),hh=Math.round(bmp.height*sc);
  const cv=document.createElement('canvas');cv.width=w;cv.height=hh;cv.getContext('2d').drawImage(bmp,0,0,w,hh);bmp.close&&bmp.close();
  const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',q));return{blob:blob||file};}
function thumbImg(path){const im=h('img',{class:'iethumb',alt:'이슈 사진',loading:'lazy',onclick:()=>viewPhoto(path)});
  Sec.readBlob(path,'image/jpeg').then(b=>{if(b)im.src=URL.createObjectURL(b);}).catch(()=>{im.alt='사진 열기 실패';});return im;}
function viewPhoto(path){Sec.readBlob(path,'image/jpeg').then(b=>{if(!b){setStatus('사진을 찾지 못했습니다.',4000);return;}
  const u=URL.createObjectURL(b),dlg=h('dialog',{class:'imgview'},h('img',{src:u}),h('button',{type:'button',class:'ghost',onclick:()=>dlg.close()},'닫기'));
  dlg.addEventListener('close',()=>{URL.revokeObjectURL(u);dlg.remove();});dlg.addEventListener('click',e=>{if(e.target===dlg)dlg.close();});
  document.body.append(dlg);dlg.showModal();}).catch(e=>setStatus(e.message||'사진을 열지 못했습니다.',4000));}
/* ---------- 관리대장(기계-6) A4 쪽 나누기 + 미결/완료 분리 ---------- */
function ledThead(isDone){const cols=isDone?[['No',30],['협력업체',72],['발생일',78],['구분',40],['내용',null],['마감 기한',80],['해결일',82]]:[['No',30],['협력업체',72],['발생일',78],['구분',40],['내용',null],['마감 기한',80],['남은 기한',64]];
  return h('thead',null,h('tr',null,...cols.map(([t,w])=>h('th',{text:t,style:w?`width:${w}px`:null}))));}
function ledRow(it,no,isDone){const di=dueInfo(it),nph=(it.photos||[]).length;
  return h('tr',null,h('td',{class:'c num',text:no}),h('td',{class:'c',text:issLabel(issCo(it))}),h('td',{class:'c num nw',text:it.date||''}),h('td',{class:'c',text:(LV[it.level]||LV.info)[0]}),
    h('td',null,it.text||'',nph?h('span',{class:'ledph',text:` 📷${nph}`}):null),h('td',{class:'c num nw',text:it.due?it.due:''}),
    isDone?h('td',{class:'c num nw',text:it.resolvedAt||''}):h('td',{class:'c nw'+(di&&di.d<0?' over':''),text:di?di.t:'기한 없음'}));}
function ledHeadEls(label,total,isDone,pageNo,pageTot){const c=S.cfg;
  return [docTitle('기계-6','이슈 · 특이사항 관리대장',`${TODAY} 기준`),
    h('table',{class:'form led-site'},h('tbody',null,h('tr',null,h('th',{text:'현장명',style:'width:84px'}),h('td',{text:c.site||''}),h('th',{text:'업체',style:'width:54px'}),h('td',{text:S.issCo?issLabel(S.issCo):'전체'}),h('th',{text:'작성일',style:'width:54px'}),h('td',{class:'num',style:'width:96px',text:TODAY})))),
    h('div',{class:'ledband '+(isDone?'done':'open')},h('b',{text:'■ '+label}),h('span',{text:`${total}건`+(pageTot>1?` · ${pageNo}/${pageTot}쪽`:'')}))];}
function ledPage(label,total,rows,isDone,pageNo,pageTot,startNo){const paper=h('div',{class:'paper'});paper.append(...ledHeadEls(label,total,isDone,pageNo,pageTot));
  if(!rows.length){paper.append(h('div',{class:'p-empty',text:isDone?'완료된 이슈가 없습니다.':'미결 이슈가 없습니다.'}));return paper;}
  paper.append(h('table',{class:'form issled'},ledThead(isDone),h('tbody',null,...rows.map((it,i)=>ledRow(it,startNo+i,isDone)))));return paper;}
function issLedgerPages(pages,label,items,isDone){
  if(!items.length){pages.push(ledPage(label,0,[],isDone,1,1,1));return;}
  const budget=1123-44,meas=h('div',{style:'position:absolute;left:-99999px;top:0;visibility:hidden;width:794px'});document.body.append(meas);
  const chunks=[];let i=0;
  while(i<items.length){const paper=h('div',{class:'paper'});paper.style.minHeight='0';paper.append(...ledHeadEls(label,items.length,isDone,0,0));
    const tb=h('tbody'),tbl=h('table',{class:'form issled'},ledThead(isDone),tb);paper.append(tbl);meas.append(paper);
    const start=i;while(i<items.length){const r=ledRow(items[i],i+1,isDone);tb.append(r);if(paper.offsetHeight>budget&&tb.children.length>1){tb.removeChild(r);break;}i++;}
    if(i===start)i++;chunks.push(items.slice(start,i));meas.removeChild(paper);}
  document.body.removeChild(meas);const tot=chunks.length;let no=1;
  chunks.forEach((ch,pi)=>{pages.push(ledPage(label,items.length,ch,isDone,pi+1,tot,no));no+=ch.length;});}
/* ---------- 사진대지(기계-6): 항목별 사진을 A4로 ---------- */
function photoImg(path){const im=h('img',{class:'phimg',alt:'사진',loading:'lazy',onclick:()=>viewPhoto(path)});
  Sec.readBlob(path,'image/jpeg').then(b=>{if(b)im.src=URL.createObjectURL(b);}).catch(()=>{im.alt='사진 열기 실패';});return im;}
function photoInfoTable(it){const c=S.cfg,st=it.resolved?('해결'+(it.resolvedAt?` (${it.resolvedAt})`:'')):'미결';
  return h('table',{class:'form led-site'},h('tbody',null,
    h('tr',null,h('th',{text:'현장명',style:'width:84px'}),h('td',{text:c.site||''}),h('th',{text:'협력업체',style:'width:68px'}),h('td',{text:issLabel(issCo(it))}),h('th',{text:'상태',style:'width:48px'}),h('td',{style:'width:150px',text:st})),
    h('tr',null,h('th',{text:'발생일'}),h('td',{class:'num',text:it.date||''}),h('th',{text:'구분'}),h('td',{text:(LV[it.level]||LV.info)[0]}),h('th',{text:'마감'}),h('td',{class:'num',text:it.due||''})),
    h('tr',null,h('th',{text:'내용'}),h('td',{colSpan:5,text:it.text||''}))));}
function photoSheets(box){
  const src=S.issues.filter(i=>(!S.issCo||issCo(i)===S.issCo)&&(i.photos||[]).length);
  if(!src.length){const p=h('div',{class:'paper'});p.append(docTitle('기계-6','현장 사진대지',`${TODAY} 기준`),h('div',{class:'p-empty',text:'사진이 첨부된 이슈가 없습니다. 이슈 [수정]에서 사진을 넣어 주세요.'}));box.append(h('div',{class:'paper-wrap'},p));return;}
  const cos=issueCos(),view=S.issView||'due',srt=view==='due'?issSort:(a,b)=>cos.indexOf(issCo(a))-cos.indexOf(issCo(b))||issSort(a,b);
  [...src].sort(srt).forEach(it=>{const phs=it.photos||[],PER=6,tot=Math.ceil(phs.length/PER);
    for(let i=0;i<phs.length;i+=PER){const part=phs.slice(i,i+PER),no=i/PER+1,p=h('div',{class:'paper'});
      p.append(docTitle('기계-6','현장 사진대지',`${TODAY} 기준`),photoInfoTable(it),
        h('div',{class:'ledband open'},h('b',{text:'■ 사진'}),h('span',{text:`${phs.length}장`+(tot>1?` · ${no}/${tot}쪽`:'')})),
        h('div',{class:'phgrid'},...part.map((ph,k)=>h('figure',{class:'phcell'},photoImg(ph.path),h('figcaption',{text:`사진 ${i+k+1}`})))));
      box.append(h('div',{class:'paper-wrap'},p));}});}
function issEditForm(it){const cos=[...new Set([...S.issues.map(i=>(i.company||'').trim()).filter(Boolean),...companyNames(),...subs().map(x=>x.name)])].sort((a,b)=>a.localeCompare(b,'ko'));
  const co=h('input',{type:'text',id:'ieC',list:'ieCL',maxLength:60,value:it.company||'',placeholder:'비우면 공통','aria-label':'협력업체'}),
    lv=h('select',{id:'ieL','aria-label':'구분'},...Object.entries(LV).map(([k,[t]])=>h('option',{value:k,text:t,selected:(it.level||'info')===k}))),
    tx=h('textarea',{id:'ieT',rows:3,maxLength:1000,value:it.text||'','aria-label':'내용'}),
    dt=h('input',{type:'date',id:'ieD',value:it.date||'','aria-label':'발생일'}),du=h('input',{type:'date',id:'ieDue',value:it.due||'','aria-label':'마감 기한'}),msg=h('span',{class:'hint2'}),
    rp=h('select',{id:'ieR','aria-label':'반복'},h('option',{value:'',text:'없음',selected:!it.rep}),h('option',{value:'M',text:'매달 (마감일 날짜)',selected:it.rep==='M'}));
  const done=()=>{S.issEdit='';refresh();};
  const commit=(mut,m)=>updIssues(xs=>xs.map(x=>{if(x.id!==it.id)return x;const y={...x,company:co.value.trim().slice(0,60),level:lv.value,text:tx.value.trim()||x.text,date:dt.value||x.date,due:du.value||''};if(rp.value==='M'){y.rep='M';y.repDay=+String(y.due).slice(8);}else{delete y.rep;delete y.repDay;}return mut?mut(y):y;}),m);
  const photos=Array.isArray(it.photos)?it.photos:[];
  const addPhotos=async files=>{const arr=[...files||[]].filter(f=>f&&(/^image\//.test(f.type)||/\.(png|jpe?g|webp|gif|bmp|heic|heif)$/i.test(f.name||'')));if(!arr.length)return;
    try{msg.textContent='사진을 넣는 중…';const added=[];for(const f of arr){const {blob}=await shrinkImage(f);const path=`이슈사진/${(it.date||TODAY).slice(0,4)}/${it.id}_${uid()}`;await Sec.writeBlob(path,blob);added.push({path,at:new Date().toISOString()});}
      commit(y=>({...y,photos:[...(y.photos||[]),...added]}),`사진 ${added.length}장을 넣었습니다.`);}
    catch(err){msg.textContent='사진을 넣지 못했습니다: '+(err.message||err);}};
  const onPaste=e=>{const imgs=[...(e.clipboardData&&e.clipboardData.items||[])].filter(x=>x.type&&x.type.indexOf('image/')===0).map(x=>x.getAsFile()).filter(Boolean);if(imgs.length){e.preventDefault();addPhotos(imgs);}};
  const fi=h('input',{type:'file',accept:'image/*',multiple:true,hidden:true,onchange:e=>{const fs=e.target.files;e.target.value='';addPhotos(fs);}});
  const pz=h('div',{class:'phpaste',tabIndex:0,title:'여기를 누르고 Ctrl+V 로 스크린샷을 붙여넣으세요'},'📋 스크린샷 붙여넣기 (Ctrl+V)');pz.addEventListener('paste',onPaste);
  const pwrap=h('div',{class:'iephotos'},...photos.map(ph=>h('div',{class:'iethumbw'},thumbImg(ph.path),
    (b=>{armed(b,'빼기','한 번 더',()=>{const pth=ph.path;commit(y=>({...y,photos:(y.photos||[]).filter(x=>x.path!==pth)}),'사진을 뺐습니다.');Sec.remove&&Sec.remove(pth).catch(()=>{});});return b;})(h('button',{type:'button',class:'ghost danger xmini',title:'사진 빼기'},'빼기')))),
    h('button',{type:'button',class:'ghost addph',onclick:()=>fi.click()},'📷 사진 추가'),pz,fi);
  const sv=async()=>{const t=tx.value.trim();if(!t){msg.textContent='내용을 적어 주세요.';tx.focus();return;}
    if(rp.value&&!du.value){msg.textContent='매달 반복은 마감 기한이 있어야 합니다.';du.focus();return;}
    S.issEdit='';await updIssues(xs=>xs.map(x=>{if(x.id!==it.id)return x;const y={...x,company:co.value.trim().slice(0,60),level:lv.value,text:t,date:dt.value||x.date,due:du.value||''};if(rp.value==='M'){y.rep='M';y.repDay=+y.due.slice(8);}else{delete y.rep;delete y.repDay;}return y;}),'이슈를 고쳤습니다.');};
  const del=h('button',{type:'button',class:'ghost'},'삭제');armed(del,'삭제','정말 삭제?',()=>{S.issEdit='';updIssues(xs=>xs.filter(x=>x.id!==it.id),'이슈를 삭제했습니다.');});
  tx.addEventListener('keydown',e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();sv();}else if(e.key==='Escape')done();});
  const li=h('li',{class:'iedit'},h('div',{class:'ieg'},h('label',null,'협력업체',co,h('datalist',{id:'ieCL'},...cos.map(v=>h('option',{value:v})))),h('label',null,'구분',lv),h('label',null,'발생일',dt),h('label',null,'마감 기한',du),h('label',null,'반복',rp)),
    h('label',null,'내용',tx),h('label',{class:'full'},`사진 (${photos.length})`,pwrap),h('div',{class:'iebt'},del,msg,h('span',{style:'flex:1'}),h('button',{type:'button',onclick:done},'취소'),h('button',{type:'button',class:'primary',onclick:sv},'저장')));
  li.addEventListener('paste',onPaste);return li;}
function dueInfo(it){if(!it.due)return null;if(it.resolved)return{t:'마감 '+md(it.due),c:'c-mute',d:null};const d=days(TODAY,it.due);
  return{d,t:d>0?`D-${d}`:d===0?'오늘 마감':`${-d}일 지남`,c:d<0?'c-bad':d<=3?'c-warn':'c-info'};}
const issSort=(a,b)=>(a.resolved-b.resolved)||((a.due||'9999')).localeCompare(b.due||'9999')||(b.date||'').localeCompare(a.date||'');
/* 이슈의 협력업체 — 비어 있으면 '공통' */
const issCo=i=>(i.company||'').trim()||'공통';
/* 매달 반복 할 일: 완료하면 다음 달 같은 날(그 달에 없으면 말일)로 새 할 일이 생기고, 체크를 풀면 그 새 할 일은 다시 지움 */
const repNext=(due,day)=>{const [y,m]=due.split('-').map(Number),t=new Date(y,m,1),n=new Date(t.getFullYear(),t.getMonth()+1,0).getDate();return `${t.getFullYear()}-${pad(t.getMonth()+1)}-${pad(Math.min(day||+due.slice(8),n))}`;};
const repLabel=it=>it.rep==='M'?`매달 ${it.repDay||+String(it.due||'').slice(8)||''}일`:'';
function issDone(xs,id,v){const it=xs.find(x=>x.id===id);if(!it)return xs;let out=xs.map(x=>x.id===id?{...x,resolved:v,resolvedAt:v?TODAY:''}:x);
  if(it.rep==='M'&&it.due){
    if(v&&!it.nextId){const nx={...it,id:uid(),date:TODAY,due:repNext(it.due,it.repDay),resolved:false,resolvedAt:'',nextId:''};out=out.map(x=>x.id===id?{...x,nextId:nx.id}:x);out.push(nx);}
    if(!v&&it.nextId){out=out.filter(x=>!(x.id===it.nextId&&!x.resolved)).map(x=>x.id===id?{...x,nextId:''}:x);}}
  return out;}
const doneMsg=(it,v,a,b)=>v?(it.rep==='M'&&it.due&&!it.nextId?`${a} 다음 달 ${md(repNext(it.due,it.repDay))} 할 일을 만들었습니다.`:a):b;
const issLabel=c=>c==='공통'?'공통':keyLabel(c);
function issueCos(){const s=new Set(S.issues.map(issCo));const known=companyNames().filter(c=>s.has(c)&&c!=='공통');return [...known,...[...s].filter(c=>c!=='공통'&&!known.includes(c)).sort((a,b)=>a.localeCompare(b,'ko')),...(s.has('공통')?['공통']:[])];}

/* 앞으로 넣을 메뉴 자리 */
/* ---------- 0. 홈 (현장 한눈에 보기 + 바로가기) ---------- */
const LINK_ICONS=[['i-link','링크'],['i-chat','AI·챗'],['i-spark','AI·반짝'],['i-star8','AI·별'],['i-fire','소방'],['i-pdf','PDF'],['i-doc','문서'],['i-sheet','표'],['i-people','사람'],['i-chart','차트'],['i-pipe','설비']];
const LINK_COLORS=['#0b1f86','#c8372d','#f2592a','#1f8a5b','#2f6fb5','#7a3fb0','#b87300','#3b4150'];
const DEFAULT_LINKS=[{id:'lynngpt',name:'LynnGPT',url:'https://lynngpt.ilovewm.co.kr/home',icon:'i-chat',color:'#3b5bdb'},{id:'gemini',name:'제미나이',url:'https://gemini.google.com',icon:'i-spark',color:'#1a73e8'},{id:'claude',name:'클로드',url:'https://claude.ai',icon:'i-star8',color:'#d97757'}];
/* 홈 상단 바: 자매 플랫폼 바로가기 (소방안전관리·현장점검·PDF편집기) — 아래 바로가기 타일과 겹치지 않게 여기에 고정 */
const HOME_APPS=[{name:'소방안전관리',url:'https://gjwjddnrm.github.io/Woomi-EM/',icon:'i-fire'},{name:'현장점검',url:'https://gjwjddnrm.github.io/site-inspect/',icon:'i-doc'},{name:'PDF 편집기',url:'https://gjwjddnrm.github.io/PDF-Markup/',icon:'i-pdf'}];
/* PDF 편집기는 별도 플랫폼(PDF-Markup)으로 옮김. 예전에 저장된 주소(빈 칸 · …/pdf-editor/)도 새 주소로 연결 */
const PDF_EDITOR_URL='https://gjwjddnrm.github.io/PDF-Markup/';
const OLD_PDF_EDITOR=/\/pdf-editor\/?(index\.html)?$/i;
const links=()=>(Array.isArray(S.cfg.links)?S.cfg.links:DEFAULT_LINKS).map(l=>(l.id==='pdfedit'&&!l.url)||OLD_PDF_EDITOR.test(String(l.url||'').split(/[?#]/)[0])?{...l,url:PDF_EDITOR_URL}:l);
const safeUrl=u=>{try{const x=new URL(String(u||'').trim());return x.protocol==='https:'||(x.protocol==='http:'&&(/^(localhost|127\.0\.0\.1)$/.test(x.hostname)||x.origin===location.origin))?x.href:'';}catch(e){return '';}};
function openLink(l){const u=safeUrl(l.url);if(!u){editLink(l);return;}const w=window.open(u,'_blank','noopener,noreferrer');if(w)w.opener=null;}
let editingLink=null;
function editLink(l){editingLink=l||null;$('lName').value=l?.name||'';$('lUrl').value=l?.url||'';
  $('lIcon').replaceChildren(...LINK_ICONS.map(([v,t])=>h('option',{value:v,text:t})));$('lIcon').value=l?.icon||'i-link';
  $('lColor').replaceChildren(...LINK_COLORS.map((c,i)=>h('option',{value:c,text:['남색','빨강','주황','초록','파랑','보라','황토','회색'][i]})));$('lColor').value=l?.color||LINK_COLORS[0];
  $('lDel').hidden=!l;$('lMsg').textContent=l&&!safeUrl(l.url)?'주소를 넣어 주세요. (https:// 로 시작)':'';$('dLink').showModal();}
async function saveLinks(list,msg){const c={...S.cfg,links:list};if(await save(()=>Sec.writeJSON(P.cfg,c),msg))S.cfg=c;refresh();}
const S_HOME={month:TODAY.slice(0,7),ck:''};
/* ---------- 홈 그래프 (SVG, 글자는 textContent 로만) ---------- */
const SVGNS='http://www.w3.org/2000/svg';
function sv(tag,attrs,...kids){const el=document.createElementNS(SVGNS,tag);for(const [k,v] of Object.entries(attrs||{}))if(v!=null)el.setAttribute(k,String(v));for(const c of kids)if(c!=null)el.append(typeof c==='string'?document.createTextNode(c):c);return el;}
const sfill=key=>`fill:var(--s${colorIdx(key)})`;
const ymAdd=(ym,n)=>{const [y,m]=ym.split('-').map(Number);const d=new Date(y,m-1+n,1);return `${d.getFullYear()}-${pad(d.getMonth()+1)}`;};
function monthlyChart(){
  const pm=procList().flatMap(p=>Object.keys(p.monthly||{})),rm=Object.keys(S.reports).map(k=>k.slice(0,7));if(!pm.length&&!rm.length)return null;
  const all=[...pm,...rm].sort(),start=all[0],end=[...pm,...rm,TODAY.slice(0,7)].sort().pop();const months=[];for(let m=start;m<=end&&months.length<72;m=ymAdd(m,1))months.push(m);
  const keysAll=orderKeys([...procList().map(pKey).filter(Boolean),...companyNames()]);if(S_HOME.ck&&!keysAll.includes(S_HOME.ck))S_HOME.ck='';
  const keys=S_HOME.ck?[S_HOME.ck]:keysAll;
  const act={};for(const [k,r] of Object.entries(S.reports))for(const e of dayEnts(r)){const c=coOf(e);if(!keys.includes(c))continue;const ym=k.slice(0,7);(act[ym]=act[ym]||{})[c]=(act[ym]?.[c]||0)+(eCnt(e));}
  const plan=m=>keys.reduce((a,c)=>a+planMonth(c,m),0),aSum=m=>Object.values(act[m]||{}).reduce((a,b)=>a+b,0);
  const hasPlan=months.some(m=>plan(m)>0);
  const vmax=Math.max(10,...months.map(m=>Math.max(aSum(m),plan(m))));const step=[10,20,25,50,100,200,250,500,1000].find(s=>vmax/s<=5)||Math.ceil(vmax/5);const ymax=Math.ceil(vmax/step)*step;
  const L=40,R=8,T=14,B=34,slot=Math.max(22,Math.floor(560/months.length)),W=L+R+months.length*slot,H=210,ph=H-T-B,y=v=>T+ph-(v/ymax)*ph;
  const g=sv('svg',{class:'chart mchart',viewBox:`0 0 ${W} ${H}`,width:W,height:H,role:'img','aria-label':'월별 투입 인원 (실제 대비 계획)'});
  for(let v=0;v<=ymax;v+=step){g.append(sv('line',{class:v?'grid':'base',x1:L,x2:W-R,y1:y(v),y2:y(v)}),sv('text',{x:L-6,y:y(v)+4,'text-anchor':'end'},fmt(v)));}
  const now=TODAY.slice(0,7);
  months.forEach((m,i)=>{const x=L+i*slot;if(m===now)g.append(sv('rect',{class:'now',x,y:T,width:slot,height:ph}));
    let acc=0;const bw=Math.min(28,slot*.62),bx=x+(slot-bw)/2;
    for(const c of keys){const v=act[m]?.[c]||0;if(!v)continue;g.append(sv('rect',{class:'seg',x:bx,y:y(acc+v),width:bw,height:Math.max(1,y(acc)-y(acc+v)),rx:2,style:sfill(c)}));acc+=v;}
    const pl=plan(m);if(acc&&months.length<=14)g.append(sv('text',{x:x+slot/2,y:y(acc)-4,'text-anchor':'middle'},fmt(acc)));if(pl&&acc>pl){g.append(sv('circle',{class:'ovr',cx:x+slot/2,cy:Math.max(T+6,y(acc)-9),r:6}),sv('text',{class:'ovt',x:x+slot/2,y:Math.max(T+6,y(acc)-9)+3.5,'text-anchor':'middle'},'!'));}
    const mm=Number(m.slice(5));if(months.length<=14||i===0||mm===1||mm%3===1)g.append(sv('text',{x:x+slot/2,y:H-B+14,'text-anchor':'middle'},`${mm}월`));
    if(i===0||mm===1)g.append(sv('text',{x:x+slot/2,y:H-B+28,'text-anchor':'middle'},m.slice(0,4)));
    const tip=`${m.slice(0,4)}년 ${mm}월 · 실제 ${fmt(acc)}명${pl?` / 계획 ${fmt(pl)}명 (${Math.round(acc/pl*100)}%)${acc>pl?' — 계획 초과':''}`:''}`+keys.filter(c=>act[m]?.[c]).map(c=>`\n${keyLabel(c)} ${fmt(act[m][c])}명`).join('');
    g.append(sv('rect',{class:'hit',x,y:T,width:slot,height:ph+B},sv('title',null,tip)));});
  if(hasPlan){let d='';months.forEach((m,i)=>{const v=plan(m),x0=L+i*slot,x1=x0+slot;if(!v){return;}d+=`${d&&plan(months[i-1])?'L':'M'}${x0},${y(v)}H${x1}`;});g.append(sv('path',{class:'plan',d}));}
  const sel=h('select',{'aria-label':'공정 고르기',style:'width:auto',onchange:e=>{S_HOME.ck=e.target.value;refresh();}},h('option',{value:'',text:'전체 공정'}),...keysAll.map(c=>h('option',{value:c,selected:c===S_HOME.ck,text:keyLabel(c)})));
  const lgd=h('div',{class:'lgd'},...(keys.length>1?keys.map(c=>h('span',null,h('i',{style:`background:var(--s${colorIdx(c)})`}),keyLabel(c))):[h('span',null,h('i',{style:`background:var(--s${colorIdx(keys[0])})`}),'실제 투입')]),hasPlan?h('span',null,h('i',{class:'ln'}),'월별 계획'):null,
    hasPlan?h('span',{style:'color:var(--muted)'},'! = 계획 초과'):h('span',{style:'color:var(--muted)'},'월별 계획을 넣으면 비교선이 나옵니다 (작업일보 → 공정 · 협력업체 · 투입 계획)'));
  const dn=donutChart();   // 공정별 누계 비율을 같은 카드 오른쪽에
  return h('div',{class:'hcard'},h('div',{class:'hh'},h('h3',null,'투입 인원 · 월별 실제 vs 계획 · 공정별 누계'),sel),h('div',{class:'mx'+(dn?'':' one')},h('div',{style:'overflow-x:auto;min-width:0'},g,lgd),dn));}
function donutChart(){const tot=coTotals(),keys=orderKeys(Object.keys(tot).filter(k=>tot[k]>0));if(!keys.length)return null;
  const sum=keys.reduce((a,c)=>a+tot[c],0),pk=keys.filter(c=>planTotal(c)),plT=pk.reduce((a,c)=>a+planTotal(c),0),plA=pk.reduce((a,c)=>a+tot[c],0);
  const R=58,C=2*Math.PI*R,g=sv('svg',{class:'chart donut',viewBox:'0 0 150 150',width:150,height:150,role:'img','aria-label':'공정별 투입 비율'});let off=0;
  g.append(sv('circle',{cx:75,cy:75,r:R,fill:'none',stroke:'var(--soft)','stroke-width':18}));
  for(const c of keys){const len=tot[c]/sum*C,gap=keys.length>1?2:0;
    g.append(sv('circle',{cx:75,cy:75,r:R,fill:'none',style:`stroke:var(--s${colorIdx(c)})`,'stroke-width':18,'stroke-dasharray':`${Math.max(0,len-gap)} ${C}`,'stroke-dashoffset':-off,transform:'rotate(-90 75 75)'},sv('title',null,`${keyLabel(c)} ${fmt(tot[c])}명 (${Math.round(tot[c]/sum*1000)/10}%)`)));off+=len;}
  g.append(sv('text',{class:'ctr2',x:75,y:60,'text-anchor':'middle'},'총 투입'),sv('text',{class:'ctr1',x:75,y:84,'text-anchor':'middle'},fmt(sum)),
    sv('text',{class:'ctr2',x:75,y:102,'text-anchor':'middle'},plT?`투입률 ${Math.round(plA/plT*1000)/10}%`:'명'));
  const ul=h('ul',null,...keys.map(c=>{const tp=planTotal(c);return h('li',null,h('i',{style:`background:var(--s${colorIdx(c)})`}),h('span',{text:keyLabel(c)}),h('b',{text:`${fmt(tot[c])}명`}),
    h('small',{text:`비율 ${Math.round(tot[c]/sum*1000)/10}%`+(tp?` · 투입률 ${Math.round(tot[c]/tp*1000)/10}% (${fmt(tot[c])}/${fmt(tp)})`:' · 총 예상 미입력')}));}));
  return h('div',{class:'dn'},g,ul);}
/* 홈 TO DO LIST — 이슈 목록(S.issues)을 할 일처럼: 바로 추가 · 체크로 완료 · 마감별 묶음 · 필터 */
function todoCard(st){const F=S_HOME.todoF||'',dd=i=>dueInfo(i)?.d??null,re=()=>{const c=$('todoCard');if(c)c.replaceWith(todoCard(homeStats()));};
  const flt={'':['전체',()=>true],over:['기한 지남',i=>dd(i)!=null&&dd(i)<0],soon:['3일 내',i=>dd(i)!=null&&dd(i)>=0&&dd(i)<=3],bad:['긴급',i=>i.level==='bad'],none:['기한 없음',i=>!i.due],rep:['매달',i=>i.rep==='M']};
  const open=st.open.filter(flt[F]?.[1]||flt[''][1]).sort((a,b)=>issSort(a,b)||(a.level==='bad'?0:1)-(b.level==='bad'?0:1));
  const setDone=(id,v)=>{const it=S.issues.find(x=>x.id===id);updIssues(xs=>issDone(xs,id,v),doneMsg(it||{},v,'완료했습니다.','다시 할 일로 되돌렸습니다.'));};
  const row=(it,grouped)=>{const di=dueInfo(it),[l,c]=LV[it.level]||LV.info,meet=String(it.src||'').startsWith('meet:');
    return h('li',{class:'td'+(it.resolved?' done':'')+(it.level==='bad'?' bad':'')+(!it.resolved&&di&&di.d<0?' over':'')},
      h('input',{type:'checkbox',checked:!!it.resolved,'aria-label':'완료',title:it.resolved?'체크를 풀면 다시 할 일로':'체크하면 완료',onchange:e=>setDone(it.id,e.target.checked)}),
      grouped?null:h('span',{class:'tco',text:issLabel(issCo(it))}),
      h('a',{class:'ttx',href:'#issues',title:`${it.text||''}\n등록 ${it.date||'-'}`+(meet?' · 회의록':''),text:it.text||'(내용 없음)'}),
      it.level!=='warn'&&!it.resolved?h('span',{class:'chip '+c,text:l}):null,meet?h('span',{class:'tsrc',text:'회의록'}):null,it.rep?h('span',{class:'trep',title:'매달 반복 — 완료하면 다음 달 할 일이 생깁니다',text:'↻ '+repLabel(it)}):null,
      it.resolved?h('span',{class:'dt',text:'완료'}):di?h('span',{class:'chip '+di.c,text:di.t}):h('span',{class:'dt',text:'기한 없음'}));};
  const list=h('div',{class:'tdl'});
  // 업체 · 공종별로 묶어서(묶음 안은 마감 순) 왼쪽 · 오른쪽 두 칸에 줄 수가 비슷하게 나눠 담기
  const G={};for(const it of open)(G[issCo(it)]=G[issCo(it)]||[]).push(it);
  const gs=Object.entries(G).sort((a,b)=>(a[0]==='공통')-(b[0]==='공통')||a[0].localeCompare(b[0],'ko')),cols=[h('div',{class:'tdc'}),h('div',{class:'tdc'})],cnt=[0,0];
  const tot=gs.reduce((a,[,xs])=>a+xs.length+1,0);
  for(const [co,xs] of gs){const c=cnt[0]+xs.length/2<tot/2||!cnt[0]?0:1;cnt[c]+=xs.length+1;
    cols[c].append(h('div',{class:'tdg'},h('b',{text:issLabel(co)}),h('small',{text:`${xs.length}`})),h('ul',null,...xs.map(it=>row(it,true))));}
  if(open.length)list.append(h('div',{class:'tdcols'},...cols));
  if(!open.length)list.append(h('div',{class:'empty',text:F?'이 조건의 할 일이 없습니다.':'할 일이 없습니다. 위 칸에 적고 Enter 를 누르면 추가됩니다.'}));
  const doneT=S.issues.filter(i=>i.resolved&&i.resolvedAt===TODAY);
  if(doneT.length)list.append(h('details',{class:'tdd',open:!!S_HOME.todoDone,ontoggle:e=>{S_HOME.todoDone=e.target.open;}},h('summary',null,`오늘 완료 ${doneT.length}`),h('ul',null,...doneT.map(row))));
  // 바로 추가
  const cos=[...new Set([...S.issues.map(i=>(i.company||'').trim()).filter(Boolean),...companyNames(),...subs().map(x=>x.name)])].sort((a,b)=>a.localeCompare(b,'ko'));
  const co=h('input',{type:'text',id:'tdCo',list:'tdCoL',placeholder:'업체/공종',maxLength:20,value:S_HOME.todoCo||'','aria-label':'업체 또는 공종'}),
    tx=h('input',{type:'text',id:'tdTx',placeholder:'할 일 입력 후 Enter  (예: 소방 시공계획서 제출)',maxLength:200,'aria-label':'할 일'}),
    du=h('input',{type:'date',id:'tdDu','aria-label':'마감일',title:'마감일 (비워도 됨)'}),
    ur=h('label',{class:'tdur',title:'긴급'},h('input',{type:'checkbox',id:'tdUr'}),'긴급');
  const rp=h('label',{class:'tdur rp',title:'매달 반복 — 마감일의 날짜(예: 25일)마다. 완료하면 다음 달 할 일이 자동으로 생깁니다'},h('input',{type:'checkbox',id:'tdRp'}),'매달');
  const add=async()=>{let t=tx.value.trim(),c=co.value.trim();if(!t){tx.focus();return;}S_HOME.todoCo=c;const m=t.match(/^\[([^\]]{1,20})\]\s*(.+)$/);if(m&&!c){c=m[1].trim();t=m[2].trim();}
    const rep=rp.querySelector('input').checked,due=du.value||(rep?TODAY:'');
    const it={id:uid(),company:c,text:t,level:ur.querySelector('input').checked?'bad':'warn',date:TODAY,due,resolved:false,resolvedAt:'',...(rep?{rep:'M',repDay:+due.slice(8)}:{})};
    await updIssues(xs=>[...xs,it],'할 일을 추가했습니다.');setTimeout(()=>$('tdTx')?.focus(),0);};
  tx.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();add();}});
  const form=h('div',{class:'tdadd'},co,h('datalist',{id:'tdCoL'},...cos.map(v=>h('option',{value:v}))),tx,du,ur,rp,h('button',{class:'primary',onclick:add},'추가'));
  const chips=h('div',{class:'tdf'},...Object.entries(flt).map(([k,[t,f]])=>{const n=st.open.filter(f).length;return h('button',{class:'tfc'+(F===k?' on':'')+(k==='over'&&n?' red':''),onclick:()=>{S_HOME.todoF=F===k?'':k;re();}},`${t} ${n}`);}));
  return h('div',{class:'hcard hiss',id:'todoCard'},h('div',{class:'hh'},h('h3',null,'TO DO LIST ',h('small',{class:'unit',text:`남은 ${st.open.length}건`})),h('a',{class:'more',href:'#issues'},'전체 관리 +')),form,chips,list);}
function homeStats(){
  const ks=[...new Set(Object.values(S.repAll).flatMap(o=>Object.keys(o)))].sort(),last=ks[ks.length-1];
  const rs=Object.values(S.repAll).map(o=>o[TODAY]).filter(Boolean),today=rs.length?{v:rs.reduce((a,r)=>a+reportCount(r),0),src:'작업일보'}:workersOn(TODAY);
  const open=S.issues.filter(i=>!i.resolved);const late=S.tasks.filter(t=>taskState(t)[0]==='지연');
  return{last,today,open,late};}
function dday(){const c=S.cfg;if(!c.start||!c.end)return null;const total=days(c.start,c.end)+1,gone=Math.min(total,Math.max(0,days(c.start,TODAY)+1));return{left:days(TODAY,c.end),pct:total>0?gone/total:0};}
function miniCal(){
  const ym=S_HOME.month,[y,m]=ym.split('-').map(Number);const first=new Date(y,m-1,1),n=new Date(y,m,0).getDate();
  const shift=d=>{const t=new Date(y,m-1+d,1);S_HOME.month=t.getFullYear()+'-'+pad(t.getMonth()+1);refresh();};
  const grid=h('div',{class:'mc-grid'},...[...DOW].map((d,i)=>h('b',{class:i===0?'sun':i===6?'sat':'',text:d})));
  for(let i=0;i<first.getDay();i++)grid.append(h('span'));
  const open=S.issues.filter(i=>!i.resolved&&i.due);
  for(let d=1;d<=n;d++){const k=`${ym}-${pad(d)}`,its=open.filter(i=>i.due===k),wd=new Date(y,m-1,d).getDay(),over=its.length&&k<TODAY;
    grid.append(h('button',{class:['mc-d',k===TODAY?'today':'',its.length?'has':'',over?'over':'',wd===0?'sun':wd===6?'sat':''].join(' '),
      title:its.length?`${k} 마감 ${its.length}건${over?' (기한 지남)':''}\n`+its.map(i=>`· [${issLabel(issCo(i))}] ${i.text||''}`).join('\n'):k,
      onclick:()=>{if(its.length)location.hash='#issues';}},String(d),its.length?h('i',{text:its.length}):null));}
  return h('div',{class:'mc'},h('div',{class:'mc-head'},h('button',{class:'ghost','aria-label':'이전 달',onclick:()=>shift(-1)},'‹'),h('b',{text:`${y}.${pad(m)}`}),h('button',{class:'ghost','aria-label':'다음 달',onclick:()=>shift(1)},'›')),grid,
    h('p',{class:'mc-note',text:'숫자 = 그날 마감인 할 일 (빨강 = 기한 지남) · 누르면 이슈 목록'}));}
/* ===== 현장 날씨 7일 (기상청 KMA 예보 모델 · Open-Meteo 제공) — 좌표(소수 2자리 ≈ 1km)만 보내고 다른 정보는 보내지 않음 ===== */
const WX={at:0,key:'',data:null,err:'',busy:false};
/* 날씨 위치 고르기 지도 — 외부 스크립트 없이 OpenStreetMap 그림 타일만 사용 */
function mapPicker(pin,onPick){const T=256,W=z=>T*2**z,clampLat=v=>Math.max(-85,Math.min(85,v));
  const px=(la,lo,z)=>{const r=clampLat(la)*Math.PI/180;return[(lo+180)/360*W(z),(1-Math.log(Math.tan(r)+1/Math.cos(r))/Math.PI)/2*W(z)];};
  const ll=(x,y,z)=>[Math.atan(Math.sinh(Math.PI*(1-2*y/W(z))))*180/Math.PI,x/W(z)*360-180];
  let z=pin?15:7,[cx,cy]=px(...(pin||[36.4,127.8]),z),P=pin?[...pin]:null;
  const tiles=h('div',{class:'mpt'}),mk=h('div',{class:'mpk',text:'📍'}),box=h('div',{class:'mpbox',tabIndex:0,'aria-label':'날씨 위치 지도 (끌어서 이동, 눌러서 위치 고르기)'},tiles,mk),cache=new Map();
  const draw=()=>{const w=box.clientWidth||300,hh=box.clientHeight||220,n=2**z,x0=cx-w/2,y0=cy-hh/2,keep=new Set();
    for(let ty=Math.floor(y0/T);ty<=Math.floor((y0+hh)/T);ty++){if(ty<0||ty>=n)continue;for(let tx=Math.floor(x0/T);tx<=Math.floor((x0+w)/T);tx++){const wx=((tx%n)+n)%n,k=`${z}/${wx}/${ty}`;keep.add(k+'@'+tx);
      let im=cache.get(k+'@'+tx);if(!im){im=h('img',{alt:'',draggable:false,referrerPolicy:'origin',decoding:'async',src:`https://tile.openstreetmap.org/${k}.png`});cache.set(k+'@'+tx,im);tiles.append(im);}
      im.style.transform=`translate(${Math.round(tx*T-x0)}px,${Math.round(ty*T-y0)}px)`;}}
    for(const [k,im] of cache)if(!keep.has(k)){im.remove();cache.delete(k);}
    if(P){const [x,y]=px(...P,z);mk.hidden=false;mk.style.transform=`translate(${Math.round(x-x0)}px,${Math.round(y-y0)}px)`;}else mk.hidden=true;};
  const zoom=(d,ax,ay)=>{const nz=Math.max(5,Math.min(18,z+d));if(nz===z)return;const w=box.clientWidth,hh=box.clientHeight;ax??=w/2;ay??=hh/2;
    const [la,lo]=ll(cx-w/2+ax,cy-hh/2+ay,z);z=nz;const [x,y]=px(la,lo,z);cx=x-ax+w/2;cy=y-ay+hh/2;for(const im of cache.values())im.remove();cache.clear();draw();};
  let st=null;box.addEventListener('pointerdown',e=>{if(e.target.closest('button,a'))return;st={x:e.clientX,y:e.clientY,cx,cy,mv:false};box.setPointerCapture(e.pointerId);});
  box.addEventListener('pointermove',e=>{if(!st)return;const dx=e.clientX-st.x,dy=e.clientY-st.y;if(Math.abs(dx)+Math.abs(dy)>5)st.mv=true;if(st.mv){cx=st.cx-dx;cy=st.cy-dy;draw();}});
  box.addEventListener('pointerup',e=>{if(!st)return;const s0=st;st=null;if(s0.mv)return;const r=box.getBoundingClientRect(),[la,lo]=ll(cx-r.width/2+e.clientX-r.left,cy-r.height/2+e.clientY-r.top,z);P=[la,lo];draw();onPick(la,lo);});
  box.addEventListener('pointercancel',()=>{st=null;});
  box.addEventListener('wheel',e=>{e.preventDefault();const r=box.getBoundingClientRect();zoom(e.deltaY<0?1:-1,e.clientX-r.left,e.clientY-r.top);},{passive:false});
  box.addEventListener('keydown',e=>{const m={ArrowLeft:[-60,0],ArrowRight:[60,0],ArrowUp:[0,-60],ArrowDown:[0,60]}[e.key];if(m){e.preventDefault();cx+=m[0];cy+=m[1];draw();}else if(e.key==='+'||e.key==='=')zoom(1);else if(e.key==='-')zoom(-1);});
  box.append(h('div',{class:'mpz'},h('button',{type:'button','aria-label':'확대',onclick:()=>zoom(1)},'＋'),h('button',{type:'button','aria-label':'축소',onclick:()=>zoom(-1)},'－')),
    h('a',{class:'mpa',href:'https://www.openstreetmap.org/copyright',target:'_blank',rel:'noopener noreferrer',text:'© OpenStreetMap'}));
  box.setPin=(la,lo,center)=>{if(!(Number.isFinite(la)&&Number.isFinite(lo)))return;P=[la,lo];if(center){if(z<13)z=15;[cx,cy]=px(la,lo,z);for(const im of cache.values())im.remove();cache.clear();}draw();};
  new ResizeObserver(()=>draw()).observe(box);return box;}
const WMO={0:['맑음','☀️'],1:['대체로 맑음','🌤️'],2:['구름 조금','⛅'],3:['흐림','☁️'],45:['안개','🌫️'],48:['안개','🌫️'],51:['이슬비','🌦️'],53:['이슬비','🌦️'],55:['이슬비','🌦️'],56:['어는 비','🌧️'],57:['어는 비','🌧️'],61:['약한 비','🌧️'],63:['비','🌧️'],65:['강한 비','🌧️'],66:['어는 비','🌧️'],67:['어는 비','🌧️'],71:['약한 눈','🌨️'],73:['눈','🌨️'],75:['강한 눈','❄️'],77:['싸락눈','🌨️'],80:['소나기','🌦️'],81:['소나기','🌦️'],82:['강한 소나기','⛈️'],85:['소낙눈','🌨️'],86:['소낙눈','🌨️'],95:['뇌우','⛈️'],96:['뇌우·우박','⛈️'],99:['뇌우·우박','⛈️']};
const WXMODELS=[['auto','자동 (기상청 우선)'],['kma_seamless','기상청 KMA'],['ecmwf_ifs025','유럽 ECMWF'],['jma_seamless','일본 JMA'],['icon_seamless','독일 ICON'],['gfs_seamless','미국 GFS']];
const WXSRC={kma_seamless:'기상청(KMA) 예보',best_match:'종합 예보 (자동)',ecmwf_ifs025:'유럽 ECMWF 예보',jma_seamless:'일본 JMA 예보',icon_seamless:'독일 ICON 예보',gfs_seamless:'미국 GFS 예보'};
const wxLoc=()=>{const w=S.cfg.wx;return w&&Number.isFinite(w.lat)&&Number.isFinite(w.lon)?w:null;};
const wxNum=v=>{const n=Number(v);return v!=null&&Number.isFinite(n)?n:null;};
function wxColdDay(days){if(!Array.isArray(days))return null;const t0=parse(TODAY);let best=null;   // 내일~모레 중 가장 추운(영하) 날 → 열선 경보용(표의 표시값과 동일)
  for(const x of days){if(!x.date||x.tmin==null||x.tmin>=0)continue;const diff=Math.round((parse(x.date)-t0)/864e5);if(diff<1||diff>2)continue;if(!best||x.tmin<best.tmin)best=x;}return best;}
async function wxFetch(force){const L=wxLoc();if(!L||WX.busy)return;const key=`${L.lat},${L.lon}`;if(!force&&WX.key===key&&Date.now()-WX.at<3600e3)return;WX.busy=true;WX.err='';
  const q=m=>`https://api.open-meteo.com/v1/forecast?latitude=${L.lat}&longitude=${L.lon}&current=temperature_2m,apparent_temperature,weather_code,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max,snowfall_sum&timezone=Asia%2FSeoul&forecast_days=7&wind_speed_unit=ms&models=${m}`;
  const pick=WXMODELS.some(x=>x[0]===S.cfg.wxModel)?S.cfg.wxModel:'auto';
  const chain=pick==='auto'?['kma_seamless','best_match']:[pick,'best_match'];
  try{let d=null,cur=null,hr=null,used='';
    for(const m of chain){const r=await fetch(q(m),{credentials:'omit',referrerPolicy:'no-referrer',cache:'no-store',mode:'cors'});if(!r.ok)continue;const j=await r.json();const dd=j&&j.daily;
      if(dd&&Array.isArray(dd.time)&&Array.isArray(dd.temperature_2m_max)&&dd.temperature_2m_max.some(v=>wxNum(v)!=null)){d=dd;cur=j.current||null;hr=j.hourly||null;used=m;break;}}
    if(!d)throw new Error();
    const src=(WXSRC[used]||'종합 예보')+(pick!=='auto'&&used!==pick?' · 선택 모델 자료 없어 자동 전환':'');
    // 기상청 동네예보식: 아침(0~8시) 최저 · 낮(9~18시) 최고 — 급강하하는 밤 기온이 다음날로 넘어가 휴대폰 예보와 날짜·숫자가 맞음
    const H=(hr&&Array.isArray(hr.time)&&Array.isArray(hr.temperature_2m))?hr:null;
    const hourStat=date=>{if(!H)return{mn:null,mx:null};let mn=null,mx=null;
      for(let i=0;i<H.time.length;i++){const ts=H.time[i];if(typeof ts!=='string'||ts.slice(0,10)!==date)continue;const hh=+ts.slice(11,13),v=wxNum(H.temperature_2m[i]);if(v==null)continue;
        if(hh<=8&&(mn==null||v<mn))mn=v;if(hh>=9&&hh<=18&&(mx==null||v>mx))mx=v;}
      return{mn,mx};};
    const days=d.time.slice(0,7).map((t,i)=>{const date=/^\d{4}-\d{2}-\d{2}$/.test(t)?t:'',hs=hourStat(date);
      return{date,code:wxNum(d.weather_code?.[i]),tmax:hs.mx!=null?hs.mx:wxNum(d.temperature_2m_max?.[i]),tmin:hs.mn!=null?hs.mn:wxNum(d.temperature_2m_min?.[i]),
        rain:wxNum(d.precipitation_sum?.[i]),wind:wxNum(d.wind_speed_10m_max?.[i]),snow:wxNum(d.snowfall_sum?.[i])};}).filter(x=>x.date);
    const now=cur&&wxNum(cur.temperature_2m)!=null?{temp:wxNum(cur.temperature_2m),feels:wxNum(cur.apparent_temperature),code:wxNum(cur.weather_code),wind:wxNum(cur.wind_speed_10m),hum:wxNum(cur.relative_humidity_2m),time:typeof cur.time==='string'?cur.time:''}:null;
    WX.data={days,src,now,model:used};WX.key=key;WX.at=Date.now();
    const td=wxColdDay(days);
    if(td){const hard=td.tmin<=-12,dd=parse(td.date),tmr=Math.round((dd-parse(TODAY))/864e5)===1;
      if(WX.coldKey!==key+'|'+td.date){WX.coldKey=key+'|'+td.date;setStatus(`❄️ ${hard?'한파':'영하'} 예보 — ${tmr?'내일 ':''}${dd.getMonth()+1}/${dd.getDate()}(${DOW[dd.getDay()]}) 최저 ${Math.round(td.tmin)}°. 동파방지 열선 점검하세요.`,13000);}}}
  catch(e){WX.err='날씨를 받지 못했어요. 인터넷 연결을 확인하고 ↻ 를 눌러 주세요.';}finally{WX.busy=false;}
  const c=$('wxCard');if(c)c.replaceWith(weatherCard());}
function wxWarn(x){const o=[];if((x.rain??0)>=1)o.push(['우천','c-info','실외·도장·용접 작업 주의']);if((x.snow??0)>0)o.push(['눈','c-info','미끄럼·자재 보양']);
  if(x.tmin!=null&&x.tmin<=-12)o.push(['한파','c-bad','열선 점검 · 배관 동파 · 양생 주의']);else if(x.tmin!=null&&x.tmin<=-5)o.push(['강추위','c-bad','열선 점검 · 배관 동파 주의']);else if(x.tmin!=null&&x.tmin<0)o.push(['영하','c-warn','열선 점검 · 동파 주의']);if(x.tmax!=null&&x.tmax>=33)o.push(['폭염','c-bad','휴식 · 온열질환 주의']);if(x.wind!=null&&x.wind>=10)o.push(['강풍','c-warn','고소 · 양중 작업 주의']);return o;}
function weatherCard(){const L=wxLoc(),card=h('div',{class:'hcard wx',id:'wxCard'}),re=()=>{const c=$('wxCard');if(c)c.replaceWith(weatherCard());};
  card.append(h('div',{class:'hh'},h('h3',null,'날씨 ',L?h('small',{class:'unit',text:L.label||`${L.lat}, ${L.lon}`}):null),
    h('div',{style:'display:flex;gap:4px'},L&&!S_HOME.wxEdit?h('button',{class:'ghost',title:'다시 받기','aria-label':'날씨 다시 받기',onclick:()=>wxFetch(true)},'↻'):null,
      h('button',{class:'ghost',onclick:()=>{S_HOME.wxEdit=!S_HOME.wxEdit;re();}},S_HOME.wxEdit?'닫기':L?'위치':'위치 설정'))));
  if(!L||S_HOME.wxEdit){const co=h('input',{type:'text',id:'wxCo',value:L?`${L.lat}, ${L.lon}`:'',placeholder:'37.5663, 126.9919',inputMode:'decimal','aria-label':'좌표 (위도, 경도)'}),
      lb=h('input',{type:'text',id:'wxLb',value:L?.label||'',maxLength:30,placeholder:'예: 을지로3가','aria-label':'위치 이름 (내 화면에만 표시)'}),msg=h('div',{class:'hint2'});
    const here=h('button',{onclick:()=>{if(!navigator.geolocation){msg.textContent='이 기기는 위치 기능이 없어요. 좌표를 직접 넣어 주세요.';return;}msg.textContent='현재 위치를 찾는 중…';
      navigator.geolocation.getCurrentPosition(p=>{co.value=`${p.coords.latitude.toFixed(4)}, ${p.coords.longitude.toFixed(4)}`;map.setPin(p.coords.latitude,p.coords.longitude,true);msg.textContent='현재 위치를 넣었어요. 현장 위치가 맞는지 보고 [저장]을 누르세요.';},()=>{msg.textContent='위치를 받지 못했어요. 좌표를 직접 넣어 주세요.';},{timeout:10000});}},'현재 위치 넣기');
    const sv=h('button',{class:'primary',onclick:async()=>{const m=co.value.match(/(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)/);const lat=m?+m[1]:NaN,lon=m?+m[2]:NaN;
      if(!(lat>=33&&lat<=39&&lon>=124&&lon<=132)){msg.textContent='한국 안의 좌표를 "위도, 경도" 순서로 넣어 주세요. 예: 37.5663, 126.9919';return;}
      const c={...S.cfg,wx:{lat:Math.round(lat*100)/100,lon:Math.round(lon*100)/100,label:lb.value.trim().slice(0,30)}};
      if(await save(()=>Sec.writeJSON(P.cfg,c),'날씨 위치를 저장했습니다.')){S.cfg=c;S_HOME.wxEdit=false;WX.key='';WX.data=null;WX.err='';}refresh();}},'저장');
    const mp0=(()=>{const m=co.value.match(/(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)/);return m?[+m[1],+m[2]]:null;})();
    const map=mapPicker(mp0,(la,lo)=>{co.value=`${la.toFixed(4)}, ${lo.toFixed(4)}`;msg.textContent='지도에서 고른 위치를 넣었어요. 맞으면 [저장]을 누르세요.';});
    co.addEventListener('change',()=>{const m=co.value.match(/(-?\d+(?:\.\d+)?)\s*[,\s]\s*(-?\d+(?:\.\d+)?)/);if(m)map.setPin(+m[1],+m[2],true);});
    card.append(map,h('div',{class:'wxset'},h('label',null,'좌표 (위도, 경도)',co),h('label',null,'위치 이름',lb),h('div',{class:'row2'},here,sv)),msg,
      h('div',{class:'hint',text:'지도를 끌어 옮기고 ＋/－(마우스 휠)로 확대한 뒤 현장을 누르세요. 다른 지도 앱에서 복사한 좌표를 붙여 넣어도 됩니다. 지도 그림은 OpenStreetMap, 날씨는 Open-Meteo에서 받으며 좌표(약 1km 단위) 말고 현장명 · 기록 등은 보내지 않습니다.'}));
    return card;}
  const key=`${L.lat},${L.lon}`;
  if(!WX.data||WX.key!==key){card.append(h('div',{class:'empty',text:WX.err||'날씨를 받는 중…'}));if(!WX.err)setTimeout(()=>wxFetch(),0);return card;}
  if(Date.now()-WX.at>3600e3)setTimeout(()=>wxFetch(),0);
  const nw=WX.data.now;   // 지금(현재) 기온 — 휴대폰 날씨와 바로 비교되도록
  if(nw&&nw.temp!=null){const [nt,nic]=WMO[nw.code]||['-','·'];
    card.append(h('div',{class:'wxnow'},h('span',{class:'wxnow-ic',text:nic}),h('span',{class:'wxnow-tp num',text:`${Math.round(nw.temp)}°`}),
      h('div',{class:'wxnow-d'},h('b',null,'지금 ',h('span',{class:'t',text:nt})),h('small',{text:[nw.feels!=null?`체감 ${Math.round(nw.feels)}°`:'',nw.hum!=null?`습도 ${Math.round(nw.hum)}%`:'',nw.wind!=null?`바람 ${Math.round(nw.wind)}m/s`:'',nw.time?nw.time.slice(11,16)+' 기준':''].filter(Boolean).join(' · ')}))));}
  const td=wxColdDay(WX.data.days);   // 내일~모레 중 가장 추운 날
  if(td){const hard=td.tmin<=-12,dd=parse(td.date),tmr=Math.round((dd-parse(TODAY))/864e5)===1;
    card.append(h('div',{class:'wxcold'+(hard?' hard':'')},
      h('b',{class:'wxcold-t',text:`❄️ ${hard?'한파':'영하'} 예보 · 열선 점검 필요`}),
      h('div',{class:'wxcold-d',text:`${tmr?'내일 ':''}${dd.getMonth()+1}/${dd.getDate()}(${DOW[dd.getDay()]}) 최저 ${Math.round(td.tmin)}°`}),
      h('div',{class:'wxcold-m',text:'동파방지 열선 작동 확인 · 노출 배관 보온'})));}
  const g=h('div',{class:'wxl'});
  for(const x of WX.data.days){const [t,ic]=WMO[x.code]||['-','·'],d=parse(x.date),w=d.getDay(),ws=wxWarn(x);
    const rain=x.rain==null?'':x.rain<0.1?'-':`${x.rain<10?Math.round(x.rain*10)/10:Math.round(x.rain)}mm`;
    g.append(h('div',{class:'wxr'+(x.date===TODAY?' today':'')+(ws.some(a=>a[1]==='c-bad')?' bad':ws.length?' warn':''),title:`${x.date} ${t}`+(x.rain!=null?` · 강수 ${Math.round(x.rain*10)/10}mm`:'')+(x.snow?` · 적설 ${Math.round(x.snow*10)/10}cm`:'')+(x.wind!=null?` · 바람 ${Math.round(x.wind)}m/s`:'')+(ws.length?'\n'+ws.map(a=>`${a[0]}: ${a[2]}`).join('\n'):'')},
      h('span',{class:'d'+(w===0?' sun':w===6?' sat':''),text:x.date===TODAY?'오늘':`${d.getMonth()+1}/${d.getDate()} ${DOW[w]}`}),h('span',{class:'ic',text:ic}),
      h('span',{class:'tp num'},h('em',{class:'hi',text:x.tmax!=null?Math.round(x.tmax)+'°':'-'}),'/',h('em',{class:'lo',text:x.tmin!=null?Math.round(x.tmin)+'°':'-'})),
      h('span',{class:'rn num',text:rain}),h('span',{class:'wn',text:ws.map(a=>a[0]).join('·')})));}
  const msel=h('select',{class:'wxmodel','aria-label':'예보 출처 선택',onchange:async e=>{const v=e.target.value;S.cfg={...S.cfg,wxModel:v};try{await Sec.writeJSON(P.cfg,S.cfg);}catch(_){}WX.key='';WX.data=null;WX.err='';re();wxFetch(true);}},
    ...WXMODELS.map(([v,l])=>{const o=h('option',{value:v,text:l});if((WXMODELS.some(x=>x[0]===S.cfg.wxModel)?S.cfg.wxModel:'auto')===v)o.selected=true;return o;}));
  card.append(g,
    h('div',{class:'wxsrc'},h('span',{text:'예보 출처'}),msel,h('span',{class:'wxsrc-now',text:WX.data.src})),
    h('p',{class:'mc-note',text:`${new Date(WX.at).toTimeString().slice(0,5)} 받음 · 낮 최고/아침 최저(빨강/파랑) · 실제와 다르면 출처 변경`+(WX.err?' · 받기 실패':'')}));
  return card;}
function tile(ic,label,color,onclick,extra){return h('button',{class:'tile',onclick},h('span',{class:'ti',style:`background:${color}`},icon(ic)),h('span',{class:'tl',text:label}),extra||null);}
MODULES.push({
  id:'home',group:'홈',label:'홈',icon:'i-home',page:true,
  title:'홈',sub:'현장 한눈에 보기 · 바로가기',
  actions(){return HOME_APPS.map(a=>h('button',{title:a.url,onclick:()=>openLink(a)},icon(a.icon),a.name));},
  tabs:[{id:'x',label:'',render(){}}],preview(){},
  render(box){
    const st=homeStats(),dd=dday(),{act,pln}=overall();
    // 왼쪽: 현장 카드
    const clock=h('div',{class:'hc-clock',id:'homeClock'});syncClock().then(tickClock);setTimeout(tickClock,0);
    const now=new Date();
    const left=h('aside',{class:'hcol hleft'},
      h('div',{class:'hcard prof'},
        h('div',{class:'avatar'},icon('i-pipe')),
        h('b',{class:'pn',text:S.cfg.site||'현장명 미입력'}),
        h('span',{class:'pc',text:[S.cfg.company,S.cfg.trade||'기계설비'].filter(Boolean).join(' · ')}),
        dd?h('div',{class:'dd'},h('span',null,`공기 ${S.cfg.start} ~ ${S.cfg.end}`),h('div',{class:'bar'},h('i',{style:`width:${(dd.pct*100).toFixed(1)}%`})),h('b',{text:dd.left>=0?`준공까지 D-${dd.left}`:`준공 예정일 ${-dd.left}일 지남`})):
          h('button',{class:'ghost',onclick:()=>$('btnCfg').click()},'공기(착공·준공일) 입력하기'),
        h('div',{class:'circles'},
          h('a',{class:'circ g',href:'#manpower'},h('small',null,'오늘 출력'),h('b',{text:st.today?fmt(st.today.v):'-'}),h('em',null,'명')),
          h('a',{class:'circ y',href:'#issues'},h('small',null,'할 일'),h('b',{text:st.open.length}),h('em',null,'건')),
          h('a',{class:'circ r',href:'#issues'},h('small',null,'긴급 이슈'),h('b',{text:st.open.filter(i=>i.level==='bad').length}),h('em',null,'건'))),
        h('div',{class:'hc-date',id:'homeDate',text:`${now.getFullYear()}년 ${now.getMonth()+1}월 ${now.getDate()}일 (${DOW[now.getDay()]})`}),clock,),
      h('div',{class:'hcard'},miniCal()));
    // 가운데: 현황
    const ym=TODAY.slice(0,7);let monthTotal=0;
    for(const o of Object.values(S.repAll))for(const [k,r] of Object.entries(o))if(k.startsWith(ym))for(const e of dayEnts(r))monthTotal+=eCnt(e);
    const todo=todoCard(st);
    const center=h('section',{class:'hcol hmid'},
      h('div',{class:'hbanner'},h('div',null,h('small',null,'오늘의 현장'),h('h2',{text:S.cfg.site||'현장명을 입력해 주세요'}),
          h('p',{text:st.last?`마지막 작업일보 ${st.last} · 이번 달 출력 ${fmt(monthTotal)}명`:'아직 저장된 작업일보가 없습니다. 작업일보 PDF를 올려 시작하세요.'})),
        ),
      homeSummaryCard(),
      todo);
    // 오른쪽: 바로가기 · 날씨 (업무 메뉴는 왼쪽 메뉴와 겹쳐 뺌)
    const lk=h('div',{class:'tiles'});
    const mkTile=l=>{const t=tile(l.icon||'i-link',l.name,l.color||LINK_COLORS[0],()=>openLink(l),safeUrl(l.url)?null:h('em',{class:'need',text:'주소 입력'}));
        t.title=safeUrl(l.url)||'눌러서 주소를 입력하세요';t.oncontextmenu=e=>{e.preventDefault();editLink(l);};
        t.draggable=true;t.dataset.lid=l.id;   // 마우스로 끌어 순서 변경
        t.addEventListener('dragstart',e=>{t.classList.add('drag');try{e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',l.id);}catch(_){}});
        t.addEventListener('dragend',()=>{t.classList.remove('drag');if(!lk._dropped)refresh();lk._dropped=false;});
        return t;};
    lk.append(...links().map(mkTile),tile('i-plus','추가','#9aa6c4',()=>editLink(null)));
    lk.addEventListener('dragover',e=>{const dragEl=lk.querySelector('.tile.drag');if(!dragEl)return;e.preventDefault();try{e.dataTransfer.dropEffect='move';}catch(_){}
      const els=[...lk.querySelectorAll('.tile[data-lid]')].filter(x=>x!==dragEl);let closest=null,cd=Infinity,before=true;
      for(const el of els){const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,d=Math.hypot(e.clientX-cx,e.clientY-cy);
        if(d<cd){cd=d;closest=el;before=(e.clientY<cy-r.height/4)||(Math.abs(e.clientY-cy)<=r.height/2&&e.clientX<cx);}}
      if(closest){if(before)lk.insertBefore(dragEl,closest);else lk.insertBefore(dragEl,closest.nextSibling);}});
    lk.addEventListener('drop',e=>{if(!lk.querySelector('.tile.drag'))return;e.preventDefault();lk._dropped=true;
      const ids=[...lk.querySelectorAll('.tile[data-lid]')].map(t=>t.dataset.lid),cur=links(),map=new Map(cur.map(l=>[l.id,l]));
      const no=ids.map(id=>map.get(id)).filter(Boolean);for(const l of cur)if(!no.includes(l))no.push(l);
      if(no.map(l=>l.id).join()!==cur.map(l=>l.id).join())saveLinks(no,'바로가기 순서를 바꿨습니다.');else refresh();});
    const right=h('aside',{class:'hcol hright'},
      h('div',{class:'hcard'},h('div',{class:'hh'},h('h3',null,'바로가기'),h('button',{class:'ghost',onclick:()=>{S_HOME.edit=!S_HOME.edit;refresh();}},S_HOME.edit?'완료':'편집')),
        S_HOME.edit?h('ul',{class:'hlist edit'},...links().map((l,i,a)=>h('li',null,h('span',{class:'tx',text:l.name}),
          h('button',{class:'ghost','aria-label':'위로',disabled:i===0,onclick:()=>{const b=[...a];[b[i-1],b[i]]=[b[i],b[i-1]];saveLinks(b);}},'▲'),
          h('button',{class:'ghost','aria-label':'아래로',disabled:i===a.length-1,onclick:()=>{const b=[...a];[b[i+1],b[i]]=[b[i],b[i+1]];saveLinks(b);}},'▼'),
          h('button',{class:'ghost',onclick:()=>editLink(l)},'수정')))):lk,
        h('p',{class:'mc-note',text:'버튼을 누르면 새 창으로 열립니다. 순서는 마우스로 끌어 옮기세요(태블릿은 [편집]의 ▲▼). 고치려면 [편집] 또는 오른쪽 클릭하세요.'})),
      weatherCard());
    box.append(left,center,right);
  }});
$('fLink').onsubmit=async e=>{e.preventDefault();const name=$('lName').value.trim().slice(0,30),url=safeUrl($('lUrl').value);
  if(!name){$('lMsg').textContent='이름을 입력하세요.';return;}
  if(!url){$('lMsg').textContent='주소는 https:// 로 시작해야 합니다.';return;}
  const l={id:editingLink?.id||uid(),name,url,icon:$('lIcon').value,color:LINK_COLORS.includes($('lColor').value)?$('lColor').value:LINK_COLORS[0]};
  const list=links().map(x=>x.id===l.id?l:x);if(!editingLink)list.push(l);$('dLink').close();await saveLinks(list,'바로가기를 저장했습니다.');};
$('lDel').onclick=async()=>{if(!editingLink)return;$('dLink').close();await saveLinks(links().filter(x=>x.id!==editingLink.id),'바로가기를 지웠습니다.');};
/* 홈 시계: 이 PC 시계가 틀려도 맞게 보이도록, 사이트 서버(같은 주소)의 표준 시각으로 보정하고 한국 시간으로 표시 */
let clockOff=0,clockSync=0;
async function syncClock(){if(Date.now()-clockSync<10*60e3)return;clockSync=Date.now();
  try{const t0=performance.now(),r=await fetch(location.pathname,{method:'HEAD',cache:'no-store'}),t1=performance.now();const sd=Date.parse(r.headers.get('Date')||'');
    if(!isNaN(sd))clockOff=sd+500+(t1-t0)/2-Date.now();}catch(e){}}   // Date 머리말은 초 단위(내림) → +0.5초
const KST=new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'numeric',day:'numeric',weekday:'short',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function tickClock(){const c=$('homeClock');if(!c)return;const o={};for(const x of KST.formatToParts(new Date(Date.now()+clockOff)))o[x.type]=x.value;
  c.textContent=`${o.hour}:${o.minute}:${o.second}`;const dt=$('homeDate');if(dt)dt.textContent=`${o.year}년 ${o.month}월 ${o.day}일 (${o.weekday})`;
}
setInterval(tickClock,1000);

const PLANNED=[];   // 준비 중 메뉴 없음 (자재 반입 · 검측 시험은 쓰지 않음)

/* ======================= 화면 ======================= */
const cur=()=>MODULES.find(m=>'#'+m.id===location.hash)||MODULES.find(m=>m.id==='home');
function openTab(id){S.tab[cur().id]=id;refresh();}
function renderMenu(){const nav=$('menu');nav.replaceChildren();let g=null;const m0=cur();
  for(const m of [...MODULES].sort((a,b)=>(b.id==='home')-(a.id==='home'))){if(m.group!==g){g=m.group;nav.append(h('div',{class:'grp',text:g}));}const b=m.badge?m.badge():null;
    nav.append(h('a',{href:'#'+m.id,'aria-current':m===m0?'page':null},icon(m.icon),h('span',{text:m.label}),b?h('span',{class:'badge',text:b}):null));}
  for(const p of PLANNED){if(p.group!==g){g=p.group;nav.append(h('div',{class:'grp',text:g}));}
    nav.append(h('a',{class:'soon','aria-disabled':'true',title:'준비 중인 메뉴',onclick:e=>e.preventDefault()},icon('i-doc'),h('span',{text:p.label}),h('small',null,'준비 중')));}}
function renderChrome(){const m=cur();$('topTitle').textContent=m.title;$('topSub').textContent=m.sub;$('topIcon').setAttribute('href','#'+m.icon);$('topActs').replaceChildren(...m.actions());
  $('sbSite').textContent=S.cfg.site||'현장명 미입력';$('sbWho').textContent=[S.cfg.company,S.cfg.start&&S.cfg.end?`${S.cfg.start} ~ ${S.cfg.end}`:''].filter(Boolean).join(' · ');
  $('sbTrade').textContent=(S.cfg.trade||'기계설비')+' 공정';
  const f=$('sbFolder');f.replaceChildren(h('i',{class:Sec.mode()==='fs'?'':'off'}),h('span',{text:Sec.mode()==='fs'?`🔒 암호화 저장 · 폴더 ${Sec.folderName()}`:'🔒 암호화 저장 · 브라우저 내부 (백업 필요)'}));}
function renderWork(){const m=cur();const tabId=S.tab[m.id]||m.tabs[0].id;const tabs=$('tabs');tabs.replaceChildren();
  for(const t of m.tabs)tabs.append(h('button',{role:'tab','aria-selected':String(t.id===tabId),onclick:()=>openTab(t.id)},t.label));
  const pane=h('div',{class:'pane'});
  if(Sec.mode()==='idb'){
    if(S.persisted===false)   // 영구 저장이 아직 허용되지 않음 → 브라우저가 자료를 비울 수 있으니 강하게 안내
      pane.append(h('div',{class:'warnbox bad'},h('b',null,'⚠ 이 브라우저가 저장 자료를 지울 수 있어요'),h('span',null,'껐다 켜도 자료가 남으려면: ① 삼성 인터넷 ',h('b',null,'비밀 모드(시크릿)로 열지 않기'),' ② 설정에서 ',h('b',null,'“닫을 때 탭/데이터 삭제” 끄기'),', “사이트 데이터 삭제” 안 하기 ③ 홈 화면에 이 사이트 ',h('b',null,'바로가기 추가'),' 후 그걸로 열기. 안전하게 [보안 설정 → 암호화 백업]으로 PC에도 보관하세요.')));
    else
      pane.append(h('div',{class:'warnbox'},h('span',null,'이 태블릿 안에 암호화해서 계속 저장됩니다(껐다 켜도 유지). PC로 옮기려면 [보안 설정 → 암호화 백업]으로 .mechbak 파일을 만들어 PC에서 [백업 가져오기] 하세요.')));
  }
  (m.tabs.find(t=>t.id===tabId)||m.tabs[0]).render(pane);$('panes').replaceChildren(pane);}
function renderPreviewOnly(){const box=$('preview');const kid=document.activeElement?.id,keep=kid==='pvP'&&kid;box.replaceChildren();cur().preview(box);fitPapers();if(keep&&$(keep)){const s=$(keep);s.focus();s.setSelectionRange(s.value.length,s.value.length);}}
function refresh(){dayTick();const a=document.activeElement;const fid=a&&a.id&&$('panes').contains(a)?a.id:null;
  renderMenu();renderChrome();const pg=!!cur().page;$('mainBody').hidden=pg;$('home').hidden=!pg;document.body.classList.toggle('home-active',pg);
  if(pg){$('home').replaceChildren();cur().render($('home'));}else{renderWork();renderPreviewOnly();}
  const all=new Set(['배관','덕트','보온','장비설치','위생기구','소방','자동제어','가스','관리']);Object.values(S.reports).forEach(r=>(r.entries||[]).forEach(e=>e.process&&all.add(e.process)));
  $('procList').replaceChildren(...[...all].map(v=>h('option',{value:v})));
  const cos=new Set();Object.values(S.reports).forEach(r=>(r.entries||[]).forEach(e=>e.company&&cos.add(e.company)));S.drafts.forEach(d=>d.company&&cos.add(d.company));
  let cl=$('coList');if(!cl){cl=h('datalist',{id:'coList'});document.body.append(cl);}cl.replaceChildren(...[...cos].map(v=>h('option',{value:v})));
  if(fid){const n=$(fid);if(n)n.focus();}}
window.addEventListener('hashchange',()=>{refresh();window.scrollTo(0,0);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&dayTick())refresh();});
setInterval(()=>{if(dayTick())refresh();},60000);

/* ======================= 보안 설정 ======================= */
function secMsg(t,bad){const m=$('secMsg');m.textContent=t||'';m.style.color=bad?'var(--bad)':'var(--ok)';}
function clearPw(){['secOld','secNew','secNew2','secBkPw','secImpPw'].forEach(id=>{$(id).value='';});}
$('btnSec').onclick=()=>{
  $('secIdle').value=String(Sec.idleMinutes());clearPw();secMsg('');
  $('secWhere').textContent=Sec.mode()==='fs'?`저장 폴더 "${Sec.folderName()}" · 작업일보 ${Object.values(S.repAll).reduce((a,o)=>a+Object.keys(o).length,0)}일치 · 이슈 ${S.issues.length}건 (모두 암호화)`:'브라우저 내부에 암호화해서 저장 중입니다. 암호화 백업을 자주 만들어 주세요.';
  $('btnChangeDir').hidden=!Sec.hasFS;$('dSec').showModal();};
$('secIdle').onchange=e=>{Sec.setIdle(e.target.value);secMsg(`${e.target.value}분 동안 조작이 없으면 자동으로 잠급니다.`);};
$('btnLock').onclick=()=>Sec.lock();
$('secLockNow').onclick=()=>Sec.lock();
$('secChange').onclick=async()=>{
  const o=$('secOld').value,n=$('secNew').value,n2=$('secNew2').value;
  if(n!==n2){secMsg('새 비밀번호 두 칸이 서로 달라요.',1);return;}
  const b=$('secChange');b.disabled=true;secMsg('확인하는 중…');
  try{const ok=await Sec.changePassword(o,n);ok?secMsg('비밀번호를 바꿨습니다. 다음 잠금 해제부터 새 비밀번호를 쓰세요.'):secMsg('현재 비밀번호가 맞지 않아요.',1);}
  catch(e){secMsg(e.message,1);}finally{b.disabled=false;clearPw();}};
$('secExport').onclick=async()=>{
  const b=$('secExport');b.disabled=true;secMsg('암호화하는 중…');
  try{const extra={};for(const f of EXT.backup)Object.assign(extra,await f());
    const ok=await Sec.exportBackup($('secBkPw').value,{...extra,cfg:S.cfg,tasks:S.tasks,issues:S.issues,daily:S.daily,reports:S.repAll[SUB0]||{},subReports:S.repAll});
    ok?secMsg('암호화 백업 파일(.mechbak)을 저장했습니다. 원본 PDF는 들어가지 않으니 저장 폴더도 함께 보관하세요.'):secMsg('비밀번호가 맞지 않아요.',1);}
  catch(e){secMsg(e.message,1);}finally{b.disabled=false;clearPw();}};
$('secImport').onclick=async()=>{
  const f=$('secImpFile').files[0];if(!f){secMsg('백업 파일(.mechbak)을 고르세요.',1);return;}
  const b=$('secImport');
  if(b.dataset.armed!=='1'){b.dataset.armed='1';b.textContent='한 번 더 누르면 지금 자료를 백업 내용으로 바꿉니다';setTimeout(()=>{b.dataset.armed='';b.textContent='백업으로 복원';},4000);return;}
  b.dataset.armed='';b.textContent='백업으로 복원';b.disabled=true;secMsg('복원하는 중…');
  try{const d=await Sec.importBackup(f,$('secImpPw').value);
    if(d===false){secMsg('백업할 때 쓴 비밀번호가 맞지 않아요.',1);return;}
    await restoreData(d);secMsg('백업으로 복원했습니다.');}
  catch(e){secMsg(e.message,1);}finally{b.disabled=false;clearPw();$('secImpFile').value='';}};
async function restoreData(b){
  const SR=b.subReports&&typeof b.subReports==='object'?b.subReports:{[SUB0]:b.reports||{}};
  for(const [id,rs] of Object.entries(S.repAll))for(const k of Object.keys(rs))if(!(SR[id]||{})[k])await Sec.remove(repPath(id,k));
  await Sec.writeJSON(P.cfg,b.cfg||{});
  await Sec.writeJSON(P.tasks,{items:Array.isArray(b.tasks)?b.tasks:[]});
  await Sec.writeJSON(P.issues,{items:Array.isArray(b.issues)?b.issues:[]});
  for(const [id,rs] of Object.entries(SR)){if(!/^[a-z0-9]{1,24}$/i.test(id)||!rs||typeof rs!=='object')continue;
    for(const [k,r] of Object.entries(rs))if(isDate(k)&&r&&typeof r==='object'){const have=new Set(repFiles(S.repAll[id]?.[k]||{}).map(f=>f.path));const files=repFiles(r).filter(f=>have.has(f.path)).map(f=>({path:String(f.path),name:String(f.name||''),process:String(f.process||'')}));
      await Sec.writeJSON(repPath(id,k),{...r,date:k,files,file:files[0]?.path||''});}}
  const months={};for(const [k,v] of Object.entries(b.daily||{}))if(isDate(k))(months[k.slice(0,7)]=months[k.slice(0,7)]||{})[k]=v;
  for(const ym of new Set([...Object.keys(months),...Object.keys(S.daily).map(k=>k.slice(0,7))]))await Sec.writeJSON(P.daily(ym),{month:ym,days:months[ym]||{}});
  for(const f of EXT.restore)await f(b);
  await loadAll();refresh();
}
$('btnChangeDir').onclick=async()=>{try{await Sec.pickFolder();location.reload();}catch(e){if(e.name!=='AbortError')secMsg('폴더를 바꾸지 못했습니다.',1);}};

/* 현장 정보 */
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('btnCfg').onclick=()=>{const c=S.cfg;$('cSite').value=c.site||'';$('cTrade').value=c.trade||'';$('cCompany').value=c.company||'';$('cStart').value=c.start||'';$('cEnd').value=c.end||'';$('dCfg').showModal();};
$('fCfg').onsubmit=async e=>{e.preventDefault();$('dCfg').close();const c={site:$('cSite').value.trim(),trade:$('cTrade').value.trim(),company:$('cCompany').value.trim(),start:$('cStart').value,end:$('cEnd').value};
  if(await save(()=>Sec.writeJSON(P.cfg,c),'현장 정보를 저장했습니다.'))S.cfg=c;refresh();};

/* 잠글 때 저장 안 한 작성 내용은 암호화해서 임시 보관 → 잠금 해제 후 되살림 */
Sec.onBeforeLock(async()=>{
  for(const f of EXT.onBeforeLock)await f().catch(e=>console.error(e));
  await flushAllSaves().catch(()=>{});
  S.draftsBy[curSubId()]=S.drafts;
  for(const [id,ds] of Object.entries(S.draftsBy)){if(!ds||!ds.length)continue;const list=[];
    const seen=new Map();   // 한 파일에서 나온 여러 날짜는 원본을 한 번만 보관
    for(let i=0;i<ds.length;i++){const d=ds[i],o={...d};delete o.fileObj;
      if(d.fileObj){if(!seen.has(d.fileObj)){await Sec.writeBlob(draftPdfPath(id,i),d.fileObj);seen.set(d.fileObj,i);}o.pdfIdx=seen.get(d.fileObj);}list.push(o);}
    await Sec.writeJSON(draftPath(id),{drafts:list,at:new Date().toISOString()});}
});
async function restoreDrafts(){S.draftsBy={};
  for(const sb of subs()){const o=await Sec.readJSON(draftPath(sb.id));if(!o)continue;const out=S.draftsBy[sb.id]=[];
  const blobs=new Map();
  for(const d of o.drafts||[]){if(sb.id!==SUB0&&sb.name){d.company=sb.name;(d.entries||[]).forEach(e=>{if(e.company)e.company=sb.name;});}if(Array.isArray(d.entries)){d.entries=cleanEnts(d.entries);if(!d.entries.length)d.entries=[{name:'',process:'',trade:'',gongsu:1,count:1}];}if(d.pdfIdx!=null){if(!blobs.has(d.pdfIdx))blobs.set(d.pdfIdx,await Sec.readBlob(draftPdfPath(sb.id,d.pdfIdx),'application/pdf'));const b=blobs.get(d.pdfIdx);if(b)d.fileObj=b;delete d.pdfIdx;}out.push(d);}
  for(const i of blobs.keys())await Sec.remove(draftPdfPath(sb.id,i));
  await Sec.remove(draftPath(sb.id));}
  S.drafts=S.draftsBy[curSubId()]||[];
  if(S.drafts.length){S.tab.manpower=S.drafts.length>1?'load':'direct';setStatus(`잠그기 전에 작성 중이던 작업일보 ${S.drafts.length}건을 되살렸습니다.`,6000);}
}
Sec.onBroken(()=>setStatus('⚠ 저장된 파일 일부를 열지 못해 저장을 멈췄습니다. 다시 열어도 같으면 암호화 백업으로 복원하세요.'));

/* ======================= 잠금 화면 ======================= */
function gate(kind,note){
  const box=$('gateBox');box.replaceChildren();$('gate').hidden=false;
  const brand=h('div',{class:'brand',style:'border:0;padding:0'},h('div',{class:'logo'},icon('i-pipe')),h('div',null,h('b',null,'기계공사 관리'),h('span',null,'기계설비 공정 관리 플랫폼')));
  const msg=h('p',{class:'gmsg',role:'status','aria-live':'polite',text:note||''});
  const foot=h('p',{class:'gfoot',text:'🔒 모든 자료는 이 기기 안에만 암호화(AES-256)되어 저장되고, 외부 서버로 전송되지 않아요.'});
  const busy=(btn,on,label)=>{btn.disabled=on;if(label)btn.textContent=label;};
  const pwInput=(id,ac)=>h('input',{type:'password',id,autocomplete:ac,required:true,maxLength:128});
  if(kind==='unsupported'){box.append(brand,h('h2',null,'이 브라우저에서는 열 수 없어요'),h('p',null,'암호화 기능을 쓸 수 없는 환경입니다. 엣지나 크롬 최신 버전에서 https 주소로 열어 주세요.'),foot);return;}
  if(kind==='folder'){
    const touch=typeof matchMedia==='function'&&matchMedia('(pointer: coarse)').matches;
    const b=h('button',{class:touch?'sub':'primary'},'저장 폴더 선택 (PC)');
    const ib=h('button',{class:touch?'primary':'sub'},touch?'이 태블릿에 저장 (추천)':'이 기기 브라우저에 저장');
    ib.onclick=async()=>{if(!confirm('이 기기(태블릿) 안에 암호화해서 저장합니다.\n· 다른 기기(PC 폴더)와 자료가 자동으로 합쳐지지는 않습니다.\n· 브라우저 사이트 데이터를 지우면 함께 지워지니 [보안 설정 → 암호화 백업]을 자주 만들어 두세요.\n계속할까요?'))return;await Sec.useBrowser();afterFolder();};
    b.onclick=async()=>{try{await Sec.pickFolder();afterFolder();}catch(e){if(e.name!=='AbortError')msg.textContent='이 브라우저는 폴더에 쓰기 권한을 주지 않습니다. (태블릿·휴대폰은 폴더 저장이 안 됩니다) 위의 [이 태블릿에 저장]을 눌러 주세요.';}};
    box.append(brand,h('h2',null,touch?'어디에 저장할까요?':'저장 폴더를 선택하세요'),
      touch
        ?h('p',null,'태블릿·휴대폰은 PC 폴더 저장이 안 되고, ',h('b',null,'이 기기 안에 암호화해서 저장'),'합니다. 아래 추천 버튼을 눌러 바로 시작하세요.')
        :h('p',null,'작업일보·공정·이슈 기록과 원본 PDF가 고른 폴더 안에 암호화된 파일로 쌓입니다.'),
      touch?null:h('ol',null,h('li',null,'예: ',h('code',null,'D:\\기계공사관리'),' 처럼 빈 폴더를 하나 만들어 두세요.'),h('li',null,'아래 버튼으로 그 폴더를 고르고, 브라우저가 묻는 ',h('b',null,'파일 수정 허용'),'을 눌러 주세요.'),h('li',null,'다음 화면에서 비밀번호를 정합니다.')),
      h('div',{class:'btns'},touch?ib:b,touch?b:ib),msg,foot);return;}
  if(kind==='reconnect'){
    const b=h('button',{class:'primary'},'폴더 다시 연결'),o=h('button',{class:'sub'},'다른 폴더 선택');
    b.onclick=async()=>{try{if(await Sec.reconnect())afterFolder();else msg.textContent='허용해야 기록을 읽고 쓸 수 있습니다.';}catch(e){msg.textContent='연결하지 못했습니다. [다른 폴더 선택]으로 폴더를 다시 골라 주세요.';}};
    o.onclick=async()=>{try{await Sec.pickFolder();afterFolder();}catch(e){}};
    box.append(brand,h('h2',null,'저장 폴더 다시 연결'),h('p',null,`지난번에 쓰던 폴더 "${Sec.folderName()}"에 다시 연결합니다. 브라우저가 묻는 "파일 수정 허용"을 눌러 주세요.`),h('div',{class:'btns'},b,o),msg,foot);return;}
  if(kind==='tab'){
    const b=h('button',{class:'primary'},'이 창에서 열기');
    b.onclick=async()=>{busy(b,true,'다른 창을 잠그는 중…');if(await Sec.takeover())afterFolder();else{busy(b,false,'이 창에서 열기');msg.textContent='다른 창이 응답하지 않습니다. 다른 창을 닫고 다시 눌러 주세요.';}};
    box.append(brand,h('h2',null,'다른 창에서 열려 있어요'),h('p',null,'두 창에서 같이 고치면 나중에 저장한 쪽이 다른 쪽 기록을 덮어쓸 수 있어서, 한 번에 한 창에서만 열립니다. 이 창에서 열면 다른 창은 작성 내용을 보관하고 잠깁니다.'),h('div',{class:'btns'},b),msg,foot);return;}
  if(kind==='setup'){
    const site=h('input',{type:'text',id:'gSite',maxLength:40,placeholder:'예) ○○아파트 신축공사'}),comp=h('input',{type:'text',id:'gComp',maxLength:40,placeholder:'예) ○○설비 / 홍길동'});
    const pw=pwInput('gPw','new-password'),pw2=pwInput('gPw2','new-password'),go=h('button',{class:'primary',type:'submit'},'시작하기');
    const hint=h('p',{class:'ghint',text:`비밀번호: ${Sec.minLength}자 이상, 영문·숫자·특수문자 중 2가지 이상`});
    pw.oninput=()=>{const p=Sec.pwProblem(pw.value);hint.textContent=pw.value?(p||'사용할 수 있는 비밀번호예요.'):`비밀번호: ${Sec.minLength}자 이상, 영문·숫자·특수문자 중 2가지 이상`;hint.style.color=pw.value&&!p?'#4cc38a':'';};
    const f=h('form',{autocomplete:'off',onsubmit:async e=>{e.preventDefault();
      const p=Sec.pwProblem(pw.value);if(p){msg.textContent=p;return;}if(pw.value!==pw2.value){msg.textContent='비밀번호 두 칸이 서로 달라요.';return;}
      busy(go,true,'암호화 열쇠를 만드는 중…');
      try{await Sec.setup(pw.value);pw.value=pw2.value='';await loadAll();
        const c={...S.cfg,trade:S.cfg.trade||'기계설비'};if(site.value.trim())c.site=site.value.trim().slice(0,40);if(comp.value.trim())c.company=comp.value.trim().slice(0,40);
        await Sec.writeJSON(P.cfg,c);S.cfg=c;await enter();}
      catch(err){msg.textContent=err.message;busy(go,false,'시작하기');}}},
      h('input',{type:'text',name:'username',value:'MECH-PM',autocomplete:'username',hidden:true}),
      h('div',{class:'g2'},h('label',null,'현장명',site),h('label',null,'업체 / 담당자',comp)),
      h('label',null,'비밀번호',pw),hint,h('label',null,'비밀번호 확인',pw2),
      h('p',{class:'gwarn'},'⚠️ 비밀번호를 잊으면 자료를 ',h('b',null,'복구할 수 없어요'),'. 비밀번호는 현장 관리자만 알고, 주기적으로 ',h('b',null,'암호화 백업'),'을 만들어 두세요.'),go);
    box.append(brand,h('h2',null,'처음 설정'),h('p',null,Sec.mode()==='fs'?`저장 폴더 "${Sec.folderName()}"에 쓸 비밀번호를 정합니다. 현장명과 담당자 이름도 암호화해서 보관합니다.`:'비밀번호를 정합니다. 현장명과 담당자 이름도 암호화해서 보관합니다.'),f,msg,foot);
    setTimeout(()=>site.focus(),50);return;}
  if(kind==='unlock'){
    const pw=pwInput('gPw','current-password'),go=h('button',{class:'primary',type:'submit'},'잠금 해제');
    const f=h('form',{autocomplete:'off',onsubmit:async e=>{e.preventDefault();busy(go,true,'확인하는 중…');
      try{const ok=await Sec.unlock(pw.value);pw.value='';if(ok){await enter();return;}
        const w=Sec.waitSeconds();msg.textContent=w?`비밀번호가 맞지 않아요. ${w}초 뒤에 다시 시도할 수 있어요.`:'비밀번호가 맞지 않아요.';}
      catch(err){msg.textContent=err.message;}
      busy(go,false,'잠금 해제');pw.focus();}},
      h('input',{type:'text',name:'username',value:'MECH-PM',autocomplete:'username',hidden:true}),h('label',null,'비밀번호',pw),go);
    const forgot=h('button',{type:'button',class:'link'},'비밀번호를 잊었어요');forgot.onclick=()=>gate('forgot');
    box.append(brand,h('h2',null,'잠금 해제'),h('p',null,Sec.mode()==='fs'?`저장 폴더: ${Sec.folderName()}`:'브라우저 내부 저장'),f,msg,h('p',{class:'gforgot'},forgot),foot);
    setTimeout(()=>pw.focus(),50);return;}
  if(kind==='forgot'){
    const back=h('button',{class:'sub'},'돌아가기');back.onclick=()=>gate('unlock');
    const btns=h('div',{class:'btns'});
    if(Sec.hasFS){const nb=h('button',{class:'primary'},'다른 빈 폴더로 새로 시작');nb.onclick=async()=>{try{await Sec.pickFolder();location.reload();}catch(e){}};btns.append(nb);}
    btns.append(back);
    box.append(brand,h('h2',null,'비밀번호를 잊었을 때'),
      h('p',null,'자료는 비밀번호로만 풀리도록 암호화되어 있어서, 비밀번호 없이는 누구도(만든 사람도) 열 수 없습니다.'),
      h('ol',null,h('li',null,'지금 폴더의 자료는 ',h('b',null,'지우지 않고 그대로 둡니다'),'. 비밀번호가 생각나면 그 폴더를 다시 열면 됩니다.'),
        h('li',null,'암호화 백업(.mechbak)이 있으면 새로 시작한 뒤 [보안 설정 → 백업 가져오기]에서 ',h('b',null,'백업할 때의 비밀번호'),'로 되살릴 수 있습니다.'),
        h('li',null,'새로 시작하려면 다른 빈 폴더를 고르고 새 비밀번호를 정하세요.')),btns,foot);return;}
}
async function afterFolder(){
  if(!(await Sec.tabReady())){gate('tab');return;}
  gate(await Sec.hasMeta()?'unlock':'setup');
}
async function enter(){
  if(Sec.mode()==='idb'){try{S.persisted=await Sec.requestPersist();}catch(_){S.persisted=false;}}   // 설정·잠금해제 동작 직후 영구 저장 요청 (브라우저가 자료를 안 비우도록)
  try{await loadAll();await restoreDrafts();}catch(e){setStatus(e.message);}
  $('gate').hidden=true;refresh();
}
async function boot(){
  if(!Sec||!Sec.supported){gate('unsupported');return;}
  try{const c=await Sec.connect();
    if(c==='unsupported'){gate('unsupported');return;}
    if(c==='nofolder'){gate('folder');return;}
    if(c==='ask'){gate('reconnect');return;}
    await afterFolder();
  }catch(e){gate('folder','저장 폴더를 열지 못했습니다: '+e.message);}
}
/* 따로 된 메뉴 파일 등록 (index.html 에서 app.js 보다 먼저 불러옴) */
const API=Object.freeze({h,icon,$,pad,iso,parse,TODAY,DOW,uid,armed,setStatus,download,Sec,S,MODULES,EXT,save,refresh,openTab,cur,fitPapers,printDoc,loadScript,verifyFile,updIssues,companyNames});
for(const reg of (window.MECH_PLUGINS||[]))try{reg(API);}catch(e){console.error('메뉴를 불러오지 못했습니다',e);}
refresh();boot();
/* 설치형 앱(PWA) · 현장 오프라인 대응 — 앱 껍데기만 캐시(사용자 자료는 건드리지 않음) */
if('serviceWorker' in navigator)addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
})();
