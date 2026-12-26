/* =====================================================================
   회의록 · 현장 서명 (MECH-PM 메뉴)
   - 태블릿(갤럭시탭 등)에서 회의록 작성 → 참석 업체가 화면에 직접 서명
   - [PC로 보내기] : PC 공개키로 암호화한 전달 파일(.txt)을 안드로이드 공유 창 → 구글 드라이브로 올림
   - PC : 저장 폴더의 "회의록/수신함"(또는 따로 고른 드라이브 폴더)을 지켜보다가 자동으로 가져옴
   - PDF : 원래 양식(forms/meeting-minutes.pdf) 위에 글자·서명을 얹어 만듦 (미리보기도 같은 그림)
   전달 파일은 그 PC만 열 수 있고(ECDH P-256 + AES-256-GCM), 저장은 모두 보안 코어(MSec)로 암호화됩니다.
   ===================================================================== */
(function(){
"use strict";
(window.MECH_PLUGINS=window.MECH_PLUGINS||[]).push(function(A){
const {h,icon,$,pad,iso,parse,TODAY,DOW,uid,armed,setStatus,download,Sec,MODULES,EXT,save,refresh,openTab,cur,fitPapers,loadScript,verifyFile}=A;
const subtle=crypto.subtle,te=new TextEncoder(),td=new TextDecoder();
const isDate=s=>/^\d{4}-\d{2}-\d{2}$/.test(s||'');
const nowIso=()=>new Date().toISOString();
const b64=u8=>{let s='';for(let i=0;i<u8.length;i+=0x8000)s+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000));return btoa(s);};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const b64u=u8=>b64(u8).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const unb64u=s=>unb64(s.replace(/-/g,'+').replace(/_/g,'/')+'==='.slice((s.length+3)%4));
const rnd=n=>crypto.getRandomValues(new Uint8Array(n));
const hex=u8=>[...u8].map(b=>b.toString(16).padStart(2,'0')).join('');
const sha256=async u8=>new Uint8Array(await subtle.digest('SHA-256',u8));

/* ---------------- 저장 위치 (모두 암호화) ----------------
   회의록/기록/2026/<id>.enc   회의록 한 건 (서명 그림 포함)
   회의록/설정/받기열쇠.enc     이 PC의 받기 열쇠(개인키)
   회의록/설정/보낼곳.enc       이 태블릿이 보낼 PC의 공개키
   회의록/수신함/*.txt          태블릿이 보낸 전달 파일 (가져오면 지움) */
const MP={rec:r=>`회의록/기록/${(isDate(r.date)?r.date:TODAY).slice(0,4)}/${r.id}`,dir:'회의록/기록',recv:'회의록/설정/받기열쇠',link:'회의록/설정/보낼곳',self:'회의록/설정/내열쇠'};
const MAXP=12;                       // 양식 참가자 칸 (왼쪽 6 + 오른쪽 6)
const MAGIC='MECHPM-MEETING-1';
const M={list:{},cur:null,q:'',recv:null,recvKey:null,self:null,selfKey:null,link:null,inbox:{st:null,at:0,busy:false,bad:new Map(),err:'',got:0}};

/* ---------------- 자료 정리 (받은 파일·백업은 믿지 않고 다시 다듬음) ---------------- */
const str=(v,n)=>String(v??'').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'').slice(0,n);
const okSig=v=>typeof v==='string'&&v.length<600000&&/^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(v)?v:'';
function clean(r){r=r&&typeof r==='object'?r:{};
  return{id:/^[a-z0-9]{6,40}$/.test(r.id)?r.id:uid(),date:isDate(r.date)?r.date:TODAY,time:/^\d{2}:\d{2}$/.test(r.time)?r.time:'',timeEnd:/^\d{2}:\d{2}$/.test(r.timeEnd)?r.timeEnd:'',
    place:str(r.place,120),title:str(r.title,160),body:str(r.body,30000).replace(/\r\n?/g,'\n'),
    people:(Array.isArray(r.people)?r.people:[]).slice(0,MAXP).map(p=>({org:str(p?.org,40),rank:str(p?.rank,30),name:str(p?.name,30),sig:okSig(p?.sig),sigAt:str(p?.sigAt,30)})),
    created:str(r.created,30),updated:str(r.updated,30),sentAt:str(r.sentAt,30),recvAt:str(r.recvAt,30),via:r.via==='tablet'?'tablet':'',unread:!!r.unread,endManual:!!r.endManual,vok:!!r.vok,pdfOut:str(r.pdfOut,220)};}
const blank=()=>({...clean({id:'preview000'}),date:'',time:''});   // 빈 양식 미리보기
const strip=r=>{const o={};for(const [k,v] of Object.entries(r))if(k[0]!=='_')o[k]=v;return o;};
const sigN=r=>r.people.filter(p=>p.sig).length;
const signed=r=>r.people.some(p=>p.sig);
const curRec=()=>M.list[M.cur]||null;
const sorted=()=>Object.values(M.list).sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time)||(b.created||'').localeCompare(a.created||''));
function whenText(r){if(!isDate(r.date))return '';const d=parse(r.date);
  return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일 (${DOW[d.getDay()]})`+(r.time?` ${r.time}`:'')+(r.timeEnd?` ~ ${r.timeEnd}`:'');}
function stateChip(r){
  if(r.via==='tablet')return r.unread?['새로 받음','c-bad']:['태블릿에서 받음','c-ok'];
  if(r.sentAt)return r.updated&&r.updated>r.sentAt?['보낸 뒤 고침','c-warn']:['PC로 보냄','c-ok'];
  return signed(r)?['서명 중','c-info']:['작성 중','c-mute'];}

/* ---------------- 불러오기 · 저장 ---------------- */
async function loadAll(){
  M.list={};
  for(const p of await Sec.list(MP.dir)){const raw=await Sec.readJSON(p);if(!raw)continue;const r=clean(raw);r._path=p;M.list[r.id]=r;}
  if(M.cur&&!M.list[M.cur])M.cur=null;
  M.recv=await Sec.readJSON(MP.recv);M.recvKey=null;
  if(M.recv?.jwk)try{M.recvKey=await subtle.importKey('jwk',M.recv.jwk,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);}catch(e){console.error(e);M.recv=null;}
  M.link=await Sec.readJSON(MP.link);
  M.self=await Sec.readJSON(MP.self);M.selfKey=null;
  if(M.self?.jwk)try{M.selfKey=await subtle.importKey('jwk',M.self.jwk,{name:'ECDH',namedCurve:'P-256'},false,['deriveBits']);}catch(e){console.error(e);M.self=null;}
  M.inbox.bad.clear();setTimeout(()=>scanInbox(),300);
}
EXT.onLoad.push(loadAll);
const timers=new Map();
function queue(r,ms){clearTimeout(timers.get(r.id));timers.set(r.id,setTimeout(()=>persist(r),ms??600));saveState('저장 중…');}
async function persist(r){timers.delete(r.id);if(!M.list[r.id])return;const p=MP.rec(r);
  const ok=await save(async()=>{await Sec.writeJSON(p,strip(r));if(r._path&&r._path!==p)await Sec.remove(r._path);});
  if(ok)r._path=p;saveState(ok?'자동 저장됨':'저장 실패',ok?'ok':'bad');}
async function flushAll(){for(const [id,t] of [...timers]){clearTimeout(t);timers.delete(id);const r=M.list[id];if(r)await persist(r);}}
EXT.onBeforeLock.push(flushAll);
function saveState(t,cls){const s=$('mtSave');if(s){s.textContent=t;s.className='savestate'+(cls?' '+cls:'');}}
/* 끝 시간 = 마지막으로 저장된 시각 (회의 당일만, 직접 적은 경우는 그대로 둠) */
const hhmm=d=>`${pad(d.getHours())}:${pad(d.getMinutes())}`;
function stampEnd(r){if(r.endManual||r.date!==iso(new Date()))return;r.timeEnd=hhmm(new Date());const e=$('mtTimeEnd');if(e&&document.activeElement!==e)e.value=r.timeEnd;}
function touch(r,opt){r.updated=nowIso();if(!opt?.keepEnd)stampEnd(r);queue(r);if(!opt?.noPreview)schedulePreview();}
const DEFAULT_PLACE='현장사무실';
function newRec(){const t=hhmm(new Date());   // 시작 = 작성을 시작한 시각
  const r=clean({id:uid(),date:iso(new Date()),time:t,timeEnd:t,place:DEFAULT_PLACE,created:nowIso(),updated:nowIso()});M.list[r.id]=r;M.cur=r.id;queue(r,0);return r;}
async function saveNow(r){const was=r.endManual;r.updated=nowIso();stampEnd(r);queue(r,0);await flushAll();schedulePreview();
  setStatus(`저장했습니다 · ${r.time||''}${r.timeEnd?' ~ '+r.timeEnd:''}`+(was?' (끝 시간은 직접 적은 값 유지)':''),5000);refresh();}
async function delRec(r){clearTimeout(timers.get(r.id));timers.delete(r.id);
  if(await save(async()=>{if(r._path)await Sec.remove(r._path);},r.pdfOut?`회의록을 지웠습니다. (PDF 폴더의 "${r.pdfOut}" 파일은 그대로 둡니다)`:'회의록을 지웠습니다.')){delete M.list[r.id];if(M.cur===r.id)M.cur=null;}openTab('list');}

/* 백업(.mechbak)에도 회의록·연결 열쇠를 함께 넣고, 복원 때 되살림 */
EXT.backup.push(async()=>{await flushAll();return{meetings:Object.values(M.list).map(strip),meetRecv:M.recv||null,meetLink:M.link||null,meetSelf:M.self||null};});
EXT.restore.push(async b=>{
  const keep=new Set();
  for(const raw of Array.isArray(b.meetings)?b.meetings:[]){const r=clean(raw);keep.add(r.id);await Sec.writeJSON(MP.rec(r),r);const old=M.list[r.id];if(old?._path&&old._path!==MP.rec(r))await Sec.remove(old._path);}
  for(const r of Object.values(M.list))if(!keep.has(r.id)&&r._path)await Sec.remove(r._path);
  if(b.meetRecv?.jwk&&b.meetRecv?.pub)await Sec.writeJSON(MP.recv,b.meetRecv);
  if(b.meetLink?.pub)await Sec.writeJSON(MP.link,b.meetLink);
  if(b.meetSelf?.jwk&&b.meetSelf?.pub)await Sec.writeJSON(MP.self,b.meetSelf);
});

/* ---------------- 양식 · 그리기 (미리보기와 PDF가 같은 함수를 씀) ----------------
   좌표 단위는 PDF pt(1/72인치), 위쪽이 0. forms/meeting-minutes.pdf 에서 잰 값 */
const PAGE={w:595.2,h:841.68};
const G={date:[77.3,95.1],place:[96.0,114.4],title:[115.3,133.7],valX:[95.2,566.6],
  pTop:173.3,pPitch:19.33,pRows:6,
  cols:[{org:[27.6,94.2],rank:[95.2,144.4],name:[145.3,294.1]},{org:[296.8,365.9],rank:[366.9,416.1],name:[417.1,566.6]}],
  body:[{top:289.2,bottom:752.0,n:24},{top:77.3,bottom:810.6,n:38}],bodyX:[95.2,566.6]};
const FONT='"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo","Noto Sans KR","Noto Sans CJK KR",sans-serif';
const BODY_PT=10,BODY_PAD=6,BODY_W=G.bodyX[1]-G.bodyX[0]-BODY_PAD*2;
const INK='#111622',SIG_INK='#111111';
let scratch=null;
function measureCtx(){if(!scratch)scratch=document.createElement('canvas').getContext('2d');return scratch;}
function wrapLines(text){const ctx=measureCtx();ctx.font=`${BODY_PT}px ${FONT}`;const W=BODY_W,fits=t=>ctx.measureText(t).width<=W,out=[];
  for(const para of String(text||'').split('\n')){
    if(!para.trim()){out.push('');continue;}
    let line='';
    for(const tk of para.match(/\s+|\S+\s*/g)||[]){
      if(fits((line+tk).trimEnd())){line+=tk;continue;}
      if(line.trim()){out.push(line.trimEnd());line='';}
      let w=tk.replace(/^\s+/,'');
      while(w&&!fits(w.trimEnd())){let i=1;while(i<w.length&&fits(w.slice(0,i+1)))i++;out.push(w.slice(0,i));w=w.slice(i);}
      line=w;}
    out.push(line.trimEnd());}
  while(out.length&&out[out.length-1]==='')out.pop();
  return out;}
function layout(r){const lines=wrapLines(r.body),n0=G.body[0].n,n1=G.body[1].n,pages=[{tpl:0,lines:lines.slice(0,n0)}];
  for(let i=n0;i<lines.length;i+=n1)pages.push({tpl:1,lines:lines.slice(i,i+n1)});return pages;}
function fitText(ctx,t,x,y,maxW,size,align){t=String(t||'');if(!t)return;let s=size;ctx.font=`${s}px ${FONT}`;
  while(s>6&&ctx.measureText(t).width>maxW){s-=0.25;ctx.font=`${s}px ${FONT}`;}
  if(ctx.measureText(t).width>maxW){while(t.length>1&&ctx.measureText(t+'…').width>maxW)t=t.slice(0,-1);t+='…';}
  ctx.textAlign=align||'left';ctx.fillText(t,x,y);}
const mid=([a,b])=>(a+b)/2;
const sigCache=new Map();
function sigImg(src){if(!sigCache.has(src))sigCache.set(src,new Promise(res=>{const i=new Image();i.onload=()=>res(i);i.onerror=()=>res(null);i.src=src;}));return sigCache.get(src);}
async function sigImgs(r){const m=new Map();for(const p of r.people)if(p.sig)m.set(p.sig,await sigImg(p.sig));return m;}
/* 한 쪽 위에 글자·서명을 그림. ctx 는 이미 sc(px/pt)배로 그릴 준비가 된 상태가 아니어도 됨 */
function paintPage(ctx,pg,r,imgs,sc,pi,pn){
  ctx.save();ctx.scale(sc,sc);ctx.fillStyle=INK;ctx.textBaseline='middle';
  if(pg.tpl===0){
    const vx=G.valX[0]+8,vw=G.valX[1]-G.valX[0]-16;
    fitText(ctx,whenText(r),vx,mid(G.date)+0.5,vw,10.5);
    fitText(ctx,r.place,vx,mid(G.place)+0.5,vw,10.5);
    fitText(ctx,r.title,vx,mid(G.title)+0.5,vw,10.5);
    r.people.slice(0,MAXP).forEach((p,i)=>{const c=G.cols[i<G.pRows?0:1],row=i%G.pRows,top=G.pTop+row*G.pPitch,y=top+G.pPitch/2+0.5;
      fitText(ctx,p.org,mid(c.org),y,c.org[1]-c.org[0]-6,9,'center');
      fitText(ctx,p.rank,mid(c.rank),y,c.rank[1]-c.rank[0]-6,9,'center');
      const nw=c.name[1]-c.name[0],split=c.name[0]+nw*0.5;
      fitText(ctx,p.name,(c.name[0]+split)/2,y,split-c.name[0]-6,9.5,'center');
      const im=p.sig&&imgs.get(p.sig);
      if(im){const bw=c.name[1]-split-4,bh=G.pPitch*1.35,k=Math.min(bw/im.width,bh/im.height),w=im.width*k,hh=im.height*k;
        ctx.drawImage(im,split+(bw-w)/2+2,top+G.pPitch/2-hh/2,w,hh);}});}
  const b=G.body[pg.tpl],pitch=(b.bottom-b.top)/b.n;ctx.font=`${BODY_PT}px ${FONT}`;ctx.textAlign='left';
  pg.lines.forEach((t,i)=>{if(t)ctx.fillText(t,G.bodyX[0]+BODY_PAD,b.top+pitch*i+pitch/2+0.5);});
  if(pn>1){ctx.font=`8.5px ${FONT}`;ctx.textAlign='center';ctx.fillStyle='#555c6b';ctx.fillText(`- ${pi+1} / ${pn} -`,PAGE.w/2,826);}
  ctx.restore();}

/* 양식 PDF: 파일 지문(SHA-384)을 확인한 뒤에만 씀 */
const TPL='forms/meeting-minutes.pdf';
let tplBuf=null,tplBg=null;
async function tplBytes(){if(!tplBuf)tplBuf=verifyFile(TPL).then(b=>new Uint8Array(b)).catch(e=>{tplBuf=null;throw e;});return (await tplBuf).slice();}
const BG_SC=2*794/PAGE.w;           // 미리보기 배경: 화면 A4(794px)의 2배
async function tplBackgrounds(){if(tplBg)return tplBg;
  tplBg=(async()=>{if(!window.pdfjsLib)throw new Error('PDF 읽기 도구(lib 폴더)를 찾지 못했습니다.');
    const doc=await pdfjsLib.getDocument({data:await tplBytes(),isEvalSupported:false,cMapUrl:'lib/cmaps/',cMapPacked:true}).promise;const out=[];
    for(let i=1;i<=2;i++){const pg=await doc.getPage(i),vp=pg.getViewport({scale:BG_SC}),c=document.createElement('canvas');c.width=Math.round(vp.width);c.height=Math.round(vp.height);
      await pg.render({canvasContext:c.getContext('2d'),viewport:vp}).promise;out.push(c);}
    return out;})().catch(e=>{tplBg=null;throw e;});
  return tplBg;}
async function buildPdf(r){
  await loadScript('lib/pdf-lib.min.js');
  const src=await PDFLib.PDFDocument.load(await tplBytes()),out=await PDFLib.PDFDocument.create();
  const pages=layout(r),imgs=await sigImgs(r),SC=3;   // 216dpi
  for(let i=0;i<pages.length;i++){const [pg]=await out.copyPages(src,[pages[i].tpl]);out.addPage(pg);
    const {width,height}=pg.getSize(),c=document.createElement('canvas');c.width=Math.round(width*SC);c.height=Math.round(height*SC);
    paintPage(c.getContext('2d'),pages[i],r,imgs,SC,i,pages.length);
    const png=await out.embedPng(new Uint8Array(await (await new Promise(res=>c.toBlob(res,'image/png'))).arrayBuffer()));
    pg.drawImage(png,{x:0,y:0,width,height});}
  out.setTitle('회의록'+(r.title?' - '+r.title:''));out.setCreator('MECH-PM');out.setProducer('MECH-PM');out.setCreationDate(new Date());
  return new Blob([await out.save()],{type:'application/pdf'});}
const pdfName=r=>`회의록_${r.date}${r.title?'_'+r.title.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'').replace(/\s+/g,' ').trim().slice(0,40):''}.pdf`;
async function savePdf(r,openIt){
  await flushAll();setStatus('PDF 만드는 중…');
  try{const blob=await buildPdf(r);
    if(openIt){const url=URL.createObjectURL(blob);const w=window.open(url,'_blank','noopener');if(!w)download(pdfName(r),blob,'application/pdf');setTimeout(()=>URL.revokeObjectURL(url),60000);setStatus('',1);}
    else{download(pdfName(r),blob,'application/pdf');setStatus(`PDF를 저장했습니다: ${pdfName(r)}`,5000);}}
  catch(e){console.error(e);setStatus('PDF를 만들지 못했습니다: '+(e.message||e.name));}}

/* ---------------- 미리보기 ---------------- */
let pvTimer=null,pvZoom=1,pvRO=null,fcT=0,pvApply=null,pvUser=false;
function schedulePreview(){clearTimeout(pvTimer);pvTimer=setTimeout(drawPreview,250);}
async function drawPreview(){
  const cvs=[...document.querySelectorAll('#preview canvas.mtpage')];if(!cvs.length)return;
  const r=curRec()||blank(),pages=layout(r);
  if(pages.length!==cvs.length){const box=$('preview');box.replaceChildren();MOD.preview(box);fitPapers();return;}
  let bgs;try{bgs=await tplBackgrounds();}catch(e){console.error(e);const n=$('mtPvMsg');if(n)n.textContent='양식 파일을 불러오지 못했습니다: '+e.message;return;}
  const imgs=await sigImgs(r);
  cvs.forEach((c,i)=>{const ctx=c.getContext('2d');ctx.setTransform(1,0,0,1,0,0);ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(bgs[pages[i].tpl],0,0,c.width,c.height);paintPage(ctx,pages[i],r,imgs,c.width/PAGE.w,i,pages.length);});}
/* 작성 중인 본문 줄로 미리보기를 자동 확대·이동 */
const FOCUS_ZOOM=1.7;
function followCaret(){try{
  const ta=document.getElementById('mtBody'),view=document.querySelector('.mtpv-view');if(!ta||!view)return;
  const cvs=[...view.querySelectorAll('canvas.mtpage')];if(!cvs.length)return;
  if(!pvUser&&pvZoom<1.2&&pvApply){pvZoom=FOCUS_ZOOM;pvApply();}   /* 작성 시작하면 그 부분을 자동 확대(손으로 조절했으면 그 배율 유지) */
  const caret=ta.selectionStart==null?ta.value.length:ta.selectionStart;
  const line=Math.max(0,wrapLines(ta.value.slice(0,caret)).length-1);
  const n0=G.body[0].n,n1=G.body[1].n;let page,ly;
  if(line<n0){const b=G.body[0];page=0;ly=b.top+(b.bottom-b.top)/b.n*(line+0.5);}
  else{const b=G.body[1];page=1+Math.floor((line-n0)/n1);ly=b.top+(b.bottom-b.top)/b.n*(((line-n0)%n1)+0.5);}
  const cv=cvs[Math.min(page,cvs.length-1)],vr=view.getBoundingClientRect(),cr=cv.getBoundingClientRect();
  const y=(cr.top-vr.top)+view.scrollTop+(ly/PAGE.h)*cr.height;
  const x=(cr.left-vr.left)+view.scrollLeft+(G.bodyX[0]/PAGE.w)*cr.width;
  view.scrollTo({top:Math.max(0,y-view.clientHeight*0.4),left:Math.max(0,x-view.clientWidth*0.06),behavior:'smooth'});
}catch(_){}}
const followSoon=()=>{clearTimeout(fcT);fcT=setTimeout(followCaret,180);};

/* ---------------- 서명 받기 (전체 화면 서명 칸) ---------------- */
function trimSig(cv){const w=cv.width,hh=cv.height,d=cv.getContext('2d').getImageData(0,0,w,hh).data;let x0=w,y0=hh,x1=-1,y1=-1;
  for(let y=0;y<hh;y++){const row=y*w*4;for(let x=0;x<w;x++)if(d[row+x*4+3]>10){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;}}
  if(x1<0)return '';const m=8;x0=Math.max(0,x0-m);y0=Math.max(0,y0-m);x1=Math.min(w-1,x1+m);y1=Math.min(hh-1,y1+m);
  const sw=x1-x0+1,sh=y1-y0+1,k=Math.min(1,200/sh,700/sw),o=document.createElement('canvas');o.width=Math.max(1,Math.round(sw*k));o.height=Math.max(1,Math.round(sh*k));
  const ox=o.getContext('2d');ox.imageSmoothingQuality='high';ox.drawImage(cv,x0,y0,sw,sh,0,0,o.width,o.height);return o.toDataURL('image/png');}
function signDialog(r,idx){
  const isNew=idx==null,p=isNew?{org:'',rank:'',name:''}:r.people[idx];
  if(isNew&&r.people.length>=MAXP){setStatus(`양식의 참가자 칸은 ${MAXP}명까지입니다.`,5000);return;}
  const org=h('input',{value:p.org,maxLength:40,placeholder:'예: ○○설비',list:'mtOrgList',autocomplete:'off'}),rank=h('input',{value:p.rank,maxLength:30,placeholder:'예: 소장',autocomplete:'off'}),name=h('input',{value:p.name,maxLength:30,placeholder:'예: 홍길동',autocomplete:'off'});
  const cv=h('canvas',{class:'sigpad','aria-label':'서명 칸'}),msg=h('p',{class:'sigmsg'});
  const done=h('button',{type:'button',class:'primary'},'서명 완료'),clr=h('button',{type:'button'},'다시 쓰기'),cancel=h('button',{type:'button',class:'ghost'},'취소');
  const dlg=h('dialog',{class:'sigdlg'},h('div',{class:'sighead'},
      h('div',null,h('b',null,'회의록 서명'),h('span',{text:[whenText(r),r.title].filter(Boolean).join(' · ')||'회의록'})),cancel),
    h('div',{class:'sigfields'},h('label',{class:'f'},'소속 (업체)',org),h('label',{class:'f'},'직급',rank),h('label',{class:'f'},'성명',name)),
    h('div',{class:'sigbox'},cv,h('span',{class:'sigph',text:'여기에 서명해 주세요'})),msg,
    h('div',{class:'fa'},clr,done));
  document.body.append(dlg);dlg.addEventListener('close',()=>dlg.remove());dlg.showModal();
  const dpr=Math.max(1,window.devicePixelRatio||1),ctx=cv.getContext('2d');
  const size=()=>{const b=cv.getBoundingClientRect();cv.width=Math.round(b.width*dpr);cv.height=Math.round(b.height*dpr);ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle=SIG_INK;};
  size();let strokes=0,last=null,lastW=0;
  const onRs=()=>{if(!strokes)size();};window.addEventListener('resize',onRs);dlg.addEventListener('close',()=>window.removeEventListener('resize',onRs));
  const pt=e=>{const b=cv.getBoundingClientRect();return{x:(e.clientX-b.left)*dpr,y:(e.clientY-b.top)*dpr,w:(e.pointerType==='pen'&&e.pressure>0?0.55+e.pressure*0.9:1)*4*dpr};};
  cv.onpointerdown=e=>{e.preventDefault();cv.setPointerCapture(e.pointerId);last=pt(e);lastW=last.w;strokes++;dlg.classList.add('inked');
    ctx.beginPath();ctx.fillStyle=SIG_INK;ctx.arc(last.x,last.y,last.w/2,0,Math.PI*2);ctx.fill();};
  cv.onpointermove=e=>{if(!last)return;e.preventDefault();const evs=e.getCoalescedEvents?e.getCoalescedEvents():[];
    for(const ev of evs.length?evs:[e]){const q=pt(ev);const w=lastW*0.6+q.w*0.4;
      ctx.lineWidth=w;ctx.beginPath();ctx.moveTo(last.x,last.y);ctx.lineTo(q.x,q.y);ctx.stroke();last=q;lastW=w;}};
  cv.onpointerup=cv.onpointercancel=()=>{last=null;};
  clr.onclick=()=>{ctx.clearRect(0,0,cv.width,cv.height);strokes=0;dlg.classList.remove('inked');msg.textContent='';};
  cancel.onclick=()=>dlg.close();
  done.onclick=()=>{
    if(!org.value.trim()||!name.value.trim()){msg.textContent='소속과 성명을 적어 주세요.';(org.value.trim()?name:org).focus();return;}
    const sig=strokes?trimSig(cv):'';if(!sig){msg.textContent='서명 칸에 서명해 주세요.';return;}
    const np={org:org.value.trim(),rank:rank.value.trim(),name:name.value.trim(),sig,sigAt:nowIso()};
    if(isNew)r.people.push(np);else r.people[idx]=np;
    dlg.close();touch(r);refresh();setStatus(`${np.org} ${np.name} 님 서명을 받았습니다.`,4000);};
  setTimeout(()=>{(isNew?org:cv).focus?.();},60);
}

/* ---------------- PC ↔ 태블릿 연결 (공개키 방식) ----------------
   PC : 받기 열쇠(ECDH P-256) 생성 → 공개키를 QR/연결 코드로 보여줌 (개인키는 암호화 저장, 밖으로 안 나감)
   태블릿 : QR을 찍어 공개키 저장 → 보낼 때마다 일회용 열쇠로 암호화 → 그 PC만 풀 수 있음 */
const ECDH={name:'ECDH',namedCurve:'P-256'};
async function kidOf(pubRaw){return hex((await sha256(pubRaw)).subarray(0,8));}
const kidShow=k=>String(k||'').slice(0,8).toUpperCase().replace(/^(.{4})/,'$1-');
async function linkCode(pubRaw){return `MPM1-${b64u(pubRaw)}-${b64u(await sha256(pubRaw)).slice(0,6)}`;}
async function parseCode(s){const m=String(s||'').replace(/\s+/g,'').match(/^MPM1-([A-Za-z0-9_-]{87})-([A-Za-z0-9_-]{6})$/);
  if(!m)throw new Error('연결 코드 형식이 아니에요. PC 화면의 QR이나 코드를 그대로 넣어 주세요.');
  const raw=unb64u(m[1]);if(b64u(await sha256(raw)).slice(0,6)!==m[2])throw new Error('연결 코드가 잘못 옮겨졌어요. 다시 확인해 주세요.');
  await subtle.importKey('raw',raw,ECDH,false,[]);return raw;}
async function makeRecvKey(){
  const kp=await subtle.generateKey(ECDH,true,['deriveBits']);const pub=new Uint8Array(await subtle.exportKey('raw',kp.publicKey));
  const rec={jwk:await subtle.exportKey('jwk',kp.privateKey),pub:b64(pub),kid:await kidOf(pub),created:nowIso()};
  if(await save(()=>Sec.writeJSON(MP.recv,rec),'받기 열쇠를 만들었습니다. 태블릿으로 QR을 찍어 연결하세요.')){M.recv=rec;M.recvKey=await subtle.importKey('jwk',rec.jwk,ECDH,false,['deriveBits']);}
  refresh();}
async function setLink(code){const raw=await parseCode(code);await ensureSelf();const l={pub:b64(raw),kid:await kidOf(raw),linked:nowIso()};
  if(await save(()=>Sec.writeJSON(MP.link,l),`PC와 연결했습니다. 확인 코드 ${kidShow(l.kid)} 가 PC 화면과 같은지 보세요.`))M.link=l;refresh();}
async function aesFrom(priv,pubRaw,salt,use){
  const pub=await subtle.importKey('raw',pubRaw,ECDH,false,[]);
  const bits=await subtle.deriveBits({name:'ECDH',public:pub},priv,256);
  const hk=await subtle.importKey('raw',bits,'HKDF',false,['deriveKey']);
  return subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:te.encode('MECH-PM meeting v1')},hk,{name:'AES-GCM',length:256},false,[use]);}
/* 태블릿 신분 열쇠(ECDH 정적) — 없으면 만들어 암호화 저장. 보낼 때 이 열쇠로 서명되어 PC가 '누가 보냈는지' 확인함 */
async function ensureSelf(){
  if(M.selfKey)return;
  const kp=await subtle.generateKey(ECDH,true,['deriveBits']),pub=new Uint8Array(await subtle.exportKey('raw',kp.publicKey));
  const rec={jwk:await subtle.exportKey('jwk',kp.privateKey),pub:b64(pub),kid:await kidOf(pub),created:nowIso()};
  await Sec.writeJSON(MP.self,rec);M.self=rec;M.selfKey=await subtle.importKey('jwk',rec.jwk,ECDH,false,['deriveBits']);}
/* 두 ECDH 공유값(일회용 + 신분)을 묶어 열쇠 생성 — 신분 공유값이 맞아야 PC가 풀 수 있음 */
async function aesFrom2(shares,salt,use){
  const parts=[];for(const [priv,pubRaw] of shares){const pub=await subtle.importKey('raw',pubRaw,ECDH,false,[]);parts.push(new Uint8Array(await subtle.deriveBits({name:'ECDH',public:pub},priv,256)));}
  const ikm=new Uint8Array(parts.reduce((n,b)=>n+b.length,0));let o=0;for(const b of parts){ikm.set(b,o);o+=b.length;}
  const hk=await subtle.importKey('raw',ikm,'HKDF',false,['deriveKey']);
  return subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt,info:te.encode('MECH-PM meeting v2')},hk,{name:'AES-GCM',length:256},false,[use]);}
async function sealFor(r,sentAt){
  if(!M.link)throw new Error('먼저 [PC 연결] 탭에서 PC와 연결하세요.');
  await ensureSelf();
  const eph=await subtle.generateKey(ECDH,true,['deriveBits']),epk=new Uint8Array(await subtle.exportKey('raw',eph.publicKey)),salt=rnd(16),iv=rnd(12);
  const pcPub=unb64(M.link.pub);
  const key=await aesFrom2([[eph.privateKey,pcPub],[M.selfKey,pcPub]],salt,'encrypt');
  const head=JSON.stringify({v:2,kid:M.link.kid,epk:b64(epk),spk:M.self.pub,skid:M.self.kid,salt:b64(salt),iv:b64(iv)});
  const body=te.encode(JSON.stringify({app:'mech-pm',kind:'meeting',v:1,sentAt,rec:{...strip(r),sentAt,unread:false,via:''}}));
  const ct=new Uint8Array(await subtle.encrypt({name:'AES-GCM',iv,additionalData:te.encode(head)},key,body));
  return `${MAGIC}\n${head}\n${b64(ct)}\n`;}
async function openFrom(text){
  const [magic,head,ct]=String(text).split('\n');if(magic!==MAGIC||!head||!ct)throw new Error('회의록 전달 파일이 아니에요.');
  let hd;try{hd=JSON.parse(head);}catch(e){throw new Error('파일이 손상됐어요.');}
  if(!M.recvKey)throw new Error('이 기기에는 받기 열쇠가 없어요. [PC 연결] 탭에서 만드세요.');
  if(hd.kid!==M.recv.kid)throw new Error('다른 PC로 보낸 파일이에요. (확인 코드 '+kidShow(hd.kid)+')');
  let key,sender=null;
  if(hd.v>=2&&hd.spk){const spk=unb64(hd.spk);key=await aesFrom2([[M.recvKey,unb64(hd.epk)],[M.recvKey,spk]],unb64(hd.salt),'decrypt');sender={spk:hd.spk,skid:hd.skid||await kidOf(spk)};}
  else key=await aesFrom(M.recvKey,unb64(hd.epk),unb64(hd.salt),'decrypt');   // 구버전 (보낸 기기 확인 없음)
  let pl;
  try{pl=JSON.parse(td.decode(await subtle.decrypt({name:'AES-GCM',iv:unb64(hd.iv),additionalData:te.encode(head)},key,unb64(ct.trim()))));}
  catch(e){throw new Error('풀 수 없는 파일이에요. (손상됐거나 바뀐 파일)');}
  if(pl?.app!=='mech-pm'||pl?.kind!=='meeting'||typeof pl.rec!=='object')throw new Error('회의록 전달 파일이 아니에요.');
  pl._sender=sender;return pl;}
/* 받은 파일 하나 가져오기 → 'new' | 'update' | 'old' */
async function importText(text,got){
  const pl=await openFrom(text);const sn=pl._sender;
  if(sn){const pin=M.recv&&M.recv.peer;
    if(!pin){M.recv.peer={spk:sn.spk,skid:sn.skid,at:nowIso()};await Sec.writeJSON(MP.recv,M.recv);}
    else if(pin.spk!==sn.spk){const e=new Error('다른 기기에서 보낸 회의록입니다 — 거부했습니다. 보낸 기기 확인 코드 '+kidShow(sn.skid)+' (등록된 기기 '+kidShow(pin.skid)+'). 태블릿을 새로 연결했다면 [PC 연결] 탭에서 [등록 기기 바꾸기]를 누르세요.');e.code='peer';throw e;}}
  const r=clean(pl.rec);r.sentAt=str(pl.sentAt,30);r.recvAt=nowIso();r.via='tablet';r.unread=true;r.vok=!!sn;
  const ex=M.list[r.id];r.pdfOut=ex?.pdfOut||'';if(ex&&ex.via==='tablet'&&(ex.sentAt||'')>=r.sentAt)return 'old';
  if(got)got.push(r);
  const p=MP.rec(r);await Sec.writeJSON(p,strip(r));if(ex?._path&&ex._path!==p)await Sec.remove(ex._path);r._path=p;
  M.list[r.id]=r;return ex?'update':'new';}

/* 받은 회의록 PDF를 PC 폴더에 자동 저장 (드라이브 밖 폴더 권장). 같은 회의록을 다시 받으면 같은 파일을 새 내용으로 덮어씀 */
/* 파일 이름: 회의록_날짜_제목.pdf — 다른 회의록이나 원래 있던 파일과 겹치면 (2), (3)… 을 붙임 (덮어쓰지 않음) */
async function outName(r){const base=pdfName(r).replace(/\.pdf$/,'');
  for(let i=1;i<100;i++){const n=i===1?`${base}.pdf`:`${base} (${i}).pdf`;
    if(n===r.pdfOut)return n;
    if(Object.values(M.list).some(x=>x.id!==r.id&&x.pdfOut===n))continue;
    if(await Sec.pdfOut.exists(n))continue;
    return n;}
  return `${base}_${r.id.slice(-4)}.pdf`;}
const PO={st:null,err:''};
async function pdfOutState(){try{PO.st=Sec.isOpen()?await Sec.pdfOut.state():null;}catch(e){PO.st=null;}return PO.st;}
async function autoPdf(list){
  const st=await pdfOutState();if(!st?.ready||!list.length)return 0;let n=0;PO.err='';
  for(const r of list){try{const name=await outName(r);if(!(await Sec.pdfOut.write(name,await buildPdf(r))))continue;
      if(r.pdfOut&&r.pdfOut!==name)await Sec.pdfOut.remove(r.pdfOut).catch(()=>{});
      r.pdfOut=name;queue(r,0);n++;}
    catch(e){console.error(e);PO.err=`PDF 자동 저장 실패: ${e.name==='NotAllowedError'?'폴더 권한이 없습니다. [PC 연결]에서 다시 연결하세요.':(e.message||e.name)}`;}}
  await flushAll();return n;}

/* 태블릿 → PC 로 보내기 : 안드로이드 공유 창(구글 드라이브 선택) / 공유가 안 되면 파일로 내려받기 */
async function sendRec(r){
  if(!M.link){openTab('link');setStatus('먼저 PC와 연결하세요: [📷 PC 화면 QR 찍기]로 PC 화면의 QR을 비추면 됩니다.',8000);return;}
  await flushAll();const sentAt=nowIso();let text;
  try{text=await sealFor(r,sentAt);}catch(e){setStatus(e.message);return;}
  const d=new Date(),name=`회의록_${r.date}_${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}_${r.id.slice(-4)}.txt`;
  const file=new File([text],name,{type:'text/plain'});let msg='보냈습니다. 드라이브에 올라가면 PC 화면에 곧 나타납니다.';
  try{
    if(navigator.canShare&&navigator.canShare({files:[file]}))await navigator.share({files:[file]});   // title 을 넣으면 드라이브가 그것을 파일 이름으로 씀
    else{download(name,text,'text/plain');msg='전달 파일을 내려받았습니다. 구글 드라이브의 수신 폴더에 올려 주세요.';}
  }catch(e){if(e.name==='AbortError'){setStatus('보내기를 취소했습니다.',3000);return;}
    download(name,text,'text/plain');msg='공유 창을 열지 못해 파일로 내려받았습니다. 구글 드라이브의 수신 폴더에 올려 주세요.';}
  r.sentAt=sentAt;queue(r,0);refresh();setStatus(msg,8000);}

/* PC : 수신함 지켜보기 */
async function scanInbox(manual){
  const ib=M.inbox;if(ib.busy||!Sec.isOpen()||Sec.mode()!=='fs'||!M.recvKey)return;
  ib.busy=true;let got=0,errs=[];const fresh=[];const before=(ib.err||'')+'|'+(ib.st?.ready??'')+'|'+(ib.st?.name||'');
  try{ib.st=await Sec.inbox.state();ib.err='';
    if(ib.st.ready){
      // 못 연 파일은 1분 뒤 다시 시도 (드라이브가 아직 내려받는 중이었을 수 있음). 크기·수정 시각이 바뀌면 바로 다시 시도
      for(const f of await Sec.inbox.list()){if(!f.size)continue;const tag=f.name+'|'+f.modified+'|'+f.size;if(!manual&&ib.bad.has(tag)&&Date.now()-ib.bad.get(tag)<60000)continue;
        try{const t=await Sec.inbox.read(f.name);if(t==null)continue;
          if(!t.startsWith(MAGIC)){ib.bad.set(tag,Date.now());continue;}
          const res=await importText(t,fresh);if(res!=='old')got++;
          await Sec.inbox.remove(f.name);ib.bad.delete(tag);}
        catch(e){ib.bad.set(tag,Date.now());errs.push(`${f.name}: ${e.message}`);}}}
    ib.at=Date.now();}
  catch(e){console.error(e);ib.err=e.name==='NotAllowedError'?'수신 폴더 권한이 없습니다. [PC 연결] 탭에서 다시 연결하세요.':(e.message||e.name);}
  finally{ib.busy=false;}
  if(errs.length)ib.err=errs.slice(0,3).join(' / ');
  if(got){ib.got+=got;setStatus(`📥 태블릿에서 회의록 ${got}건을 받았습니다.`,8000);
    const n=await autoPdf(fresh);if(n)setStatus(`📥 태블릿에서 회의록 ${got}건을 받아 PDF로 저장했습니다 (폴더 "${PO.st.name}").`,10000);else if(PO.err)setStatus(PO.err,10000);}
  const changed=before!==(ib.err||'')+'|'+(ib.st?.ready??'')+'|'+(ib.st?.name||'');
  if(got||manual||(changed&&cur().id==='meeting'))refreshSoft();}
setInterval(()=>scanInbox(),15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)scanInbox();});
/* 입력 중인 칸이 있으면 화면 전체를 다시 그리지 않음 (글자가 끊기지 않게) */
function refreshSoft(){const a=document.activeElement;if(a&&/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)&&$('panes')?.contains(a)&&cur().id==='meeting')return;refresh();}
async function importFiles(files){let n=0;const errs=[],fresh=[];
  for(const f of files){try{if(f.size>20*1024*1024)throw new Error('파일이 너무 큽니다.');const res=await importText(await f.text(),fresh);if(res!=='old')n++;}catch(e){errs.push(`${f.name}: ${e.message}`);}}
  const k=await autoPdf(fresh);
  setStatus(n?`회의록 ${n}건을 가져왔습니다.`+(k?` PDF ${k}건을 "${PO.st.name}" 폴더에 저장했습니다.`:'')+(errs.length?' / '+errs.join(' / '):''):(errs.join(' / ')||'새 회의록이 없습니다.'),8000);refresh();}

/* QR 그리기 · 찍기 */
async function qrCanvas(text){await loadScript('lib/qrcode.js');const q=window.qrcode(0,'M');q.addData(text);q.make();
  const n=q.getModuleCount(),m=4,cs=6,c=h('canvas',{class:'qr',width:(n+m*2)*cs,height:(n+m*2)*cs});const x=c.getContext('2d');
  x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.fillStyle='#000';
  for(let r=0;r<n;r++)for(let k=0;k<n;k++)if(q.isDark(r,k))x.fillRect((k+m)*cs,(r+m)*cs,cs,cs);return c;}
async function scanQr(){
  if(!('BarcodeDetector' in window)||!navigator.mediaDevices?.getUserMedia){setStatus('이 브라우저는 QR 찍기를 지원하지 않아요. 아래 칸에 연결 코드를 붙여 넣어 주세요.',7000);return;}
  let stream;try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment'},audio:false});}
  catch(e){setStatus('카메라를 쓸 수 없어요. 브라우저의 카메라 권한을 허용하거나 연결 코드를 붙여 넣어 주세요.',7000);return;}
  const v=h('video',{class:'camv',playsInline:true,muted:true,autoplay:true}),msg=h('p',{class:'sigmsg',text:'PC 화면의 QR을 네모 안에 비춰 주세요.'});
  const close=h('button',{type:'button',class:'ghost'},'닫기');
  const dlg=h('dialog',{class:'sigdlg'},h('div',{class:'sighead'},h('div',null,h('b',null,'PC 연결 QR 찍기')),close),h('div',{class:'camwrap'},v),msg);
  let alive=true;const stop=()=>{alive=false;stream.getTracks().forEach(t=>t.stop());};
  dlg.addEventListener('close',()=>{stop();dlg.remove();});close.onclick=()=>dlg.close();
  document.body.append(dlg);dlg.showModal();v.srcObject=stream;try{await v.play();}catch(e){}
  const det=new BarcodeDetector({formats:['qr_code']});
  while(alive){try{const cs=await det.detect(v);const hit=cs.map(c=>c.rawValue).find(s=>/^MPM1-/.test(s||''));
      if(hit){dlg.close();try{await setLink(hit);}catch(e){setStatus(e.message,7000);}return;}}catch(e){}
    await new Promise(r=>setTimeout(r,250));}}

/* ---------------- 화면 ---------------- */
function orgList(){const s=new Set();for(const r of Object.values(M.list))for(const p of r.people)if(p.org)s.add(p.org);
  let dl=$('mtOrgList');if(!dl){dl=h('datalist',{id:'mtOrgList'});document.body.append(dl);}dl.replaceChildren(...[...s].sort().map(v=>h('option',{value:v})));}
function needRec(p,what){p.append(h('div',{class:'card'},h('h3',null,what),h('div',{class:'empty',text:'목록에서 회의록을 고르거나 새로 작성하세요.'}),
  h('button',{class:'primary block',onclick:()=>{newRec();openTab('edit');}},'새 회의록 작성')));}
function openRec(r,tab){M.cur=r.id;if(r.unread){r.unread=false;queue(r,0);}openTab(tab||'edit');}
function lastPeople(r){const prev=sorted().find(x=>x.id!==r.id&&x.people.length);return prev?prev.people:[];}

/* ---------------- 일일안전회의 : 날짜마다 한 건, 서명 없음 ----------------
   회의록/일일/2026/2026-12-26.enc   업체별 전달사항 + 다음날 작업사항 */
const DN={list:{},day:'',timers:new Map()};
const dnDir='회의록/일일',dnPath=d=>`${dnDir}/${d.slice(0,4)}/${d}`;
function dnClean(n){n=n&&typeof n==='object'?n:{};
  return{date:isDate(n.date)?n.date:TODAY,next:str(n.next,10000).replace(/\r\n?/g,'\n'),
    items:(Array.isArray(n.items)?n.items:[]).slice(0,40).map(i=>({org:str(i?.org,40),text:str(i?.text,4000).replace(/\r\n?/g,'\n')})),updated:str(n.updated,30)};}
const dnEmpty=n=>!n.next.trim()&&!n.items.some(i=>i.text.trim());
const dnDates=()=>Object.keys(DN.list).filter(d=>!dnEmpty(DN.list[d])).sort().reverse();
const dnPrev=d=>dnDates().find(x=>x<d);
const dnLabel=d=>{const x=parse(d);return `${x.getMonth()+1}월 ${x.getDate()}일 (${DOW[x.getDay()]})`;};
/* 그날 기록이 아직 없으면 직전 기록의 업체 이름만 가져와 빈 칸을 만듦 (저장은 내용을 적을 때) */
function dnCur(){const d=DN.day||(DN.day=iso(new Date()));
  if(!DN.list[d]){const prev=DN.list[dnPrev(d)];const orgs=prev?prev.items.map(i=>i.org).filter(Boolean):[];
    DN.list[d]=dnClean({date:d,items:(orgs.length?orgs:['']).map(org=>({org,text:''}))});}
  return DN.list[d];}
/* 날짜 이동: 손대지 않은 빈 칸은 버려서, 돌아왔을 때 직전 업체 이름으로 다시 만듦 */
async function dnGo(d){await dnFlush();for(const [k,n] of Object.entries(DN.list))if(!n._saved&&!n._touched)delete DN.list[k];DN.day=d;refresh();}
function dnTouch(n){n._touched=true;n.updated=nowIso();clearTimeout(DN.timers.get(n.date));DN.timers.set(n.date,setTimeout(()=>dnPersist(n.date),600));
  const st=$('dnSave');if(st){st.textContent='저장 중…';st.className='savestate';}
  const sh=$('dnSheet');if(sh)sh.replaceWith(dnSheet(n));}
async function dnPersist(d){DN.timers.delete(d);const n=DN.list[d];if(!n)return;
  const ok=await save(async()=>{if(dnEmpty(n)){if(n._saved){await Sec.remove(dnPath(d));n._saved=false;}}else{await Sec.writeJSON(dnPath(d),strip(n));n._saved=true;}});
  const st=$('dnSave');if(st){st.textContent=ok?(n._saved?'자동 저장됨':''):'저장 실패';st.className='savestate '+(ok?'ok':'bad');}}
async function dnFlush(){for(const [d,t] of [...DN.timers]){clearTimeout(t);await dnPersist(d);}}
EXT.onBeforeLock.push(dnFlush);
async function dnLoad(){DN.list={};DN.day='';
  for(const p of await Sec.list(dnDir)){const raw=await Sec.readJSON(p);if(!raw)continue;const n=dnClean(raw);n._saved=true;DN.list[n.date]=n;}}
EXT.onLoad.push(dnLoad);
EXT.backup.push(async()=>{await dnFlush();return{safetyNotes:dnDates().map(d=>strip(DN.list[d]))};});
EXT.restore.push(async b=>{if(!Array.isArray(b.safetyNotes))return;   // 예전 백업에는 없으므로 그대로 둠
  const keep=new Set();for(const raw of b.safetyNotes){const n=dnClean(raw);keep.add(n.date);await Sec.writeJSON(dnPath(n.date),n);}
  for(const [d,n] of Object.entries(DN.list))if(!keep.has(d)&&n._saved)await Sec.remove(dnPath(d));});
function dnSheet(n){const prev=DN.list[dnPrev(n.date)],rows=n.items.filter(i=>i.text.trim());
  return h('div',{class:'dnsheet',id:'dnSheet'},h('h2',{text:'일일안전회의'}),h('div',{class:'dndate',text:`${n.date.slice(0,4)}년 ${dnLabel(n.date)}`}),
    prev&&prev.next.trim()?[h('h4',{text:`${dnLabel(prev.date)}에 적은 다음날 작업사항`}),h('p',{class:'dnprev',text:prev.next})]:null,
    h('h4',{text:'업체별 전달사항'}),rows.length?rows.map(i=>h('div',{class:'dnrow'},h('b',{text:i.org||'공통'}),h('p',{text:i.text}))):h('p',{class:'dnprev',text:'(아직 없음)'}),
    h('h4',{text:'다음날 작업사항'}),h('p',{text:n.next.trim()?n.next:'(아직 없음)'}));}
function dnRender(p){const n=dnCur();
  orgList();const dl=$('mtOrgList');
  for(const o of new Set([...(A.companyNames?.()||[]),...Object.values(DN.list).flatMap(x=>x.items.map(i=>i.org))].filter(Boolean)))
    if(![...dl.options].some(x=>x.value===o))dl.append(h('option',{value:o}));
  const card=h('div',{class:'card'},h('h3',null,'일일안전회의'),
    h('label',{class:'f'},'날짜',h('input',{type:'date',id:'dnDate',value:n.date,onchange:e=>dnGo(isDate(e.target.value)?e.target.value:iso(new Date()))})),
    h('h4',{text:'업체별 전달사항'}),
    n.items.map((it,i)=>h('div',{class:'dnitem'},
      h('div',{class:'dnhead'},h('input',{id:'dnOrg'+i,value:it.org,maxLength:40,list:'mtOrgList',placeholder:'업체 (비우면 공통)','aria-label':'업체',oninput:e=>{it.org=e.target.value;dnTouch(n);}}),
        (b=>{armed(b,'빼기','한 번 더',()=>{n.items.splice(i,1);dnTouch(n);refresh();});return b;})(h('button',{class:'ghost danger'},'빼기'))),
      h('textarea',{id:'dnTx'+i,rows:3,maxLength:4000,value:it.text,placeholder:'전달사항','aria-label':'전달사항',oninput:e=>{it.text=e.target.value;dnTouch(n);}}))),
    h('button',{class:'block',disabled:n.items.length>=40,onclick:()=>{n._touched=true;n.items.push({org:'',text:''});refresh();$('dnOrg'+(n.items.length-1))?.focus();}},'＋ 업체 추가'),
    h('label',{class:'f'},'다음날 작업사항',h('textarea',{id:'dnNext',rows:6,maxLength:10000,value:n.next,placeholder:'1. ...\n2. ...',oninput:e=>{n.next=e.target.value;dnTouch(n);}})),
    h('span',{class:'savestate',id:'dnSave',text:n._saved?'자동 저장됨':''}));
  const days=dnDates();
  const hist=h('ul',{class:'recs'},days.slice(0,60).map(d=>{const x=DN.list[d];
    return h('li',{class:d===n.date?'on':''},h('div',{class:'m',onclick:()=>dnGo(d)},h('b',{text:`${d.slice(0,4)}. ${dnLabel(d)}`}),
      h('span',{text:(x.items.filter(i=>i.text.trim()).map(i=>`${i.org||'공통'}: ${i.text}`).join(' · ')||x.next).replace(/\n/g,' ').slice(0,80)})));}));
  p.append(card,h('div',{class:'card'},h('h3',null,`지난 기록 ( ${days.length} 일 )`),days.length?hist:h('div',{class:'empty',text:'내용을 적으면 날짜별로 여기에 쌓입니다.'})));}
const dnTab=()=>A.S.tab.meeting==='daily';

const MOD={
  id:'meeting',group:'서류',label:'회의록 · 현장 서명',icon:'i-sign',
  title:'회의록',sub:'태블릿 작성 · 참석 업체 현장 서명 · PC로 암호화 전달 · 양식 PDF 저장',
  badge:()=>Object.values(M.list).filter(r=>r.unread).length||null,
  actions(){if(dnTab())return[];const r=curRec();return[
    h('button',{onclick:()=>{newRec();openTab('edit');}},icon('i-plus'),'새 회의록'),
    r?h('button',{onclick:()=>saveNow(r),title:'지금 저장하고 끝 시간을 지금으로 적습니다 (고칠 때마다 자동 저장도 됩니다)'},icon('i-save'),'저장'):null,
    r?h('button',{onclick:()=>savePdf(r)},icon('i-pdf'),'PDF 저장'):null,
    // 받는 PC(받기 열쇠가 있고 보낼 곳이 없는 기기)에서는 숨김. 그 밖에는 늘 보이고, 연결 전이면 누를 때 연결 화면으로 안내
    r&&(M.link||!M.recv)?h('button',{class:'primary',title:M.link?'':'먼저 PC와 연결해야 합니다',onclick:()=>sendRec(r)},icon('i-send'),M.link?'PC로 보내기':'PC로 보내기 (연결 필요)'):null].filter(Boolean);},
  tabs:[
    {id:'list',label:'목록',render(p){
      const all=sorted(),q=M.q.trim().toLowerCase();
      const rows=all.filter(r=>!q||[r.title,r.place,r.date,r.body,...r.people.map(x=>x.org+' '+x.name)].join(' ').toLowerCase().includes(q));
      const list=h('ul',{class:'recs'});
      for(const r of rows){const [lab,cls]=stateChip(r);
        list.append(h('li',{class:r.id===M.cur?'on':'',style:'grid-template-columns:1fr auto'},
          h('div',{class:'m',onclick:()=>openRec(r)},h('b',null,h('span',{class:'num',text:`${r.date}${r.time?' '+r.time:''} `}),r.title||'(제목 없음)'),
            h('span',{text:[r.place,`참석 ${r.people.length}명 · 서명 ${sigN(r)}`,r.via==='tablet'&&r.recvAt?`받은 때 ${r.recvAt.slice(5,16).replace('T',' ')}`:'',r.via==='tablet'?(r.vok?'✓ 보낸 기기 확인됨':'⚠ 보낸 기기 확인 안 됨(구버전)'):'',r.pdfOut?'PDF 자동 저장됨':''].filter(Boolean).join(' · ')})),
          h('div',{style:'display:grid;gap:4px;justify-items:end'},h('span',{class:'chip '+cls,text:lab}),
            h('div',{style:'display:flex;gap:2px'},h('button',{class:'ghost',onclick:()=>savePdf(r)},'PDF'),
              (b=>{armed(b,'삭제','정말 삭제?',()=>delRec(r));return b;})(h('button',{class:'ghost danger',title:'두 번 누르면 삭제합니다'},'삭제'))))));}
      p.append(h('div',{class:'card'},h('h3',null,h('span',null,`회의록 ( ${all.length} 건 )`),h('button',{class:'primary',onclick:()=>{newRec();openTab('edit');}},'새 회의록')),
        all.length?h('input',{type:'search',id:'mtQ',placeholder:'제목 · 장소 · 업체 · 이름 찾기',value:M.q,oninput:e=>{M.q=e.target.value;refresh();}}):null,
        rows.length?list:h('div',{class:'empty',text:all.length?'찾는 회의록이 없습니다.':'아직 회의록이 없어요. [새 회의록]으로 시작하세요.'})));
      if(Sec.mode()==='fs'&&M.recvKey){const ib=M.inbox;
        p.append(h('div',{class:'card'},h('h3',null,'📥 태블릿에서 받기',h('button',{class:'ghost',disabled:ib.busy,onclick:()=>scanInbox(true)},'지금 확인')),
          h('div',{class:ib.err?'warnbox':'hint',text:ib.err||(ib.st&&!ib.st.ready?'수신 폴더 연결이 끊겼어요. [PC 연결] 탭에서 다시 연결하세요.':
            `수신 폴더 "${ib.st?.name||'회의록/수신함'}"을 15초마다 확인합니다.`+(ib.at?` 마지막 확인 ${new Date(ib.at).toTimeString().slice(0,8)}`:''))})));}}},
    {id:'edit',label:'작성',render(p){const r=curRec();if(!r){needRec(p,'작성 중인 회의록 없음');return;}
      orgList();const lock=signed(r);
      const inp=(id,key,attrs)=>h('input',Object.assign({id,value:r[key],disabled:lock,oninput:e=>{r[key]=e.target.value;touch(r);}},attrs||{}));
      /* 시간: 기기 로캘과 무관하게 24시(HH:MM)로 보이고 입력되는 칸 */
      const timeInp=(id,key,isEnd)=>h('input',{id,type:'text',inputmode:'numeric',maxLength:5,placeholder:'--:--',value:r[key]||'',disabled:lock,autocomplete:'off',class:'tin',
        oninput:e=>{const dg=e.target.value.replace(/\D/g,'').slice(0,4);const v=dg.length>2?dg.slice(0,2)+':'+dg.slice(2):dg;e.target.value=v;
          const m=/^(\d{2}):(\d{2})$/.exec(v);
          if(m&&+m[1]<24&&+m[2]<60){r[key]=v;if(isEnd)r.endManual=true;touch(r,isEnd?{keepEnd:true}:undefined);}
          else if(v===''){r[key]='';if(isEnd)r.endManual=false;touch(r,isEnd?{keepEnd:true}:undefined);}},
        onblur:e=>{const dg=e.target.value.replace(/\D/g,'');if(!dg){return;}const hh=String(Math.min(23,+dg.slice(0,2))).padStart(2,'0'),mm=String(Math.min(59,+(dg.slice(2,4)||'0'))).padStart(2,'0');const s=hh+':'+mm;e.target.value=s;r[key]=s;if(isEnd)r.endManual=true;touch(r,isEnd?{keepEnd:true}:undefined);}});
      const [lab,cls]=stateChip(r);
      const card=h('div',{class:'card'},h('h3',null,h('span',null,'회의 정보'),h('span',{class:'chip '+cls,text:lab})),
        lock?h('div',{class:'warnbox'},h('span',null,`서명이 ${sigN(r)}개 있어 내용이 잠겨 있어요. 서명 뒤에 내용이 바뀌지 않게 하기 위해서입니다.`),
          (b=>{armed(b,'내용 고치기 (서명 모두 지움)','한 번 더 누르면 서명을 모두 지우고 고칩니다',()=>{r.people.forEach(x=>{x.sig='';x.sigAt='';});touch(r);refresh();});return b;})(h('button',{class:'danger'},'내용 고치기 (서명 모두 지움)'))):null,
        h('div',{class:'fr3'},h('label',{class:'f'},'날짜',inp('mtDate','date',{type:'date',onchange:e=>{r.date=e.target.value||TODAY;touch(r);}})),
          h('label',{class:'f'},'시작',timeInp('mtTime','time',false)),
          h('label',{class:'f'},'끝',timeInp('mtTimeEnd','timeEnd',true))),
        h('label',{class:'f'},'장소',inp('mtPlace','place',{maxLength:120,placeholder:DEFAULT_PLACE})),
        h('label',{class:'f'},'제목',inp('mtTitle','title',{maxLength:160,placeholder:'예: 기계설비 주간 공정회의'})),
        h('label',{class:'f'},'회의 내용',h('textarea',{id:'mtBody',value:r.body,disabled:lock,rows:14,maxLength:30000,placeholder:'1. 협의 사항\n 가. ...\n2. 조치 사항\n ...',
          onfocus:followSoon,onclick:followSoon,onkeyup:followSoon,
          oninput:e=>{r.body=e.target.value;touch(r);const c=$('mtLines');if(c)c.textContent=lineInfo(r);followSoon();clearTimeout(issT);issT=setTimeout(()=>{const ic=$('mtIss');if(ic)ic.replaceWith(issueCard(r));},500);}})),
        h('div',{class:'fa',style:'justify-content:space-between;align-items:center'},h('span',{class:'savestate',id:'mtSave',text:r._path?'자동 저장됨':''}),h('span',{id:'mtLines',style:'font-size:12px;color:var(--muted)',text:lineInfo(r)})));
      p.append(card,issueCard(r),peopleCard(r));
      const del=h('button',{class:'danger'},'이 회의록 삭제');armed(del,'이 회의록 삭제','한 번 더 누르면 삭제합니다',()=>delRec(r));
      p.append(h('div',{class:'fa'},del));}},
    {id:'daily',label:'일일안전',render(p){dnRender(p);}},
    {id:'sign',label:'현장 서명',render(p){const r=curRec();if(!r){needRec(p,'서명 받을 회의록 없음');return;}
      orgList();
      const list=h('div',{class:'signlist'});
      r.people.forEach((x,i)=>{
        const row=h('button',{class:'signrow'+(x.sig?' done':''),onclick:()=>signDialog(r,i)},
          h('span',{class:'who'},h('b',{text:x.name||'(이름 없음)'}),h('small',{text:[x.org,x.rank].filter(Boolean).join(' · ')})),
          x.sig?h('img',{src:x.sig,alt:x.name+' 서명'}):h('span',{class:'go',text:'서명하기 ›'}));
        if(x.sig){
          const del=h('button',{class:'sigdel','aria-label':(x.name||'')+' 서명 지우기'},'지우기');
          armed(del,'지우기','한 번 더 · 지움',()=>{x.sig='';x.sigAt='';touch(r);refresh();setStatus(`${x.name||''} 님 서명을 지웠습니다.`,3000);});
          list.append(h('div',{class:'signitem'},row,del));
        }else list.append(h('div',{class:'signitem'},row));
      });
      p.append(h('div',{class:'card'},h('h3',null,h('span',null,`현장 서명 ( ${sigN(r)} / ${r.people.length} )`),h('span',{class:'chip c-info',text:r.title||whenText(r)})),
        h('div',{class:'hint',text:'태블릿을 참석자에게 건네 주세요. 이름을 누르면 서명 칸이 열립니다. 명단에 없는 분은 아래 [참석자 추가하고 서명]을 누르면 소속·성명을 직접 적고 서명합니다.'}),
        r.people.length?list:null,
        h('button',{class:'primary block bigbtn',disabled:r.people.length>=MAXP,onclick:()=>signDialog(r,null)},r.people.length>=MAXP?`참가자 칸이 가득 찼어요 (${MAXP}명)`:'＋ 참석자 추가하고 서명'),
        h('button',{class:'block bigbtn',onclick:()=>sendRec(r)},M.link?'서명 끝 · PC로 보내기':'서명 끝 · PC로 보내기 (먼저 PC 연결)')));}},
    {id:'link',label:'PC 연결',render(p){linkPane(p);}}],
  preview(box){if(dnTab()){if(pvRO)pvRO.disconnect();pvApply=null;box.append(dnSheet(dnCur()));return;}const r=curRec();const pages=layout(r||blank());
    const scale=h('div',{class:'mtpv-scale'});
    pages.forEach(()=>scale.append(h('div',{class:'paper-wrap'},h('div',{class:'paper mtpaper'},h('canvas',{class:'mtpage',width:1588,height:Math.round(1588*PAGE.h/PAGE.w)})))));
    const sizer=h('div',{class:'mtpv-sizer'},scale);
    const view=h('div',{class:'mtpv-view'},sizer);
    /* 확대는 transform 으로 하되, 스크롤 영역을 그만큼 예약(sizer)해 좌우·상하 전부 스크롤되게 함 */
    const apply=()=>{const vw=view.clientWidth||1,pw=Math.min(vw,794);scale.style.width=pw+'px';scale.style.transform='scale('+pvZoom+')';
      sizer.style.width=(pw*pvZoom)+'px';sizer.style.height=(scale.offsetHeight*pvZoom)+'px';};
    box.append(h('div',{id:'mtPvMsg',class:'p-note'}),view);
    pvApply=apply;
    if(pvRO)pvRO.disconnect();pvRO=new ResizeObserver(()=>apply());pvRO.observe(view);
    apply();setTimeout(apply,0);setTimeout(apply,120);
    /* 손가락 두 개로 집어서 확대/축소(핀치), 한 손가락·마우스·펜으로 끌어 이동 */
    const pts=new Map();let pan=null,pinch=null,vr0=null;const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    view.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});try{view.setPointerCapture(e.pointerId);}catch(_){}
      if(pts.size===1){pan={x:e.clientX,y:e.clientY,l:view.scrollLeft,t:view.scrollTop};view.classList.add('grab');}
      else if(pts.size===2){pan=null;const q=[...pts.values()];vr0=view.getBoundingClientRect();pinch={d0:dist(q[0],q[1]),z0:pvZoom};}});
    view.addEventListener('pointermove',e=>{if(!pts.has(e.pointerId))return;pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(pinch&&pts.size>=2){const q=[...pts.values()],d=dist(q[0],q[1]);if(pinch.d0>0){
        const lx=(q[0].x+q[1].x)/2-vr0.left,ly=(q[0].y+q[1].y)/2-vr0.top;
        const fx=(view.scrollLeft+lx)/Math.max(1,view.scrollWidth),fy=(view.scrollTop+ly)/Math.max(1,view.scrollHeight);
        pvZoom=Math.min(2.5,Math.max(0.5,Math.round(pinch.z0*d/pinch.d0*20)/20));pvUser=pvZoom>1.15;apply();
        view.scrollLeft=fx*view.scrollWidth-lx;view.scrollTop=fy*view.scrollHeight-ly;}e.preventDefault();return;}
      if(pan){view.scrollLeft=pan.l-(e.clientX-pan.x);view.scrollTop=pan.t-(e.clientY-pan.y);e.preventDefault();}});
    const up=e=>{pts.delete(e.pointerId);if(pts.size<2)pinch=null;
      if(pts.size===1){const q=[...pts.values()][0];pan={x:q.x,y:q.y,l:view.scrollLeft,t:view.scrollTop};}
      else if(pts.size===0){pan=null;view.classList.remove('grab');}};
    view.addEventListener('pointerup',up);view.addEventListener('pointercancel',up);
    drawPreview().then(()=>{apply();});}
};
function lineInfo(r){const n=wrapLines(r.body).length,n0=G.body[0].n,n1=G.body[1].n;return `양식 ${n}줄`+(n>n0?` · ${1+Math.ceil((n-n0)/n1)}쪽`:' · 1쪽');}
/* 회의 내용 줄을 체크하면 이슈 · 미해결 사항으로 등록 → 홈 [미해결 이슈] · 달력 마감일에 표시 */
let issT=0;
function issueCard(r){const S=A.S,src='meet:'+r.id,mine=()=>S.issues.filter(i=>i.src===src);
  const lines=[...new Set(r.body.split('\n').map(t=>t.replace(/^\s*(?:\d+[.)]|\(\d+\)|[가-하][.)]|[-·•※▶○●□■◦])\s*/,'').trim()).filter(t=>t.length>=2&&!/^(협의|조치|전달|지시|기타)\s*사항:?$/.test(t)))].slice(0,200);
  const cos=[...new Set([...(A.companyNames?.()||[]),...r.people.map(p=>p.org).filter(Boolean)])].slice(0,60);
  const card=h('div',{class:'card',id:'mtIss'},h('h3',null,h('span',null,'이슈 · 미해결 사항으로 올리기'),h('span',{class:'chip c-warn',text:`미해결 ${mine().filter(i=>!i.resolved).length}건`})),
    h('div',{class:'hint',text:'회의 내용 중 챙겨야 할 줄을 체크하세요. 체크한 줄은 [이슈 · 특이사항]에 등록되어 홈의 미해결 이슈와 달력(마감 기한)에 나옵니다. 체크를 풀면 이슈에서 빠집니다.'}),
    h('datalist',{id:'mtCoL'},...cos.map(c=>h('option',{value:c}))));
  if(!lines.length){card.append(h('div',{class:'empty',text:'회의 내용을 적으면 줄마다 체크할 수 있어요.'}));return card;}
  for(const t of lines){const it=mine().find(i=>i.text===t);const findIt=()=>mine().find(i=>i.text===t);   // 핸들러는 그때그때 새로 조회(낡은 it 참조로 날짜가 두 번씩 저장되던 문제 해결)
    const newIssue=()=>({id:uid(),company:co.value.trim(),text:t,level:'warn',date:isDate(r.date)?r.date:TODAY,due:due.value||'',resolved:false,resolvedAt:'',src});
    const co=h('input',{type:'text',list:'mtCoL',maxLength:40,value:it?.company||'',placeholder:'업체 (비우면 공통)','aria-label':'업체',onchange:()=>{const f=findIt();if(f)A.updIssues(xs=>xs.map(x=>x.id===f.id?{...x,company:co.value.trim()}:x),'업체를 바꿨습니다.');}});
    const due=h('input',{type:'date',value:it?.due||'','aria-label':'마감 기한',title:'마감 기한',onchange:()=>{const f=findIt();
      if(f)A.updIssues(xs=>xs.map(x=>x.id===f.id?{...x,due:due.value||''}:x),'마감 기한을 저장했습니다.');
      else A.updIssues(xs=>[...xs,newIssue()],'할 일로 올리고 기한을 저장했습니다.');}});   // 날짜만 지정해도 한 번에 등록+저장
    const cb=h('input',{type:'checkbox',checked:!!it,disabled:!!it?.resolved,'aria-label':'이슈로 올리기',onchange:e=>{const f=findIt();
      if(e.target.checked){if(!f)A.updIssues(xs=>[...xs,newIssue()],'이슈로 올렸습니다.');}
      else if(f)A.updIssues(xs=>xs.filter(x=>x.id!==f.id),'이슈에서 뺐습니다.');}});
    card.append(h('label',{class:'mtiss'+(it?' on':'')},cb,h('span',{class:'t',text:t}),co,it?.resolved?h('span',{class:'chip c-ok',text:'해결됨'}):due));}
  return card;}
function peopleCard(r){
  const tb=h('tbody');
  r.people.forEach((x,i)=>{const lk=!!x.sig;
    const cell=(k,ph,w)=>h('td',null,h('input',{id:`mtP${i}${k}`,value:x[k],disabled:lk,placeholder:ph,maxLength:40,list:k==='org'?'mtOrgList':null,style:w?`width:${w}`:null,oninput:e=>{x[k]=e.target.value;touch(r);}}));
    const sg=lk?h('button',{class:'ghost sigthumb',title:'서명 지우기',onclick:e=>{const b=e.currentTarget;if(b.dataset.armed!=='1'){b.dataset.armed='1';b.replaceChildren('지우기?');setTimeout(()=>{if(b.isConnected){b.dataset.armed='';b.replaceChildren(h('img',{src:x.sig,alt:'서명'}));}},3000);return;}x.sig='';x.sigAt='';touch(r);refresh();}},h('img',{src:x.sig,alt:'서명'}))
      :h('button',{onclick:()=>signDialog(r,i)},'서명');
    tb.append(h('tr',null,h('td',{class:'n',text:i+1}),cell('org','소속'),cell('rank','직급','70px'),cell('name','성명','90px'),h('td',null,sg),
      h('td',null,h('button',{class:'ghost','aria-label':'이 줄 삭제',disabled:lk,onclick:()=>{r.people.splice(i,1);touch(r);refresh();}},'✕'))));});
  const prev=lastPeople(r);
  return h('div',{class:'card'},h('h3',null,h('span',null,`회의 참가자 ( ${r.people.length} / ${MAXP} )`),h('span',{class:'chip c-info',text:`서명 ${sigN(r)}`})),
    r.people.length?h('div',{class:'scroll'},h('table',{class:'edit',style:'min-width:420px'},h('thead',null,h('tr',null,...['#','소속','직급','성명','서명',''].map(t=>h('th',{text:t})))),tb)):null,
    h('div',{class:'row2'},h('button',{disabled:r.people.length>=MAXP,onclick:()=>{r.people.push({org:'',rank:'',name:'',sig:'',sigAt:''});touch(r);refresh();setTimeout(()=>$(`mtP${r.people.length-1}org`)?.focus(),0);}},'＋ 참석자 추가'),
      h('button',{disabled:!prev.length||r.people.length>=MAXP,title:'가장 최근 회의록의 참석자 명단(서명 제외)을 넣습니다',onclick:()=>{const have=new Set(r.people.map(x=>x.org+'|'+x.name));
        for(const x of prev){if(r.people.length>=MAXP)break;if(!have.has(x.org+'|'+x.name))r.people.push({org:x.org,rank:x.rank,name:x.name,sig:'',sigAt:''});}touch(r);refresh();}},'지난 회의 명단 불러오기')),
    h('button',{class:'primary block',onclick:()=>openTab('sign')},'현장 서명 받기 ›'),
    h('div',{class:'hint',text:`양식 순서대로 왼쪽 칸 1~6번, 오른쪽 칸 7~12번에 들어갑니다. 서명한 줄은 잠기고, 서명을 누르면 지울 수 있어요.`}));}
function pdfOutBox(){
  const box=h('div',{class:'sec-sec'},h('h4',null,'PDF 자동 저장 폴더 (내 컴퓨터)'),h('div',{class:'empty',text:'확인 중…'}));
  const redo=async fn=>{try{await fn();}catch(e){if(e.name!=='AbortError')setStatus('폴더를 연결하지 못했습니다: '+(e.message||e.name),5000);}refresh();};
  (async()=>{const st=await pdfOutState();const kids=[h('h4',null,'PDF 자동 저장 폴더 (내 컴퓨터)')];
    if(!st||st.kind==='unset'){kids.push(h('div',{class:'hint',text:'태블릿에서 회의록을 받는 순간 PDF를 이 폴더에 자동으로 저장합니다. 구글 드라이브 밖의 PC 폴더(예: D:\\을지로 10지구\\15.회의록)를 고르세요. 이 PDF는 잠기지 않은 일반 파일입니다.'}),
        h('button',{class:'primary',onclick:()=>redo(()=>Sec.pdfOut.pick())},'PDF 저장 폴더 고르기'));}
    else{kids.push(h('div',{class:st.ready?'hint':'warnbox',text:st.ready?`받은 회의록 PDF를 "${st.name}" 폴더에 자동 저장합니다.`:`PDF 저장 폴더 "${st.name}" 연결이 끊겼어요. 아래 버튼으로 다시 연결하세요.`}),
        !st.ready?h('button',{class:'primary',onclick:()=>redo(()=>Sec.pdfOut.reconnect())},`"${st.name}" 다시 연결`):null,
        h('div',{class:'row2'},h('button',{onclick:()=>redo(()=>Sec.pdfOut.pick())},'다른 폴더 고르기'),
          (b=>{armed(b,'자동 저장 끄기','한 번 더 누르면 끕니다',()=>redo(()=>Sec.pdfOut.reset()));return b;})(h('button',{class:'ghost'},'자동 저장 끄기'))),
        st.ready?h('button',{onclick:async e=>{const b=e.currentTarget;b.disabled=true;b.textContent='PDF 만드는 중…';
          const list=Object.values(M.list).filter(r=>r.via==='tablet'&&!r.pdfOut);const n=await autoPdf(list);
          setStatus(PO.err||(list.length?`PDF ${n}건을 "${st.name}" 폴더에 저장했습니다.`:'아직 PDF로 저장 안 된 받은 회의록이 없습니다.'),6000);refresh();}},'이미 받은 회의록도 PDF로 저장'):null);}
    if(PO.err)kids.push(h('div',{class:'warnbox',text:PO.err}));
    box.replaceChildren(...kids.filter(Boolean));})();
  return box;}
function linkPane(p){
  const fs=Sec.mode()==='fs';
  // 받는 쪽 (PC)
  const recv=h('div',{class:'card'},h('h3',null,'① PC에서 받기',h('span',{class:'chip '+(M.recv?'c-ok':'c-mute'),text:M.recv?'받을 준비 됨':'아직 안 함'})));
  if(!M.recv){recv.append(h('div',{class:'hint',text:fs?'이 PC에서 회의록을 받으려면 받기 열쇠를 만드세요. 열쇠는 이 저장 폴더 안에 비밀번호로 암호화되어 보관되고, 연결 QR에는 공개 부분만 들어갑니다.':'이 기기는 폴더 저장이 안 돼서 자동 받기는 할 수 없어요. 태블릿이라면 아래 ② [태블릿에서 보내기]를 쓰세요.'}),
      h('button',{class:fs?'primary':'',onclick:makeRecvKey},'받기 열쇠 만들기'));}
  else{const qr=h('div',{class:'qrbox'},h('span',{class:'empty',text:'QR 만드는 중…'})),codeEl=h('code',{class:'lcode'});
    (async()=>{try{const raw=unb64(M.recv.pub),code=await linkCode(raw);codeEl.textContent=code;qr.replaceChildren(await qrCanvas(code));}catch(e){qr.replaceChildren(h('span',{class:'empty',text:'QR을 만들지 못했습니다: '+e.message}));}})();
    recv.append(h('div',{class:'qrrow'},qr,h('div',{style:'display:grid;gap:6px;min-width:0'},h('b',null,'태블릿으로 이 QR을 찍으세요'),
        h('span',{style:'font-size:13px'},'확인 코드 ',h('b',{class:'num',text:kidShow(M.recv.kid)})),
        h('span',{style:'font-size:12px;color:var(--muted)'},'태블릿 화면의 확인 코드가 같으면 연결된 것입니다. QR을 못 찍으면 아래 코드를 태블릿에 붙여 넣어도 됩니다.'))),
      h('details',{class:'scanprev'},h('summary',null,'연결 코드 보기'),codeEl,h('button',{class:'ghost',onclick:()=>{navigator.clipboard?.writeText(codeEl.textContent).then(()=>setStatus('연결 코드를 복사했습니다.',3000),()=>{});}},'복사')));
    if(fs){const ib=M.inbox,st=ib.st;
      const box=h('div',{class:'sec-sec'},h('h4',null,'수신 폴더 (구글 드라이브와 맞추기)'),
        h('div',{class:'hint',text:st?.kind==='custom'?`따로 고른 폴더 "${st.name}"를 확인합니다.`:`저장 폴더 안 "회의록/수신함"을 확인합니다.`}),
        h('ol',{class:'steps'},h('li',null,'PC에 ',h('b',null,'Google Drive 데스크톱'),' 앱을 설치하고 로그인합니다.'),
          h('li',null,'드라이브 안에 ',h('code',null,'회의록수신'),' 같은 폴더를 하나 만듭니다.'),
          h('li',null,'아래 [수신 폴더 고르기]로 그 폴더(예: ',h('code',null,'G:\\내 드라이브\\회의록수신'),')를 고릅니다.'),
          h('li',null,'태블릿에서 [PC로 보내기] → 공유 창에서 ',h('b',null,'Drive'),' → 같은 폴더에 저장.')),
        st&&!st.ready?h('button',{class:'primary',onclick:async()=>{try{if(await Sec.inbox.reconnect()){M.inbox.err='';await scanInbox(true);}}catch(e){setStatus(e.message,5000);}refresh();}},`수신 폴더 "${st.name}" 다시 연결`):null,
        h('div',{class:'row2'},h('button',{onclick:async()=>{try{await Sec.inbox.pick();M.inbox.bad.clear();await scanInbox(true);}catch(e){if(e.name!=='AbortError')setStatus('폴더를 고르지 못했습니다: '+(e.message||e.name),5000);}refresh();}},'수신 폴더 고르기'),
          st?.kind==='custom'?h('button',{onclick:async()=>{await Sec.inbox.reset();await scanInbox(true);refresh();}},'기본 폴더로 되돌리기'):h('button',{onclick:()=>scanInbox(true)},'지금 확인')),
        ib.err?h('div',{class:'warnbox',text:ib.err}):null);
      recv.append(box);}
    const imp=h('input',{type:'file',multiple:true,hidden:true,onchange:e=>{const fs2=[...e.target.files];e.target.value='';if(fs2.length)importFiles(fs2);}});
    if(Sec.hasFS)recv.append(pdfOutBox());
    recv.append(imp,h('button',{onclick:()=>imp.click()},'전달 파일 직접 가져오기'));
    if(M.recv&&M.recv.peer)recv.append(h('div',{class:'sec-sec'},h('h4',null,'등록된 태블릿 (이 기기만 신뢰)'),
      h('div',{class:'hint'},'보낸 기기 확인 코드 ',h('b',{class:'num',text:kidShow(M.recv.peer.skid)}),` · ${(M.recv.peer.at||'').slice(0,10)} 등록. 태블릿 [PC 연결] 화면의 "이 태블릿 확인 코드"와 같아야 합니다. 다른 기기에서 온 회의록은 자동 거부됩니다.`),
      (b=>{armed(b,'등록 기기 바꾸기','한 번 더 누르면 등록을 지웁니다 — 거부됐던 회의록을 바로 다시 받습니다',async()=>{const r2={...M.recv};delete r2.peer;if(await save(()=>Sec.writeJSON(MP.recv,r2),'등록을 지웠습니다. 드라이브에 남아 거부됐던 회의록을 다시 받는 중…')){M.recv=r2;M.inbox.bad.clear();refresh();scanInbox(true);}});return b;})(h('button',{class:'ghost danger'},'등록 기기 바꾸기'))));
    const re=h('button',{class:'ghost'},'받기 열쇠 새로 만들기');armed(re,'받기 열쇠 새로 만들기','한 번 더 누르면 새 열쇠 — 태블릿을 다시 연결해야 합니다',makeRecvKey);recv.append(re);}
  // 보내는 쪽 (태블릿)
  const send=h('div',{class:'card'},h('h3',null,'② 태블릿에서 보내기',h('span',{class:'chip '+(M.link?'c-ok':'c-mute'),text:M.link?'PC와 연결됨':'연결 안 됨'})));
  if(M.link){send.append(h('div',{class:'hint'},'연결된 PC 확인 코드 ',h('b',{class:'num',text:kidShow(M.link.kid)}),` · ${M.link.linked.slice(0,10)} 연결`),
      M.self?h('div',{class:'hint'},'이 태블릿 확인 코드 ',h('b',{class:'num',text:kidShow(M.self.kid)}),' — PC [PC 연결] 화면의 "등록된 태블릿" 코드와 같아야 합니다.'):null,
      h('div',{style:'font-size:13px;color:var(--muted)',text:'회의록을 열고 위쪽 [PC로 보내기]를 누르면 공유 창이 뜹니다. Drive를 고르고, PC에서 고른 수신 폴더에 저장하세요. 파일은 이 PC만 열 수 있게 암호화되어 있어요.'}));
    const un=h('button',{class:'ghost'},'연결 끊기');armed(un,'연결 끊기','한 번 더 누르면 연결을 끊습니다',async()=>{if(await save(()=>Sec.remove(MP.link),'연결을 끊었습니다.'))M.link=null;refresh();});send.append(un);}
  else{const ta=h('textarea',{placeholder:'MPM1-… 로 시작하는 연결 코드',rows:3,style:'min-height:0'});
    send.append(h('div',{class:'hint',text:'PC에서 ① [받기 열쇠 만들기]를 한 뒤, 이 태블릿으로 PC 화면의 QR을 찍으세요. (크롬 브라우저 권장)'}),
      h('button',{class:'primary block bigbtn',onclick:scanQr},'📷 PC 화면 QR 찍기'),ta,
      h('button',{onclick:async()=>{try{await setLink(ta.value);}catch(e){setStatus(e.message,6000);}}},'코드로 연결'));}
  p.append(fs?recv:send,fs?send:recv);   // 이 기기에 맞는 쪽을 위에
}
MODULES.push(MOD);
});
})();
