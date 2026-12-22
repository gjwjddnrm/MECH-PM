/* =====================================================================
   MECH-PM 보안 코어 (소방안전관리도 WOOMI 와 같은 방식)
   - 비밀번호 잠금 + 저장 자료 암호화
     자료 키(DEK, 무작위 32바이트, AES-256-GCM)를 비밀번호에서 만든 키(PBKDF2-SHA256 60만 회)로 감싸 보관
     → 비밀번호를 바꿔도 자료는 다시 암호화하지 않음 (도중에 끊겨도 자료 손실 없음)
   - 저장 폴더 안 모든 파일(기록·원본 PDF)은 암호문(.enc)으로만 저장
   - 비밀번호는 어디에도 저장하지 않음. 현장명·담당자 이름도 암호화된 설정 파일 안에만 있음
   - 틀린 비밀번호 5번부터 대기 시간 (화면이 아니라 이 코어가 직접 지킴)
   - 일정 시간 조작이 없으면 자동 잠금, 한 번에 한 창(탭)만
   자료는 이 컴퓨터 안에만 있고, 어떤 서버로도 전송되지 않습니다.
   ===================================================================== */
(function(){
  "use strict";
  if(window.MSec) return;

  var MAGIC = [0x4d, 0x50, 0x4d, 0x31];       // "MPM1" : 암호 파일 표시
  var ITER = 600000, ITER_MIN = 100000, ITER_MAX = 2000000;
  var MIN_PW = 10;
  var META = "보안정보.json";                   // 솔트·반복 횟수·감싼 자료 키·검증값 (비밀번호·실명 없음)
  var TRY_KEY = "mpm_sec_tries_v1", IDLE_KEY = "mpm_sec_idle_min";
  var TAB_LOCK = "mech-pm-tab";
  var te = new TextEncoder(), td = new TextDecoder();
  var subtle = window.crypto && window.crypto.subtle;
  var ua = navigator.userAgent || "";
  /* 휴대폰·태블릿은 폴더 쓰기 권한이 불안정 → 브라우저 내부(암호화) 저장.
     태블릿이 '데스크톱 사이트' 모드로 UA에서 Android가 빠져도 잡도록 포인터·userAgentData도 함께 본다.
     판정 기준은 '주 입력이 터치'((pointer: coarse)) — S펜·트랙패드(any-pointer:fine)가 있어도 태블릿은 주 포인터가 coarse라 잡힌다.
     마우스가 주 입력인 PC는 (pointer: fine)이라 폴더 모드를 그대로 유지. */
  var TOUCH_PRIMARY = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  var UAD_MOBILE = !!(navigator.userAgentData && navigator.userAgentData.mobile);
  var UAD_ANDROID = !!(navigator.userAgentData && typeof navigator.userAgentData.platform === "string" && /android/i.test(navigator.userAgentData.platform));
  var MOBILE = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua)) || UAD_MOBILE || UAD_ANDROID || TOUCH_PRIMARY;
  var hasFS = "showDirectoryPicker" in window && !MOBILE;   // 휴대폰·태블릿 브라우저는 폴더 쓰기 권한이 불안정 → 브라우저 내부(암호화) 저장

  var KEY = null;            // 메모리에만 있는 자료 키 (추출 불가)
  var mode = "none";         // "fs" = 내 PC 폴더, "idb" = 브라우저 내부(폴더 기능이 없는 브라우저)
  var dir = null;            // 저장 폴더 핸들
  var BROKEN = false;        // 풀지 못한 파일이 있으면 덮어쓰기 방지를 위해 저장 중지
  var pending = 0;
  var beforeLock = null, onBroken = null;

  /* ---------------- 암호 유틸 ---------------- */
  function b64(u8){ var s = "", C = 0x8000; for(var i = 0; i < u8.length; i += C) s += String.fromCharCode.apply(null, u8.subarray(i, i + C)); return btoa(s); }
  function unb64(s){ var b = atob(s), u = new Uint8Array(b.length); for(var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
  function rnd(n){ var u = new Uint8Array(n); crypto.getRandomValues(u); return u; }
  function safeIter(n){ n = Number(n); if(!(n >= ITER_MIN && n <= ITER_MAX) || Math.floor(n) !== n) throw new Error("파일 형식이 올바르지 않아요."); return n; }
  async function deriveKey(pw, salt, iter){
    iter = safeIter(iter);
    var base = await subtle.importKey("raw", te.encode(pw), "PBKDF2", false, ["deriveKey"]);
    return subtle.deriveKey({ name:"PBKDF2", hash:"SHA-256", salt:salt, iterations:iter }, base, { name:"AES-GCM", length:256 }, false, ["encrypt", "decrypt"]);
  }
  function importDek(raw){ return subtle.importKey("raw", raw, { name:"AES-GCM" }, false, ["encrypt", "decrypt"]); }
  function aadFor(p){ return te.encode("MECH-PM/path/v1/" + p); }   // 파일을 그 경로에 묶음 (다른 날짜·업체 파일로 바꿔치기 방지)
  async function seal(key, bytes, aad){       // MAGIC(4) + IV(12) + 암호문
    var al = aad ? { name:"AES-GCM", iv:rnd(12), additionalData:aad } : { name:"AES-GCM", iv:rnd(12) };
    var ct = new Uint8Array(await subtle.encrypt(al, key, bytes));
    var out = new Uint8Array(16 + ct.length); out.set(MAGIC, 0); out.set(al.iv, 4); out.set(ct, 16); return out;
  }
  function isSealed(b){ return b && b.length > 16 && b[0] === MAGIC[0] && b[1] === MAGIC[1] && b[2] === MAGIC[2] && b[3] === MAGIC[3]; }
  async function open_(key, b, aad){
    if(!isSealed(b)) throw new Error("암호 파일이 아니에요.");
    var al = aad ? { name:"AES-GCM", iv:b.subarray(4, 16), additionalData:aad } : { name:"AES-GCM", iv:b.subarray(4, 16) };
    return new Uint8Array(await subtle.decrypt(al, key, b.subarray(16)));
  }
  async function sealStr(key, s){ return b64(await seal(key, te.encode(s))); }
  async function openStr(key, s){ return td.decode(await open_(key, unb64(s))); }

  /* ---------------- 작은 키-값 저장소 (폴더 핸들, 폴더 기능 없는 브라우저의 자료) ---------------- */
  var IDB = { db:null,
    open:function(){ return this.db || (this.db = new Promise(function(res, rej){ var r = indexedDB.open("mech-pm-sec", 1); r.onupgradeneeded = function(){ r.result.createObjectStore("kv"); }; r.onsuccess = function(){ res(r.result); }; r.onerror = function(){ rej(r.error); }; })); },
    req:async function(m, fn){ var d = await this.open(); return new Promise(function(res, rej){ var t = d.transaction("kv", m), st = t.objectStore("kv"), r = fn(st), out; if(r) r.onsuccess = function(){ out = r.result; }; t.oncomplete = function(){ res(out); }; t.onerror = t.onabort = function(){ rej(t.error); }; }); },
    get:function(k){ return this.req("readonly", function(s){ return s.get(k); }); },
    set:function(k, v){ return this.req("readwrite", function(s){ s.put(v, k); }); },
    del:function(k){ return this.req("readwrite", function(s){ s.delete(k); }); },
    keys:function(){ return this.req("readonly", function(s){ return s.getAllKeys(); }); }
  };

  /* ---------------- 실제 파일 읽기·쓰기 ---------------- */
  function okPath(p){ if(typeof p !== "string" || !p || /(^|\/)\.\.?(\/|$)|\\|^\/|[\u0000-\u001f:*?"<>|]/.test(p)) throw new Error("잘못된 경로: " + p); return p; }
  async function dirFor(path, create){ var parts = path.split("/"); parts.pop(); var d = dir; for(var i = 0; i < parts.length; i++) d = await d.getDirectoryHandle(parts[i], { create:create }); return d; }
  async function physRead(path){
    okPath(path);
    if(mode === "fs"){
      try{ var d = await dirFor(path, false); var f = await (await d.getFileHandle(path.split("/").pop())).getFile(); return new Uint8Array(await f.arrayBuffer()); }
      catch(e){ if(e.name === "NotFoundError" || e.name === "TypeMismatchError") return null; throw e; }
    }
    var v = await IDB.get("f:" + path); return v ? new Uint8Array(v) : null;
  }
  async function physWrite(path, bytes){
    okPath(path); pending++;
    try{
      if(mode === "fs"){ var d = await dirFor(path, true); var fh = await d.getFileHandle(path.split("/").pop(), { create:true }); var w = await fh.createWritable(); await w.write(bytes); await w.close(); return; }
      await IDB.set("f:" + path, bytes);
    }finally{ pending--; }
  }
  async function physRemove(path){
    okPath(path);
    if(mode === "fs"){ try{ var d = await dirFor(path, false); await d.removeEntry(path.split("/").pop()); }catch(e){ if(e.name !== "NotFoundError") throw e; } return; }
    await IDB.del("f:" + path);
  }
  async function physList(dirPath){
    okPath(dirPath);
    if(mode === "fs"){
      var out = [], d = dir;
      try{ var ps = dirPath.split("/"); for(var i = 0; i < ps.length; i++) d = await d.getDirectoryHandle(ps[i]); }catch(e){ return out; }
      var walk = async function(dh, pre){ for await (var ent of dh.entries()){ if(ent[1].kind === "directory") await walk(ent[1], pre + ent[0] + "/"); else out.push(pre + ent[0]); } };
      await walk(d, dirPath + "/"); return out;
    }
    return (await IDB.keys()).filter(function(k){ return String(k).indexOf("f:" + dirPath + "/") === 0; }).map(function(k){ return String(k).slice(2); });
  }

  /* ---------------- 저장 폴더 연결 ---------------- */
  async function connect(){
    if(!subtle) return "unsupported";
    if(!hasFS || await IDB.get("useIdb").catch(function(){ return false; })){ mode = "idb"; keep(); return "ready"; }
    var hd = await IDB.get("dirHandle").catch(function(){ return null; });
    if(!hd) return "nofolder";
    dir = hd;
    if(await hd.queryPermission({ mode:"readwrite" }) === "granted"){ mode = "fs"; return "ready"; }
    return "ask";
  }
  async function reconnect(){ if(!dir) return false; if(await dir.requestPermission({ mode:"readwrite" }) !== "granted") return false; mode = "fs"; return true; }
  async function pickFolder(){
    var hd = await window.showDirectoryPicker({ id:"mech-pm", mode:"readwrite", startIn:"documents" });
    if(await hd.requestPermission({ mode:"readwrite" }) !== "granted") throw new Error("denied");
    if(KEY){ KEY = null; }   // 다른 폴더 = 다른 비밀번호
    await IDB.set("dirHandle", hd); await IDB.del("useIdb").catch(function(){}); dir = hd; mode = "fs";
  }
  /* 폴더 쓰기 권한을 못 받는 브라우저: 이 기기 브라우저 안에 같은 방식(AES-256)으로 암호화 저장 */
  async function useBrowser(){ if(KEY){ KEY = null; } await IDB.set("useIdb", true); dir = null; mode = "idb"; keep(); }
  /* 영구 저장 요청: 켜 두면 브라우저가 사용자 동의 없이 사이트 데이터(IndexedDB)를 비우지 않음.
     사용자 동작(설정·잠금해제 버튼) 직후에 부르면 허용될 확률이 높다. 이미 영구면 다시 요청하지 않음. */
  async function keep(){ try{ if(navigator.storage){ if(navigator.storage.persisted && await navigator.storage.persisted()) return true; if(navigator.storage.persist) return await navigator.storage.persist(); } }catch(e){} return false; }
  async function persisted(){ try{ return !!(navigator.storage && navigator.storage.persisted && await navigator.storage.persisted()); }catch(e){} return false; }
  async function storageState(){ var p = await persisted(); var est = null; try{ if(navigator.storage && navigator.storage.estimate) est = await navigator.storage.estimate(); }catch(e){} return { mode: mode, persistent: p, usage: est && est.usage || 0, quota: est && est.quota || 0 }; }

  /* ---------------- 잠금 정보 ---------------- */
  async function getMeta(){
    var b = await physRead(META); if(!b) return null;
    try{ var m = JSON.parse(td.decode(b)); return m && m.salt && m.wk && m.check ? m : { bad:true }; }catch(e){ return { bad:true }; }
  }
  function metaOk(m){
    try{ if(m.bad || unb64(m.salt).length !== 16) return false; safeIter(m.iter); return typeof m.wk === "string" && typeof m.check === "string"; }catch(e){ return false; }
  }
  function corrupt(){ var e = new Error("잠금 정보(보안정보.json)가 손상됐어요. 암호화 백업으로 복원해 주세요."); e.code = "meta-corrupt"; return e; }

  /* 비밀번호 대입 막기 */
  function ls(){ try{ return window.localStorage; }catch(e){ return null; } }
  function tries(){ try{ var t = JSON.parse(ls().getItem(TRY_KEY) || "{}"); return { f:+t.f || 0, w:+t.w || 0 }; }catch(e){ return { f:0, w:0 }; } }
  function waitSeconds(){ var w = tries().w - Date.now(); return w > 0 ? Math.ceil(w / 1000) : 0; }
  function failed(){ var t = tries(); t.f++; if(t.f >= 5) t.w = Date.now() + Math.min(900, 15 * Math.pow(2, t.f - 5)) * 1000; try{ ls().setItem(TRY_KEY, JSON.stringify(t)); }catch(e){} }
  function passed(){ try{ ls().removeItem(TRY_KEY); }catch(e){} }
  function tooSoon(){ var s = waitSeconds(); if(s){ var e = new Error("잠시 후 다시 시도해 주세요. (" + s + "초)"); e.code = "wait"; e.wait = s; throw e; } }

  async function openRaw(m, pw){
    var kek = await deriveKey(pw, unb64(m.salt), m.iter);
    try{ return unb64(await openStr(kek, m.wk)); }catch(e){ return null; }
  }
  async function checkPw(m, pw){
    if(!m || !metaOk(m)) throw corrupt();
    tooSoon();
    var r = await openRaw(m, pw);
    if(!r){ failed(); return null; }
    passed(); return r;
  }
  async function wrapMeta(rawDek, pw, base){
    var salt = rnd(16), kek = await deriveKey(pw, salt, ITER);
    var m = { app:"mech-pm", v:1, salt:b64(salt), iter:ITER, wk:await sealStr(kek, b64(rawDek)), check:base.check, created:base.created || new Date().toISOString() };
    if(base.changed) m.changed = base.changed;
    return m;
  }

  var WEAK = ["password", "passwd", "qwer", "asdf", "zxcv", "123456", "234567", "345678", "456789", "987654", "abcdef", "iloveyou", "admin", "woomi", "mech", "1q2w3e", "q1w2e3"];
  function pwProblem(pw){
    pw = String(pw || "");
    if(pw.length < MIN_PW) return "비밀번호는 " + MIN_PW + "자 이상이어야 해요.";
    var kinds = (/[a-zA-Z]/.test(pw) ? 1 : 0) + (/[0-9]/.test(pw) ? 1 : 0) + (/[^a-zA-Z0-9]/.test(pw) ? 1 : 0);
    if(kinds < 2 && pw.length < 16) return "영문·숫자·특수문자 중 2가지 이상을 섞어 주세요. (16자 이상이면 한 가지도 괜찮아요)";
    if(/^(.)\1+$/.test(pw)) return "같은 글자만 반복한 비밀번호는 쓸 수 없어요.";
    var low = pw.toLowerCase();
    for(var i = 0; i < WEAK.length; i++) if(low.indexOf(WEAK[i]) >= 0) return "\"" + WEAK[i] + "\"처럼 흔한 글자가 들어간 비밀번호는 쓸 수 없어요.";
    return "";
  }

  async function hasMeta(){ return !!(await getMeta()); }
  async function setup(pw){
    var bad = pwProblem(pw); if(bad) throw new Error(bad);
    if(await getMeta()) throw new Error("이 폴더에는 이미 비밀번호가 설정되어 있어요.");
    if(!(await tabReady())) throw new Error("다른 창(탭)에 열려 있어요.");
    var r = rnd(32); var k = await importDek(r);
    var meta = await wrapMeta(r, pw, { check:await sealStr(k, "mech-ok") });
    r.fill(0);
    await physWrite(META, te.encode(JSON.stringify(meta, null, 1)));
    KEY = k; BROKEN = false;
  }
  async function unlock(pw){
    var m = await getMeta(); if(!m) throw new Error("no-meta");
    if(!(await tabReady())) throw new Error("다른 창(탭)에 열려 있어요.");
    var r = await checkPw(m, pw); if(!r) return false;
    var k = await importDek(r); r.fill(0);
    try{ if(await openStr(k, m.check) !== "mech-ok") throw 0; }catch(e){ throw corrupt(); }
    KEY = k; BROKEN = false; return true;
  }
  async function changePassword(oldPw, newPw){
    var bad = pwProblem(newPw); if(bad) throw new Error(bad);
    var m = await getMeta(); var r = await checkPw(m, oldPw); if(!r) return false;
    var nm = await wrapMeta(r, newPw, { check:m.check, created:m.created, changed:new Date().toISOString() });
    r.fill(0);
    await physWrite(META, te.encode(JSON.stringify(nm, null, 1)));
    return true;
  }

  /* ---------------- 암호화 파일 API (앱은 이것만 씀) ----------------
     경로는 확장자 없이 받고, 실제 파일은 "<경로>.enc" 로 저장 */
  function need(){ if(!KEY) throw new Error("잠금 상태에서는 읽거나 저장할 수 없어요."); }
  function guardWrite(){ need(); if(BROKEN) throw new Error("일부 자료를 열지 못해 저장을 멈췄어요. 화면을 다시 불러오거나 백업으로 복원해 주세요."); }
  function markBroken(p){ if(BROKEN) return; BROKEN = true; console.error("[보안] 파일을 풀지 못했어요:", p); if(onBroken) try{ onBroken(p); }catch(e){} }
  async function readJSON(p){
    need();
    var b = await physRead(p + ".enc");
    if(b){ try{ return JSON.parse(td.decode(await open_(KEY, b, aadFor(p)))); }
      catch(e){ try{ var o = JSON.parse(td.decode(await open_(KEY, b)));   // 경로 미포함 예전 파일 → 열어서 경로 포함으로 다시 봉인
          await writeJSON(p, o); return o; }catch(e2){ markBroken(p); throw new Error("파일을 열지 못했어요: " + p); } } }
    var legacy = await physRead(p + ".json");          // 암호화 전 예전 파일 → 읽고 바로 암호화
    if(legacy){ var o = JSON.parse(td.decode(legacy)); await writeJSON(p, o); await physRemove(p + ".json"); return o; }
    return null;
  }
  async function writeJSON(p, obj){ guardWrite(); await physWrite(p + ".enc", await seal(KEY, te.encode(JSON.stringify(obj)), aadFor(p))); }
  async function readBlob(p, type){
    need(); var b = await physRead(p + ".enc"); if(!b) return null;
    try{ return new Blob([await open_(KEY, b, aadFor(p))], { type:type || "application/octet-stream" }); }
    catch(e){ try{ var raw = await open_(KEY, b);   // 예전 파일 → 열어서 경로 포함으로 다시 봉인
        try{ await physWrite(p + ".enc", await seal(KEY, raw, aadFor(p))); }catch(_){}
        return new Blob([raw], { type:type || "application/octet-stream" }); }
      catch(e2){ markBroken(p); throw new Error("파일을 열지 못했어요: " + p); } }
  }
  async function writeBlob(p, blob){ guardWrite(); await physWrite(p + ".enc", await seal(KEY, new Uint8Array(await blob.arrayBuffer()), aadFor(p))); }
  async function remove(p){ guardWrite(); await physRemove(p + ".enc"); }
  async function list(d){
    need(); var seen = {}, out = [];
    (await physList(d)).forEach(function(f){ var m = f.match(/^(.*)\.(enc|json)$/); if(m && !seen[m[1]]){ seen[m[1]] = 1; out.push(m[1]); } });
    return out;
  }
  // 암호화 전 버전에서 저장된 원본 PDF(평문) → 암호화로 옮길 때만 사용
  async function takeLegacyFile(physPath){
    need(); if(!/\.pdf$/i.test(physPath)) throw new Error("잘못된 경로");
    var b = await physRead(physPath); if(!b) return null;
    return { blob:new Blob([b], { type:"application/pdf" }), done:function(){ return physRemove(physPath); } };
  }

  /* ---------------- 회의록 수신함 ----------------
     태블릿이 구글 드라이브 등으로 올린 "전달 파일"(이미 PC 공개키로 암호화된 .txt)을 읽는 곳.
     기본: 저장 폴더 안 "회의록/수신함". 따로 고른 폴더(예: 구글 드라이브 안 폴더)도 쓸 수 있음.
     이 폴더에서는 .txt(또는 확장자 없는) 파일 목록·읽기와, 가져온 전달 파일 지우기만 함. 다른 파일은 건드리지 않음 */
  var INBOX_KEY = "inboxHandle", inboxDir = null, INBOX_MAX = 20 * 1024 * 1024;
  // 드라이브가 확장자를 떼고 저장하는 경우가 있어 "확장자 없음" 또는 .txt 를 받음 (내용 첫 줄로 다시 확인)
  function okInboxName(n){ if(typeof n !== "string" || !/^[^\/\\:*?"<>|\u0000-\u001f]{1,200}$/.test(n) || /^[.~]/.test(n) || (/\.[A-Za-z0-9]{1,6}$/.test(n) && !/\.txt$/i.test(n))) throw new Error("잘못된 파일 이름"); return n; }
  async function inboxState(){
    need();
    if(mode !== "fs") return { kind:"none" };
    var hd = inboxDir || await IDB.get(INBOX_KEY).catch(function(){ return null; });
    if(hd){
      var p = await hd.queryPermission({ mode:"readwrite" }).catch(function(){ return "denied"; });
      if(p === "granted"){ inboxDir = hd; return { kind:"custom", name:hd.name, ready:true }; }
      return { kind:"custom", name:hd.name, ready:false };
    }
    return { kind:"default", name:"회의록/수신함", ready:true };
  }
  async function inboxHandle(){
    var st = await inboxState(); if(!st.ready) return null;
    if(st.kind === "custom") return inboxDir;
    return await (await dir.getDirectoryHandle("회의록", { create:true })).getDirectoryHandle("수신함", { create:true });
  }
  async function pickInbox(){
    need(); if(!hasFS) throw new Error("이 브라우저는 폴더를 고를 수 없어요.");
    var hd = await window.showDirectoryPicker({ id:"mech-pm-inbox", mode:"readwrite" });
    if(await hd.requestPermission({ mode:"readwrite" }) !== "granted") throw new Error("denied");
    await IDB.set(INBOX_KEY, hd); inboxDir = hd;
  }
  async function reconnectInbox(){
    need(); var hd = await IDB.get(INBOX_KEY).catch(function(){ return null; }); if(!hd) return false;
    if(await hd.requestPermission({ mode:"readwrite" }) !== "granted") return false; inboxDir = hd; return true;
  }
  async function resetInbox(){ need(); inboxDir = null; await IDB.del(INBOX_KEY); }
  async function inboxList(){
    var d = await inboxHandle(); if(!d) return [];
    var out = [];
    for await (var ent of d.entries()){
      if(ent[1].kind !== "file") continue;
      try{ okInboxName(ent[0]); }catch(e){ continue; }
      var f = await ent[1].getFile(); if(f.size > INBOX_MAX) continue;
      out.push({ name:ent[0], size:f.size, modified:f.lastModified });
    }
    return out;
  }
  async function inboxRead(name){
    okInboxName(name); var d = await inboxHandle(); if(!d) return null;
    try{ var f = await (await d.getFileHandle(name)).getFile(); if(f.size > INBOX_MAX) return null; return await f.text(); }
    catch(e){ if(e.name === "NotFoundError") return null; throw e; }
  }
  async function inboxRemove(name){
    okInboxName(name); var d = await inboxHandle(); if(!d) return;
    try{ await d.removeEntry(name); }catch(e){ if(e.name !== "NotFoundError") throw e; }
  }

  /* ---------------- PDF 자동 저장 폴더 ----------------
     받은 회의록의 PDF를 사용자가 고른 PC 폴더에 "암호화하지 않은 PDF"로 저장 (사용자가 직접 고른 곳에만).
     이 폴더에서는 .pdf 파일 쓰기·지우기만 함 */
  var PDFOUT_KEY = "pdfOutHandle", pdfOutDir = null;
  function okPdfName(n){ if(typeof n !== "string" || !/^[^\/\\:*?"<>|\u0000-\u001f]{1,200}\.pdf$/i.test(n) || /^\./.test(n)) throw new Error("잘못된 파일 이름"); return n; }
  async function pdfOutState(){
    need();
    if(!hasFS) return { kind:"none" };
    var hd = pdfOutDir || await IDB.get(PDFOUT_KEY).catch(function(){ return null; });
    if(!hd) return { kind:"unset" };
    var p = await hd.queryPermission({ mode:"readwrite" }).catch(function(){ return "denied"; });
    if(p === "granted"){ pdfOutDir = hd; return { kind:"set", name:hd.name, ready:true }; }
    return { kind:"set", name:hd.name, ready:false };
  }
  async function pickPdfOut(){
    need(); if(!hasFS) throw new Error("이 브라우저는 폴더를 고를 수 없어요.");
    var hd = await window.showDirectoryPicker({ id:"mech-pm-pdfout", mode:"readwrite", startIn:"documents" });
    if(await hd.requestPermission({ mode:"readwrite" }) !== "granted") throw new Error("denied");
    await IDB.set(PDFOUT_KEY, hd); pdfOutDir = hd;
  }
  async function reconnectPdfOut(){
    need(); var hd = await IDB.get(PDFOUT_KEY).catch(function(){ return null; }); if(!hd) return false;
    if(await hd.requestPermission({ mode:"readwrite" }) !== "granted") return false; pdfOutDir = hd; return true;
  }
  async function resetPdfOut(){ need(); pdfOutDir = null; await IDB.del(PDFOUT_KEY); }
  async function pdfOutWrite(name, blob){
    okPdfName(name); var st = await pdfOutState(); if(!st.ready) return false;
    pending++;
    try{ var fh = await pdfOutDir.getFileHandle(name, { create:true }); var w = await fh.createWritable(); await w.write(blob); await w.close(); return true; }
    finally{ pending--; }
  }
  async function pdfOutExists(name){
    okPdfName(name); var st = await pdfOutState(); if(!st.ready) return false;
    try{ await pdfOutDir.getFileHandle(name); return true; }catch(e){ if(e.name === "NotFoundError") return false; throw e; }
  }
  async function pdfOutRemove(name){
    okPdfName(name); var st = await pdfOutState(); if(!st.ready) return;
    try{ await pdfOutDir.removeEntry(name); }catch(e){ if(e.name !== "NotFoundError") throw e; }
  }

  /* ---------------- 암호화 백업 ---------------- */
  async function exportBackup(pw, data){
    var r0 = await checkPw(await getMeta(), pw); if(!r0) return false; r0.fill(0);
    var salt = rnd(16), bk = await deriveKey(pw, salt, ITER);
    var body = await seal(bk, te.encode(JSON.stringify({ app:"mech-pm", v:1, at:new Date().toISOString(), data:data })));
    var head = JSON.stringify({ mechBackup:1, salt:b64(salt), iter:ITER });
    var d = new Date(), p = function(n){ return String(n).padStart(2, "0"); };
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([head, "\n", body], { type:"application/octet-stream" }));
    a.download = "기계공사관리_암호화백업_" + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + "_" + p(d.getHours()) + p(d.getMinutes()) + ".mechbak";
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function(){ URL.revokeObjectURL(a.href); }, 5000);
    return true;
  }
  async function importBackup(file, pw){
    var buf = new Uint8Array(await file.arrayBuffer()), nl = buf.indexOf(10);
    if(nl < 0) throw new Error("백업 파일 형식이 아니에요.");
    var head; try{ head = JSON.parse(td.decode(buf.subarray(0, nl))); }catch(e){ throw new Error("백업 파일 형식이 아니에요."); }
    if(!head.mechBackup) throw new Error("백업 파일 형식이 아니에요.");
    tooSoon();
    var bk = await deriveKey(pw, unb64(head.salt), head.iter), obj;
    try{ obj = JSON.parse(td.decode(await open_(bk, buf.subarray(nl + 1)))); }catch(e){ failed(); return false; }
    passed();
    if(!obj || obj.app !== "mech-pm" || typeof obj.data !== "object") throw new Error("파일 형식이 올바르지 않아요.");
    BROKEN = false;
    return obj.data;
  }

  /* ---------------- 한 번에 한 창(탭)만 ---------------- */
  var tabHeld = null, tabWaiter = null, bc = null;
  try{ bc = new BroadcastChannel("mech-pm-tab"); bc.onmessage = function(ev){ if(ev.data === "takeover" && tabHeld) lock(); }; }catch(e){}
  function holdTab(wait){
    if(!(navigator.locks && navigator.locks.request)) return Promise.resolve(true);
    if(tabHeld) return tabHeld;
    var ctl = window.AbortController ? new AbortController() : null;
    var got = new Promise(function(res){
      navigator.locks.request(TAB_LOCK, ctl ? { signal:ctl.signal } : {}, function(){ res(true); return new Promise(function(){}); }).catch(function(){ res(false); });
      if(ctl) setTimeout(function(){ ctl.abort(); }, wait);
    });
    return got.then(function(ok){ if(ok) tabHeld = Promise.resolve(true); return ok; });
  }
  function tabReady(){ return tabHeld || (tabWaiter = tabWaiter || holdTab(2500).then(function(ok){ tabWaiter = null; return ok; })); }
  function takeover(){ try{ if(bc) bc.postMessage("takeover"); }catch(e){} return holdTab(20000); }

  /* ---------------- 자동 잠금 ---------------- */
  var lastAct = Date.now();
  ["pointerdown", "keydown", "wheel", "touchstart"].forEach(function(ev){ window.addEventListener(ev, function(){ lastAct = Date.now(); }, { passive:true, capture:true }); });
  function idleMinutes(){ var m = 30; try{ m = parseInt(ls().getItem(IDLE_KEY), 10); }catch(e){} return [5, 10, 30, 60, 120].indexOf(m) >= 0 ? m : 30; }
  function setIdle(m){ if([5, 10, 30, 60, 120].indexOf(+m) < 0) return; try{ ls().setItem(IDLE_KEY, String(+m)); }catch(e){} }
  setInterval(function(){ if(KEY && Date.now() - lastAct > idleMinutes() * 60000) lock(); }, 20000);

  var locking = false;
  async function lock(){
    if(locking) return; locking = true;
    if(KEY && beforeLock){ try{ await beforeLock(); }catch(e){ console.error(e); } }
    for(var i = 0; i < 100 && pending > 0; i++) await new Promise(function(r){ setTimeout(r, 50); });
    KEY = null;
    location.reload();
  }
  window.addEventListener("beforeunload", function(e){ if(!locking && pending > 0){ e.preventDefault(); e.returnValue = ""; } });

  window.MSec = Object.freeze({
    supported: !!subtle, hasFS: hasFS,
    mode: function(){ return mode; }, folderName: function(){ return dir ? dir.name : ""; },
    isOpen: function(){ return !!KEY; },
    connect: connect, reconnect: reconnect, pickFolder: pickFolder, useBrowser: useBrowser, mobile: function(){ return MOBILE; },
    requestPersist: keep, persisted: persisted, storageState: storageState,
    hasMeta: hasMeta, setup: setup, unlock: unlock, lock: lock, changePassword: changePassword,
    pwProblem: pwProblem, waitSeconds: waitSeconds, minLength: MIN_PW,
    readJSON: readJSON, writeJSON: writeJSON, readBlob: readBlob, writeBlob: writeBlob, remove: remove, list: list, takeLegacyFile: takeLegacyFile,
    exportBackup: exportBackup, importBackup: importBackup,
    inbox: Object.freeze({ state: inboxState, pick: pickInbox, reconnect: reconnectInbox, reset: resetInbox, list: inboxList, read: inboxRead, remove: inboxRemove }),
    pdfOut: Object.freeze({ state: pdfOutState, pick: pickPdfOut, reconnect: reconnectPdfOut, reset: resetPdfOut, write: pdfOutWrite, remove: pdfOutRemove, exists: pdfOutExists }),
    tabReady: tabReady, takeover: takeover,
    idleMinutes: idleMinutes, setIdle: setIdle,
    onBeforeLock: function(fn){ beforeLock = fn; }, onBroken: function(fn){ onBroken = fn; }
  });
})();
